/** Layer category for grouping in the UI */
export type LayerCategory =
  | "forest"
  | "accountability"
  | "disturbance"
  | "water"
  | "species"
  | "protection"
  | "context";

/** Source configuration for a layer */
export interface LayerSource {
  type: "wfs" | "raster";
  /** WFS endpoint or tile URL template */
  url?: string;
  /** WFS type name (e.g. pub:WHSE_FOREST_VEGETATION.VEG_COMP_LYR_R1_POLY) */
  typeName?: string;
  /** Optional CQL filter for WFS requests */
  cqlFilter?: string;
  /** Data source attribution text */
  attribution?: string;
}

/** PMTiles vector tile source for pre-built data */
export interface TileSource {
  /** PMTiles URL (e.g. "pmtiles://https://tiles.opencanopy.ca/opencanopy.pmtiles") */
  url: string;
  /** Source layer name within the PMTiles archive */
  sourceLayer: string;
  /** Max zoom level for tile data (WFS takes over above this) */
  maxZoom: number;
  /** Optional minimum zoom for the PMTiles vector tiles. Use to gate very dense
   *  source layers (e.g. the 6.2M-feature forest-age layer) so they don't
   *  vector-render at province scale and crash the browser. Defaults to 0.
   *  Ignored when the layer has a rasterOverview (the overview's maxZoom+1 wins). */
  minZoom?: number;
}

/** MapLibre paint/layout style specification */
export interface LayerStyle {
  type: "fill" | "line" | "circle" | "symbol";
  /** MapLibre paint properties */
  paint: Record<string, unknown>;
  /** MapLibre layout properties */
  layout?: Record<string, unknown>;
  /** Default opacity (0-1) */
  opacity?: number;
  /** Default MapLibre filter expression applied to both PMTiles and WFS layers */
  filter?: unknown[];
  /** Optional explicit outline for fill layers, honored by PmtilesLayers.
   *  When present it overrides the default faint auto-outline — used for the
   *  old-growth layer's solid gold border and the boundary-dominant cutblocks /
   *  conservancies layers. `width` accepts a scalar or a MapLibre zoom
   *  interpolation expression (passed through to line-width verbatim). `opacity`
   *  is the line-opacity and is what opacity-audit credits for outline-dominant
   *  fill layers. `dasharray` (optional) renders a dashed boundary. Omitted
   *  outline = the existing faint auto-edge.
   *  CAVEAT: honored only on the PMTiles render path. WFS-rendered fill layers
   *  fall back to the default faint edge (style.outline is ignored there), so an
   *  outline-bearing fill layer must be tile-backed. */
  outline?: {
    color: string;
    width: number | unknown[];
    opacity: number;
    dasharray?: number[];
  };
}

/** Legend color swatch entry */
export interface LegendItem {
  color: string;
  label: string;
  /** When set, this legend item is a toggleable class filter.
   *  The slug maps directly to the feature property `class` value. */
  classSlug?: string;
  /** Optional explanatory note displayed below the label in the legend.
   *  Used to reconcile data-definition differences (e.g. VRI vs story metrics). */
  note?: string;
}

/**
 * Complete definition for a map layer.
 * The registry holds one of these for every layer the app can render.
 */
export interface LayerDefinition {
  /** Unique ID, used in URL state and layer toggling */
  id: string;
  /** Human-readable name */
  label: string;
  /** Category for panel grouping */
  category: LayerCategory;
  /** One-line description for tooltips */
  description: string;
  /** Data source configuration */
  source: LayerSource;
  /** Optional PMTiles source for low-zoom pre-built tiles */
  tileSource?: TileSource;
  /** Optional pre-rendered raster tiles for overview zoom levels (z4-z7).
   *  Used instead of vector tiles at low zoom to avoid browser crashes
   *  with hundreds of thousands of features per tile. */
  rasterOverview?: {
    urlTemplate: string;
    minZoom: number;
    maxZoom: number;
  };
  /** Optional URL template for per-class raster tiles (e.g. old-growth only).
   *  Contains a `{class}` placeholder replaced at runtime with the class slug.
   *  When a class filter selects a subset, these class-specific raster sources
   *  are shown instead of the default all-class rasterOverview. */
  rasterOverviewClassUrl?: string;
  /** MapLibre paint/layout specs */
  style: LayerStyle;
  /** Min/max zoom where layer renders */
  zoomRange: [number, number];
  /** On by default? */
  defaultEnabled: boolean;
  /** Clickable for feature info? */
  interactive: boolean;
  /** Color swatches for the layer panel */
  legendItems: LegendItem[];
  /** A line about the whole layer, shown under its legend items. */
  legendNote?: string;
  /** Fetch priority for WFS request staggering (lower = higher priority).
   *  0 = default-enabled layers (300ms debounce), undefined/1+ = secondary (800ms debounce). */
  fetchPriority?: number;
  /** Property name containing a date value for timeline filtering (e.g. "DISTURBANCE_START_DATE") */
  timelineField?: string;
  /** [startYear, endYear] inclusive range for timeline slider when this layer is active.
   *  Derived from the earliest known data for the source layer.
   *  Required when timelineField is set. */
  timelineRange?: [number, number];
  /** Why this layer's source layer is not in the public tile archive, in one
   *  line. A withheld layer stays out of PUBLIC_LAYER_IDS. */
  withheld?: string;
}

/**
 * A named combination of layers that can be activated together.
 * Presets let users quickly switch between common views.
 */
export interface LayerPreset {
  id: string;
  label: string;
  description: string;
  icon: string;
  /** Array of layer IDs to enable */
  layers: string[];
}

/** BBox as [west, south, east, north] */
export type BBox = [number, number, number, number];
