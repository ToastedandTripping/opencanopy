"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getDefaultLayers } from "@/lib/layers";
import { LAYER_PRESETS } from "@/lib/layers";
import { LAYER_REGISTRY_AVAILABLE } from "@/lib/layers";

// ── Shared-source mutual-exclusivity guard ───────────────────────────────
// "logging-risk" and "forest-age" both use PMTiles source-layer "forest-age".
// Enabling both simultaneously stacks conflicting fills on the same geometry.
// When one is toggled on, auto-disable the other.
//
// Approach: targeted pair (simpler and more explicit than a dynamic
// sourceLayer-collision scan, which would require comparing across PMTiles
// entries in the registry and could miss intentional overlapping sources).
const MUTUALLY_EXCLUSIVE_PAIRS: [string, string][] = [
  ["forest-age", "logging-risk"],
];

/**
 * Apply mutual-exclusivity de-confliction to a set of layer IDs.
 *
 * For each exclusive pair where both members are present, the LAST one
 * in the array wins (i.e. the one with the higher index is kept). This is
 * deterministic: callers that build arrays left-to-right get "last specified
 * takes precedence" semantics, which matches the toggleLayer behavior of
 * always appending the newly-enabled layer at the end.
 */
function deconflictExclusivePairs(ids: string[]): string[] {
  const result = [...ids];
  for (const [a, b] of MUTUALLY_EXCLUSIVE_PAIRS) {
    const idxA = result.lastIndexOf(a);
    const idxB = result.lastIndexOf(b);
    if (idxA !== -1 && idxB !== -1) {
      // Both present: drop the one that appears EARLIER (lower index).
      const dropIdx = idxA < idxB ? idxA : idxB;
      result.splice(dropIdx, 1);
    }
  }
  return result;
}

const STORAGE_KEY = "opencanopy-layers-v2";

/** Backward-compatible URL/storage aliases for renamed layer IDs. */
const LAYER_ID_ALIASES: Record<string, string> = {
  "tap-deferrals": "old-growth-250",
  "conservation-priority": "tap-priority",
};

/** Resolve any legacy layer IDs to their current names. */
export function resolveAliases(ids: string[]): string[] {
  return ids.map((id) => LAYER_ID_ALIASES[id] ?? id);
}

/** Keep only ids that exist in the public registry (order preserved). */
export function validateLayerIds(ids: string[]): string[] {
  const validIds = new Set(LAYER_REGISTRY_AVAILABLE.map((l) => l.id));
  return ids.filter((id) => validIds.has(id));
}

/**
 * Parse layer IDs from the URL hash: `layers=` is authoritative; a bare
 * `preset=` (no layers) resolves to that preset's layers. Before the
 * 2026-08-22 visual audit (P8) a preset-only link hydrated nothing.
 */
