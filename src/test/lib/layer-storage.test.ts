/**
 * Which layers are remembered. Only a visitor's action writes storage. Arrival never does, whether
 * the layers came from the default, a shared link, the landing button or
 * storage, and neither do Back and Forward. A choice equal to the default
 * removes the key.
 */
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useLayerState } from "@/hooks/useLayerState";
import { useMapState } from "@/hooks/useMapState";
import { STORY_END_CAMERA } from "@/data/chapters";
import { buildMapHash } from "@/lib/story/map-hash";
import { LAYER_PRESETS } from "@/lib/layers";

const KEY = "opencanopy-layers-v2";
const threats = LAYER_PRESETS.find((p) => p.id === "threats")!.layers;

const save = (ids: string[]) => localStorage.setItem(KEY, JSON.stringify(ids));
const saved = () => {
  const raw = localStorage.getItem(KEY);
  return raw === null ? null : (JSON.parse(raw) as string[]);
};

function useComposed(mapRef: never) {
  const ls = useLayerState();
  useMapState({
    mapRef,
    map: null,
    enabledLayers: ls.enabledLayers,
    activePreset: ls.activePreset,
    onLayerRestore: ls.restoreLayers,
  });
  return ls;
}

function open(url: string) {
  window.history.replaceState(null, "", url);
  return renderHook(() => useComposed({ current: null } as never));
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/map");
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("arrival", () => {
  it("shows saved layers on a bare address and leaves them saved", () => {
    save(["parks"]);
    const { result } = open("/map");
    expect(result.current.enabledLayers).toEqual(["parks"]);
    expect(saved()).toEqual(["parks"]);
  });

  it("a link shows its layers and leaves the saved ones alone", () => {
    save(["parks"]);
    const { result } = open("/map#layers=cutblocks");
    expect(result.current.enabledLayers).toEqual(["cutblocks"]);
    expect(saved()).toEqual(["parks"]);
  });

  it("the landing button's link on a first visit stores nothing", () => {
    const { result } = open(`/map#${buildMapHash(STORY_END_CAMERA)}`);
    expect(result.current.enabledLayers).toEqual(["forest-age"]);
    expect(saved()).toBeNull();
  });

  it.each([
    ["bare, nothing saved", "/map", null],
    ["bare, saved layers", "/map", ["parks"]],
    ["a preset link", "/map#preset=threats", ["parks"]],
    ["a saved [] from an old visit", "/map", []],
  ])("never writes storage (%s)", (_name, url, before) => {
    if (before) save(before);
    const write = vi.spyOn(localStorage, "setItem");
    const remove = vi.spyOn(localStorage, "removeItem");
    open(url);
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("a saved [] opens on the default", () => {
    save([]);
    const { result } = open("/map");
    expect(result.current.enabledLayers).toEqual([]);
  });
});

describe("a visitor's action", () => {
  it("a layer toggle is stored", () => {
    const { result } = open("/map");
    act(() => result.current.toggleLayer("parks"));
    expect(saved()).toEqual(["parks"]);
  });

  it("a preset tap is stored, and tapping the lit chip back to the default removes the key", () => {
    const { result } = open("/map");
    act(() => result.current.applyPreset("threats"));
    expect(saved()).toEqual(threats);
    act(() => result.current.resetToDefaults());
    expect(saved()).toBeNull();
  });

  it("a Discover pick is stored", () => {
    const { result } = open("/map");
    act(() => result.current.setLayers(["fire-history"]));
    expect(saved()).toEqual(["fire-history"]);
  });

  it("turning everything off removes the key", () => {
    save(["parks"]);
    const { result } = open("/map");
    act(() => result.current.toggleLayer("parks"));
    expect(saved()).toBeNull();
  });

  it("two toggles in one tick both count", () => {
    const { result } = open("/map");
    act(() => {
      result.current.toggleLayer("parks");
      result.current.toggleLayer("cutblocks");
    });
    expect(result.current.enabledLayers).toEqual(["parks", "cutblocks"]);
    expect(saved()).toEqual(["parks", "cutblocks"]);
  });
});

describe("Back and Forward", () => {
  it("Back after a tap shows what was there and leaves the tap's layers stored", () => {
    save(["parks"]);
    const { result } = open("/map");
    act(() => result.current.applyPreset("threats"));

    act(() => {
      window.history.replaceState(null, "", "/map#layers=parks");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(result.current.enabledLayers).toEqual(["parks"]);
    expect(saved()).toEqual(threats);
  });
});
