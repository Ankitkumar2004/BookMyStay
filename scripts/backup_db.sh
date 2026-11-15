#!/bin/bash
set -e

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/hotel_db_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"

echo "[$(date -Iseconds)] Starting backup to ${BACKUP_FILE}"

# Resolve the running db container ID via docker compose
DB_CONTAINER=$(docker compose ps -q db)

if [ -z "${DB_CONTAINER}" ]; then
  echo "[$(date -Iseconds)] ERROR: db container is not running (docker compose ps -q db returned empty)"
  exit 1
fi

docker exec "${DB_CONTAINER}" pg_dump \
  -U hotel \
  -d hotel_db \
  --no-password \
  | gzip > "${BACKUP_FILE}"

echo "[$(date -Iseconds)] Backup complete: ${BACKUP_FILE}"
echo "[$(date -Iseconds)] Size: $(du -sh "${BACKUP_FILE}" | cut -f1)"
