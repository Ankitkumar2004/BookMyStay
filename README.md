# Hotel Booking Platform — Cloud Deployment & CI/CD

> Production-ready hotel reservation system with PostgreSQL row-level locking, FastAPI backend, React frontend, Nginx reverse proxy, and GitHub Actions CI/CD.

## Table of Contents

- [Quick Start](#quick-start)
- [Architecture Overview](#architecture-overview)
- [Environment Configuration](#environment-configuration)
- [Room Categories](#room-categories)
- [API Reference](#api-reference)
- [Development](#development)
- [Testing](#testing)
- [Backup & Recovery](#backup--recovery)
- [Security](#security)

---

## Quick Start

### Prerequisites

- **Docker 24+** and **Docker Compose v2**
- **Node.js 20+** (for local frontend development)
- **Python 3.12+** (for local backend development)
- **OpenSSL** (for generating self-signed SSL certificates)

### 1. Clone & Configure

```bash
git clone <repo-url>
cd Cloud_Deployment_and_CI_CD_Hotel_Booking_Platform

# Copy and configure environment variables
cp .env.example .env
# Edit .env to set your SECRET_KEY and any other values
```

### 2. Generate SSL Certificates

```bash
chmod +x scripts/generate-ssl.sh
./scripts/generate-ssl.sh
```

This generates a self-signed certificate at `nginx/ssl/server.crt` and `nginx/ssl/server.key`.  
For production, replace these with certificates from a trusted CA (e.g. Let's Encrypt).

### 3. Start All Services

```bash
docker compose up -d --build
```

This builds and starts four containers: **db** (PostgreSQL 16), **backend** (FastAPI), **frontend** (React/Vite), and **nginx** (reverse proxy). The database is seeded with 12 rooms automatically on first boot.

### 4. Verify

```bash
# Liveness check (Nginx health passthrough on HTTP)
curl http://localhost/health

# Readiness check (confirms DB connectivity)
curl http://localhost/ready
```

| URL | Description |
|-----|-------------|
| `https://localhost` | React frontend (SPA) |
| `http://localhost:8000/docs` | Swagger UI (FastAPI auto-docs) |
| `http://localhost:8000/redoc` | ReDoc alternative API docs |
| `http://localhost/health` | Nginx → backend liveness probe |
| `http://localhost/ready` | Nginx → backend readiness probe |

> **Note:** Your browser will warn about the self-signed certificate. Accept the security exception, or use a trusted cert in production.

---

## Architecture Overview

```
User Browser
     │
     ▼
Nginx (80/443)  ──── /api/*, /health, /ready ───▶ FastAPI (8000)
     │                                                   │
     │── /* ──▶ Frontend (React SPA, port 80)            │
                                                         ▼
                                                 PostgreSQL (5432)
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full system diagram, request flow sequence, and CI/CD pipeline details.

---

## Environment Configuration

Copy `.env.example` to `.env` before starting. All variables below are read by Docker Compose and the backend application.

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `postgresql+asyncpg://hotel:hotel_pass@db:5432/hotel_db` | Full async DSN for the FastAPI backend (SQLAlchemy + asyncpg) |
| `POSTGRES_DB` | `hotel_db` | PostgreSQL database name (used by the `db` container) |
| `POSTGRES_USER` | `hotel` | PostgreSQL username |
| `POSTGRES_PASSWORD` | `hotel_pass` | PostgreSQL password — **change in production** |
| `APP_VERSION` | `1.0.0` | Version string returned by `/health` |
| `LOG_LEVEL` | `INFO` | Python log level for Uvicorn (`DEBUG`, `INFO`, `WARNING`, `ERROR`) |
| `SECRET_KEY` | `change-me-in-production-use-openssl-rand-hex-32` | Application secret — **must be changed** — generate with `openssl rand -hex 32` |
| `NGINX_HOST` | `localhost` | Hostname used in Nginx server configuration |
| `SSL_CERT_PATH` | `/etc/nginx/ssl/server.crt` | Path to TLS certificate inside the Nginx container |
| `SSL_KEY_PATH` | `/etc/nginx/ssl/server.key` | Path to TLS private key inside the Nginx container |

> **Security:** Never commit a `.env` file containing real credentials to version control. The `.env.example` file contains only safe placeholder values.

---

## Room Categories

The database is seeded with 12 rooms across three categories on first startup.

| Category | Rooms | Floor | Nightly Rate | Capacity | Amenities |
|---|---|---|---|---|---|
| **Standard** | 101–105 (5 rooms) | 1 | $120 / night | 2 guests | WiFi, TV, Air conditioning |
| **Deluxe** | 201–204 (4 rooms) | 2 | $220 / night | 2–3 guests | WiFi, TV, Mini bar, City view, King bed |
| **Suite** | 301–303 (3 rooms) | 3 | $450 / night | 4 guests | WiFi, TV, Mini bar, Panoramic view, Jacuzzi, Butler service, King bed |

---

## API Reference

Base URL (via Nginx): `https://localhost`  
Direct backend URL (bypass Nginx): `http://localhost:8000`

All API routes are prefixed with `/api`. Interactive docs are available at `http://localhost:8000/docs`.

---

### `GET /api/rooms/availability`

Returns rooms that have no overlapping confirmed reservations for the requested date range.

**Query Parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| `check_in` | `YYYY-MM-DD` | ✅ | Check-in date (must not be in the past) |
| `check_out` | `YYYY-MM-DD` | ✅ | Check-out date (must be after `check_in`) |
| `room_type` | `string` | ❌ | Filter by type: `Standard`, `Deluxe`, or `Suite` |

**Example Request**

```bash
curl "https://localhost/api/rooms/availability?check_in=2027-01-10&check_out=2027-01-15&room_type=Deluxe" \
  -k
```

**Example Response** `200 OK`

```json
[
  {
    "id": 6,
    "room_number": "201",
    "room_type": "Deluxe",
    "floor": 2,
    "nightly_rate": 220.0,
    "capacity": 2,
    "amenities": ["WiFi", "TV", "Mini bar", "City view", "King bed"],
    "is_active": true
  },
  {
    "id": 7,
    "room_number": "202",
    "room_type": "Deluxe",
    "floor": 2,
    "nightly_rate": 220.0,
    "capacity": 2,
    "amenities": ["WiFi", "TV", "Mini bar", "City view", "King bed"],
    "is_active": true
  }
]
```

---

### `POST /api/reservations`

Creates a new reservation. Uses PostgreSQL `SELECT ... FOR UPDATE SKIP LOCKED` to prevent double-booking under concurrent load. Returns `409 Conflict` if the room is already locked or booked for the requested dates.

**Request Body**

```json
{
  "room_id": 6,
  "guest_name": "Jane Smith",
  "guest_email": "jane.smith@example.com",
  "check_in": "2027-01-10",
  "check_out": "2027-01-15"
}
```

**Example Request**

```bash
curl -X POST https://localhost/api/reservations \
  -k \
  -H "Content-Type: application/json" \
  -d '{
    "room_id": 6,
    "guest_name": "Jane Smith",
    "guest_email": "jane.smith@example.com",
    "check_in": "2027-01-10",
    "check_out": "2027-01-15"
  }'
```

**Example Response** `201 Created`

```json
{
  "id": 1,
  "reference_id": "BK-2027-0001",
  "room_id": 6,
  "guest_name": "Jane Smith",
  "guest_email": "jane.smith@example.com",
  "check_in": "2027-01-10",
  "check_out": "2027-01-15",
  "total_price": 1100.0,
  "status": "confirmed",
  "created_at": "2026-11-13T17:00:00Z",
  "updated_at": "2026-11-13T17:00:00Z"
}
```

**Error Responses**

| Status | Condition |
|---|---|
| `409 Conflict` | Room is locked by a concurrent booking transaction, or already booked for those dates |
| `422 Unprocessable Entity` | Invalid dates (past check-in, check-out not after check-in) |

---

### `GET /api/reservations/{reference_id}`

Retrieves a reservation by its unique reference ID.

**Example Request**

```bash
curl https://localhost/api/reservations/BK-2027-0001 -k
```

**Example Response** `200 OK`

```json
{
  "id": 1,
  "reference_id": "BK-2027-0001",
  "room_id": 6,
  "guest_name": "Jane Smith",
  "guest_email": "jane.smith@example.com",
  "check_in": "2027-01-10",
  "check_out": "2027-01-15",
  "total_price": 1100.0,
  "status": "confirmed",
  "created_at": "2026-11-13T17:00:00Z",
  "updated_at": "2026-11-13T17:00:00Z"
}
```

**Error Responses**

| Status | Condition |
|---|---|
| `404 Not Found` | No reservation with the given reference ID exists |

---

### `DELETE /api/reservations/{reference_id}`

Cancels a reservation by setting its status to `cancelled`. Does not delete the record.

**Example Request**

```bash
curl -X DELETE https://localhost/api/reservations/BK-2027-0001 -k
```

**Example Response** `200 OK`

```json
{
  "message": "cancelled"
}
```

**Error Responses**

| Status | Condition |
|---|---|
| `404 Not Found` | No reservation with the given reference ID exists |
| `400 Bad Request` | Reservation is already cancelled |

---

### `GET /health`

Liveness probe. Returns immediately without checking the database.

**Example Request**

```bash
curl http://localhost/health
```

**Example Response** `200 OK`

```json
{
  "status": "ok",
  "version": "1.0.0",
  "uptime_seconds": 3842.7
}
```

---

### `GET /ready`

Readiness probe. Executes `SELECT 1` against PostgreSQL to confirm database connectivity.

**Example Request**

```bash
curl http://localhost/ready
```

**Example Response** `200 OK` (healthy)

```json
{
  "status": "ok",
  "database": "ok"
}
```

**Example Response** `503 Service Unavailable` (database down)

```json
{
  "status": "error",
  "database": "error"
}
```

---

## Development

### Backend (Local)

```bash
cd backend

# Create and activate a virtual environment
python -m venv .venv
source .venv/bin/activate        # Linux/macOS
# .venv\Scripts\activate         # Windows

# Install dependencies
pip install -r requirements.txt

# Run a local PostgreSQL (or point DATABASE_URL at your existing instance)
export DATABASE_URL="postgresql+asyncpg://hotel:hotel_pass@localhost:5432/hotel_db"

# Start the development server with hot-reload
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

The API will be available at `http://localhost:8000`. Swagger UI at `http://localhost:8000/docs`.

### Frontend (Local Dev Server)

```bash
cd frontend

# Install dependencies
npm install

# Start the Vite dev server (proxies /api to localhost:8000)
npm run dev
```

The frontend dev server starts on `http://localhost:5173` with hot module replacement enabled.

### Linting

```bash
# Backend — ruff
cd backend
ruff check app/ tests/

# Frontend — ESLint
cd frontend
npm run lint
```

---

## Testing

### Backend Unit & Integration Tests

Tests use **pytest-asyncio** with an in-memory SQLite database (via `aiosqlite`), so no live PostgreSQL instance is required.

```bash
cd backend
pytest tests/ -v --tb=short
```

**To run against a real PostgreSQL instance:**

```bash
DATABASE_URL="postgresql+asyncpg://hotel:hotel_pass@localhost:5432/hotel_test" \
  pytest tests/ -v --tb=short
```

### Concurrency Test

Verifies that row-level locking works correctly by firing 10 simultaneous booking requests for the same room on the same dates. Expected result: exactly **1 × 201 Created** and **9 × 409 Conflict**.

```bash
# Ensure the stack is running
docker compose up -d

# Install httpx if not already installed
pip install httpx

# Run the concurrency test
python3 scripts/test_concurrency.py
```

Expected output:

```
Firing 10 concurrent requests for room 101 on 2027-06-01 → 2027-06-03 ...
  201 Created  →  BK-2027-0001
  409 Conflict →  Room is currently being booked by someone else or does not exist.
  409 Conflict →  Room is currently being booked by someone else or does not exist.
  ... (7 more 409s)

Results: 1 success, 9 conflicts — row-level locking is working correctly ✓
```

---

## Backup & Recovery

Backup scripts are located in `scripts/`. Make them executable once:

```bash
chmod +x scripts/backup_db.sh scripts/restore_db.sh scripts/rollback.sh
```

### Create a Backup

```bash
./scripts/backup_db.sh
# Output: backups/hotel_db_20261113_020000.sql.gz
```

Backups are gzip-compressed SQL dumps stored in the `backups/` directory.

**Schedule nightly backups with cron:**

```cron
0 2 * * * /path/to/scripts/backup_db.sh >> /var/log/hotel-backup.log 2>&1
```

### Restore from Backup

> **Warning:** This drops and recreates the entire database. All current data will be lost.

```bash
./scripts/restore_db.sh backups/hotel_db_20261113_020000.sql.gz
```

Verify the restore succeeded:

```bash
curl http://localhost/ready
# Expected: {"status":"ok","database":"ok"}
```

### Rollback a Service

Roll back the backend (or frontend) to a previous Docker image tag:

```bash
# List available image tags
docker images | grep hotel

# Rollback backend to a specific SHA tag
./scripts/rollback.sh sha-abc1234 backend
```

The rollback script:
1. Creates `docker-compose.override.yml` pointing to the target image tag
2. Re-deploys the service with `docker compose up -d`
3. Polls `/health` until `ok` or 60-second timeout
4. Polls `/ready` to verify database connectivity
5. Exits `0` on success, `1` on failure

---

## Security

| Concern | Implementation |
|---|---|
| **TLS** | Nginx terminates TLS 1.2/1.3 with ECDHE cipher suites; HTTP is redirected to HTTPS |
| **HSTS** | `Strict-Transport-Security: max-age=63072000` header on all HTTPS responses |
| **Security Headers** | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `X-XSS-Protection` |
| **Rate Limiting** | Nginx limits `/api/` to 20 req/s per IP with a burst of 50 |
| **Secret Key** | `SECRET_KEY` env var — generate with `openssl rand -hex 32` |
| **CVE Scanning** | GitHub Actions runs Trivy on every push; CRITICAL/HIGH vulns block the build |
| **Row-Level Locking** | `SELECT FOR UPDATE SKIP LOCKED` prevents race conditions on reservations |

### Rotating the Secret Key

```bash
# 1. Generate a new key
openssl rand -hex 32

# 2. Update SECRET_KEY in .env

# 3. Restart backend without rebuilding
docker compose up -d --no-build backend
```

### Regenerating SSL Certificates

```bash
./scripts/generate-ssl.sh
docker compose restart nginx
```

### Scanning for CVEs Locally

```bash
docker pull aquasec/trivy:latest
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  aquasec/trivy image hotel-booking-backend:latest
```
