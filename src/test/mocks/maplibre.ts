/**
 * Full MapLibre GL mock for unit testing.
 *
 * Tracks all addSource/addLayer/setPaintProperty/setFilter calls
 * so tests can assert on the exact sequence of imperative map operations.
 */

import { vi } from "vitest";

export interface MockSource {
  id: string;
  config: Record<string, unknown>;
}

export interface MockLayer {
  id: string;
  config: Record<string, unknown>;
  beforeId?: string;
}

export interface PaintCall {
  layerId: string;
  property: string;
  value: unknown;
}

export interface FilterCall {
  layerId: string;
  filter: unknown;
}

export interface LayoutCall {
  layerId: string;
  property: string;
  value: unknown;
}

// Basemap layer IDs that are pre-seeded in layerOrder to support beforeId
// insertion, but excluded from _getLayerOrder() (which returns only
// imperatively-added layers, matching how tests assert on dynamic layer order).
const BASEMAP_LAYER_IDS = new Set(["basemap-label"]);

export function createMockMap() {
  const sources = new Map<string, Record<string, unknown>>();
  const layers = new Map<string, Record<string, unknown>>();
  // Pre-seed with basemap layer IDs so that addLayer(config, "basemap-label")
  // correctly splices imperatively-added layers before them.
  const layerOrder: string[] = ["basemap-label"];
  const paintValues = new Map<string, Map<string, unknown>>();
  const filterValues = new Map<string, unknown>();
  const layoutValues = new Map<string, Map<string, unknown>>();
  const eventListeners = new Map<string, Set<(...args: unknown[]) => void>>();

  // Track calls for assertions
  const calls = {
    addSource: [] as { id: string; config: Record<string, unknown> }[],
    addLayer: [] as { config: Record<string, unknown>; beforeId?: string }[],
    removeSource: [] as string[],
    removeLayer: [] as string[],
    setPaintProperty: [] as PaintCall[],
    setFilter: [] as FilterCall[],
    setLayoutProperty: [] as LayoutCall[],
    setTerrain: [] as unknown[],
    setSky: [] as unknown[],
    easeTo: [] as unknown[],
    setGlobalState: [] as { name: string; value: unknown }[],
  };
  const globalState: Record<string, unknown> = {};

  let styleLoaded = true;
  // While true, isSourceLoaded() reports false for every source, so code that
  // waits for a PMTiles header takes its async path. Flipping it emits nothing:
  // tests emit `sourcedata` themselves.
  let sourcesPending = false;
  // While true, isStyleLoaded() is false although the style JSON is parsed
  // (getStyle() defined): the production condition while tiles are in flight.
  let tilesPending = false;
  // One-time listeners, keyed by the caller's own function so off(cb) removes
  // them, as MapLibre's Evented does.
  const onceListeners = new Map<string, Set<(...args: unknown[]) => void>>();

  const map = {
    // ── Source management ──────────────────────────────────────────
    addSource: vi.fn((id: string, config: Record<string, unknown>) => {
      if (sources.has(id)) {
        throw new Error(`Source "${id}" already exists.`);
      }
      sources.set(id, config);
      calls.addSource.push({ id, config });
    }),

    getSource: vi.fn((id: string) => {
      const src = sources.get(id);
      if (!src) return undefined;
      // Like MapLibre's vector source, the tile list exists only once the
      // TileJSON (for PMTiles, the archive header) has loaded.
      const tiles =
        src.type === "vector" && !sourcesPending
          ? { tiles: [`${String(src.url)}/{z}/{x}/{y}`] }
          : {};
      return {
        ...src,
        ...tiles,
        setData: vi.fn(),
      };
    }),

    removeSource: vi.fn((id: string) => {
      sources.delete(id);
      calls.removeSource.push(id);
    }),

    isSourceLoaded: vi.fn((id: string) => !sourcesPending && sources.has(id)),

    // ── Layer management ──────────────────────────────────────────
    addLayer: vi.fn(
      (config: Record<string, unknown>, beforeId?: string) => {
        const id = config.id as string;
        if (layers.has(id)) {
          throw new Error(`Layer "${id}" already exists.`);
        }
        layers.set(id, config);
        calls.addLayer.push({ config, beforeId });

        // Initialize paint values from the layer config
        const paint = config.paint as Record<string, unknown> | undefined;
        if (paint) {
          const layerPaint = new Map<string, unknown>();
          for (const [key, value] of Object.entries(paint)) {
            layerPaint.set(key, value);
          }
          paintValues.set(id, layerPaint);
        }

        // Seed effective layout + filter from the config: what MapLibre would
        // draw until setLayoutProperty / setFilter overwrite them.
        const layout = config.layout as Record<string, unknown> | undefined;
        if (layout) {
          layoutValues.set(id, new Map(Object.entries(layout)));
        }
        if (config.filter !== undefined) {
          filterValues.set(id, config.filter);
        }

        if (beforeId) {
          const idx = layerOrder.indexOf(beforeId);
          if (idx >= 0) {
            layerOrder.splice(idx, 0, id);
          } else {
            layerOrder.push(id);
          }
        } else {
          layerOrder.push(id);
        }
      }
    ),

    getLayer: vi.fn((id: string) => {
      const layer = layers.get(id);
      if (!layer) return undefined;
      return { ...layer };
    }),

    removeLayer: vi.fn((id: string) => {
      layers.delete(id);
      paintValues.delete(id);
      filterValues.delete(id);
      layoutValues.delete(id);
      const idx = layerOrder.indexOf(id);
      if (idx >= 0) layerOrder.splice(idx, 1);
      calls.removeLayer.push(id);
    }),

    // ── Style queries ─────────────────────────────────────────────
    isStyleLoaded: vi.fn(() => styleLoaded && !tilesPending),

    // Like MapLibre, undefined until the style JSON is parsed.
    getStyle: vi.fn((): { layers: { id: string; type: string }[] } => {
      if (!styleLoaded) return undefined as unknown as { layers: { id: string; type: string }[] };
      // Returns all layers in their actual stack order (layerOrder), including
      // the pre-seeded basemap layers. This mirrors real MapLibre where
      // getStyle().layers includes both basemap and imperatively-added layers,
      // in the actual render order.
      const basemapLayerDefs: Record<string, { id: string; type: string }> = {
        "basemap-label": { id: "basemap-label", type: "symbol" },
      };
      return {
        layers: layerOrder.map((id) => {
          if (basemapLayerDefs[id]) return basemapLayerDefs[id];
          const l = layers.get(id) ?? {};
          return { type: "fill", ...l, id } as { id: string; type: string };
        }),
      };
    }),

    // ── Paint / Filter / Layout ───────────────────────────────────
    setPaintProperty: vi.fn(
      (layerId: string, property: string, value: unknown) => {
        let layerPaint = paintValues.get(layerId);
        if (!layerPaint) {
          layerPaint = new Map();
          paintValues.set(layerId, layerPaint);
        }
        layerPaint.set(property, value);
        calls.setPaintProperty.push({ layerId, property, value });
      }
    ),

    getPaintProperty: vi.fn((layerId: string, property: string) => {
      const layerPaint = paintValues.get(layerId);
      if (!layerPaint) return undefined;
      return layerPaint.get(property);
    }),

    setFilter: vi.fn((layerId: string, filter: unknown) => {
      filterValues.set(layerId, filter);
      calls.setFilter.push({ layerId, filter });
    }),

    // Effective layout value (addLayer config, then setLayoutProperty).
    getLayoutProperty: vi.fn((layerId: string, property: string) => {
      return layoutValues.get(layerId)?.get(property);
    }),

    // Effective filter (addLayer config, then setFilter).
    getFilter: vi.fn((layerId: string) => filterValues.get(layerId)),

    setLayoutProperty: vi.fn(
      (layerId: string, property: string, value: unknown) => {
        let layerLayout = layoutValues.get(layerId);
        if (!layerLayout) {
          layerLayout = new Map();
          layoutValues.set(layerId, layerLayout);
        }
        layerLayout.set(property, value);
        calls.setLayoutProperty.push({ layerId, property, value });
      }
    ),

    // ── Terrain / Sky ─────────────────────────────────────────────
    setTerrain: vi.fn((config: unknown) => {
      calls.setTerrain.push(config);
    }),

    setSky: vi.fn((config: unknown) => {
      calls.setSky.push(config);
    }),

    // ── Camera ────────────────────────────────────────────────────
    easeTo: vi.fn((options: unknown) => {
      calls.easeTo.push(options);
    }),

    getBounds: vi.fn(() => ({
      getWest: () => -126,
      getSouth: () => 48,
      getEast: () => -124,
      getNorth: () => 50,
      toArray: () => [
        [-126, 48],
        [-124, 50],
      ],
    })),

    getZoom: vi.fn(() => 5),

    // ── Events ────────────────────────────────────────────────────
    on: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
      if (!eventListeners.has(event)) {
        eventListeners.set(event, new Set());
      }
      eventListeners.get(event)!.add(callback);
    }),

    off: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
      eventListeners.get(event)?.delete(callback);
      onceListeners.get(event)?.delete(callback);
    }),

    once: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
      if (!onceListeners.has(event)) {
        onceListeners.set(event, new Set());
      }
      onceListeners.get(event)!.add(callback);
    }),

    // ── Global state ──────────────────────────────────────────────
    // Records every write; returns the map, like MapLibre's chaining setter.
    setGlobalStateProperty: vi.fn(function (
      this: unknown,
      name: string,
      value: unknown,
    ) {
      globalState[name] = value;
      calls.setGlobalState.push({ name, value });
      return this;
    }),
    getGlobalState: vi.fn(() => ({ ...globalState })),

    // ── Image management ──────────────────────────────────────────
    addImage: vi.fn(),
    hasImage: vi.fn(() => false),
    removeImage: vi.fn(),

    // ── Test helpers (not part of real MapLibre API) ───────────────
    _emit: (event: string, ...args: unknown[]) => {
      const listeners = eventListeners.get(event);
      if (listeners) {
        for (const cb of [...listeners]) {
          cb(...args);
        }
      }
      const once = onceListeners.get(event);
      if (once) {
        const fire = [...once];
        once.clear();
        for (const cb of fire) cb(...args);
      }
    },

    _setStyleLoaded: (loaded: boolean) => {
      styleLoaded = loaded;
    },

    _setSourcesPending: (pending: boolean) => {
      sourcesPending = pending;
    },

    _setTilesPending: (pending: boolean) => {
      tilesPending = pending;
    },

    /** Number of registered listeners (persistent + one-time) for an event. */
    _listenerCount: (event: string) =>
      (eventListeners.get(event)?.size ?? 0) + (onceListeners.get(event)?.size ?? 0),

    _getSources: () => new Map(sources),
    _getLayers: () => new Map(layers),
    // Returns only imperatively-added layers (excludes pre-seeded basemap layers).
    _getLayerOrder: () => layerOrder.filter((id) => !BASEMAP_LAYER_IDS.has(id)),
    _getCalls: () => calls,
    _getPaintValues: () => paintValues,
    _getFilterValues: () => filterValues,

    _reset: () => {
      sources.clear();
      layers.clear();
      layerOrder.length = 0;
      layerOrder.push(...BASEMAP_LAYER_IDS);
      paintValues.clear();
      filterValues.clear();
      layoutValues.clear();
      eventListeners.clear();
      onceListeners.clear();
      calls.addSource.length = 0;
      calls.addLayer.length = 0;
      calls.removeSource.length = 0;
      calls.removeLayer.length = 0;
      calls.setPaintProperty.length = 0;
      calls.setFilter.length = 0;
      calls.setLayoutProperty.length = 0;
      calls.setTerrain.length = 0;
      calls.setSky.length = 0;
      calls.easeTo.length = 0;
      calls.setGlobalState.length = 0;
      for (const key of Object.keys(globalState)) delete globalState[key];
      styleLoaded = true;
      sourcesPending = false;
      tilesPending = false;
    },
  };

  return map;
}

export type MockMap = ReturnType<typeof createMockMap>;
