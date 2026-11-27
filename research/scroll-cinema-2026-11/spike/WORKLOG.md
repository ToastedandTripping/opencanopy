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
- 2026-11-27T22:02:45Z Re-capture after adding a separate hillshade DEM source (MapLibre warned that sharing one source with terrain lowers quality) and the GPU-flag fallback. First run's frames were discarded.
- 2026-11-27T22:02:46.344Z capture load gate: 1-min load 2.54, under 8, starting.
- 2026-11-27T22:03:02.946Z WebGL renderer: {"vendor":"Google Inc. (Google)","renderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)","version":"WebGL 2.0 (OpenGL ES 3.0 Chromium)","maplibre":"5.21.0"} (launch args: ["--use-angle=gl","--enable-gpu","--ignore-gpu-blocklist"])
  (software rasteriser: acceptable for pre-rendering, logged as such)
- 2026-11-27T22:05:33.468Z capture OK: 24 frames, total 167016 ms, mean wait 5304 ms, max 14318 ms, map errors 0.

## Run results (sample, 2026-11-27)

- Capture run 1 (cold cache, GPU flags): 24 frames OK, mean wait 10,570 ms, max 29,044 ms (frame 0, cold). One `pageerror: Could not compile fragment shader` in MapLibre's terrain depth-and-coords pass (pointer picking, not drawn) followed by a lost context; frames rendered correctly afterwards. Reproduced in isolation: the error appears only with `--use-angle=gl --enable-gpu --ignore-gpu-blocklist`; with default flags or `--use-angle=swiftshader` there is no error, and the reported renderer is SwiftShader in all three cases. There is no hardware GPU reachable from headless Chromium here. Frames from run 1 were discarded.
- capture.mjs now launches with the GPU flags, warms on the first frame, and relaunches with Chromium defaults if a page error, shader or context error appears during warm-up; any page error during a frame's wait counts as a gate miss (retry once, then fail).
- Capture run 2 (warm proxy cache, separate hillshade DEM source): 24 frames OK, 0 retries, 0 map errors, 0 console errors. Renderer: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver), WebGL 2.0. Total 167,016 ms; mean wait 5,304 ms; max 14,318 ms.
- Encode: hi 24 frames 881,224 bytes (mean 36,717, max 46,366). lo 12 frames 277,636 bytes (mean 23,136, max 30,198).
- Player, headless Chromium 390x844 at DPR 2.625, served from 127.0.0.1:8787: hi tier transferred 938,064 bytes before the first scroll by Resource Timing (928,764 by Playwright response bodies). The act is within one viewport of the top, so the whole 24-frame ladder loaded before any scroll; the 1.7 MB pre-scroll frame cap never bit. lo tier: 330,876 bytes. Reduced motion: 229,230 bytes total, act hidden, five stills (frames 0, 6, 12, 17, 23) with year and hectares, final sentence written as text.
- Sticky canvas did NOT blank in headless page screenshots; the step shots are page screenshots, and each has a `-canvas.png` from canvas.toDataURL beside it as a second witness.
- Bug found and fixed: at the end of travel p came out 0.9998 (sub-pixel scroll), floor() held the player on frame 22. progress() now returns 1 when under a pixel from the end.
- Bug found and fixed: in the lo tier (even frames only) the overlay showed frame 23's year (2025) over frame 22's picture (2023). The year and hectares now follow the frame actually drawn. After the fix, every step in both tiers shows the year of the drawn frame.
- CTA built from the last frame: https://opencanopy.ca/map#lat=48.6500&lng=-124.5500&z=11.2&layers=forest-age

## What the frames show (read by eye: contact.png, f0000, f0012, f0023, player shots)

- Every frame I looked at is fully painted: no blank tiles, no half-loaded DEM, no low-res terrain patches at either the pitched or the top-down end.
- Terrain reads clearly. At pitch 70 the ridges stand up to the horizon; at pitch 0 the hillshade still carries the valley structure.
- Cutblocks are draped on the slopes: at pitch 70 to 30 the red polygons bend over the ridgelines rather than floating flat.
- Water: the Strait and the lakes read as flat dark #0b0d0b, the coastline is crisp, and with water above the hillshade there is no bathymetry relief showing through.
- No tile seams visible in the hillshade or the fills.
- The pitched frames show a dark band of sky above the horizon in the page colour, so no seam against the page.
- Honesty notes for the real data, not sample defects as such:
  1. Overlapping cutblock polygons double-paint at 0.85 opacity (lighter and darker reds where they overlap, visible in f0023). The real logged.geojson must be dissolved, or the layer needs fill-opacity 1, or the overlap reads as "logged twice".
  2. The sample is clipped to the box, so the pitched frames show bare land outside it. That bare land is the clip, not an absence of logging. The real data must cover everything the camera can see, horizon included, or the frames lie by omission.
  3. Sample recordStart is 1991 but the frames start at 1990, so frame 0 reads "0 hectares logged since 1991". The real series needs recordStart at or before the first frame year.
  4. Sample hectares are planned gross block area, not dissolved; do not reuse the number.
- Server PID stopped by PID at the end of the run. The proxy cache in .cache/ holds every DEM and OFM tile these 24 frames needed, so a re-render of the same frames works offline (OFFLINE=1 node serve.mjs).
