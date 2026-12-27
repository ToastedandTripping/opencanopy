/**
 * The story's cutblock frames show dated blocks only. Undated blocks are painted
 * into the source frames in one exact colour; the served frames have that colour
 * made transparent and every other pixel unchanged.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { PNG } from "pngjs";
import { YEAR_OVERLAY_RANGE, YEAR_OVERLAY_URL_PATTERN } from "@/lib/story/setup-layers";

const publicDir = resolve(__dirname, "../../../public");
const UNDATED = Buffer.from([127, 29, 29, 120]).readUInt32BE(0);

const read = (url: string) => PNG.sync.read(readFileSync(resolve(publicDir, `.${url}`))).data;

describe("served cutblock year frames", () => {
  it("hold no undated block, keep every other pixel, and start empty", () => {
    let removed = 0;
    for (let year = YEAR_OVERLAY_RANGE.start; year <= YEAR_OVERLAY_RANGE.end; year++) {
      const served = read(YEAR_OVERLAY_URL_PATTERN.replace("{year}", String(year)));
      const source = read(`/raster/cutblocks-by-year/${year}.png`);
      expect(served.length).toBe(source.length);

      let undated = 0;
      let changed = 0;
      let painted = 0;
      for (let i = 0; i < served.length; i += 4) {
        const now = served.readUInt32BE(i);
        const before = source.readUInt32BE(i);
        if (now === UNDATED) undated++;
        if (now !== (before === UNDATED ? 0 : before)) changed++;
        if (served[i + 3] > 0) painted++;
        if (before === UNDATED) removed++;
      }
      expect(undated, `${year}: undated pixels`).toBe(0);
      expect(changed, `${year}: pixels that differ from the source frame`).toBe(0);
      if (year === YEAR_OVERLAY_RANGE.start) expect(painted, "the 1950 frame").toBe(0);
    }
    expect(removed, "the source frames carry the undated colour").toBeGreaterThan(0);
  }, 60_000);
});
