#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

# Upload the local PMTiles file to R2 with the filename expected by registry.ts.
# Verifies the upload with HEAD + Range requests before reporting success.

# 1. Read the expected PMTiles filename from registry.ts (anchored to declaration)
PMTILES_FILE=$(grep '^export const PMTILES_URL' src/lib/layers/registry.ts | grep -oP 'opencanopy-v\d+\.pmtiles')
if [[ -z "$PMTILES_FILE" ]]; then
  echo "ERROR: Could not parse PMTiles filename from registry.ts"
  exit 1
fi

LOCAL_FILE="data/tiles/opencanopy.pmtiles"
R2_BUCKET="opencanopy-tiles"

# R2 origin comes from the single source of truth (src/lib/r2-config.ts) so a
# bucket move is one edit, per ARCHITECTURE.md ("never inline an R2 URL").
R2_PUBLIC_BASE=$(grep '^export const R2_PUBLIC_BASE' src/lib/r2-config.ts | grep -oP 'https://[^"]+')
if [[ -z "$R2_PUBLIC_BASE" ]]; then
  echo "ERROR: Could not parse R2_PUBLIC_BASE from src/lib/r2-config.ts"
  exit 1
fi
PUBLIC_URL="${R2_PUBLIC_BASE}/${PMTILES_FILE}"

# 2. Verify local file exists
if [[ ! -f "$LOCAL_FILE" ]]; then
  echo "ERROR: Local PMTiles not found at $LOCAL_FILE"
  echo "Run 'npm run build-tiles:v2' first."
  exit 1
fi

LOCAL_SIZE=$(stat -c%s "$LOCAL_FILE")

# 3. The archive is public: open every tile and refuse one that holds more than
#    the layers in src/lib/layers/archive-layers.json.
if ! python3 scripts/filter-public-tiles.py --check "$LOCAL_FILE"; then
  echo "ERROR: $LOCAL_FILE is not fit to publish. Run it through scripts/filter-public-tiles.py first."
  exit 1
fi

# 4. Never replace a published version. Browsers hold byte ranges of the old one,
#    so a changed archive needs a new number in registry.ts.
REMOTE_HEAD=$(curl -sI "$PUBLIC_URL" | tr -d '\r')
REMOTE_STATUS=$(awk 'NR==1 {print $2}' <<<"$REMOTE_HEAD")
if [[ "$REMOTE_STATUS" == "200" ]]; then
  REMOTE_SIZE=$(awk 'tolower($1)=="content-length:" {print $2}' <<<"$REMOTE_HEAD")
  if [[ "$REMOTE_SIZE" == "$LOCAL_SIZE" ]]; then
    echo "==> $PMTILES_FILE already on R2 with matching size ($((LOCAL_SIZE / 1048576))MB). Skipping upload."
    exit 0
  fi
  echo "ERROR: a different $PMTILES_FILE is already published. Give the new archive a new number."
  exit 1
elif [[ "$REMOTE_STATUS" != "404" ]]; then
  echo "ERROR: could not tell whether $PMTILES_FILE is published (HTTP ${REMOTE_STATUS:-none})."
  exit 1
fi

echo "==> Uploading $LOCAL_FILE as $PMTILES_FILE ($((LOCAL_SIZE / 1048576))MB)..."

# 5. Upload to R2 via rclone (supports multipart for files >300MB)
#    rclone remote "r2" must be configured with R2 S3-compatible credentials
rclone copyto "$LOCAL_FILE" "r2:${R2_BUCKET}/${PMTILES_FILE}" --progress

# 6. Wait for CDN propagation
echo "==> Waiting 10s for CDN propagation..."
sleep 10

# 7. Verify upload — HEAD request, check 200
echo "==> Verifying upload..."
HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" --head "$PUBLIC_URL")
if [[ "$HTTP_STATUS" != "200" ]]; then
  echo "ERROR: Upload verification failed. $PUBLIC_URL returned HTTP $HTTP_STATUS"
  exit 1
fi

# 8. Verify range requests work (PMTiles requires HTTP Range)
RANGE_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -H "Range: bytes=0-511" "$PUBLIC_URL")
if [[ "$RANGE_STATUS" != "206" ]]; then
  echo "WARN: Range request returned $RANGE_STATUS (expected 206). PMTiles may not work."
fi

echo "==> Verified: $PUBLIC_URL is live (HTTP $HTTP_STATUS, Range $RANGE_STATUS)"
