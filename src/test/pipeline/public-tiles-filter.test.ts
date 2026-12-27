// @vitest-environment node
/**
 * The script that writes the public tile archive, run for real on a small archive with one
 * layer too many. The spoiled copies are the ways a wrong file could still look right.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PMTiles, tileIdToZxy, type Source } from "pmtiles";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");
const SENTINEL = "OWNER-NAME-SENTINEL";
let dir: string;
const at = (name: string) => path.join(dir, `${name}.pmtiles`);

const py = (script: string, ...args: string[]) => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts", script), ...args], { encoding: "utf8" });
  return { status: r.status, out: r.stdout + r.stderr };
};
const filter = (...args: string[]) => py("filter-public-tiles.py", ...args, "--procs", "1");

function open(file: string): PMTiles {
  const bytes = fs.readFileSync(file);
  const source: Source = {
    getKey: () => file,
    getBytes: async (o, n) => ({ data: new Uint8Array(bytes.subarray(o, o + n)).buffer }),
  };
  return new PMTiles(source);
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "public-tiles-"));
  expect(py("fixtures/public-tiles/make.py", "source", dir)).toMatchObject({ status: 0 });
  expect(filter(at("source"), at("clean"))).toMatchObject({ status: 0 });
  expect(py("fixtures/public-tiles/make.py", "spoil", dir)).toMatchObject({ status: 0 });
}, 60_000);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("the filtered archive", () => {
  it("passes both checks", () => {
    expect(filter("--check", at("clean"))).toMatchObject({ status: 0 });
    expect(filter("--verify", at("source"), at("clean"))).toMatchObject({ status: 0 });
  });

  it("reads through the map's own tile reader, with the owner's name in the source only", async () => {
    const [before, after] = [open(at("source")), open(at("clean"))];
    const seen = { before: 0, after: 0 };
    for (let id = 0; id < 22; id++) {
      const [z, x, y] = tileIdToZxy(id);
      const [a, b] = await Promise.all([before.getZxy(z, x, y), after.getZxy(z, x, y)]);
      const [ta, tb] = [a, b].map((t) => (t ? Buffer.from(t.data).toString("latin1") : ""));
      if (ta.includes(SENTINEL)) seen.before++;
      if (tb.includes(SENTINEL)) seen.after++;
      // Our layers come first in every fixture tile, so what is kept is a prefix.
      expect(ta.startsWith(tb), `tile ${id}`).toBe(true);
      expect(tb.includes("parks"), `tile ${id}`).toBe(ta.includes("parks"));
    }
    expect(seen).toEqual({ before: 18, after: 0 });
    const meta = JSON.stringify(await after.getMetadata());
    expect(meta).not.toContain(SENTINEL);
    expect(meta).not.toContain("/somewhere");
  });
});

describe("a file that must not be published", () => {
  it("--verify runs --check as well, and refuses to compare a file with itself", () => {
    expect(filter("--verify", at("source"), at("metadata")).status).toBe(1);
    expect(filter("--verify", at("clean"), at("clean")).status).toBe(1);
  });
  it("never writes over a file that is there", () => {
    expect(filter(at("source"), at("clean")).status).toBe(1);
  });
  it.each([
    "source", "metadata", "metadata-fields", "path", "leftover", "extra-layer", "extra-property", "counts", "tail",
  ])("--check refuses %s", (name) => {
    expect(filter("--check", at(name)).status).toBe(1);
  });
  it.each(["zooms", "missing-tile"])("--verify refuses %s, which --check cannot know about", (name) => {
    expect(filter("--check", at(name)).status).toBe(0);
    expect(filter("--verify", at("source"), at(name)).status).toBe(1);
  });
});
