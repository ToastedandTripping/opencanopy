/**
 * A layer taken off the public map is still named by shared links, saved layer
 * lists and an old alias. Each path drops it quietly and keeps the rest, and a
 * link naming nothing else behaves like a link with no layers.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLayerState } from "@/hooks/useLayerState";
import { useMapState } from "@/hooks/useMapState";
import { getDefaultLayers } from "@/lib/layers";

const STORAGE_KEY = "opencanopy-layers-v2";
const NAMES = ["tap-priority", "conservation-priority"];

const link = (hash: string) => window.history.replaceState(null, "", `/#${hash}`);
const save = (ids: string[]) => localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
const load = () => renderHook(() => useLayerState()).result;

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe.each(NAMES)("a shared link naming %s", (name) => {
  it("keeps the other layers and lights the matching preset", () => {
    link(`layers=old-growth-250,parks,${name}&preset=protection`);
    const state = load();
    expect(state.current.enabledLayers).toEqual(["old-growth-250", "parks"]);
    expect(state.current.activePreset).toBe("protection");
  });

  it("opens like a link with no layers when it names nothing else", () => {
    link(`layers=${name}`);
    expect(load().current.enabledLayers).toEqual(getDefaultLayers());

    save(["fire-history"]);
    link(`layers=${name}`);
    expect(load().current.enabledLayers).toEqual(["fire-history"]);
  });

  it("restores nothing extra on back or forward", () => {
    const onLayerRestore = vi.fn();
    renderHook(() =>
      useMapState({ mapRef: { current: null }, map: null, enabledLayers: [], activePreset: null, onLayerRestore }),
    );
    link(`layers=${name},parks`);
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(onLayerRestore).toHaveBeenLastCalledWith(["parks"], null);

    // With neither layers nor a preset, the map page shows its default layers.
    link(`layers=${name}`);
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(onLayerRestore).toHaveBeenLastCalledWith([], null);
  });
});

describe.each(NAMES)("a saved layer list naming %s", (name) => {
  it("keeps the other layers and lights the matching preset", () => {
    save([name, "old-growth-250", "parks"]);
    const state = load();
    expect(state.current.enabledLayers).toEqual(["old-growth-250", "parks"]);
    expect(state.current.activePreset).toBe("protection");
  });

  it("falls back to the defaults when it names nothing else", () => {
    save([name]);
    expect(load().current.enabledLayers).toEqual(getDefaultLayers());
  });
});

describe("the Old Growth + Parks preset", () => {
  it.each(["from a preset-only link", "from the preset chip"])("is old growth and parks %s", (path) => {
    if (path === "from a preset-only link") link("preset=protection");
    const state = load();
    if (path === "from the preset chip") act(() => state.current.applyPreset("protection"));
    expect(state.current.enabledLayers).toEqual(["old-growth-250", "parks"]);
    expect(state.current.activePreset).toBe("protection");
  });

  it("drops the withdrawn layer from a hot spot or programmatic list", () => {
    const state = load();
    act(() => state.current.setLayers(["tap-priority", "parks"]));
    expect(state.current.enabledLayers).toEqual(["parks"]);
  });
});
