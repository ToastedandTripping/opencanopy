/**
 * Per-layer property extractors and VRI classification logic.
 *
 * Extracted from scripts/build-tiles.ts to be shared across the new
 * pipeline modules (transform.ts, build-tiles.ts).
 *
 * Each PropertyExtractor takes raw WFS properties and returns the subset
 * to keep in the output NDJSON, or null to skip the feature entirely.
 */

// -- Company lookup (SSOT: src/data/companies.ts) ----------------------------

import { lookupCompany } from "../../src/data/companies";

// -- Per-layer property extractors --------------------------------------------

export type PropertyExtractor = (
  props: Record<string, unknown>
) => Record<string, unknown> | null;

export const extractTenureCutblocks: PropertyExtractor = (props) => {
  return {
    company_id: lookupCompany(String(props.CLIENT_NUMBER ?? "")),
    DISTURBANCE_START_DATE: props.DISTURBANCE_START_DATE != null && String(props.DISTURBANCE_START_DATE) !== "null"
      ? String(props.DISTURBANCE_START_DATE)
      : null,
    PLANNED_GROSS_BLOCK_AREA: props.PLANNED_GROSS_BLOCK_AREA ?? null,
  };
};

export const extractFireHistory: PropertyExtractor = (props) => ({
  FIRE_YEAR: props.FIRE_YEAR != null ? String(props.FIRE_YEAR) : null,
  FIRE_SIZE_HECTARES: props.FIRE_SIZE_HECTARES ?? null,
  FIRE_CAUSE: props.FIRE_CAUSE ?? null,
});

export const extractParks: PropertyExtractor = (props) => ({
  name: (props.PROTECTED_LANDS_NAME ?? props.PARK_NAME ?? "") as string,
  designation: (props.PROTECTED_LANDS_DESIGNATION ?? "") as string,
});

// -- VRI classification -------------------------------------------------------

export type ForestClass = "old-growth" | "mature" | "young" | "harvested";

/**
 * Classify a VRI polygon by forest age class.
 *
 * Fixes: string "null" is truthy but must be treated as absent (Razor P1-1 + P2-2).
 *
 * @returns ForestClass or null if the feature should be dropped (no age data)
 */
export function classify(props: Record<string, unknown>): ForestClass | null {
  const hd = props.HARVEST_DATE;
  if (hd != null && String(hd) !== "null" && String(hd) !== "") return "harvested";
  const age = props.PROJ_AGE_1;
  if (typeof age !== "number" || age <= 0) return null;
  if (age >= 250) return "old-growth";
  if (age >= 80) return "mature";
  return "young";
}

// -- Layer configuration ------------------------------------------------------

export interface LayerConfig {
  name: string;
  typeName: string;
  extract: PropertyExtractor;
}

/**
 * The non-VRI layers of the public tile archive, with their WFS type names and
 * property extractors. With forest-age these make up
 * src/lib/layers/archive-layers.json; transform.ts iterates them.
 */
export const LAYER_CONFIG: LayerConfig[] = [
  { name: "tenure-cutblocks", typeName: "WHSE_FOREST_TENURE.FTEN_CUT_BLOCK_POLY_SVW", extract: extractTenureCutblocks },
  { name: "fire-history", typeName: "WHSE_LAND_AND_NATURAL_RESOURCE.PROT_HISTORICAL_FIRE_POLYS_SP", extract: extractFireHistory },
  { name: "parks", typeName: "WHSE_TANTALIS.TA_PARK_ECORES_PA_SVW", extract: extractParks },
];
