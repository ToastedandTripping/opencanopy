#!/usr/bin/env bash
# Encodes out/frames/f*.png to WebP tiers and builds a contact sheet.
#   hi: out/webp/hi/fNNNN.webp  720x1280 q72, every frame
#   lo: out/webp/lo/fNNNN.webp  540x960  q65, even frames only (file keeps its original index)
#   out/contact.png: every 4th frame, tiled
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
FF=/usr/bin/ffmpeg
IN="$HERE/out/frames"
HI="$HERE/out/webp/hi"
LO="$HERE/out/webp/lo"
rm -rf "$HI" "$LO"
mkdir -p "$HI" "$LO"

shopt -s nullglob
frames=("$IN"/f*.png)
n=${#frames[@]}
if [ "$n" -eq 0 ]; then echo "no frames in $IN" >&2; exit 1; fi

for f in "${frames[@]}"; do
  b="$(basename "$f" .png)"
  idx=$((10#${b#f}))
  "$FF" -hide_banner -loglevel error -y -i "$f" -vf "scale=720:1280:flags=lanczos" -c:v libwebp -quality 72 -compression_level 6 -preset picture "$HI/$b.webp"
  if [ $((idx % 2)) -eq 0 ]; then
    "$FF" -hide_banner -loglevel error -y -i "$f" -vf "scale=540:960:flags=lanczos" -c:v libwebp -quality 65 -compression_level 6 -preset picture "$LO/$b.webp"
  fi
done

report() {
  local dir="$1" name="$2"
  # sizes in bytes, one per line
  find "$dir" -name 'f*.webp' -printf '%s\n' | awk -v name="$name" '
    { t += $1; c++; if ($1 > m) m = $1 }
    END { printf "%s: %d frames, total %d bytes (%.2f MB), mean %d bytes, max %d bytes\n", name, c, t, t/1048576, (c ? t/c : 0), m }'
}
report "$HI" "hi (720x1280 q72)"
report "$LO" "lo (540x960 q65, even frames)"

# contact sheet: every 4th frame, 6 columns, thumbnails 180x320
sel=()
for f in "${frames[@]}"; do
  b="$(basename "$f" .png)"; idx=$((10#${b#f}))
  if [ $((idx % 4)) -eq 0 ]; then sel+=("$f"); fi
done
k=${#sel[@]}
cols=6
rows=$(( (k + cols - 1) / cols ))
tmp="$(mktemp -d)"
i=0
for f in "${sel[@]}"; do cp "$f" "$tmp/c$(printf '%04d' $i).png"; i=$((i+1)); done
"$FF" -hide_banner -loglevel error -y -framerate 1 -i "$tmp/c%04d.png" \
  -vf "scale=180:320,drawtext=text='%{eif\:n*4\:d}':x=6:y=6:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6,tile=${cols}x${rows}:padding=4:margin=4:color=0x0b0d0b" \
  -frames:v 1 "$HERE/out/contact.png" 2>/dev/null || \
"$FF" -hide_banner -loglevel error -y -framerate 1 -i "$tmp/c%04d.png" \
  -vf "scale=180:320,tile=${cols}x${rows}:padding=4:margin=4:color=0x0b0d0b" -frames:v 1 "$HERE/out/contact.png"
rm -rf "$tmp"
echo "contact sheet: $HERE/out/contact.png ($k frames, ${cols}x${rows}; label = frame index when drawtext is available)"
