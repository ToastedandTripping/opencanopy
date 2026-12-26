"use client";

import { useCallback, useEffect, useRef } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  DEFAULT_PITCH,
  DEFAULT_BEARING,
  INITIAL_VIEW_STATE,
} from "@/lib/mapConfig";
import {
  resolveInitialLayers,
  resolveAddressLayers,
  computeActivePreset,
  validateLayerIds,
  resolveAliases,
} from "@/hooks/useLayerState";
import { releaseLocate } from "@/lib/map/release-locate";

// ─── Types ───────────────────────────────────────────────────

export interface ParsedMapState {
  lat: number;
  lng: number;
  zoom: number;
  pitch: number;
  bearing: number;
  layers: string[] | null;
  preset: string | null;
}

interface UseMapStateOptions {
  mapRef: React.RefObject<MapRef | null>;
  /** The same handle in state, so the URL sync subscribes when the map appears. */
  map: MapRef | null;
  enabledLayers: string[];
  activePreset: string | null;
  onLayerRestore?: (layers: string[], preset: string | null) => void;
}

// ─── URL Parsing ─────────────────────────────────────────────

/** Parse all state params from the URL hash */
export function parseHash(): ParsedMapState {
  const defaults: ParsedMapState = {
    lat: DEFAULT_CENTER[1],
    lng: DEFAULT_CENTER[0],
    zoom: DEFAULT_ZOOM,
    pitch: DEFAULT_PITCH,
    bearing: DEFAULT_BEARING,
    layers: null,
    preset: null,
  };

  if (typeof window === "undefined") return defaults;

  try {
    const hash = window.location.hash.slice(1);
    if (!hash) return defaults;

    const params = new URLSearchParams(hash);

    const lat = parseFloat(params.get("lat") || "");
    const lng = parseFloat(params.get("lng") || "");
    const z = parseFloat(params.get("z") || "");
    const pitch = parseFloat(params.get("pitch") || "");
    const bearing = parseFloat(params.get("bearing") || "");

    const layersRaw = params.get("layers");
    const layers = layersRaw
      ? layersRaw.split(",").filter((id) => id.length > 0)
      : null;

    const preset = params.get("preset") || null;

    return {
      lat: isFinite(lat) ? lat : defaults.lat,
      lng: isFinite(lng) ? lng : defaults.lng,
      zoom: isFinite(z) && z >= 0 && z <= 22 ? z : defaults.zoom,
      pitch: isFinite(pitch) && pitch >= 0 && pitch <= 85 ? pitch : defaults.pitch,
      bearing: isFinite(bearing) ? bearing : defaults.bearing,
      layers,
      preset,
    };
  } catch {
    return defaults;
  }
}

/**
 * The camera a page opens on. The hash's camera is used only when `lat` and
 * `lng` are both present and finite and `lat` is within -90..90; otherwise the
 * whole default camera, zoom included, so `#z=10&layers=parks` still opens on
 * the province. Server render: the default.
 */
export function readHashCamera(): typeof INITIAL_VIEW_STATE {
  if (typeof window === "undefined") return INITIAL_VIEW_STATE;

  const params = new URLSearchParams(window.location.hash.slice(1));
  const lat = parseFloat(params.get("lat") || "");
  const lng = parseFloat(params.get("lng") || "");
  if (!isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90) {
    return INITIAL_VIEW_STATE;
  }

  const { zoom, pitch, bearing } = parseHash();
  return { longitude: lng, latitude: lat, zoom, pitch, bearing };
}

// ─── Written positions ───────────────────────────────────────

/** How close (degrees) to the located place a written position is still coarse. */
const LOCATED_RADIUS_DEG = 0.02;

type Position = { lat: number; lng: number };

/** What is known about where "locate me" has been. */
interface LocateState {
  /** A locate flight is in the air: it is heading for the visitor. */
  inFlight: boolean;
  /** Where the last locate move came to rest. */
  landed: Position | null;
  /** The last position the control reported, wherever the camera went. */
  fix: Position | null;
}

/**
 * The coordinates every writer of a position gives (address bar, history,
 * Copy link, bug report): two decimals, about 1 km, while a locate flight is in
 * the air or the centre is within 0.02 degrees of where locate last put the
 * camera or last found the visitor, else four.
 */
function writtenPosition(center: Position, locate: LocateState) {
  const coarse =
    locate.inFlight ||
    [locate.landed, locate.fix].some(
      (place) =>
        place !== null &&
        Math.abs(center.lat - place.lat) <= LOCATED_RADIUS_DEG &&
        Math.abs(center.lng - place.lng) <= LOCATED_RADIUS_DEG
    );
  const places = coarse ? 2 : 4;
  return { lat: center.lat.toFixed(places), lng: center.lng.toFixed(places) };
}

