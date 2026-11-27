# Scroll-cinema spike WORKLOG

Started 2026-11-27T21:37:30Z.

- maplibre-gl in /home/leesalo/Projects/opencanopy/node_modules is **5.21.0**, not 6.x as the brief said. Copied maplibre-gl.js/.css into render/vendor/. 5.21 has map.setGlobalStateProperty and the ["global-state", ...] expression, so the style contract holds.
- Initial load average at start: 11.79, 8.85, 6.19.
- 2026-11-27T21:40:14.723Z capture load gate: 1-min load 11.2 > 8, waiting (polling every 60 s).
- Built sample data with build-sample.mjs from cut_sw.ndjson: 6465 read, 2087 undated skipped, 1 >= 2000 ha skipped, 3868 outside the box, 509 kept (polyclip-ts geometric clip to -124.75,48.55,-124.35,48.75). Earliest dated block in the box is 1991, so sample recordStart = 1991. Sample series = cumulative PLANNED_GROSS_BLOCK_AREA (planned, not dissolved, not clipped area): 7,138.73 ha by 2025. SAMPLE ONLY.
- Sample frames: 24, smoothstep camera ease (pitch 70 -> 0, bearing -30 -> 0, zoom 10.2 -> 11.2) over the box centre; year linear 1990 -> 2025 rounded to integer.
- Style choice: background #0b0d0b; a full-coverage background-type "land" layer #586156 at 0.60 (seen colour over #0b0d0b is about #393f38); hillshade (shadow #000, highlight #9aa396 at 0.35 alpha, accent transparent, exaggeration 0.35) ABOVE land; OFM `water` polygons #0b0d0b opaque ABOVE the hillshade, because the terrarium DEM carries bathymetry and the sea floor would otherwise shade; then young, old growth, logged (logged on top). fadeDuration 0 so no tile fades are caught mid-frame.
- Player layout decision: the player is a self-contained folder. stage.sh copies series.json, frames.json and the webp tiers into player/ so every path is relative (artifact-safe). Lo-tier files keep their original index (f0000, f0002, ...).
- Pre-scroll budget mechanism: before the reader's first scroll, frame fetches stop at 1.7 MB of frame bytes (cap only bites on long sequences); the ladder beyond its first pass (frame 0 + every 8th) waits for the IntersectionObserver (rootMargin one viewport).
- 2026-11-27T21:43:14.927Z capture load gate: 1-min load 7.94, under 8, starting.
- 2026-11-27T21:43:29.745Z WebGL renderer: {"vendor":"Google Inc. (Google)","renderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)","version":"WebGL 2.0 (OpenGL ES 3.0 Chromium)","maplibre":"5.21.0"}
  (software rasteriser: acceptable for pre-rendering, logged as such)
- 2026-11-27T21:48:11.195Z capture OK: 24 frames, total 296137 ms, mean wait 10570 ms, max 29044 ms, map errors 0.