function parseLayersFromHash(): string[] | null {
  if (typeof window === "undefined") return null;
  try {
    const hash = window.location.hash.slice(1);
    const params = new URLSearchParams(hash);
    const raw = params.get("layers");
    if (raw) {
      const resolved = resolveAliases(raw.split(",").filter((id) => id.length > 0));
      const filtered = validateLayerIds(resolved);
      if (filtered.length > 0) return filtered;
    }
    const presetId = params.get("preset");
    if (presetId) {
      const preset = LAYER_PRESETS.find((p) => p.id === presetId);
      if (preset) {
        const filtered = validateLayerIds(preset.layers);
        if (filtered.length > 0) return filtered;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Read layer IDs from localStorage */
function readFromStorage(): string[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const typed = parsed.filter((id: unknown) => typeof id === "string") as string[];
    const filtered = validateLayerIds(resolveAliases(typed));
    return filtered.length > 0 ? filtered : null;
  } catch {
    return null;
  }
}

/**
 * Resolve the initial enabled layers using the documented priority order:
 * URL hash -> localStorage -> registry defaults.
 *
 * Exported so useMapState can seed its URL-sync baseline from the SAME resolved
 * value this hook hydrates to, preventing a spurious history entry on load.
 */
export function resolveInitialLayers(): string[] {
  return parseLayersFromHash() ?? readFromStorage() ?? getDefaultLayers();
}

/**
 * The layers an address stands for, which is what Back and Forward restore:
 * `layers=` after aliases, public ids and exclusive pairs; else the `preset=`
 * layers; else the default. Never storage.
 */
export function resolveAddressLayers(): string[] {
  return deconflictExclusivePairs(parseLayersFromHash() ?? getDefaultLayers());
}

/**
 * Remember a visitor's choice. A set equal to the default removes the key, so
 * "no choice" keeps following the default.
 */
function persistChoice(ids: string[]): void {
  const defaults = getDefaultLayers();
  const isDefault =
    ids.length === defaults.length && defaults.every((id) => ids.includes(id));
  try {
    if (isDefault) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore quota errors
  }
}

/** Determine which preset (if any) exactly matches the given layers */
export function computeActivePreset(layers: string[]): string | null {
  const sorted = [...layers].sort();
  for (const preset of LAYER_PRESETS) {
    const presetSorted = [...preset.layers].sort();
    if (
      presetSorted.length === sorted.length &&
      presetSorted.every((id, i) => id === sorted[i])
    ) {
      return preset.id;
    }
  }
  return null;
}

export interface LayerStateReturn {
  /** Currently enabled layer IDs */
  enabledLayers: string[];
  /** Toggle a single layer on/off */
  toggleLayer: (id: string) => void;
  /** Apply a preset (disable all non-default, enable preset layers) */
  applyPreset: (presetId: string) => void;
  /** Which preset exactly matches current state, or null */
  activePreset: string | null;
  /** Reset to registry defaults */
  resetToDefaults: () => void;
  /** Set specific layer IDs (for hot spots etc.) */
  setLayers: (ids: string[]) => void;
  /** Show what a Back/Forward address stands for. Writes nothing. */
  restoreLayers: (layers: string[], preset: string | null) => void;
}

/**
 * Hook to manage which layers are enabled.
 *
 * Priority order for initialization:
 *   1. URL hash params
 *   2. localStorage
 *   3. Registry defaults
 *
 * Writes localStorage only on a visitor's action (toggle, preset tap, Discover
 * pick). Arrival and Back/Forward never write.
 * URL sync is handled by useMapState.
 */
export function useLayerState(): LayerStateReturn {
  const initialized = useRef(false);

  const [enabledLayers, setEnabledLayers] = useState<string[]>(() => {
    // SSR-safe: return defaults, will hydrate on mount
    return getDefaultLayers();
  });
  // What is on screen, updated at once so two actions in one tick both count.
  const layersRef = useRef(enabledLayers);

  const show = useCallback((ids: string[]) => {
    layersRef.current = ids;
    setEnabledLayers(ids);
  }, []);

  /** A visitor's action: show the layers and remember them. */
  const choose = useCallback(
    (ids: string[]) => {
      show(ids);
      persistChoice(ids);
    },
    [show]
  );

  // Hydrate from URL -> localStorage on mount. Only set when a non-default
  // source provides layers, so the common no-layers case keeps the useState
  // default and avoids an extra render. (Defaults already set via initializer.)
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const fromUrlOrStorage = parseLayersFromHash() ?? readFromStorage();
    if (fromUrlOrStorage) {
      // P1c: intentionally NOT converted to a lazy useState initializer.
      // enabledLayers drives LayerPanel's SSR-rendered aria-checked state; a
      // lazy initializer reading URL/localStorage would compute a different
      // value on the client's first render than what the server prerendered,
      // causing a hydration mismatch on /map for shared-link/returning
      // visitors. This post-mount effect + initialized.current guard is the
      // correct pattern here.
      layersRef.current = fromUrlOrStorage;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEnabledLayers(fromUrlOrStorage);
    }
  }, []);

  const toggleLayer = useCallback(
    (id: string) => {
      const prev = layersRef.current;
      choose(
        prev.includes(id)
          ? prev.filter((l) => l !== id)
          : // Append the new layer, then de-conflict: if both members of an
            // exclusive pair are present, the last one (the newly-added id) wins.
            deconflictExclusivePairs([...prev, id])
      );
    },
    [choose]
  );

  const applyPreset = useCallback(
    (presetId: string) => {
      const preset = LAYER_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      choose(deconflictExclusivePairs(validateLayerIds(preset.layers)));
    },
    [choose]
  );

  const resetToDefaults = useCallback(() => {
    choose(getDefaultLayers());
  }, [choose]);

  const setLayers = useCallback(
    (ids: string[]) => {
      const filtered = validateLayerIds(ids);
      // Apply the same mutual-exclusivity de-confliction used by toggleLayer so
      // preset/URL-hydration paths can't silently enable conflicting pairs.
      choose(deconflictExclusivePairs(filtered));
    },
    [choose]
  );

  const restoreLayers = useCallback(
    (layers: string[], presetId: string | null) => {
      const preset = LAYER_PRESETS.find((p) => p.id === presetId);
      const ids =
        layers.length > 0 ? layers : (preset?.layers ?? getDefaultLayers());
      show(deconflictExclusivePairs(validateLayerIds(ids)));
    },
    [show]
  );

  const activePreset = computeActivePreset(enabledLayers);

  return {
    enabledLayers,
    toggleLayer,
    applyPreset,
    activePreset,
    resetToDefaults,
    setLayers,
    restoreLayers,
  };
}
