# System Architecture

## Overview

The Hotel Booking Platform is built on a **four-tier architecture**: PostgreSQL → FastAPI → Nginx → React SPA. All four tiers run as Docker containers orchestrated by Docker Compose, communicating over isolated Docker bridge networks.

| Tier | Technology | Role |
|---|---|---|
| Data | PostgreSQL 16-alpine | Persistent storage with ACID transactions and row-level locking |
| API | FastAPI (Python 3.12) + Uvicorn | Async REST API; concurrency-safe booking logic |
| Proxy | Nginx 1.27-alpine | TLS termination, rate limiting, reverse proxy, SPA routing |
| UI | React 18 + Vite + Tailwind CSS | Single-page application served as static files |

---

## System Diagram

```mermaid
flowchart TD
    Browser["🌐 User Browser"]

    subgraph docker["Docker Host"]
        subgraph frontend-net["frontend-net (bridge)"]
            Nginx["nginx\nport 80 / 443\nTLS termination\nRate limiting"]
            Frontend["frontend\nReact SPA\nport 80"]
        end

        subgraph backend-net["backend-net (bridge)"]
            Backend["backend\nFastAPI + Uvicorn\nport 8000"]
            DB[("db\nPostgreSQL 16\nport 5432")]
        end

        Backend --- frontend-net
    end

    Browser -->|"HTTP/HTTPS"| Nginx
    Nginx -->|"/api/* /health /ready\nproxy_pass"| Backend
    Nginx -->|"/* catch-all\nproxy_pass"| Frontend
    Backend -->|"asyncpg\nSQLAlchemy"| DB

    subgraph volumes["Named Volumes"]
        PGData[("pgdata\nPostgreSQL data")]
    end
    DB --- PGData
```

---

## Request Flow

The sequence below illustrates a concurrent-safe booking request traversing the full stack.

```mermaid
sequenceDiagram
    actor User as User Browser
    participant N as Nginx
    participant F as FastAPI
    participant P as PostgreSQL

    User->>N: POST /api/reservations (JSON body)
    Note over N: Rate-limit check (20 r/s, burst 50)
    N->>F: proxy_pass http://backend/api/reservations
    F->>P: BEGIN transaction (implicit via AsyncSession)
    F->>P: SELECT * FROM rooms WHERE id=? FOR UPDATE SKIP LOCKED
    alt Room row acquired
        P-->>F: Row locked — room data returned
        F->>P: SELECT * FROM reservations WHERE room_id=? AND status='confirmed' AND overlap
        P-->>F: 0 rows (no overlap)
        F->>P: INSERT INTO reservations (reference_id='BK-2027-NNNN', ...)
        P-->>F: Reservation inserted
        F->>P: COMMIT
        P-->>F: OK
        F-->>N: 201 Created (ReservationResponse JSON)
        N-->>User: 201 Created — reference_id: BK-2027-0001
    else Room row locked by concurrent transaction
        P-->>F: 0 rows (SKIP LOCKED — row unavailable)
        F->>P: ROLLBACK (implicit)
        F-->>N: 409 Conflict
        N-->>User: 409 Conflict — "Room is currently being booked by someone else"
    end
```

---

## Concurrency-Safe Booking Logic

The backend uses **PostgreSQL row-level locking** (`SELECT ... FOR UPDATE SKIP LOCKED`) to prevent double-booking when multiple requests arrive simultaneously for the same room.

### Step-by-Step Flow

