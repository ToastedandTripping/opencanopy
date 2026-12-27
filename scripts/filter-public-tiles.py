#!/usr/bin/env python3
"""
Copy a PMTiles archive keeping only the named layers.

Each tile is unpacked just far enough to read its layers' names. A layer that is kept is
copied byte for byte, so what the map draws cannot change; the rest is left out. Tiles that
end up empty are dropped, and identical tiles are stored once.

    python3 scripts/filter-public-tiles.py IN.pmtiles OUT.pmtiles --keep forest-age parks ...
    python3 scripts/filter-public-tiles.py --verify IN.pmtiles OUT.pmtiles --keep ...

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
        else:
            out += [x for x in directory(pread(path, h["leaf"] + e[2], e[3])) if x[1]]
    return sorted(out)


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
    h = header(src)
    meta = json.loads(gzip.decompress(pread(src, h["meta"], h["metalen"])))
    meta["vector_layers"] = [x for x in meta["vector_layers"] if x["id"] in keep]
    missing = set(keep) - {x["id"] for x in meta["vector_layers"]}
    if missing:
        raise SystemExit(f"not in the archive: {sorted(missing)}")
    # Statistics and build options describe the layers that are gone.
    for k in ("tilestats", "generator_options", "strategies"):
        meta.pop(k, None)
    # The builder writes the path it was run from here.
    meta["name"] = meta["description"] = "opencanopy"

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


def verify(src, dst, keep, procs):
    """At every tile address the kept layers are byte-identical, and nothing else is there."""
    hs, hd = header(src), header(dst)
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
        bad = sum(not ok for ok in pool.imap_unordered(same, pairs, 32))
    print(f"checked {addresses:,} addresses, {len(pairs):,} distinct tiles: "
          f"{bad} differ, {extra} only in the new archive")
    return bad + extra


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("src")
    p.add_argument("dst")
    p.add_argument("--keep", nargs="+", required=True, metavar="LAYER")
    p.add_argument("--procs", type=int, default=2)
    p.add_argument("--verify", action="store_true")
    a = p.parse_args()
    if a.verify:
        sys.exit(1 if verify(a.src, a.dst, a.keep, a.procs) else 0)
    build(a.src, a.dst, a.keep, a.procs)
