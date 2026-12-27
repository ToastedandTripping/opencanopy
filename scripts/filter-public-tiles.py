#!/usr/bin/env python3
"""
Write the public tile archive: a copy of a PMTiles archive holding only the layers listed in
src/lib/layers/archive-layers.json.

Each tile is unpacked just far enough to read its layers' names. A layer that is kept is
copied byte for byte, so what the map draws cannot change; the rest is left out. Tiles that
end up empty are dropped, and identical tiles are stored once.

    python3 scripts/filter-public-tiles.py IN.pmtiles OUT.pmtiles
    python3 scripts/filter-public-tiles.py --verify IN.pmtiles OUT.pmtiles
    python3 scripts/filter-public-tiles.py --check OUT.pmtiles

--check opens every tile and fails on an unlisted layer or property, on descriptive text that is not on
the short list below, and on any byte the archive holds but does not account for.
deploy-tiles.sh runs it before every upload. --verify is --check, and then a comparison
with the source at every tile address.

Standard library only. Memory holds the directory, not the tiles.
"""
import argparse
import gzip
import hashlib
import json
import os
import struct
import sys
from multiprocessing import Pool

HEAD = 127
LIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../src/lib/layers/archive-layers.json")
# The only metadata a public archive carries. Everything else a tile builder writes there
# (sample values, build options, paths) describes the source, not what is served.
PUBLIC_META = {"name", "description", "format", "type", "version", "generator",
               "antimeridian_adjusted_bounds", "vector_layers"}
NAME = "opencanopy"
# Every property a published shape may carry. A name of a person or company is not among them.
FIELDS = {
    "forest-age": {"age", "class", "species"},
    "parks": {"designation", "name"},
    "tenure-cutblocks": {"DISTURBANCE_START_DATE", "PLANNED_GROSS_BLOCK_AREA", "company_id"},
    "fire-history": {"FIRE_CAUSE", "FIRE_SIZE_HECTARES", "FIRE_YEAR"},
}
FDS = {}
KEEP = set()


def varint(b, i):
    n = s = 0
    while True:
        c = b[i]
        i += 1
        n |= (c & 0x7F) << s
        if c < 0x80:
            return n, i
        s += 7


def put(n):
    out = bytearray()
    while n > 0x7F:
        out.append(n & 0x7F | 0x80)
        n >>= 7
    out.append(n)
    return bytes(out)


def pread(path, off, ln):
    if path not in FDS:
        FDS[path] = os.open(path, os.O_RDONLY)
    return os.pread(FDS[path], ln, off)


def header(path):
    h = pread(path, 0, HEAD)
    if h[:7] != b"PMTiles" or h[7] != 3:
        raise SystemExit(f"{path} is not a PMTiles v3 archive")
    names = ("root", "rootlen", "meta", "metalen", "leaf", "leaflen", "data", "datalen",
             "addressed", "entries", "contents")
    d = dict(zip(names, struct.unpack("<11Q", h[8:96])))
    internal, tiles, kind = h[97:100]
    if (internal, tiles, kind) != (2, 2, 1):
        raise SystemExit("expected gzip directories and gzip vector tiles")
    d["zooms"], d["tail"] = h[100:102], h[102:127]
    return d


def directory(raw):
    b = gzip.decompress(raw)
    n, i = varint(b, 0)
    ids, last = [], 0
    for _ in range(n):
        d, i = varint(b, i)
        last += d
        ids.append(last)
    runs, lens = [], []
    for col in (runs, lens):
        for _ in range(n):
            v, i = varint(b, i)
            col.append(v)
    offs = []
    for j in range(n):
        v, i = varint(b, i)
        offs.append(offs[-1] + lens[j - 1] if v == 0 and j else v - 1)
    return list(zip(ids, runs, offs, lens))


def entries(path, h):
    """Every tile entry as (tile id, run length, offset, length), in tile order."""
    out = []
    for e in directory(pread(path, h["root"], h["rootlen"])):
        if e[1]:
            out.append(e)
            continue
        leaf = directory(pread(path, h["leaf"] + e[2], e[3]))
        if not all(x[1] for x in leaf):
            raise SystemExit(f"{path} nests its leaf directories, which this script does not read")
        out += leaf
    if (len(out), sum(e[1] for e in out)) != (h["entries"], h["addressed"]):
        raise SystemExit(f"{path}: the directory does not match the counts in the header")
    return sorted(out)


def metadata(path, h):
    return json.loads(gzip.decompress(pread(path, h["meta"], h["metalen"])))


def layers(tile):
    """Yield (name, the layer's raw bytes with key and length) for each layer in a tile."""
    i = 0
    while i < len(tile):
        s = i
        key, i = varint(tile, i)
        if key != 0x1A:
            raise ValueError(f"unexpected field {key} in a tile")
        ln, i = varint(tile, i)
        e = i + ln
        j, name = i, None
        while j < e and name is None:
            k, j = varint(tile, j)
            if k & 7 == 2:
                n, j = varint(tile, j)
                if k == 0x0A:
                    name = tile[j:j + n].decode()
                j += n
            elif k & 7 == 0:
                _, j = varint(tile, j)
            else:
                raise ValueError("unexpected wire type in a layer")
        if name is None:
            raise ValueError("a layer without a name")
        yield name, tile[s:e]
        i = e