/** MapLibre tags the locate button's own moves. */
function isLocateMove(event?: object): boolean {
  return !!event && "geolocateSource" in event && !!event.geolocateSource;
}

/** The body of the "report a bug" mail. */
export function bugReportBody({
  camera,
  layers,
  preset,
  userAgent,
  url,
}: {
  camera: { lat: string; lng: string; zoom: number } | null;
  layers: string[];
  preset: string | null;
  userAgent: string;
  url: string;
}): string {
  return [
    "Describe the issue:",
    "",
    "---",
    `Map: ${camera ? `${camera.lat}, ${camera.lng}` : "unknown"} @ z${camera?.zoom.toFixed(1) ?? "?"}`,
    `Layers: ${layers.join(", ") || "none"}`,
    `Preset: ${preset || "none"}`,
    `UA: ${userAgent}`,
    `URL: ${url}`,
  ].join("\n");
}

// ─── URL Encoding ────────────────────────────────────────────

/** Build the hash string from current state */
function buildHash(
  lat: string,
  lng: string,
  zoom: number,
  pitch: number,
  bearing: number,
  layers: string[],
  preset: string | null
): string {
  const parts: string[] = [
    `lat=${lat}`,
    `lng=${lng}`,
    `z=${zoom.toFixed(1)}`,
  ];

  // Only include pitch/bearing when non-default to keep URLs clean
  if (Math.abs(pitch) > 0.5) {
    parts.push(`pitch=${pitch.toFixed(0)}`);
  }
  if (Math.abs(bearing) > 0.5) {
    parts.push(`bearing=${bearing.toFixed(0)}`);
  }

  // Layer IDs are controlled by registry and guaranteed URL-safe (alphanumeric + hyphens only)
  if (layers.length > 0) {
    parts.push(`layers=${layers.join(",")}`);
  }

  if (preset) {
    parts.push(`preset=${preset}`);
  }

  return parts.join("&");
}

// ─── Hook ────────────────────────────────────────────────────

const layerKey = (layers: string[], preset: string | null) =>
  layers.join(",") + "|" + (preset || "");

/**
 * Manages bidirectional sync between the map state and the URL hash.
 *
 * URL format:
 *   #lat=50.15&lng=-124.21&z=12&layers=forest-age,cutblocks&preset=threats
 *
 * - On mount: nothing moves. The page gives the hash camera to the map's
 *   constructor (`readHashCamera`)
 * - On map move: updates URL with replaceState (no history entries)
 * - On layer/preset change: rewrites the entry being left, then pushState
 * - On Back/Forward: restores the address's camera and layers, pushes nothing
 * - Debounces map-move URL updates by 200ms
 */
