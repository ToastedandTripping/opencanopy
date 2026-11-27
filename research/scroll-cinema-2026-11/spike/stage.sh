#!/usr/bin/env bash
# Stages the player as a self-contained static folder (relative paths only):
#   player/series.json, player/frames.json, player/facts.json, player/beats.json,
#   player/hi/*.webp, player/lo/*.webp
# usage: ./stage.sh [--sample]
# Real data: beats.json is a copy of beats.nahmint.json (sentences untouched) and facts.json
# comes from data/facts.json; the sample set keeps the placeholder beats and no facts file.
# Publishing as an artifact: publish player/index.html with files mapping every path above,
# plus player.js, player.css, at the same relative paths.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
prefix=""
[ "${1:-}" = "--sample" ] && prefix="sample-"
P="$HERE/player"
rm -rf "$P/hi" "$P/lo"
cp "$HERE/data/${prefix}series.json" "$P/series.json"
cp "$HERE/data/${prefix}frames.json" "$P/frames.json"
if [ -z "$prefix" ]; then
  cp "$HERE/player/beats.nahmint.json" "$P/beats.json"
  cp "$HERE/data/facts.json" "$P/facts.json"
else
  rm -f "$P/facts.json"
fi
cp -r "$HERE/out/webp/hi" "$P/hi"
cp -r "$HERE/out/webp/lo" "$P/lo"
echo "staged ${prefix:-real} data: $(ls "$P/hi" | wc -l) hi frames, $(ls "$P/lo" | wc -l) lo frames$( [ -z "$prefix" ] && echo ', beats.nahmint.json -> beats.json, facts.json' )"
