/**
 * The data proxy's real handler, with the Province's server replaced by a stub.
 *
 * The proxy answers anyone, so what matters is what leaves it: only the properties a layer
 * lists, on box and point requests alike, and nothing at all for a layer it does not serve.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "~netlify/edge-functions/wfs-proxy";

const source = readFileSync(
  resolve(__dirname, "../../../netlify/edge-functions/wfs-proxy.ts"),
  "utf8"
);
const block = source.slice(
  source.indexOf("const LAYER_CONFIG:"),
  source.indexOf("\n};", source.indexOf("const LAYER_CONFIG:"))
);
const LAYERS = [...block.matchAll(/^ {2}"?([a-z][\w-]*)"?: \{$/gm)].map((m) => m[1]);

/** Field names under which tenure and claim records carry people and companies. */
const NAMES = {
  CLIENT_NAME: "SENTINEL PERSON",
  CLIENT_NUMBER: "00001271",
  CLIENT_NAME1: "SENTINEL PERSON",
  OWNER_NAME: "SENTINEL PERSON",
  FSP_HOLDER_NAME: "SENTINEL PERSON",
  LICENSEE_NAME: "SENTINEL PERSON",
  HOLDER_NAME: "SENTINEL PERSON",
  COMPANY_NAME: "SENTINEL PERSON",
};
const SQUARE = [[[-125, 49.7], [-124.9, 49.7], [-124.9, 49.8], [-125, 49.8], [-125, 49.7]]];

let upstream: ReturnType<typeof vi.fn>;
let caller = 0;

beforeEach(() => {
  upstream = vi.fn(async () =>
    new Response(
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: { type: "Polygon", coordinates: SQUARE },
            properties: {
              ...NAMES,
              PROJ_AGE_1: 260,
              PLANNED_GROSS_BLOCK_AREA: 12,
              PROTECTED_LANDS_NAME: "A PARK",
              WATERSHED_GROUP_NAME: "A GROUP",
              WATERSHED_GROUP_CODE: "AGRP",
              AREA_HA: 1200,
              FEATURE_AREA_SQM: 12000000,
              STREAM_ORDER: 4,
              FIRE_YEAR: "2021",
            },
          },
        ],
      })
    )
  );
  vi.stubGlobal("fetch", upstream);
});
afterEach(() => vi.unstubAllGlobals());

const ask = (query: string) =>
  handler(
    new Request(`https://opencanopy.ca/api/wfs?${query}`, {
      // A new caller each time, so the rate limit never answers instead.
      headers: { "x-nf-client-connection-ip": `test-${caller++}` },
    })
  );
const BOX = "bbox=-125,49.7,-124.9,49.8&zoom=12";

describe("what leaves the data proxy", () => {
  it("knows which layers it is testing", () => {
    expect(LAYERS).toContain("cutblocks");
    expect(LAYERS).toContain("watershed-boundaries");
    expect(LAYERS.length).toBeGreaterThanOrEqual(12);
  });

  it.each(LAYERS)("%s: a box request returns no person's or company's name", async (layer) => {
    const res = await ask(`layer=${layer}&${BOX}`);
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(JSON.parse(body).features).toHaveLength(1);
    expect(body).not.toContain("SENTINEL");
    for (const key of Object.keys(NAMES)) expect(body).not.toContain(key);
  });

  it("lists no property that names a person or company, under any name", () => {
    const start = source.indexOf("const PROPERTY_WHITELIST:");
    const lists = source.slice(start, source.indexOf("\n};", start));
    const listed = [...lists.matchAll(/"([A-Za-z0-9_]+)"/g)].map((m) => m[1]);
    expect(listed.length).toBeGreaterThan(30);
    expect(
      listed.filter((p) => /CLIENT|OWNER|HOLDER|LICEN[CS]E|PERMIT|APPLICANT|CONTACT|PERSON/i.test(p))
    ).toEqual([]);
  });

  it("every served layer has a list, so none depends on the empty default", () => {
    const start = source.indexOf("const PROPERTY_WHITELIST:");
    const lists = source.slice(start, source.indexOf("\n};", start));
    const withList = [...lists.matchAll(/^ {2}"?([a-z][\w-]*)"?: \[/gm)].map((m) => m[1]);
    expect([...withList].sort()).toEqual([...LAYERS].sort());
  });

  it("does not write a caller's address to the log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const same = () =>
      handler(
        new Request(`https://opencanopy.ca/api/wfs?layer=parks&${BOX}`, {
          method: "HEAD",
          headers: { "x-nf-client-connection-ip": "203.0.113.7" },
        })
      );
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await same()).status;
    expect(last).toBe(429);
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain("203.0.113.7");
    warn.mockRestore();
  });

  it("still returns what the map and the calculator read", async () => {
    const read = async (layer: string) =>
      JSON.parse(await (await ask(`layer=${layer}&${BOX}`)).text()).features[0].properties;
    expect(await read("forest-age")).toMatchObject({ class: "old-growth", PROJ_AGE_1: 260 });
    expect(await read("cutblocks")).toEqual({ company_id: "canfor", PLANNED_GROSS_BLOCK_AREA: 12 });
    expect(await read("fish-streams")).toEqual({ STREAM_ORDER: 4 });
  });

  it("answers a point only for watersheds, without the extra properties", async () => {
    const res = await ask("layer=watershed-boundaries&point=-124.95,49.75");
    const body = JSON.parse(await res.text());
    expect(res.status).toBe(200);
    expect(body.features[0].geometry.coordinates).toEqual(SQUARE);
    expect(body.features[0].properties).toEqual({
      WATERSHED_GROUP_NAME: "A GROUP",
      WATERSHED_GROUP_CODE: "AGRP",
      AREA_HA: 1200,
      FEATURE_AREA_SQM: 12000000,
    });
  });

  it.each(LAYERS.filter((l) => l !== "watershed-boundaries"))(
    "%s: refuses a point without asking the Province",
    async (layer) => {
      expect((await ask(`layer=${layer}&point=-124.95,49.75`)).status).toBe(400);
      expect(upstream).not.toHaveBeenCalled();
    }
  );

  it.each([
    "planned-cutblocks",
    "forestry-roads",
    "tap-priority",
    "operating-territories",
    "mining-claims",
    "tenure-cutblocks",
    "constructor",
    "toString",
    "__proto__",
  ])("%s is not served", async (layer) => {
    expect((await ask(`layer=${layer}&${BOX}`)).status).toBe(400);
    expect((await ask(`layer=${layer}&point=-124.95,49.75`)).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
});