export function useMapState({
  mapRef,
  map,
  enabledLayers,
  activePreset,
  onLayerRestore,
}: UseMapStateOptions) {
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLayerHash = useRef<string>("");
  // The layers the current history entry was showing.
  const shown = useRef<{ layers: string[]; preset: string | null }>({
    layers: [],
    preset: null,
  });
  const locate = useRef<LocateState>({ inFlight: false, landed: null, fix: null });
  const mountedPath = useRef<string | null>(null);

  /** Still on the path /map was mounted at, so the address is ours to write. */
  const onMountedPath = useCallback(
    () => window.location.pathname === mountedPath.current,
    []
  );

  /** Feed the control's `geolocate` event here. */
  const recordFix = useCallback((fix: Position) => {
    locate.current.fix = fix;
  }, []);

  const hashFor = useCallback(
    (
      instance: ReturnType<MapRef["getMap"]>,
      layers: string[],
      preset: string | null
    ) => {
      const { lat, lng } = writtenPosition(instance.getCenter(), locate.current);
      return buildHash(
        lat,
        lng,
        instance.getZoom(),
        instance.getPitch(),
        instance.getBearing(),
        layers,
        preset
      );
    },
    []
  );

  // Update URL on map move (replaceState, debounced). Keyed on the map handle:
  // the map appears after the page's first render.
  useEffect(() => {
    const instance = map?.getMap();
    if (!instance) return;

    const handleStart = (event?: object) => {
      if (isLocateMove(event)) locate.current.inFlight = true;
    };

    const handleMove = (event?: object) => {
      // Any move coming to rest ends the flight, one cut short by a drag too.
      // Record the place before the debounce, which a following move cancels.
      locate.current.inFlight = false;
      if (isLocateMove(event)) {
        const { lat, lng } = instance.getCenter();
        locate.current.landed = { lat, lng };
      }

      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }

      debounceTimer.current = setTimeout(() => {
        // A move can end after Back has left for the landing page.
        if (!onMountedPath()) return;
        window.history.replaceState(
          null,
          "",
          `#${hashFor(instance, enabledLayers, activePreset)}`
        );
      }, 200);
    };

    instance.on("movestart", handleStart);
    instance.on("moveend", handleMove);

    return () => {
      instance.off("movestart", handleStart);
      instance.off("moveend", handleMove);
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, [map, enabledLayers, activePreset, hashFor, onMountedPath]);

  // The path /map is served at. Read in an effect: on a client-side arrival
  // Next writes the new address only when the page commits.
  useEffect(() => {
    mountedPath.current = window.location.pathname;
  }, []);

  // Restore map + layer state when browser back/forward is used
  useEffect(() => {
    const handlePopState = () => {
      // Back to the landing page fires this too, while /map is still mounted.
      const ours = onMountedPath();
      // Release the locate button first: the jump it takes is itself a move.
      const instance = mapRef.current?.getMap();
      if (ours && instance) releaseLocate(instance);
      // A write still pending, the jump's included, belongs to the entry left.
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      if (!ours) return;

      const camera = readHashCamera();
      mapRef.current?.flyTo({
        center: [camera.longitude, camera.latitude],
        zoom: camera.zoom,
        pitch: camera.pitch,
        bearing: camera.bearing,
        duration: 500,
      });

      if (!onLayerRestore) return;
      // Set the baseline to what is about to be restored, so the restore
      // itself pushes nothing.
      const layers = resolveAddressLayers();
      const preset = computeActivePreset(layers);
      lastLayerHash.current = layerKey(layers, preset);
      shown.current = { layers, preset };
      // A bare `#preset=` hash (no `layers=`) used to restore nothing here
      // (visual audit 2026-08-22, P8). Ids are validated so an all-invalid
      // `layers=` list becomes [] and the preset fallback engages, the same
      // resolution the initial load applies to the same URL.
      const parsed = parseHash();
      onLayerRestore(
        validateLayerIds(resolveAliases(parsed.layers ?? [])),
        parsed.preset
      );
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [mapRef, onLayerRestore, onMountedPath]);

  // Update URL on layer/preset change (pushState for back-nav)
  useEffect(() => {
    const key = layerKey(enabledLayers, activePreset);

    // First run: seed the baseline from the URL/storage-resolved initial layers,
    // NOT the pre-hydration default. useLayerState hydrates layers in a post-mount
    // effect (a second render); seeding to the resolved value means that hydration
    // render matches the baseline and does NOT push a spurious history entry.
    // Without this, opening a shared "#layers=" link traps the Back button.
    if (!lastLayerHash.current) {
      const layers = resolveInitialLayers();
      const preset = computeActivePreset(layers);
      lastLayerHash.current = layerKey(layers, preset);
      shown.current = { layers, preset };
      return;
    }

    if (key === lastLayerHash.current) return;
    lastLayerHash.current = key;
    const left = shown.current;
    shown.current = { layers: enabledLayers, preset: activePreset };

    const instance = mapRef.current?.getMap();
    if (!instance || !onMountedPath()) return;

    // Rewrite the entry being left with what it was showing, so Back returns to
    // that and not to a guess, then push the new state.
    window.history.replaceState(
      null,
      "",
      `#${hashFor(instance, left.layers, left.preset)}`
    );
    window.history.pushState(
      null,
      "",
      `#${hashFor(instance, enabledLayers, activePreset)}`
    );
  }, [enabledLayers, activePreset, mapRef, hashFor, onMountedPath]);

  /** Get the full shareable URL with current state */
  const getShareUrl = useCallback((): string => {
    const instance = mapRef.current?.getMap();
    if (!instance) {
      return window.location.href;
    }

    return `${window.location.origin}${window.location.pathname}#${hashFor(instance, enabledLayers, activePreset)}`;
  }, [mapRef, enabledLayers, activePreset, hashFor]);

  /** The "report a bug" mail body for what is on screen. */
  const getBugReportBody = useCallback((): string => {
    const instance = mapRef.current?.getMap();
    return bugReportBody({
      camera: instance
        ? {
            ...writtenPosition(instance.getCenter(), locate.current),
            zoom: instance.getZoom(),
          }
        : null,
      layers: enabledLayers,
      preset: activePreset,
      userAgent: navigator.userAgent,
      url: window.location.href,
    });
  }, [mapRef, enabledLayers, activePreset]);

  return { getShareUrl, getBugReportBody, recordFix };
}
