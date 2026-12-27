#!/usr/bin/env python3
"""
Write a small tile archive with one layer too many (source.pmtiles), and, once it has been
filtered to clean.pmtiles, copies of that file each spoiled in one way.

    make.py source DIR
    make.py spoil DIR
"""
import gzip
import importlib.util
import json
import os
import struct
import sys

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("f", os.path.join(here, "../../filter-public-tiles.py"))
f = importlib.util.module_from_spec(spec)
spec.loader.exec_module(f)

KEEP = ["forest-age", "parks", "tenure-cutblocks", "fire-history"]
KEY = {"forest-age": "age", "parks": "name", "tenure-cutblocks": "company_id", "fire-history": "FIRE_YEAR"}
NAME = b"OWNER-NAME-SENTINEL"


def layer(name, body=b"x", key=None):
    """A layer with one feature (its bytes are never read) and one property name."""
    n, key = name.encode(), (key or KEY.get(name, "OWNER_NAME")).encode()
    inner = b"\x0a" + f.put(len(n)) + n + b"\x12" + f.put(len(body)) + body
    inner += b"\x1a" + f.put(len(key)) + key + b"\x78\x02"
    return b"\x1a" + f.put(len(inner)) + inner


def write(path, tiles, meta, zooms=bytes((0, 3)), data=None):
    """tiles: list of (tile id, run, unpacked tile)."""
    body, rows, seen = b"", [], {}
    for tid, run, raw in tiles:
        blob = gzip.compress(raw, 6, mtime=0)
        if blob not in seen:
            seen[blob] = len(body)
            body += blob
        rows.append([tid, run, seen[blob], len(blob)])
    body += data or b""
    root, m = f.pack(rows), gzip.compress(json.dumps(meta).encode(), mtime=0)
    a, b = f.HEAD, f.HEAD + len(root)
    c = b + len(m)
    head = b"PMTiles\x03" + struct.pack("<11Q", a, len(root), b, len(m), c, 0, c, len(body),
                                       sum(t[1] for t in tiles), len(rows), len(seen))
    head += bytes((0, 2, 2, 1)) + zooms + bytes(range(25))
    with open(path, "wb") as out:
        out.write(head + root + m + body)


def read(path):
    h = f.header(path)
    return [(t, r, gzip.decompress(f.pread(path, h["data"] + o, n))) for t, r, o, n in f.entries(path, h)], \
        f.metadata(path, h)


mode, d = sys.argv[1:]
if mode == "source":
    owner = layer("mining-claims", NAME)
    tiles = [(i, 1, b"".join(layer(k, bytes([i, j])) for j, k in enumerate(KEEP) if (i + j) % 3) + owner)
             for i in range(12)]
    tiles += [(12, 5, layer("parks", b"same") + owner), (17, 1, owner), (20, 1, layer("parks", b"same"))]
    write(f"{d}/source.pmtiles", tiles, {
        "name": "/somewhere/on/a/disk", "description": "/somewhere/on/a/disk", "format": "pbf",
        "tilestats": {"layers": [{"attributes": [{"values": [NAME.decode()]}]}]},
        "generator_options": "tippecanoe /somewhere/on/a/disk",
        "vector_layers": [{"id": k, "fields": {}} for k in KEEP + ["mining-claims"]],
    })
else:
    clean = f"{d}/clean.pmtiles"
    tiles, meta = read(clean)
    raw = open(clean, "rb").read()
    write(f"{d}/metadata.pmtiles", tiles, {**meta, "tilestats": {"values": [NAME.decode()]}})
    write(f"{d}/path.pmtiles", tiles, {**meta, "description": "/somewhere/on/a/disk"})
    write(f"{d}/leftover.pmtiles", tiles, meta, data=gzip.compress(layer("mining-claims", NAME)))
    write(f"{d}/extra-layer.pmtiles", [*tiles[:-1], (*tiles[-1][:2], tiles[-1][2] + layer("mining-claims", NAME))], meta)
    holder = layer("tenure-cutblocks", NAME, "CLIENT_NAME")
    write(f"{d}/extra-property.pmtiles", [*tiles[:-1], (*tiles[-1][:2], tiles[-1][2] + holder)], meta)
    fields = [{"id": x["id"], "fields": {"CLIENT_NAME": "String"}} for x in meta["vector_layers"]]
    write(f"{d}/metadata-fields.pmtiles", tiles, {**meta, "vector_layers": fields})
    write(f"{d}/zooms.pmtiles", tiles, meta, zooms=bytes((0, 9)))
    write(f"{d}/missing-tile.pmtiles", tiles[1:], meta)
    open(f"{d}/counts.pmtiles", "wb").write(raw[:72] + bytes(24) + raw[96:])
    open(f"{d}/tail.pmtiles", "wb").write(raw + NAME)
