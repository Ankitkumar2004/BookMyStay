#!/bin/bash
set -e

TARGET_TAG="${1:?Usage: rollback.sh <image-tag>}"
SERVICE="${2:-backend}"
HEALTH_URL="${HEALTH_URL:-http://localhost/health}"
READY_URL="${READY_URL:-http://localhost/ready}"
MAX_WAIT=60

echo "[$(date -Iseconds)] Rolling back ${SERVICE} to tag: ${TARGET_TAG}"

# Write a docker-compose override that pins the service to the target image tag
cat > docker-compose.override.yml << EOF
services:
  ${SERVICE}:
    image: ghcr.io/\${GITHUB_REPOSITORY:-hotel/hotel-booking}/${SERVICE}:${TARGET_TAG}
EOF

echo "[$(date -Iseconds)] Restarting ${SERVICE} with override..."
docker compose up -d --no-build "${SERVICE}"

echo "[$(date -Iseconds)] Waiting for /health (max ${MAX_WAIT}s)..."
elapsed=0
until curl -sf "${HEALTH_URL}" > /dev/null 2>&1 || [ "${elapsed}" -ge "${MAX_WAIT}" ]; do
  sleep 2
  elapsed=$((elapsed + 2))
done

if curl -sf "${HEALTH_URL}" > /dev/null 2>&1; then
  echo "[$(date -Iseconds)] /health OK"
else
  echo "[$(date -Iseconds)] ERROR: /health not responding after ${MAX_WAIT}s"
  exit 1
fi

if curl -sf "${READY_URL}" > /dev/null 2>&1; then
  echo "[$(date -Iseconds)] /ready OK — rollback successful"
else
  echo "[$(date -Iseconds)] WARNING: /ready not responding — check DB connectivity"
fi
