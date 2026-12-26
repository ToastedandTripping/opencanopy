/**
 * The public tile archive carries only what the public map draws. These tests
 * hold the registry, the tile pipeline and the audit suite to one list of
 * source layers, so a rebuild cannot put a withheld layer back.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LAYER_REGISTRY, LAYER_REGISTRY_AVAILABLE } from "@/lib/layers/registry";
import ARCHIVE_SOURCE_LAYERS from "@/lib/layers/archive-layers.json";
import { LAYER_CONFIG } from "../../../scripts/lib/extractors";
import { EXPECTED_SOURCE_LAYERS } from "../../../scripts/lib/bc-sample-grid";

const root = resolve(__dirname, "../../..");
const archive = new Set<string>(ARCHIVE_SOURCE_LAYERS);

const WITHHELD_IDS = [
  "community-watersheds",
  "conservancies",
  "forestry-roads",
  "mining-claims",
  "ogma",
  "tap-priority",
  "ungulate-winter-range",
  "wildlife-habitat-areas",
];

describe("the public tile archive", () => {
  it("lists exactly the four layers the public map draws", () => {
    expect([...archive].sort()).toEqual([
      "fire-history",
      "forest-age",
      "parks",
      "tenure-cutblocks",
    ]);
    const drawn = new Set(
      LAYER_REGISTRY_AVAILABLE.flatMap((l) => (l.tileSource ? [l.tileSource.sourceLayer] : [])),
    );
    expect([...drawn].sort()).toEqual([...archive].sort());
  });

  it("marks exactly the layers it cannot serve as withheld, each with a one-line reason", () => {
    const withheld = LAYER_REGISTRY.filter((l) => l.withheld);
    expect(withheld.map((l) => l.id).sort()).toEqual(WITHHELD_IDS);
    for (const layer of withheld) {
      expect(layer.withheld, layer.id).not.toContain("\n");
    }
  });

  it("holds no withheld layer's source layer, and no withheld layer is public", () => {
    const publicIds = new Set(LAYER_REGISTRY_AVAILABLE.map((l) => l.id));
    const withheld = LAYER_REGISTRY.filter((l) => l.withheld);
    expect(withheld.length).toBeGreaterThan(0);
    for (const layer of withheld) {
      expect(publicIds.has(layer.id), layer.id).toBe(false);
      expect(archive.has(layer.tileSource!.sourceLayer), layer.id).toBe(false);
    }
  });

  it("marks withheld every registry layer that points outside the archive", () => {
    const unmarked = LAYER_REGISTRY.filter(
      (l) => l.tileSource && !archive.has(l.tileSource.sourceLayer) && !l.withheld,
    ).map((l) => l.id);
    expect(unmarked).toEqual([]);
  });
});

describe("the tile pipeline", () => {
  it("builds the archive's layers and no others", () => {
    // forest-age comes from the VRI classifier, not from LAYER_CONFIG.
    expect(["forest-age", ...LAYER_CONFIG.map((c) => c.name)].sort()).toEqual(
      [...archive].sort(),
    );
    expect([...EXPECTED_SOURCE_LAYERS].sort()).toEqual([...archive].sort());
  });

  it("passes no holder or owner name through any extractor", () => {
    const holder = "holder-name-sentinel";
    const props = { CLIENT_NAME: holder, OWNER_NAME: holder, CLIENT_NUMBER: "00001271" };
    for (const layer of LAYER_CONFIG) {
      const out = layer.extract(props) ?? {};
      expect(Object.keys(out), layer.name).not.toContain("CLIENT_NAME");
      expect(Object.keys(out), layer.name).not.toContain("OWNER_NAME");
      expect(Object.values(out), layer.name).not.toContain(holder);
    }
  });

  it.each([
    "scripts/pipeline/download.sh",
    "scripts/pipeline/build-tiles.ts",
    "scripts/pipeline/build-tiles-chunked.sh",
    "scripts/pipeline/rebuild.sh",
    "scripts/lib/extractors.ts",
  ])("%s names no withheld layer", (file) => {
    const source = readFileSync(resolve(root, file), "utf8");
    const named = LAYER_REGISTRY.filter((l) => l.withheld)
      .map((l) => l.tileSource!.sourceLayer)
      .filter((name) => new RegExp(`(?<![\\w-])["']?${name}["']?(?![\\w-])`, "i").test(source));
    expect(named).toEqual([]);
  });
});