```mermaid
flowchart TD
    A["POST /api/reservations received"] --> B["Open AsyncSession\n(begin implicit transaction)"]
    B --> C["SELECT * FROM rooms\nWHERE id = room_id\nFOR UPDATE SKIP LOCKED"]
    C --> D{Row returned?}
    D -- "No (locked by another tx)" --> E["Raise HTTP 409 Conflict\n'Room is currently being booked\nby someone else'"]
    D -- "Yes" --> F{room.is_active?}
    F -- No --> G["Raise HTTP 400\n'Room not available for booking'"]
    F -- Yes --> H["SELECT * FROM reservations\nWHERE room_id=? AND status='confirmed'\nAND check_in < check_out AND check_out > check_in"]
    H --> I{Overlap found?}
    I -- Yes --> J["Raise HTTP 409 Conflict\n'Room already booked for\nrequested dates'"]
    I -- No --> K["COUNT existing BK-YYYY-* refs\nfor sequence number"]
    K --> L["INSERT reservation\nreference_id = BK-YYYY-NNNN\ntotal_price = nights × nightly_rate"]
    L --> M["COMMIT (session context manager)"]
    M --> N["Return 201 Created\nReservationResponse"]
```

### Why `SKIP LOCKED`?

- `FOR UPDATE` alone would cause concurrent requests to **queue** behind each other (serialising throughput).
- `SKIP LOCKED` causes any transaction that cannot immediately acquire the lock to **receive 0 rows**, allowing the backend to return a `409` instantly rather than waiting.
- Clients should retry on `409` (with the same or a different room). This matches real-world hotel booking semantics.

---

## Database Schema

```mermaid
erDiagram
    rooms {
        int id PK
        string room_number "unique, e.g. '101'"
        string room_type "'Standard' | 'Deluxe' | 'Suite'"
        int floor
        float nightly_rate
        int capacity
        text amenities "JSON-serialised list"
        bool is_active
    }

    reservations {
        int id PK
        string reference_id "unique, e.g. 'BK-2027-0001'"
        int room_id FK
        string guest_name
        string guest_email
        date check_in
        date check_out
        float total_price "nights × nightly_rate"
        string status "'confirmed' | 'cancelled'"
        datetime created_at
        datetime updated_at
    }

    rooms ||--o{ reservations : "has"
```

### Reference ID Generation

Reference IDs follow the format `BK-{YEAR}-{NNNN}` (e.g., `BK-2027-0001`). The sequence number is derived by counting existing reservations for the current year and incrementing — performed **inside the locked transaction** to prevent collisions.

---

## Container Architecture

```mermaid
flowchart TD
    subgraph compose["docker compose"]
        direction TB

        subgraph frontend-net["frontend-net (bridge)"]
            nginx["nginx\nimage: nginx:1.27-alpine\nports: 80, 443\nvol: nginx.conf (ro)\nvol: ssl/ (ro)"]
            frontend["frontend\nbuild: ./frontend\n(React + Vite + Tailwind)"]
        end

        subgraph backend-net["backend-net (bridge)"]
            backend["backend\nbuild: ./backend\n(FastAPI + Uvicorn)\nhealthcheck: /health"]
            db["db\nimage: postgres:16-alpine\nhealthcheck: pg_isready\nvol: pgdata"]
        end

        backend -.->|"also on frontend-net\n(Nginx → backend)"| frontend-net
    end

    nginx -->|"depends_on"| backend
    nginx -->|"depends_on"| frontend
    backend -->|"depends_on (healthy)"| db

    subgraph vols["Named Volumes"]
        pgdata[("pgdata")]
    end
    db --- pgdata
```

### Service Dependency Order

```
db (healthy) → backend (healthy) → nginx
                                 → frontend → nginx
```

Docker Compose enforces these dependencies via `depends_on` with `condition: service_healthy` for the `db → backend` link. This guarantees PostgreSQL is accepting connections before FastAPI attempts to run `init_db()`.

### Health Checks

| Service | Check | Interval | Retries |
|---|---|---|---|
| `db` | `pg_isready -U hotel -d hotel_db` | 10s | 5 |
| `backend` | `curl -f http://localhost:8000/health` | 30s | 3 |
| `nginx` | `curl -f http://localhost/health` | 30s | 3 |

---

## CI/CD Pipeline

The pipeline is defined in [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml) and runs on every push to `main` or `develop`, on version tags (`v*.*.*`), and on pull requests targeting `main`.

