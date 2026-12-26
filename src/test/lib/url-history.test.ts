/**
 * URL <-> layer-state history behavior.
 *
 * Regression test for the shared-link Back-button trap: useLayerState hydrates
 * layers from the URL in a post-mount effect (a second render). useMapState must
 * seed its URL-sync baseline from the SAME resolved value so that hydration
 * render does NOT push a spurious history entry. A genuine user toggle still
 * must push.
 */

import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useLayerState } from "@/hooks/useLayerState";
import { useMapState } from "@/hooks/useMapState";
import { LAYER_PRESETS } from "@/lib/layers";

/** Minimal MapRef stub sufficient for useMapState's URL-sync effects. */
function makeMapRef() {
  const camera = { lat: 50, lng: -124, zoom: 10 };
  const listeners: Record<string, Set<(event: object) => void>> = {};
  const emit = (type: string, data: object) => listeners[type]?.forEach((fn) => fn(data));
  // Like MapLibre's, a jump is a whole untagged move, fired synchronously.
  const jumpTo = vi.fn<(to: { center: { lat: number; lng: number } }) => void>(() => {
    emit("movestart", {});
    emit("moveend", {});
  });
  const fakeMap = {
    getCenter: () => ({ lat: camera.lat, lng: camera.lng }),
    getZoom: () => camera.zoom,
    getPitch: () => 0,
    getBearing: () => 0,
    on: (type: string, fn: (event: object) => void) => { (listeners[type] ||= new Set()).add(fn); },
    off: (type: string, fn: (event: object) => void) => { listeners[type]?.delete(fn); },
    jumpTo,
  };
  const flyTo = vi.fn();
  const handle = { getMap: () => fakeMap, flyTo };
  return {
    ref: { current: handle } as never,
    handle: handle as never,
    camera,
    flyTo,
    jumpTo,
    /** The camera set off or came to rest; `data` is what MapLibre tags the event with. */
    movestart: (data: object = {}) => emit("movestart", data),
    moveend: (data: object = {}) => emit("moveend", data),
  };
}

type FakeMap = ReturnType<typeof makeMapRef>;

function useComposed(map: FakeMap, handle: FakeMap["handle"] | null = map.handle) {
  const ls = useLayerState();
  const ms = useMapState({
    mapRef: map.ref,
    map: handle,
    enabledLayers: ls.enabledLayers,
    activePreset: ls.activePreset,
    onLayerRestore: ls.restoreLayers,
  });
  return { ...ls, ...ms };
}

/**
 * The browser's session history as the page drives it: entries the page pushes
 * and rewrites, and Back/Forward that put an entry's address back and fire
 * popstate. Call after the address the page loads at has been set.
 */
