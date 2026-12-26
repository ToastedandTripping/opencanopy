/**
 * The locate button, with MapLibre's real GeolocateControl driving MapLibre's
 * real Camera:
 *
 * - while its flight is in the air, and at the visitor after a drag cuts that
 *   flight short, every writer of a position is coarse;
 * - a flight the page starts does not release the control's follow mode, so the
 *   next fix would pull the camera back. `releaseLocate` does, and keeps the dot.
 *
 * The camera is imported from the package's source because a real Map needs
 * WebGL. The bundler leaves MapMovementEvent's `type` undefined when it compiles
 * that source, so that one class is supplied here. The import path is not a
 * literal so `tsc` does not type-check MapLibre's source.
 */
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { GeolocateControl } from "maplibre-gl";
import { useLayerState } from "@/hooks/useLayerState";
import { useMapState } from "@/hooks/useMapState";
import { releaseLocate } from "@/lib/map/release-locate";

vi.mock("../../../node_modules/maplibre-gl/src/ui/events.ts", () => ({
  MapMovementEvent: class {
    type: string;
    constructor(type: string, data: object = {}) {
      Object.assign(this, data);
      this.type = type;
    }
  },
}));

const SOURCE = "../../../node_modules/maplibre-gl/src";

const HERE = { lat: 49.123456, lng: -123.987654 };
const NELSON = { lat: 49.49, lng: -117.29 };

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

let Camera: Any;
let time: Any;
// Compiling the camera's source takes a while on a busy machine.
beforeAll(async () => {
  ({ Camera } = (await import(/* @vite-ignore */ `${SOURCE}/ui/camera.ts`)) as Any);
  time = (await import(/* @vite-ignore */ `${SOURCE}/util/time_control.ts`)) as Any;
}, 60_000);

async function rig() {

  // happy-dom lacks it; the control tests each movestart against it.
  vi.stubGlobal("ResizeObserverEntry", class {});

  const frames: Array<() => void> = [];
  const camera: Any = new Camera({
    requestRenderFrame: (cb: () => void) => frames.push(cb),
    cancelRenderFrame: () => {
      frames.length = 0;
    },
    bearingSnap: 7,
    zoomSnap: 0,
    minZoom: 4,
    maxZoom: 18,
  });
  camera.transform.resize(390, 844);
  time.setNow(1_000);
  camera.jumpTo({ center: [-125.5, 54], zoom: 5 });

  const container = document.createElement("div");
  const canvasContainer = document.createElement("div");
  container.appendChild(canvasContainer);
  const map: Any = {
    on: (type: string, fn: Any) => camera.on(type, fn),
    off: (type: string, fn: Any) => camera.off(type, fn),
    fire: (event: Any) => camera.fire(event),
    getCenter: () => camera.getCenter(),
    getZoom: () => camera.getZoom(),
    getPitch: () => camera.getPitch(),
    getBearing: () => camera.getBearing(),
    jumpTo: (...args: Any[]) => camera.jumpTo(...args),
    flyTo: (...args: Any[]) => camera.flyTo(...args),
    easeTo: (...args: Any[]) => camera.easeTo(...args),
    // The control's bounds are the shipped bundle's class; hand them over as numbers.
    fitBounds: (bounds: Any, ...rest: Any[]) => camera.fitBounds(bounds.toArray(), ...rest),
    isZooming: () => camera.isZooming(),
    getMaxBounds: () => null,
    getContainer: () => container,
    getCanvasContainer: () => canvasContainer,
    project: (at: Any) => camera.transform.locationToScreenPoint(at),
    unproject: (point: Any) => camera.transform.screenPointToLocation(point),
    _getUIString: (key: string) => key,
    _requestDomTask: (task: () => void) => task(),
    // The dot is a real Marker, which reads the camera and projection off the map.
    _camera: camera,
    getProjection: () => undefined,
    transform: camera.transform,
  };

  let success!: (position: Any) => void;
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: (ok: (position: Any) => void) => {
        success = ok;
        return 1;
      },
      clearWatch: () => {},
      getCurrentPosition: () => {},
    },
  });
  Object.defineProperty(navigator, "permissions", { configurable: true, value: undefined });

  const control: Any = new GeolocateControl({ trackUserLocation: true, showAccuracyCircle: false });
  container.appendChild(control.onAdd(map));
  await act(async () => {});

  const handle: Any = { getMap: () => map, flyTo: map.flyTo };
  const ref: Any = { current: handle };
  const hook = renderHook(() => {
    const layers = useLayerState();
    const state = useMapState({
      mapRef: ref,
      map: handle,
      enabledLayers: layers.enabledLayers,
      activePreset: layers.activePreset,
      onLayerRestore: layers.restoreLayers,
    });
    return { ...layers, ...state };
  });
  // As CanopyMap wires the control's `geolocate` event.
  control.on("geolocate", (e: Any) =>
    hook.result.current.recordFix({ lat: e.coords.latitude, lng: e.coords.longitude }),
  );

  const fix = (at: { lat: number; lng: number }) =>
    act(() => success({ coords: { latitude: at.lat, longitude: at.lng, accuracy: 10 }, timestamp: 0 }));

  /** Draw the flight in the air at `fraction` of its duration. */
  const fly = (fraction: number) =>
    act(() => {
      time.setNow(camera._easeStart + fraction * camera._easeOptions.duration);
      frames.shift()?.();
    });

  const tick = () =>
    act(() => {
      vi.advanceTimersByTime(250);
    });

  const offBy = (at: { lat: number; lng: number }) => {
    const c = camera.getCenter();
    return Math.max(Math.abs(c.lat - at.lat), Math.abs(c.lng - at.lng));
  };

  return {
    camera,
    map,
    control,
    canvasContainer,
    hook,
    fix,
    fly,
    tick,
    offBy,
    locate: async () => {
      await act(async () => {
        control.trigger();
      });
      fix(HERE);
    },
    following: () => control._geolocateButton.classList.contains("maplibregl-ctrl-geolocate-active"),
    background: () => control._geolocateButton.classList.contains("maplibregl-ctrl-geolocate-background"),
    restoreClock: () => time.restoreNow(),
  };
}