def properties(layer):
    """The property names a layer declares, from its raw bytes."""
    _, i = varint(layer, 0)
    n, i = varint(layer, i)
    end, keys = i + n, set()
    while i < end:
        k, i = varint(layer, i)
        n, i = varint(layer, i)
        if k & 7 == 2:
            if k == 0x1A:
                keys.add(layer[i:i + n].decode())
            i += n
    return keys


def start(keep):
    KEEP.update(keep)
    FDS.clear()


def filter_one(job):
    raw = pread(*job)
    tile = gzip.decompress(raw)
    kept = b"".join(b for n, b in layers(tile) if n in KEEP)
    if not kept:
        return None
    # A tile with nothing to remove keeps its original compressed bytes.
    return raw if len(kept) == len(tile) else gzip.compress(kept, 6, mtime=0)


def pack(rows):
    b = bytearray(put(len(rows)))
    last = 0
    for r in rows:
        b += put(r[0] - last)
        last = r[0]
    for col in (1, 3):
        for r in rows:
            b += put(r[col])
    end = None
    for r in rows:
        b += put(0 if r[2] == end else r[2] + 1)
        end = r[2] + r[3]
    return gzip.compress(bytes(b), 9, mtime=0)


def build(src, dst, keep, procs):
    if os.path.lexists(dst):
        raise SystemExit(f"{dst} exists already; move it first")
    h = header(src)
    meta = {k: v for k, v in metadata(src, h).items() if k in PUBLIC_META}
    meta["vector_layers"] = [x for x in meta["vector_layers"] if x["id"] in keep]
    missing = set(keep) - {x["id"] for x in meta["vector_layers"]}
    if missing:
        raise SystemExit(f"not in the archive: {sorted(missing)}")
    meta["name"] = meta["description"] = NAME

    es = entries(src, h)
    where = {(o, n): None for _, _, o, n in es}
    order = sorted(where)
    seen, pos, body = {}, 0, dst + ".body"
    with Pool(procs, start, (keep,)) as pool, open(body, "wb") as out:
        jobs = ((src, h["data"] + o, n) for o, n in order)
        for i, (key, blob) in enumerate(zip(order, pool.imap(filter_one, jobs, 32)), 1):
            if blob is not None:
                digest = hashlib.sha256(blob).digest()
                if digest not in seen:
                    seen[digest] = (pos, len(blob))
                    out.write(blob)
                    pos += len(blob)
                where[key] = seen[digest]
            if i % 5000 == 0:
                print(f"  {i:,}/{len(order):,} tiles, {pos / 1e9:.2f} GB", flush=True)

    rows = []
    for tid, run, o, n in es:
        at = where[(o, n)]
        if at is None:
            continue
        prev = rows[-1] if rows else None
        if prev and (prev[2], prev[3]) == at and prev[0] + prev[1] == tid:
            prev[1] += run
        else:
            rows.append([tid, run, *at])

    root, leaves, size = pack(rows), b"", 4096
    while len(root) > 16384 - HEAD:
        blobs, top, at = [], [], 0
        for i in range(0, len(rows), size):
            blob = pack(rows[i:i + size])
            top.append([rows[i][0], 0, at, len(blob)])
            blobs.append(blob)
            at += len(blob)
        root, leaves, size = pack(top), b"".join(blobs), size * 2

    m = gzip.compress(json.dumps(meta, separators=(",", ":")).encode(), 9, mtime=0)
    a = HEAD
    b = a + len(root)
    c = b + len(m)
    d = c + len(leaves)
    head = b"PMTiles\x03" + struct.pack(
        "<11Q", a, len(root), b, len(m), c, len(leaves), d, pos,
        sum(r[1] for r in rows), len(rows), len(seen))
    # Not clustered: tiles are stored in the source's order, not by tile id.
    head += bytes((0, 2, 2, 1)) + h["zooms"] + h["tail"]
    assert len(head) == HEAD
    with open(dst, "wb") as out, open(body, "rb") as inp:
        out.write(head + root + m + leaves)
        while chunk := inp.read(1 << 24):
            out.write(chunk)
    os.remove(body)
    print(f"wrote {dst}: {os.path.getsize(dst) / 1e9:.2f} GB, was {os.path.getsize(src) / 1e9:.2f} GB; "
          f"{len(rows):,} entries; layers {[x['id'] for x in meta['vector_layers']]}")


def same(job):
    old, new = job
    want = [b for n, b in layers(gzip.decompress(pread(*old))) if n in KEEP]
    got = [b for _, b in layers(gzip.decompress(pread(*new)))] if new else []
    return want == got