function trackHistory() {
  const replace = window.history.replaceState.bind(window.history);
  const entries = [window.location.href];
  let at = 0;
  const push = vi.spyOn(window.history, "pushState").mockImplementation((state, title, url) => {
    replace(state, title, url);
    entries.splice(at + 1);
    entries.push(window.location.href);
    at += 1;
  });
  const rewrite = vi.spyOn(window.history, "replaceState").mockImplementation((state, title, url) => {
    replace(state, title, url);
    entries[at] = window.location.href;
  });
  const go = (to: number) => {
    expect(entries[to], `no history entry ${to}`).toBeDefined();
    act(() => {
      at = to;
      replace(null, "", entries[at]);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  };
  /** An address typed into the bar: the current entry changes and popstate fires. */
  const type = (url: string) => {
    act(() => {
      replace(null, "", url);
      entries[at] = window.location.href;
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  };
  return { push, rewrite, entries, type, back: () => go(at - 1), forward: () => go(at + 1) };
}

const threats = LAYER_PRESETS.find((p) => p.id === "threats")!.layers;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  window.history.replaceState(null, "", "/"); // reset hash
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("shared #layers= link does not trap the Back button", () => {
  it("hydrating layers from the URL pushes NO history entry", () => {
    window.history.replaceState(null, "", "/#layers=cutblocks");
    const map = makeMapRef();
    const pushSpy = vi.spyOn(window.history, "pushState");

    const { result } = renderHook(() => useComposed(map));

    // Layers hydrated from the URL...
    expect(result.current.enabledLayers).toEqual(["cutblocks"]);
    // ...but that hydration must NOT have pushed a history entry.
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it("a genuine layer toggle after hydration DOES push once", () => {
    window.history.replaceState(null, "", "/#layers=cutblocks");
    const map = makeMapRef();
    const pushSpy = vi.spyOn(window.history, "pushState");

    const { result } = renderHook(() => useComposed(map));
    expect(pushSpy).not.toHaveBeenCalled();

    act(() => result.current.toggleLayer("parks"));

    expect(result.current.enabledLayers).toContain("parks");
    expect(pushSpy).toHaveBeenCalledTimes(1);
  });
});

describe("fresh visit (no URL layers)", () => {
  it("pushes nothing on load and once on the first user toggle", () => {
    const map = makeMapRef();
    const pushSpy = vi.spyOn(window.history, "pushState");

    const { result } = renderHook(() => useComposed(map));
    expect(pushSpy).not.toHaveBeenCalled();

    act(() => result.current.toggleLayer("parks"));
    expect(pushSpy).toHaveBeenCalledTimes(1);
  });
});

describe("map arrival: the address follows the map", () => {
  it("writes the camera once the map appears, with nothing else changing", () => {
    const map = makeMapRef();
    // As on the page: the ref and the handle are both empty until the map
    // appears, and one callback fills them.
    const ref = map.ref as unknown as { current: unknown };
    ref.current = null;
    const { rerender } = renderHook(
      ({ handle }: { handle: FakeMap["handle"] | null }) => useComposed(map, handle),
      { initialProps: { handle: null as FakeMap["handle"] | null } },
    );
    ref.current = map.handle;
    rerender({ handle: map.handle });

    Object.assign(map.camera, { lat: 51.25, lng: -121.5, zoom: 8 });
    act(() => {
      map.moveend();
      vi.advanceTimersByTime(250);
    });

    expect(window.location.hash).toBe("#lat=51.2500&lng=-121.5000&z=8.0");
  });
});

describe("map arrival: Back and Forward restore what was there", () => {
  it("returns to the layers and camera of the entry left, and Forward again, pushing nothing", () => {
    window.history.replaceState(null, "", "/#lat=50.0000&lng=-124.0000&z=10.0&layers=cutblocks");
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    Object.assign(map.camera, { lat: 52, lng: -122, zoom: 11 });
    act(() => result.current.toggleLayer("parks"));
    expect(history.push).toHaveBeenCalledTimes(1);

    history.back();
    expect(result.current.enabledLayers).toEqual(["cutblocks"]);
    expect(map.flyTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ center: [-122, 52], zoom: 11 }),
    );

    history.forward();
    expect(result.current.enabledLayers).toEqual(["cutblocks", "parks"]);
    expect(history.push).toHaveBeenCalledTimes(1);
  });

  it("cold visit: tap Logging, Back shows the default", () => {
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    act(() => result.current.applyPreset("threats"));
    history.back();

    expect(result.current.enabledLayers).toEqual([]);
    expect(history.push).toHaveBeenCalledTimes(1);
  });

  it("saved parks on a bare address: tap Logging, Back shows parks", () => {
    localStorage.setItem("opencanopy-layers-v2", JSON.stringify(["parks"]));
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    act(() => result.current.applyPreset("threats"));
    history.back();

    expect(result.current.enabledLayers).toEqual(["parks"]);
    expect(history.push).toHaveBeenCalledTimes(1);
  });

  it("every layer off, then one on, then Back shows none", () => {
    window.history.replaceState(null, "", "/#layers=cutblocks");
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    act(() => result.current.toggleLayer("cutblocks"));
    act(() => result.current.toggleLayer("parks"));
    history.back();

    expect(result.current.enabledLayers).toEqual([]);
    expect(history.push).toHaveBeenCalledTimes(2);
  });

  it("a bare #preset=threats address restores the preset's layers", () => {
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    history.type("/#preset=threats");

    expect(result.current.enabledLayers).toEqual(threats);
    expect(history.push).not.toHaveBeenCalled();
  });

  it("a shared #preset=threats link: toggle, Back shows the preset again", () => {
    window.history.replaceState(null, "", "/#preset=threats");
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    act(() => result.current.toggleLayer("parks"));
    history.back();

    expect(result.current.enabledLayers).toEqual(threats);
    expect(history.push).toHaveBeenCalledTimes(1);
  });

  it("a legacy id restores under its current name", () => {
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    history.type("/#layers=tap-deferrals");

    expect(result.current.enabledLayers).toEqual(["old-growth-250"]);
    expect(history.push).not.toHaveBeenCalled();
  });

  it("layers= decides, and a preset= beside it that does not match adds no step", () => {
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    history.type("/#layers=parks&preset=threats");

    expect(result.current.enabledLayers).toEqual(["parks"]);
    expect(history.push).not.toHaveBeenCalled();
  });

  it("an unknown preset with no layers= opens the default", () => {
    window.history.replaceState(null, "", "/#layers=cutblocks");
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    history.type("/#preset=nope");

    expect(result.current.enabledLayers).toEqual([]);
    expect(history.push).not.toHaveBeenCalled();
  });

  it("does nothing when the path has changed (Back to the landing page)", () => {
    window.history.replaceState(null, "", "/map#layers=cutblocks");
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    history.type("/");

    expect(result.current.enabledLayers).toEqual(["cutblocks"]);
    expect(map.flyTo).not.toHaveBeenCalled();
    expect(history.push).not.toHaveBeenCalled();
    expect(history.rewrite).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("");
  });
});

describe("map arrival: no writer gives away where locate put the visitor", () => {
  const HERE = { lat: 49.123456, lng: -123.987654, zoom: 15 };

  function open() {
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));
    const settle = (data: object = {}) =>
      act(() => {
        map.moveend(data);
        vi.advanceTimersByTime(250);
      });
    const locate = () => {
      Object.assign(map.camera, HERE);
      settle({ geolocateSource: true });
    };
    return { map, history, result, settle, locate };
  }

  /** The latitude every writer gives for the camera as it is now. */
  function everyWriter({ history, result }: ReturnType<typeof open>) {
    const address = window.location.hash;
    act(() => result.current.toggleLayer("parks"));
    return {
      address,
      pushed: window.location.hash,
      entryLeft: new URL(history.entries.at(-2)!).hash,
      copyLink: result.current.getShareUrl(),
      bugReport: result.current.getBugReportBody().split("\n").find((l) => l.startsWith("Map:"))!,
    };
  }

  function expectRounded(written: ReturnType<typeof everyWriter>) {
    for (const key of ["address", "pushed", "entryLeft", "copyLink"] as const) {
      expect(written[key], key).toContain("lat=49.12&lng=-123.99&");
    }
    expect(written.bugReport).toContain("Map: 49.12, -123.99 @ z");
  }

  it("two decimals in every writer after the locate button", () => {
    const page = open();
    page.locate();
    expectRounded(everyWriter(page));
  });

  it("still two decimals after an untagged zoom at the same centre", () => {
    const page = open();
    page.locate();
    page.map.camera.zoom = 16;
    page.settle();
    expectRounded(everyWriter(page));
  });

  it("records the place even when another move cancels the debounce", () => {
    const page = open();
    Object.assign(page.map.camera, HERE);
    act(() => {
      page.map.moveend({ geolocateSource: true });
      page.map.camera.zoom = 16;
      page.map.moveend();
      vi.advanceTimersByTime(250);
    });
    expectRounded(everyWriter(page));
  });

  it("four decimals again after a pan of 0.1 degrees", () => {
    const page = open();
    page.locate();
    page.map.camera.lat += 0.1;
    page.settle();
    const written = everyWriter(page);
    for (const key of ["address", "pushed", "entryLeft", "copyLink"] as const) {
      expect(written[key], key).toContain("lat=49.2235&lng=-123.9877&");
    }
    expect(written.bugReport).toContain("Map: 49.2235, -123.9877 @ z15.0");
  });
});

describe("map arrival: the locate flight itself", () => {
  const HERE = { lat: 49.123456, lng: -123.987654, zoom: 15 };
  const TAG = { geolocateSource: true };

  function open() {
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));
    const at = (camera: Partial<FakeMap["camera"]>) => Object.assign(map.camera, camera);
    const settle = (data: object = {}) =>
      act(() => {
        map.moveend(data);
        vi.advanceTimersByTime(250);
      });
    /** Every writer's position after a preset tap. */
    const tap = () => {
      act(() => result.current.applyPreset("threats"));
      return {
        pushed: window.location.hash,
        entryLeft: new URL(history.entries.at(-2)!).hash,
        copyLink: result.current.getShareUrl(),
        mail: result.current.getBugReportBody(),
      };
    };
    return { map, history, result, at, settle, tap };
  }

  function expectCoarse(written: ReturnType<ReturnType<typeof open>["tap"]>, lat: string, lng: string) {
    for (const key of ["pushed", "entryLeft", "copyLink"] as const) {
      expect(written[key], key).toContain(`lat=${lat}&lng=${lng}&`);
    }
    expect(written.mail).toContain(`Map: ${lat}, ${lng} @ z`);
  }

  it("a preset tap while the flight is still zooming in writes two decimals everywhere", () => {
    const page = open();
    // Tagged movestart and no moveend yet: the centre is already on the visitor.
    act(() => page.map.movestart(TAG));
    page.at({ ...HERE, zoom: 11 });

    expectCoarse(page.tap(), "49.12", "-123.99");
  });

  it("two decimals in flight whatever the centre", () => {
    const page = open();
    act(() => page.map.movestart(TAG));
    page.at({ lat: 52.345678, lng: -124.456789, zoom: 7 });

    expectCoarse(page.tap(), "52.35", "-124.46");
  });

  it("a flight the visitor drags away from, then back: still two decimals at the fix", () => {
    const page = open();
    act(() => page.map.movestart(TAG));
    act(() => page.result.current.recordFix({ lat: HERE.lat, lng: HERE.lng }));
    // Interrupted 0.1 degrees short: MapLibre ends the flight there, still tagged.
    page.at({ lat: HERE.lat + 0.1, lng: HERE.lng, zoom: 12 });
    page.settle(TAG);
    // The visitor drags onto their own dot.
    act(() => page.map.movestart());
    page.at(HERE);
    page.settle();

    expect(window.location.hash).toContain("lat=49.12&lng=-123.99&");
    expectCoarse(page.tap(), "49.12", "-123.99");
  });

  it("four decimals again once an interrupted flight is over and the camera is elsewhere", () => {
    const page = open();
    act(() => page.map.movestart(TAG));
    act(() => page.result.current.recordFix({ lat: HERE.lat, lng: HERE.lng }));
    page.at({ lat: HERE.lat + 0.3, lng: HERE.lng, zoom: 12 });
    page.settle(TAG);
    page.at({ lat: 52.345678, lng: -124.456789 });
    page.settle();

    expect(window.location.hash).toContain("lat=52.3457&lng=-124.4568&");
  });

  it("a fix reported while the camera is elsewhere still coarsens that place", () => {
    const page = open();
    act(() => page.result.current.recordFix({ lat: HERE.lat, lng: HERE.lng }));
    page.at(HERE);
    page.settle();

    expect(window.location.hash).toContain("lat=49.12&lng=-123.99&");
  });
});

