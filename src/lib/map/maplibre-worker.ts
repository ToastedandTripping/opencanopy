import { setWorkerUrl } from "maplibre-gl";

// maplibre-gl 6 locates its worker via import.meta.url, which the Next bundle
// rewrites to the page URL ("Worker failed to load", blank map). Hand the
// bundler a static asset reference instead so it emits and links the worker.
// Every component that mounts a map imports this module.
if (typeof window !== "undefined") {
  setWorkerUrl(
    new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href,
  );
}
