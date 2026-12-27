import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (readdirSync("src", { recursive: true }) as string[])
  .filter((f) => /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f))
  .map((f) => join("src", f));

describe("the map worker address", () => {
  const mounts = files.filter((f) =>
    /import Map\b[^;]*from "react-map-gl\/maplibre"/.test(readFileSync(f, "utf8")),
  );

  it("finds the components that mount a map", () => {
    expect(mounts.length).toBeGreaterThanOrEqual(2);
  });

  it.each(mounts)("%s sets it", (f) => {
    expect(readFileSync(f, "utf8")).toContain('import "@/lib/map/maplibre-worker"');
  });
});