describe("map arrival: nothing late is written over another address", () => {
  it("a write still pending at popstate never lands", () => {
    const map = makeMapRef();
    // No restore handler, so no re-render cancels the debounce for us.
    renderHook(() =>
      useMapState({ mapRef: map.ref, map: map.handle, enabledLayers: [], activePreset: null }),
    );
    act(() => map.moveend());
    act(() => {
      window.history.replaceState(null, "", "/#lat=53.0000&lng=-121.0000&z=7.0");
      window.dispatchEvent(new PopStateEvent("popstate"));
      vi.advanceTimersByTime(500);
    });

    expect(window.location.hash).toBe("#lat=53.0000&lng=-121.0000&z=7.0");
  });

  it("after Back to the landing page, a move that ends late writes nothing there", () => {
    window.history.replaceState(null, "", "/map");
    const map = makeMapRef();
    const history = trackHistory();
    renderHook(() => useComposed(map));

    history.type("/");
    act(() => {
      map.moveend();
      vi.advanceTimersByTime(500);
    });

    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("");
  });

  it("after Back to the landing page, a layer change writes nothing there", () => {
    window.history.replaceState(null, "", "/map");
    const map = makeMapRef();
    const history = trackHistory();
    const { result } = renderHook(() => useComposed(map));

    history.type("/");
    act(() => result.current.toggleLayer("parks"));

    expect(history.push).not.toHaveBeenCalled();
    expect(history.rewrite).not.toHaveBeenCalled();
  });
});

describe("map arrival: Back releases the locate button before flying", () => {
  it("jumps to where the camera already is, then flies", () => {
    const map = makeMapRef();
    const history = trackHistory();
    renderHook(() => useComposed(map));

    history.type("/#lat=53.0000&lng=-121.0000&z=7.0");

    expect(map.jumpTo).toHaveBeenCalledWith({ center: { lat: 50, lng: -124 } });
    expect(map.jumpTo.mock.invocationCallOrder[0]).toBeLessThan(
      map.flyTo.mock.invocationCallOrder[0],
    );
  });
});