let current: Awaited<ReturnType<typeof rig>> | null = null;

async function start() {
  current = await rig();
  return current;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  localStorage.clear();
  window.history.replaceState(null, "", "/map");
});
afterEach(() => {
  current?.hook.unmount();
  current?.control.onRemove();
  current?.restoreClock();
  current = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

const COARSE = "lat=49.12&lng=-123.99&";

describe("positions written around a real locate flight", () => {
  it("a preset tap while the flight is still zooming in: two decimals everywhere", async () => {
    const r = await start();
    await r.locate();
    r.fly(0.6);
    // The premise: already on the visitor, still well short of the last zoom.
    expect(r.offBy(HERE)).toBeLessThan(0.02);
    expect(r.camera.getZoom()).toBeLessThan(14);

    const rewrites = vi.spyOn(window.history, "replaceState");
    act(() => r.hook.result.current.applyPreset("threats"));

    expect(rewrites.mock.calls[0][2], "entry left").toContain(COARSE);
    expect(window.location.hash, "address").toContain(COARSE);
    expect(r.hook.result.current.getShareUrl(), "copy link").toContain(COARSE);
    expect(r.hook.result.current.getBugReportBody(), "mail").toContain("Map: 49.12, -123.99 @ z");
  });

  it("a flight dragged off course, then a pan onto the visitor: two decimals", async () => {
    const r = await start();
    await r.locate();
    r.fly(0.2);
    expect(r.offBy(HERE)).toBeGreaterThan(0.02);

    // What MapLibre does when a drag begins: end the flight, then move.
    act(() => {
      r.camera.stop(true);
      r.camera.jumpTo({ center: r.camera.getCenter() });
    });
    r.tick();
    expect(r.background()).toBe(true);
    act(() => {
      r.camera.jumpTo({ center: [HERE.lng, HERE.lat], zoom: 15 });
    });
    r.tick();

    expect(window.location.hash).toContain(COARSE);
    expect(r.hook.result.current.getShareUrl()).toContain(COARSE);
    expect(r.hook.result.current.getBugReportBody()).toContain("Map: 49.12, -123.99 @ z");
  });
});

describe("a flight the page starts, after locate", () => {
  async function located() {
    const r = await start();
    await r.locate();
    r.fly(1);
    expect(r.offBy(HERE)).toBeLessThan(0.001);
    expect(r.following()).toBe(true);
    return r;
  }

  const flyToNelson = (r: Awaited<ReturnType<typeof rig>>) => {
    act(() => {
      r.map.flyTo({ center: [NELSON.lng, NELSON.lat], zoom: 12 });
    });
    r.fly(1);
  };

  it("flyTo alone leaves the control following: the next fix pulls the camera back", async () => {
    const r = await located();
    flyToNelson(r);
    r.fix({ lat: HERE.lat + 0.001, lng: HERE.lng });
    r.fly(1);

    expect(r.offBy(HERE)).toBeLessThan(0.01);
  });

  it("released first, the camera stays where the page sent it and the dot stays", async () => {
    const r = await located();
    act(() => releaseLocate(r.map));
    expect(r.background()).toBe(true);
    flyToNelson(r);
    r.fix({ lat: HERE.lat + 0.001, lng: HERE.lng });

    expect(r.offBy(NELSON)).toBeLessThan(0.001);
    expect(r.canvasContainer.querySelector(".maplibregl-user-location-dot")).not.toBeNull();
  });

  it("released while the locate flight is still in the air", async () => {
    const r = await start();
    await r.locate();
    r.fly(0.3);
    act(() => releaseLocate(r.map));
    expect(r.background()).toBe(true);
    flyToNelson(r);
    r.fix({ lat: HERE.lat + 0.001, lng: HERE.lng });

    expect(r.offBy(NELSON)).toBeLessThan(0.001);
  });

  it("Back releases it too", async () => {
    const r = await located();
    act(() => {
      window.history.replaceState(null, "", `/map#lat=${NELSON.lat}&lng=${NELSON.lng}&z=12.0`);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    r.fly(1);
    r.fix({ lat: HERE.lat + 0.001, lng: HERE.lng });

    expect(r.background()).toBe(true);
    expect(r.offBy(NELSON)).toBeLessThan(0.001);
  });
});
