/**
 * Cuts the MVT test fixture from a PMTiles archive, keeping only the layers the
 * public archive carries (src/lib/layers/archive-layers.json). Each kept layer
 * is copied byte for byte. Prints layer names, feature counts and field names,
 * never field values.
 *
 *   npx tsx scripts/fixtures/mvt-tile/make-tile.ts <archive URL or file> <z> <x> <y>
 *
 * Writes src/test/fixtures/public-tile-z{z}-{x}-{y}.mvt. A new tile needs the
 * counts in src/test/lib/mvt-reader.test.ts updated to match.
 */
import { writeFileSync } from "fs";
import { resolve } from "path";
import { PMTiles } from "pmtiles";
import { PbfReader } from "pbf";
import ARCHIVE_SOURCE_LAYERS from "../../../src/lib/layers/archive-layers.json";
import { NodeFileSource } from "../../lib/node-file-source";
import { getLayerPropertyKeys, parseTile } from "../../lib/mvt-reader";

/** A tile is a run of length-delimited layers; each layer's field 1 is its name. */
function keepLayers(tile: Uint8Array, keep: ReadonlySet<string>): Uint8Array {
  const reader = new PbfReader(tile);
  const kept: Uint8Array[] = [];
  while (reader.pos < tile.length) {
    const start = reader.pos;
    if (reader.readVarint() !== 0x1a) throw new Error("not a vector tile");
    const layer = new PbfReader(reader.readBytes());
    const { name } = layer.readFields(
      (tag, out: { name: string }, pbf) => {
        if (tag === 1) out.name = pbf.readString();
      },
      { name: "" },
    );
    if (keep.has(name)) kept.push(tile.subarray(start, reader.pos));
  }
  return Buffer.concat(kept);
}

async function main(): Promise<void> {
  const [archive, z, x, y] = process.argv.slice(2);
  if (!archive || !y) {
    throw new Error("usage: make-tile.ts <archive URL or file> <z> <x> <y>");
  }

  const pmtiles = new PMTiles(
    /^https?:/.test(archive) ? archive : new NodeFileSource(resolve(archive)),
  );
  const found = await pmtiles.getZxy(Number(z), Number(x), Number(y));
  if (!found) throw new Error(`no tile at ${z}/${x}/${y}`);

  const tile = keepLayers(new Uint8Array(found.data), new Set(ARCHIVE_SOURCE_LAYERS));
  const out = resolve(__dirname, `../../../src/test/fixtures/public-tile-z${z}-${x}-${y}.mvt`);
  writeFileSync(out, tile);

  const parsed = parseTile(new Uint8Array(tile).buffer as ArrayBuffer);
  for (const [name, layer] of Object.entries(parsed.layers)) {
    const count = (layer as { length: number }).length;
    const fields = [...getLayerPropertyKeys(parsed, name, count)].sort();
    console.log(`${name}: ${count} features, fields ${fields.join(", ")}`);
  }
  console.log(`${tile.length} bytes -> ${out}`);
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
