/**
 * The map is
 * created inside react-maplibre, after CanopyMap has rendered and without
 * rendering it again. The parent's ref must still receive the handle, or the
 * page's search, hot spots and share link act on null.
 *
 * Harness: react-maplibre's real `<Map>`, given a fake `mapLib` that resolves
 * only after CanopyMap has mounted. Controls, DataLayer, MapReadout and
 * MapPopup are stubbed.
 */

import React, { createRef } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, act } from "@testing-library/react";
import type { MapRef } from "react-map-gl/maplibre";
import { createFakeMapLib } from "../mocks/maplib";

const harness = vi.hoisted(() => ({ mapLib: null as unknown }));

vi.mock("react-map-gl/maplibre", async (importOriginal) => {
  const real = await importOriginal<typeof import("react-map-gl/maplibre")>();
  const { createElement, forwardRef: fwd } = await import("react");
  const RealMap = real.default as unknown as React.ComponentType<Record<string, unknown>>;
  return {
    ...real,
    default: fwd(function MapWithFakeLib(props: Record<string, unknown>, ref) {
      return createElement(RealMap, { ...props, ref, mapLib: harness.mapLib });
    }),
    NavigationControl: () => null,
    ScaleControl: () => null,
    GeolocateControl: () => null,
  };
});
vi.mock("maplibre-gl", () => ({ default: {}, setWorkerUrl: vi.fn(), addProtocol: vi.fn() }));
vi.mock("@/components/map/DataLayer", () => ({ DataLayer: () => null }));
vi.mock("@/components/map/MapReadout", () => ({ MapReadout: () => null }));
vi.mock("@/components/map/MapPopup", () => ({ MapPopup: () => null }));

import { CanopyMap } from "@/components/map/CanopyMap";

afterEach(() => {
  cleanup();
});

/** A mapLib that arrives when the test says, as the real `import("maplibre-gl")` does. */
function lateMapLib() {
  const fake = createFakeMapLib();
  let arrive!: () => void;
  harness.mapLib = new Promise((resolve) => {
    arrive = () => resolve(fake.mapLib);
  });
  return { fake, arrive: () => act(async () => arrive()) };
}

describe("CanopyMap hands the map to its parent when the map appears", () => {
  it("an object ref holds the handle with no further render", async () => {
    const { fake, arrive } = lateMapLib();
    const ref = createRef<MapRef>();
    render(<CanopyMap ref={ref} enabledLayers={[]} />);
    expect(ref.current).toBeNull();

    await arrive();

    expect(fake.maps).toHaveLength(1);
    expect(ref.current?.getMap()).toBe(fake.maps[0]);
  });

  it("a callback ref is called with the handle with no further render", async () => {
    const { fake, arrive } = lateMapLib();
    const seen: Array<MapRef | null> = [];
    const attach = (handle: MapRef | null) => {
      seen.push(handle);
    };
    render(<CanopyMap ref={attach} enabledLayers={[]} />);

    await arrive();

    expect(seen.at(-1)?.getMap()).toBe(fake.maps[0]);
  });
});
