/**
 * Deep-link hydration: a link opens at its place, with its layers.
 *
 * Arrival: a shared link's camera is given to the map's constructor, so it is
 * right in the first frame and nothing flies later. It replaces P1's
 * poll-then-flyTo, which missed on a cold load and then snapped the camera
 * after the visitor had moved it. These render the real /map page with
 * react-maplibre's real `<Map>` over a fake map library, so the page's own
 * wiring (the hash initializer, the ref callback) is under test.
 *
 * P8: `#preset=threats` with no `layers=` hydrated nothing on initial load
 * (parseLayersFromHash only read `layers=`) and nothing on popstate (the
 * restore was gated on `parsed.layers`). A bare preset link must resolve to
 * the preset's layers on both paths.
 */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { render, renderHook, act, cleanup, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Home from "@/app/map/page";
import { useLayerState } from "@/hooks/useLayerState";
import { useMapState } from "@/hooks/useMapState";
import { LAYER_PRESETS } from "@/lib/layers";
import { HOT_SPOTS } from "@/data/hotspots";
import { createFakeMapLib } from "../mocks/maplib";

const harness = vi.hoisted(() => ({
  mapLib: null as unknown,
  /** The locate control's `onGeolocate`, as the page wired it. */
  onGeolocate: undefined as ((e: unknown) => void) | undefined,
}));

vi.mock("react-map-gl/maplibre", async (importOriginal) => {
  const real = await importOriginal<typeof import("react-map-gl/maplibre")>();
  const react = await import("react");
  const RealMap = real.default as unknown as import("react").ComponentType<Record<string, unknown>>;
  return {
    ...real,
    default: react.forwardRef(function MapWithFakeLib(props: Record<string, unknown>, ref) {
      return react.createElement(RealMap, { ...props, ref, mapLib: harness.mapLib });
    }),
    NavigationControl: () => null,
    ScaleControl: () => null,
    GeolocateControl: (props: { onGeolocate?: (e: unknown) => void }) => {
      harness.onGeolocate = props.onGeolocate;
      return null;
    },
  };
});
vi.mock("maplibre-gl", () => ({ default: {}, setWorkerUrl: vi.fn(), addProtocol: vi.fn() }));
vi.mock("@/components/map/DataLayer", () => ({ DataLayer: () => null }));

/** MapRef stub for the hook-only popstate cases. */
function makeMapRef() {
  const fakeMap = {
    getCenter: () => ({ lat: 50, lng: -124 }),
    getZoom: () => 10,
    getPitch: () => 0,
    getBearing: () => 0,
    on: () => {},
    off: () => {},
    jumpTo: () => {},
  };
  return { current: { getMap: () => fakeMap, flyTo: vi.fn() } } as never;
}

/** Render /map at `hash` and let the map appear, with no other input. */
async function openMapPage(hash: string) {
  window.history.replaceState(null, "", `/map${hash}`);
  const fake = createFakeMapLib();
  harness.mapLib = fake.mapLib;
  const view = render(createElement(Home));
  await act(async () => {});
  expect(fake.maps, "the map never appeared").toHaveLength(1);
  return { fake, view, map: fake.maps[0] };
}

const DEFAULT_CAMERA = { center: [-125.5, 54], zoom: 5, pitch: 0, bearing: 0 };

/** A jump was made to the camera's own centre, before the flight. */
function expectReleasedBeforeFlight(map: Awaited<ReturnType<typeof openMapPage>>["map"]) {
  expect(map.jumpTo).toHaveBeenCalledWith({ center: { lng: -125.5, lat: 54 } });
  expect(map.jumpTo.mock.invocationCallOrder[0]).toBeLessThan(map.flyTo.mock.invocationCallOrder[0]);
}

beforeEach(() => {
  harness.onGeolocate = undefined;
  vi.useFakeTimers();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("map arrival: a shared link opens at its camera in the first frame", () => {
  const LINK = "#lat=53.9&lng=-122.75&z=11&pitch=30&bearing=45&layers=parks";

  it("gives the hash camera to the map's constructor", async () => {
    const { fake } = await openMapPage(LINK);
    expect(fake.options[0]).toMatchObject({
      center: [-122.75, 53.9],
      zoom: 11,
      pitch: 30,
      bearing: 45,
    });
  });

  it("starts the zoom readout from the map, not from the default view", async () => {
    const { view } = await openMapPage(LINK);
    expect(view.queryByText("z11.0")).not.toBeNull();
    expect(view.queryByText("z5.0")).toBeNull();
  });

  it("never flies or jumps the camera on load, including after 130 s", async () => {
    const { map } = await openMapPage(LINK);
    await act(async () => {
      vi.advanceTimersByTime(130_000);
    });
    expect(map.flyTo).not.toHaveBeenCalled();
    expect(map.jumpTo).not.toHaveBeenCalled();
  });

  it("the address follows the map on a page where nothing else rendered", async () => {
    const { map } = await openMapPage("");
    Object.assign(map.camera, { lat: 50.5, lng: -120.25, zoom: 9 });
    await act(async () => {
      map._emit("moveend", {});
      vi.advanceTimersByTime(250);
    });
    expect(window.location.hash).toBe("#lat=50.5000&lng=-120.2500&z=9.0");
  });

  it("a search result moves the map on a cold visit", async () => {
    const { map, view } = await openMapPage("");
    const input = view.getByRole("combobox");
    await act(async () => {
      fireEvent.change(input, { target: { value: "53.9,-122.75" } });
      vi.advanceTimersByTime(400);
    });
    await act(async () => {
      fireEvent.click(view.getByRole("option"));
    });
    expect(map.flyTo).toHaveBeenCalledTimes(1);
    expect(map.flyTo.mock.calls[0][0]).toMatchObject({ center: [-122.75, 53.9], zoom: 12 });
  });
});

describe("map arrival: the locate button and the page's own flights", () => {
  it("a search releases the locate button before it flies", async () => {
    const { map, view } = await openMapPage("");
    await act(async () => {
      fireEvent.change(view.getByRole("combobox"), { target: { value: "53.9,-122.75" } });
      vi.advanceTimersByTime(400);
    });
    await act(async () => {
      fireEvent.click(view.getByRole("option"));
    });
    expectReleasedBeforeFlight(map);
  });

  it("a Discover pick releases the locate button before it flies", async () => {
    const { map, view } = await openMapPage("");
    await act(async () => {
      fireEvent.click(view.getByRole("button", { name: "Discover hot spots" }));
    });
    await act(async () => {
      fireEvent.click(view.getAllByRole("button", { name: "Explore" })[0]);
    });
    expectReleasedBeforeFlight(map);
  });

  it("the control's fix reaches the writers: two decimals at that place", async () => {
    const { map } = await openMapPage("");
    act(() => harness.onGeolocate!({ coords: { latitude: 49.123456, longitude: -123.987654 } }));
    Object.assign(map.camera, { lat: 49.123456, lng: -123.987654, zoom: 15 });
    await act(async () => {
      map._emit("moveend", {});
      vi.advanceTimersByTime(250);
    });
    expect(window.location.hash).toBe("#lat=49.12&lng=-123.99&z=15.0");
  });
});

describe("map arrival: a Discover pick leaves an entry that shows where the visitor was", () => {
  // With reduced motion MapLibre's flyTo is an immediate jump, so a camera read
  // after it is already the hot spot's.
  it("rewrites the entry left with the departure camera even when the flight is instant", async () => {
    const { map, view } = await openMapPage("#lat=54.0000&lng=-125.5000&z=5.0&layers=parks");
    map.flyTo.mockImplementation(({ center, zoom }: { center: [number, number]; zoom: number }) => {
      Object.assign(map.camera, { lng: center[0], lat: center[1], zoom });
      map._emit("moveend", {});
    });
    const rewrites = vi.spyOn(window.history, "replaceState");
    const pushes = vi.spyOn(window.history, "pushState");

    await act(async () => {
      fireEvent.click(view.getByRole("button", { name: "Discover hot spots" }));
    });
    await act(async () => {
      fireEvent.click(view.getAllByRole("button", { name: "Explore" })[0]);
    });
    await act(async () => {
      vi.advanceTimersByTime(250);
    });

    expect(map.flyTo).toHaveBeenCalledTimes(1);
    expect(pushes).toHaveBeenCalledTimes(1);
    expect(rewrites.mock.calls[0][2]).toBe("#lat=54.0000&lng=-125.5000&z=5.0&layers=parks");
    // The pushed entry then follows the map to the hot spot.
    expect(window.location.hash).toContain(`lat=${HOT_SPOTS[0].center[1].toFixed(4)}&`);
  });
});

describe("map arrival: what a hash that is not a whole camera opens", () => {
  it("a latitude out of range opens the default camera and does not throw", async () => {
    const { fake } = await openMapPage("#lat=95&lng=-123&z=10");
    expect(fake.options[0]).toMatchObject(DEFAULT_CAMERA);
  });

  it("zoom and layers with no position open the province as before, not zoom 10", async () => {
    const { fake } = await openMapPage("#z=10&layers=parks");
    expect(fake.options[0]).toMatchObject(DEFAULT_CAMERA);
  });

  it("the prerendered HTML is the first client render, with or without a hash", () => {
    const html = (hash: string) => {
      window.history.replaceState(null, "", `/map${hash}`);
      return renderToString(createElement(Home));
    };
    vi.stubGlobal("window", undefined);
    const server = renderToString(createElement(Home));
    vi.unstubAllGlobals();

    expect(server.length).toBeGreaterThan(1000);
    expect(html("")).toBe(server);
    expect(html("#lat=53.9&lng=-122.75&z=11&layers=parks")).toBe(server);
  });
});

describe("P8 — a bare #preset= link hydrates the preset's layers", () => {
  const threats = LAYER_PRESETS.find((p) => p.id === "threats")!;

  it("on initial load", () => {
    window.history.replaceState(null, "", "/#lat=53.9&lng=-122.75&z=9&preset=threats");
    const { result } = renderHook(() => useLayerState());
    expect([...result.current.enabledLayers].sort()).toEqual([...threats.layers].sort());
    expect(result.current.activePreset).toBe("threats");
  });

  it("explicit layers= still wins over preset= on initial load", () => {
    window.history.replaceState(null, "", "/#layers=parks&preset=threats");
    const { result } = renderHook(() => useLayerState());
    expect(result.current.enabledLayers).toEqual(["parks"]);
  });

  it("unknown preset id falls through to stored layers", () => {
    localStorage.setItem("opencanopy-layers-v2", JSON.stringify(["parks"]));
    window.history.replaceState(null, "", "/#preset=nope");
    const { result } = renderHook(() => useLayerState());
    expect(result.current.enabledLayers).toEqual(["parks"]);
  });

  it("layers= with only invalid ids plus preset= resolves to the preset on initial load", () => {
    window.history.replaceState(null, "", "/#layers=bogus,nope&preset=threats");
    const { result } = renderHook(() => useLayerState());
    expect([...result.current.enabledLayers].sort()).toEqual([...threats.layers].sort());
  });

  it("layers= with only invalid ids plus preset= reaches the restore handler as ([], preset) on popstate", () => {
    const mapRef = makeMapRef();
    const onLayerRestore = vi.fn();
    renderHook(() => useMapState({ mapRef, map: null, enabledLayers: [], activePreset: null, onLayerRestore }));
    window.history.replaceState(null, "", "/#lat=53.9&lng=-122.75&z=9&layers=bogus&preset=threats");
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    // Same URL must resolve the same way on Back/Forward as on a fresh load (Razor W2).
    expect(onLayerRestore).toHaveBeenCalledWith([], "threats");
  });

  it("on popstate (back/forward) with no layers= in the hash", () => {
    const mapRef = makeMapRef();
    const onLayerRestore = vi.fn();
    renderHook(() => useMapState({ mapRef, map: null, enabledLayers: [], activePreset: null, onLayerRestore }));

    window.history.replaceState(null, "", "/#lat=53.9&lng=-122.75&z=9&preset=threats");
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });

    expect(onLayerRestore).toHaveBeenCalledTimes(1);
    expect(onLayerRestore).toHaveBeenCalledWith([], "threats");
  });
});
