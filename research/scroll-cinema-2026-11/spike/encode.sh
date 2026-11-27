#!/usr/bin/env bash
# Encodes out/frames/f*.png to WebP tiers and builds a contact sheet.
#   hi: out/webp/hi/fNNNN.webp  720x1280 q72, every frame
#   lo: out/webp/lo/fNNNN.webp  540x960  q65, even frames only, plus the LAST frame always
#       (the hand-over frame must exist in the lo tier; file keeps its original index)
#   out/contact.png: every 6th frame (plus the last), tiled, frame index drawn in the corner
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
lastb="$(basename "${frames[$((n-1))]}" .png)"
lastidx=$((10#${lastb#f}))

for f in "${frames[@]}"; do
  b="$(basename "$f" .png)"
  idx=$((10#${b#f}))
  "$FF" -hide_banner -loglevel error -y -i "$f" -vf "scale=720:1280:flags=lanczos" -c:v libwebp -quality 72 -compression_level 6 -preset picture "$HI/$b.webp"
  if [ $((idx % 2)) -eq 0 ] || [ "$idx" -eq "$lastidx" ]; then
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
report "$LO" "lo (540x960 q65, even frames + last)"

# contact sheet: every 6th frame plus the last, 6 columns, thumbnails 180x320, index label
sel=()
for f in "${frames[@]}"; do
  b="$(basename "$f" .png)"; idx=$((10#${b#f}))
  if [ $((idx % 6)) -eq 0 ] || [ "$idx" -eq "$lastidx" ]; then sel+=("$f"); fi
done
k=${#sel[@]}
cols=6
rows=$(( (k + cols - 1) / cols ))
tmp="$(mktemp -d)"
i=0
labels=""
for f in "${sel[@]}"; do
  b="$(basename "$f" .png)"; idx=$((10#${b#f}))
  cp "$f" "$tmp/c$(printf '%04d' $i).png"
  # ffmpeg drawtext cannot read a per-input label list, so stamp each thumbnail first
  "$FF" -hide_banner -loglevel error -y -i "$tmp/c$(printf '%04d' $i).png" \
    -vf "scale=180:320,drawtext=text='$idx':x=6:y=6:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6" \
    "$tmp/t$(printf '%04d' $i).png" 2>/dev/null || \
  "$FF" -hide_banner -loglevel error -y -i "$tmp/c$(printf '%04d' $i).png" -vf "scale=180:320" "$tmp/t$(printf '%04d' $i).png"
  i=$((i+1))
done
"$FF" -hide_banner -loglevel error -y -framerate 1 -i "$tmp/t%04d.png" \
  -vf "tile=${cols}x${rows}:padding=4:margin=4:color=0x0a0a0c" -frames:v 1 "$HERE/out/contact.png"
rm -rf "$tmp"
echo "contact sheet: $HERE/out/contact.png ($k frames, ${cols}x${rows}; every 6th plus the last, index stamped top-left)"
