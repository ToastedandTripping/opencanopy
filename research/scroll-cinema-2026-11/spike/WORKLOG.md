# Scroll-cinema spike WORKLOG

Started 2026-11-27T21:37:30Z.

- maplibre-gl in /home/leesalo/Projects/opencanopy/node_modules is **5.21.0**, not 6.x as the brief said. Copied maplibre-gl.js/.css into render/vendor/. 5.21 has map.setGlobalStateProperty and the ["global-state", ...] expression, so the style contract holds.
- Initial load average at start: 11.79, 8.85, 6.19.
