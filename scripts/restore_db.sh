#!/bin/bash
set -e

BACKUP_FILE="${1:?Usage: restore_db.sh <backup_file.sql.gz>}"

if [ ! -f "${BACKUP_FILE}" ]; then
  echo "ERROR: Backup file not found: ${BACKUP_FILE}"
  exit 1
fi

echo "[$(date -Iseconds)] Restoring from ${BACKUP_FILE}"

DB_CONTAINER=$(docker compose ps -q db)

if [ -z "${DB_CONTAINER}" ]; then
  echo "[$(date -Iseconds)] ERROR: db container is not running (docker compose ps -q db returned empty)"
  exit 1
fi

echo "[$(date -Iseconds)] Dropping existing database (terminating active connections)..."
docker exec "${DB_CONTAINER}" psql -U hotel -d postgres -c "DROP DATABASE IF EXISTS hotel_db WITH (FORCE);"

echo "[$(date -Iseconds)] Creating fresh database..."
docker exec "${DB_CONTAINER}" psql -U hotel -d postgres -c "CREATE DATABASE hotel_db;"

echo "[$(date -Iseconds)] Restoring data..."
gunzip -c "${BACKUP_FILE}" | docker exec -i "${DB_CONTAINER}" psql -U hotel -d hotel_db

echo "[$(date -Iseconds)] Restore complete"
