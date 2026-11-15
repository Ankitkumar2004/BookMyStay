# Operations Runbook

This runbook covers day-to-day operations, incident response, backup/restore, rollback, and performance diagnostics for the Hotel Booking Platform.

---

## Table of Contents

- [Service Management](#service-management)
- [Health Checks](#health-checks)
- [Log Inspection](#log-inspection)
- [Backup Procedures](#backup-procedures)
- [Restore Procedures](#restore-procedures)
- [Rollback Procedure](#rollback-procedure)
- [Troubleshooting](#troubleshooting)
- [Performance](#performance)
- [Concurrency Verification](#concurrency-verification)
- [Security Operations](#security-operations)

---

## Service Management

### Start All Services

```bash
docker compose up -d
```

Starts all four containers (`db`, `backend`, `frontend`, `nginx`) in detached mode. Docker Compose respects dependency order: PostgreSQL becomes healthy before the backend starts.

### Start and Rebuild (after code changes)

```bash
docker compose up -d --build
```

### Stop All Services

```bash
# Stop and remove containers; named volumes (pgdata) are preserved
docker compose down

# Stop, remove containers AND volumes (data loss — use with caution)
docker compose down -v
```

### Restart a Single Service

```bash
docker compose restart backend
docker compose restart nginx
docker compose restart db
docker compose restart frontend
```

### View Running Containers

```bash
docker compose ps
```

Expected healthy output:

```
NAME                STATUS          PORTS
hotel-db-1          Up (healthy)    5432/tcp
hotel-backend-1     Up (healthy)    8000/tcp
hotel-frontend-1    Up              80/tcp
hotel-nginx-1       Up (healthy)    0.0.0.0:80->80/tcp, 0.0.0.0:443->443/tcp
```

### View Resource Usage

```bash
docker stats --no-stream
```

---

## Health Checks

### Liveness Check

Tests that the backend process is running and responsive. No database I/O.

```bash
curl http://localhost/health
```

Expected response `200 OK`:

```json
{
  "status": "ok",
  "version": "1.0.0",
  "uptime_seconds": 3842.7
}
```

### Readiness Check

Tests that the backend can reach PostgreSQL. Used by load balancers and orchestration systems to gate traffic.

```bash
curl http://localhost/ready
```

Expected response `200 OK` (healthy):

```json
{
  "status": "ok",
  "database": "ok"
}
```

Unhealthy response `503 Service Unavailable`:

```json
{
  "status": "error",
  "database": "error"
}
```

### Direct Backend Health (bypassing Nginx)

```bash
curl http://localhost:8000/health
curl http://localhost:8000/ready
```

Useful for diagnosing whether a problem is in Nginx or in FastAPI.

### Check All Container Health Statuses

```bash
docker compose ps
docker inspect --format='{{.Name}}: {{.State.Health.Status}}' $(docker compose ps -q)
```

---

## Log Inspection

### Follow Live Logs for a Service

```bash
docker compose logs -f backend
docker compose logs -f db
docker compose logs -f nginx
```

### Tail Recent Logs

```bash
# Last 100 lines from Nginx
docker compose logs --tail=100 nginx

# Last 50 lines from backend
docker compose logs backend --tail=50
```

### Pretty-Print Structured Backend Logs (JSON)

The backend emits one JSON object per request line. Pipe through Python to pretty-print:

```bash
docker compose logs backend \
  | grep '"status_code"' \
  | python3 -c "import sys,json; [print(json.dumps(json.loads(l), indent=2)) for l in sys.stdin]"
```

Example output:

```json
{
  "request_id": "a3f1e2c4-...",
  "timestamp": "2026-11-13T17:05:12.345Z",
  "method": "POST",
  "path": "/api/reservations",
  "status_code": 201,
  "latency_ms": 14.2
}
```

### Filter for HTTP Errors (4xx / 5xx)

```bash
docker compose logs backend | grep '"status_code": [45]'
```

### Follow Live Request Logs (key fields only)

```bash
docker compose logs -f backend 2>&1 \
  | grep -E '"(method|path|status_code|latency_ms)"'
```

### Search for a Specific Reservation Reference

```bash
docker compose logs backend | grep "BK-2027-0001"
```

### Nginx Access Logs

```bash
docker compose exec nginx cat /var/log/nginx/access.log | tail -50
docker compose exec nginx tail -f /var/log/nginx/access.log
```

### Nginx Error Logs

```bash
docker compose exec nginx cat /var/log/nginx/error.log
```

---

## Backup Procedures

> **Tip:** Make the backup scripts executable once after cloning:  
> `chmod +x scripts/backup_db.sh scripts/restore_db.sh scripts/rollback.sh`

### Manual Backup

```bash
# Linux / macOS
./scripts/backup_db.sh

# Windows PowerShell
.\scripts\backup_db.ps1
```

The script connects to the running `db` container via `pg_dump`, compresses the output with gzip, and writes the file to the `backups/` directory.

Output file format: `backups/hotel_db_YYYYMMDD_HHMMSS.sql.gz`

Example:

```
Creating backup...
Backup saved: backups/hotel_db_20261113_020000.sql.gz (42K)
```

### List Existing Backups

```bash
ls -lh backups/
```

```
-rw-r--r-- 1 user user  42K Nov 13 02:00 hotel_db_20261113_020000.sql.gz
-rw-r--r-- 1 user user  41K Nov 12 02:00 hotel_db_20261112_020000.sql.gz
```

### Scheduled Nightly Backup (cron)

Add the following to the crontab of the user running Docker (`crontab -e`):

```cron
# Run backup at 02:00 every night
0 2 * * * /path/to/Cloud_Deployment_and_CI_CD_Hotel_Booking_Platform/scripts/backup_db.sh >> /var/log/hotel-backup.log 2>&1
```

Replace `/path/to/` with the actual absolute path to the project directory.

### Verify a Backup File

```bash
# Check the gzip archive is not corrupt
gzip -t backups/hotel_db_20261113_020000.sql.gz && echo "OK"

# Inspect the SQL content (first 20 lines)
gzip -dc backups/hotel_db_20261113_020000.sql.gz | head -20
```

---

## Restore Procedures

> [!CAUTION]
> **Data-destructive operation.** The restore script drops and recreates the `hotel_db` database. All data not captured in the backup file will be permanently lost.

### Full Restore from a Backup File

```bash
# Linux / macOS
./scripts/restore_db.sh backups/hotel_db_20261113_020000.sql.gz

# Windows PowerShell
.\scripts\restore_db.ps1 -BackupFile backups\hotel_db_20261113_020000.sql
```

The script will:
1. Decompress the `.sql.gz` file
2. Connect to the running `db` container
3. Drop the existing `hotel_db` database
4. Create a fresh `hotel_db` database
5. Load the SQL dump

### Verify the Restore

```bash
# Check database connectivity and backend health
curl http://localhost/ready
# Expected: {"status":"ok","database":"ok"}

# Check the most recent database logs
docker compose logs db --tail=20

# Count rooms to confirm seed data is present
docker compose exec db psql -U hotel -d hotel_db -c "SELECT room_type, COUNT(*) FROM rooms GROUP BY room_type;"
```

Expected output:

```
 room_type | count
-----------+-------
 Deluxe    |     4
 Standard  |     5
 Suite     |     3
(3 rows)
```

---

## Rollback Procedure

Use this procedure to revert a backend or frontend service to a previously deployed Docker image.

### Step 1: Identify Available Image Tags

```bash
# Local images
docker images | grep hotel

# Images in the registry (requires docker login to ghcr.io)
# ghcr.io/<owner>/<repo>/backend:<tag>
```

Look for `sha-` prefixed tags which correspond to specific Git commits:

```
ghcr.io/org/repo/backend   sha-abc1234   ...
ghcr.io/org/repo/backend   sha-def5678   ...
ghcr.io/org/repo/backend   latest        ...
```

### Step 2: Run the Rollback Script

```bash
# Linux / macOS
./scripts/rollback.sh sha-abc1234 backend

# Windows PowerShell
.\scripts\rollback.ps1 -TargetTag sha-abc1234 -Service backend
```

Arguments:
1. `sha-abc1234` — the image tag to roll back to
2. `backend` — the service to roll back (`backend` or `frontend`)

### What the Script Does

1. Creates `docker-compose.override.yml` pinning the named service to the specified image tag
2. Runs `docker compose up -d` to redeploy only the affected service
3. Polls `GET /health` every 5 seconds for up to 60 seconds
4. Polls `GET /ready` to confirm database connectivity
5. Exits `0` on success; exits `1` and prints an error on timeout

### Step 3: Verify Rollback Success

```bash
curl http://localhost/health
# Expected: {"status":"ok","version":"...","uptime_seconds":...}

curl http://localhost/ready
# Expected: {"status":"ok","database":"ok"}

docker compose ps
# backend should show "Up (healthy)"
```

### Step 4: Clean Up After a Successful Rollback

The override file pins the image; remove it after the incident is resolved and you are ready to re-deploy normally:

```bash
rm docker-compose.override.yml
```

---

## Troubleshooting

### Backend Fails to Start

**Symptoms:** `hotel-backend-1` shows `Exit 1` or stays in an unhealthy state.

**Diagnosis steps:**

```bash
# 1. Check if PostgreSQL is healthy
docker compose ps db
# Should show: Up (healthy)

# 2. Verify DATABASE_URL is set correctly inside the backend container
docker compose exec backend env | grep DATABASE

# 3. Read the backend startup logs
docker compose logs backend --tail=50

# 4. Test DB reachability from the backend container
docker compose exec backend python3 -c "
import asyncio, asyncpg, os
async def main():
    conn = await asyncpg.connect(os.environ['DATABASE_URL'].replace('+asyncpg',''))
    print(await conn.fetchval('SELECT 1'))
asyncio.run(main())
"
```

**Common causes:**

| Cause | Fix |
|---|---|
| DB not yet healthy when backend started | `docker compose restart backend` after DB is healthy |
| Wrong `DATABASE_URL` | Check `.env` and `docker-compose.yml` environment block |
| Missing Python dependency | Rebuild: `docker compose build backend` |

---

### 409 Conflict on Booking

**Symptoms:** `POST /api/reservations` returns `409 Conflict`.

**This is expected behaviour under concurrent load.** The PostgreSQL row-level locking (`FOR UPDATE SKIP LOCKED`) is working correctly. Two simultaneous requests for the same room cannot both succeed.

**Resolution for clients:**
- Retry the request with the same room (if available) or choose a different room.
- The availability endpoint (`GET /api/rooms/availability`) reflects real-time availability.

**If you receive 409 without concurrent load:**
- The room may already have a confirmed reservation for those dates.
- Check with: `docker compose exec db psql -U hotel -d hotel_db -c "SELECT * FROM reservations WHERE room_id=<id> AND status='confirmed';"`

---

### Database Connection Errors

**Symptoms:** `/ready` returns `{"status":"error","database":"error"}`, or the backend logs show connection refused / timeout errors.

```bash
# 1. Check DB container state
docker compose ps db

# 2. Check DB logs for errors
docker compose logs db --tail=30

# 3. Run pg_isready from within the db container
docker compose exec db pg_isready -U hotel -d hotel_db

# 4. Restart the database if it is in a failed state
docker compose restart db

# 5. Wait for healthy, then restart backend
docker compose logs -f db &   # watch logs
docker compose restart backend
```

---

### SSL Certificate Errors

**Symptoms:** Browser shows certificate warning; `curl -k` works but `curl` (without `-k`) fails.

```bash
# Regenerate the self-signed certificate
./scripts/generate-ssl.sh

# Reload Nginx with the new certificate
docker compose restart nginx

# Verify certificate details
openssl x509 -in nginx/ssl/server.crt -noout -subject -dates
```

For production, replace the self-signed cert with one from Let's Encrypt or another CA, and mount it at the paths specified by `SSL_CERT_PATH` and `SSL_KEY_PATH` in your `.env`.

---

### Nginx 502 Bad Gateway

**Symptoms:** Browser or curl receives `502 Bad Gateway` from Nginx.

```bash
# 1. Check if backend is responding directly (bypassing Nginx)
curl http://localhost:8000/health

# 2. Read backend logs for panics or errors
docker compose logs backend --tail=30

# 3. Read Nginx error logs
docker compose exec nginx cat /var/log/nginx/error.log | tail -20

# 4. Restart backend
docker compose restart backend

# 5. If backend is healthy but Nginx still 502s, restart Nginx
docker compose restart nginx
```

---

### Nginx 429 Too Many Requests

**Symptoms:** API calls return `429 Too Many Requests` under high load.

The Nginx rate limit is configured to **20 req/s per IP with a burst of 50**. This is intentional.

```bash
# Check the rate limit zone configuration
grep -A3 "limit_req_zone" nginx/nginx.conf

# Adjust the rate in nginx/nginx.conf if needed (requires Nginx restart)
# rate=20r/s → rate=50r/s
docker compose restart nginx
```

---

### Frontend Not Loading

**Symptoms:** Browser shows blank page or 502 on `https://localhost`.

```bash
# 1. Check frontend container status
docker compose ps frontend

# 2. Check frontend logs
docker compose logs frontend --tail=30

# 3. Verify frontend container is serving on port 80
docker compose exec frontend curl -s http://localhost/ | head -5

# 4. Restart frontend
docker compose restart frontend

# 5. Rebuild if static assets are stale
docker compose build frontend && docker compose up -d frontend
```

---

## Performance

### Check Active Database Connections

```bash
docker compose exec db psql -U hotel -d hotel_db -c \
  "SELECT count(*) FROM pg_stat_activity WHERE state='active';"
```

### Check Long-Running Queries

```bash
docker compose exec db psql -U hotel -d hotel_db -c \
  "SELECT pid, now() - query_start AS duration, state, query
   FROM pg_stat_activity
   WHERE state = 'active'
   ORDER BY duration DESC;"
```

Queries running for more than a few seconds may indicate a lock contention issue or a missing index.

### Check Lock Wait Events

```bash
docker compose exec db psql -U hotel -d hotel_db -c \
  "SELECT pid, wait_event_type, wait_event, query
   FROM pg_stat_activity
   WHERE wait_event_type = 'Lock';"
```

### Check Table Sizes

```bash
docker compose exec db psql -U hotel -d hotel_db -c \
  "SELECT relname AS table, pg_size_pretty(pg_total_relation_size(relid)) AS size
   FROM pg_catalog.pg_statio_user_tables
   ORDER BY pg_total_relation_size(relid) DESC;"
```

### Check Index Usage

```bash
docker compose exec db psql -U hotel -d hotel_db -c \
  "SELECT relname, indexrelname, idx_scan, idx_tup_read, idx_tup_fetch
   FROM pg_stat_user_indexes
   ORDER BY idx_scan DESC;"
```

### Kill a Blocking Query

```bash
# Terminate a specific backend PID (safe — rolls back the transaction)
docker compose exec db psql -U hotel -d hotel_db -c "SELECT pg_terminate_backend(<pid>);"
```

---

## Concurrency Verification

Verify that the row-level locking mechanism is working correctly by firing 10 simultaneous booking requests for the same room on the same dates.

```bash
# 1. Ensure the full stack is running
docker compose up -d

# 2. Install httpx (async HTTP client used by the test script)
pip install httpx

# 3. Run the concurrency test
python3 scripts/test_concurrency.py
```

**Expected output:**

```
Firing 10 concurrent requests for room 101 on 2027-06-01 → 2027-06-03 ...
  201 Created  →  BK-2027-0001
  409 Conflict →  Room is currently being booked by someone else or does not exist.
  409 Conflict →  Room is already booked for the requested dates.
  409 Conflict →  Room is currently being booked by someone else or does not exist.
  ... (6 more 409s)

Results: 1 success, 9 conflicts — row-level locking is working correctly ✓
```

**If you see more than 1 `201 Created`:** the locking mechanism is not operating correctly. Check that:
- The database is PostgreSQL (not SQLite, which does not support `FOR UPDATE SKIP LOCKED`)
- The `DATABASE_URL` uses the `postgresql+asyncpg://` scheme
- The backend is not behind a connection pool that reuses connections across transactions

---

## Security Operations

### Rotating the Application Secret Key

The `SECRET_KEY` environment variable is used for signing session tokens and other security-sensitive operations.

```bash
# 1. Generate a new cryptographically secure key
openssl rand -hex 32

# 2. Update SECRET_KEY in .env with the new value

# 3. Redeploy backend without rebuilding the image
docker compose up -d --no-build backend

# 4. Verify the backend restarted successfully
curl http://localhost/health
```

> [!WARNING]
> Rotating the secret key will invalidate any existing signed tokens. Users will need to re-authenticate.

### Updating SSL Certificates

```bash
# Regenerate the self-signed certificate (development/testing only)
./scripts/generate-ssl.sh

# Or, copy a new certificate from a trusted CA:
cp /path/to/fullchain.pem nginx/ssl/server.crt
cp /path/to/privkey.pem   nginx/ssl/server.key

# Reload Nginx with the new certificate (zero-downtime)
docker compose restart nginx

# Verify the certificate is active
echo | openssl s_client -connect localhost:443 2>/dev/null | openssl x509 -noout -subject -dates
```

### Scanning Container Images for CVEs

**Using GitHub Actions (automatic):** Every push to `main` triggers a Trivy scan. The build fails on CRITICAL or HIGH severity findings. See `.github/workflows/ci-cd.yml`.

**Manual scan locally:**

```bash
# Pull the latest Trivy scanner
docker pull aquasec/trivy:latest

# Scan the backend image
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  aquasec/trivy image hotel-booking-backend:latest

# Scan the frontend image
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  aquasec/trivy image hotel-booking-frontend:latest

# Scan only CRITICAL and HIGH, ignore unfixed
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  aquasec/trivy image \
    --severity CRITICAL,HIGH \
    --ignore-unfixed \
    hotel-booking-backend:latest
```

### Verifying Rate Limiting Is Active

```bash
# Send 60 rapid requests and count 429 responses
for i in $(seq 1 60); do
  curl -sk -o /dev/null -w "%{http_code}\n" "https://localhost/api/rooms/availability?check_in=2027-01-01&check_out=2027-01-05"
done | sort | uniq -c
```

You should see a mix of `200` and `429` responses, confirming the Nginx rate limit zone (20 req/s, burst 50) is enforced.

### Checking Database User Permissions

The application connects as the `hotel` user, which should have minimal required privileges:

```bash
docker compose exec db psql -U hotel -d hotel_db -c \
  "SELECT grantee, privilege_type, table_name
   FROM information_schema.role_table_grants
   WHERE grantee = 'hotel'
   ORDER BY table_name, privilege_type;"
```

---

## Quick Reference Card

| Task | Command |
|---|---|
| Start all | `docker compose up -d` |
| Stop all | `docker compose down` |
| Rebuild & start | `docker compose up -d --build` |
| Health check | `curl http://localhost/health` |
| Readiness check | `curl http://localhost/ready` |
| Backend logs | `docker compose logs -f backend` |
| DB shell | `docker compose exec db psql -U hotel -d hotel_db` |
| Backup | `./scripts/backup_db.sh` |
| Restore | `./scripts/restore_db.sh backups/<file>.sql.gz` |
| Rollback | `./scripts/rollback.sh sha-<tag> backend` |
| Concurrency test | `python3 scripts/test_concurrency.py` |
| CVE scan | `docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy image hotel-booking-backend:latest` |
| New secret key | `openssl rand -hex 32` |
| Regen SSL cert | `./scripts/generate-ssl.sh && docker compose restart nginx` |