```mermaid
flowchart LR
    Push["git push\n(main / develop / tag)"] --> Lint

    subgraph Lint["Lint & Static Analysis\n(parallel)"]
        Ruff["ruff check\nbackend/app/\nbackend/tests/"]
        ESLint["eslint\nfrontend/src/"]
    end

    subgraph Test["Backend Tests\n(postgres:16 service)"]
        Pytest["pytest tests/ -v\n--tb=short\nDATABASE_URL=test DB"]
    end

    subgraph Security["Container Security Scan"]
        Trivy["Trivy\nCRITICAL + HIGH\nOS + library CVEs\nexit-code 1 on fail"]
    end

    subgraph BuildPush["Build & Push Images\n(main branch / tags only)"]
        Backend["docker buildx build\nghcr.io/.../backend\ntags: sha-, branch, semver, latest"]
        FrontendImg["docker buildx build\nghcr.io/.../frontend\ntags: sha-, branch, semver, latest"]
    end

    Lint --> Test
    Test --> Security
    Security --> BuildPush
```

### Image Tagging Strategy

Images are pushed to **GitHub Container Registry** (`ghcr.io`) with multiple tags per build:

| Tag Pattern | Example | Trigger |
|---|---|---|
| `sha-{short-sha}` | `sha-abc1234` | Every push to main |
| `{branch}` | `main` | Branch push |
| `latest` | `latest` | Push to `main` only |
| `{semver}` | `1.2.3` | Version tag `v1.2.3` |

The `sha-` tag is used by `scripts/rollback.sh` to reference a precise build for rollback.

### Pipeline Guards

- **Lint** and **Test** jobs run in parallel, independently.
- **Security Scan** requires both `lint` and `test` to pass (`needs: [lint, test]`).
- **Build & Push** requires `security-scan` to pass, and only runs on `main` or version tags — never on pull requests.
- Trivy exits with code `1` on CRITICAL or HIGH severity findings, blocking the build.

---

## Nginx Configuration Highlights

| Feature | Detail |
|---|---|
| **TLS protocols** | TLSv1.2 and TLSv1.3 only |
| **Cipher suites** | ECDHE + ECDSA/RSA, AES-128/256-GCM, CHACHA20 |
| **HTTP → HTTPS** | Port 80 returns `301` redirect (except `/health` passthrough) |
| **HTTP/2** | Enabled on the HTTPS server block |
| **Rate limiting** | 20 req/s per IP on `/api/`, burst 50, `429` on excess |
| **Gzip** | Enabled for JSON, JS, CSS, SVG, XML at level 6 |
| **SPA routing** | `proxy_intercept_errors on` + `error_page 404 @frontend_fallback` |
| **Security headers** | HSTS (2 years), X-Frame-Options DENY, nosniff, XSS-Protection |
| **Keepalive** | 32 keepalive connections to backend upstream; 16 to frontend |

---

## Technology Stack Summary

| Component | Technology | Version |
|---|---|---|
| Backend language | Python | 3.12 |
| Web framework | FastAPI | 0.115.5 |
| ASGI server | Uvicorn | 0.32.1 |
| ORM | SQLAlchemy (async) | 2.0.36 |
| DB driver | asyncpg | 0.30.0 |
| Data validation | Pydantic v2 | 2.10.2 |
| Database | PostgreSQL | 16-alpine |
| Frontend framework | React | 18 |
| Build tool | Vite | latest |
| CSS framework | Tailwind CSS | 3 |
| Reverse proxy | Nginx | 1.27-alpine |
| Container runtime | Docker + Compose | 24+ / v2 |
| CI/CD | GitHub Actions | — |
| Registry | GitHub Container Registry | — |
| Security scanner | Trivy (Aqua Security) | latest |
| Linter (backend) | ruff | 0.8.2 |
| Linter (frontend) | ESLint | — |