def named(job):
    """(layer, property) for everything a tile declares, and (layer, None) for the layer itself."""
    out = set()
    for name, raw in layers(gzip.decompress(pread(*job))):
        out.add((name, None))
        out.update((name, key) for key in properties(raw))
    return out


def check(path, keep, procs):
    """Every way this archive holds more than it should, or cannot be read, as lines of text."""
    h, bad = header(path), []
    es, meta = entries(path, h), metadata(path, h)
    listed = {x["id"] for x in meta.get("vector_layers", [])}
    for x in meta.get("vector_layers", []):
        fields = x.get("fields", {})
        if (set(x) - {"id", "description", "minzoom", "maxzoom", "fields"} or x.get("description")
                or not set(fields) <= FIELDS.get(x["id"], set())
                or not set(fields.values()) <= {"Number", "String", "Boolean", "Mixed"}):
            bad.append(f"the metadata says more about {x['id']} than its listed properties")
    if listed != set(keep):
        bad.append(f"the metadata lists {sorted(listed)}")
    if set(meta) - PUBLIC_META:
        bad.append(f"extra metadata: {sorted(set(meta) - PUBLIC_META)}")
    if (meta.get("name"), meta.get("description")) != (NAME, NAME) or os.sep in str(meta.get("generator")):
        bad.append("the name, description or generator is not ours to publish")

    # Every byte belongs to the header, a directory, the metadata or a tile in use.
    spans = [(0, HEAD), (h["root"], h["rootlen"]), (h["meta"], h["metalen"]),
             (h["leaf"], h["leaflen"])]
    tiles = sorted({(o, n) for _, _, o, n in es})
    leaves = sorted((e[2], e[3]) for e in directory(pread(path, h["root"], h["rootlen"])) if not e[1])
    for what, parts, size in (("tile data", tiles, h["datalen"]), ("leaf directories", leaves, h["leaflen"])):
        end = 0
        for o, n in parts:
            if o != end:
                break
            end = o + n
        if end != size:
            bad.append(f"unused or overlapping bytes in the {what}")
    end = 0
    for o, n in spans + [(h["data"], h["datalen"])]:
        if o != end:
            bad.append("a gap or overlap between the sections of the file")
            break
        end = o + n
    if end != os.path.getsize(path):
        bad.append("the file does not end where its tiles do")

    with Pool(procs, start, (keep,)) as pool:
        seen = set().union(*pool.imap_unordered(named, ((path, h["data"] + o, n) for o, n in tiles), 32))
    found = {name for name, key in seen if key is None}
    extra = sorted(f"{name}.{key}" for name, key in seen
                   if key is not None and name in keep and key not in FIELDS.get(name, set()))
    if extra:
        bad.append(f"properties not on the list: {extra}")
    if found != set(keep):
        bad.append(f"the tiles hold {sorted(found)}")
    print(f"{path}: {len(tiles):,} tiles opened, layers {sorted(found)}")
    return bad


def verify(src, dst, keep, procs):
    """At every tile address the kept layers are byte-identical, and nothing else is there."""
    if os.path.samefile(src, dst):
        raise SystemExit("the two files are the same file")
    bad = check(dst, keep, procs)
    hs, hd = header(src), header(dst)
    if (hs["zooms"], hs["tail"]) != (hd["zooms"], hd["tail"]):
        bad.append("the zoom range, bounds or centre differ from the source")
    new = {}
    for tid, run, o, n in entries(dst, hd):
        for t in range(tid, tid + run):
            new[t] = (dst, hd["data"] + o, n)
    pairs, addresses = set(), 0
    for tid, run, o, n in entries(src, hs):
        for t in range(tid, tid + run):
            addresses += 1
            pairs.add(((src, hs["data"] + o, n), new.pop(t, None)))
    extra = len(new)
    with Pool(procs, start, (keep,)) as pool:
        differ = sum(not ok for ok in pool.imap_unordered(same, pairs, 32))
    print(f"checked {addresses:,} addresses, {len(pairs):,} distinct tiles: "
          f"{differ} differ, {extra} only in the new archive")
    if differ or extra:
        bad.append("the kept layers are not the source's")
    return bad


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("files", nargs="+", metavar="FILE")
    p.add_argument("--procs", type=int, default=2)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--verify", action="store_true")
    mode.add_argument("--check", action="store_true")
    a = p.parse_args()
    if len(a.files) != (1 if a.check else 2):
        p.error("--check takes one file, everything else takes two")
    with open(LIST) as f:
        keep = json.load(f)
    if not (a.check or a.verify):
        build(*a.files, keep, a.procs)
        sys.exit(0)
    problems = check(*a.files, keep, a.procs) if a.check else verify(*a.files, keep, a.procs)
    for line in problems:
        print(f"FAIL: {line}")
    print("FAIL" if problems else "OK")
    sys.exit(1 if problems else 0)
