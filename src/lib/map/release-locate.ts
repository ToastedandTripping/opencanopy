import type { MapRef } from "react-map-gl/maplibre";

/**
 * Stop the locate button following the visitor before the page moves the camera
 * itself. Its dot stays and keeps updating.
 *
 * MapLibre drops follow mode only on an untagged `movestart` fired while the map
 * is not zooming, and `flyTo` is already zooming when it fires one, so no flight
 * the page starts would release it: the next position fix would pull the camera
 * back. A jump to where the camera already is does release it.
 */
export function releaseLocate(map: ReturnType<MapRef["getMap"]>): void {
  map.jumpTo({ center: map.getCenter() });
}
