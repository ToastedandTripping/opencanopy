/**
 * A stand-in for the `maplibre-gl` module that react-maplibre's REAL `<Map>`
 * can construct: pass it as `mapLib`. Tests read what the constructor was
 * given (`options`), move the camera, and emit map events.
 *
 * Like MapLibre's LngLat, the constructor throws on a latitude outside
 * -90..90, so a bad camera cannot pass quietly here.
 *
 * Not covered: style parsing, tiles, WebGL, camera clamping and animation.
 */

import { vi } from "vitest";
import { createMockMap, type MockMap } from "./maplibre";

export interface FakeCamera {
  lng: number;
  lat: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

export type FakeMap = MockMap & {
  camera: FakeCamera;
  flyTo: ReturnType<typeof vi.fn>;
  jumpTo: ReturnType<typeof vi.fn>;
};

interface ConstructorOptions {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
}

export function createFakeMap(options: ConstructorOptions): FakeMap {
  const [lng, lat] = options.center;
  if (!(lat >= -90 && lat <= 90)) {
    throw new Error("Invalid LngLat latitude value: must be between -90 and 90");
  }
  const camera: FakeCamera = {
    lng,
    lat,
    zoom: options.zoom,
    pitch: options.pitch,
    bearing: options.bearing,
  };
  const canvas = document.createElement("canvas");
  const container = document.createElement("div");

  return Object.assign(createMockMap(), {
    camera,
    getCenter: () => ({ lng: camera.lng, lat: camera.lat }),
    getZoom: () => camera.zoom,
    getPitch: () => camera.pitch,
    getBearing: () => camera.bearing,
    // react-maplibre reads this on every re-render of <Map>.
    getPadding: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    getCanvas: () => canvas,
    getContainer: () => container,
    setPadding: vi.fn(),
    isMoving: () => false,
    resize: vi.fn(),
    remove: vi.fn(),
    flyTo: vi.fn(),
    jumpTo: vi.fn(),
    dragPan: { enable: vi.fn(), disable: vi.fn() },
  });
}

export function createFakeMapLib() {
  const options: ConstructorOptions[] = [];
  const maps: FakeMap[] = [];

  class FakeMapClass {
    constructor(opts: ConstructorOptions) {
      options.push(opts);
      const map = createFakeMap(opts);
      maps.push(map);
      return map as unknown as FakeMapClass;
    }
  }

  return { mapLib: { Map: FakeMapClass }, options, maps };
}
