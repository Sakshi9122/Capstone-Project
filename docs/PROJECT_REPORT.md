# Capstone Project Report
## XYZ Events Pvt Ltd — Digital Event Management System (EMS)

**Submitted by:** Nilesh Kumar Pandey  
**Project Type:** Individual Full-Stack Capstone Project  
**Date:** December 6, 2026  
**Repository:** `xyz-events-ems`

---

## 1. Executive Summary

**XYZ Events Pvt Ltd** conducts technical conferences, internal training programs, workshops, seminars, and expos. Previously, event registrations and participant tracking were managed manually across Excel spreadsheets, emails, and Microsoft Teams messages—leading to duplicate registrations, lack of seat capacity control, missing role-based security, and time-consuming manual reporting.

This project delivers a complete, production-ready **Digital Event Management System (`xyz-events-ems`)** featuring:
- **JWT Authentication & Role-Based Access Control (RBAC)** across three personas (`SUPER_ADMIN`, `ORGANISER`, `PARTICIPANT`)
- **Full Event Lifecycle Management** (`DRAFT` → `PUBLISHED` / `CANCELLED`)
- **Atomic Capacity Control & Duplicate Prevention** using serialized database transactions and partial unique indexing
- **Booking History, Attendance Check-In & Reporting Dashboard** with RFC-4180 CSV exports
- **Automated GitHub Actions CI/CD Pipeline** targeting **Azure App Service (Free F1 Linux)**

> **Technology Stack Note:** The Wipro COE reference specification illustrates an example `.NET` stack (ASP.NET Core + EF Core). Per the selected project configuration, this implementation delivers the complete full-stack architecture using **React 19 + TypeScript (Vite)** on the frontend and **Node.js 22 + Express + TypeScript** on the backend, with a dual-mode **SQLite / PostgreSQL** database layer optimized for zero-cost Azure App Service Free F1 deployment.

---

## 2. Problem Statement & Business Objectives

| Legacy Pain Point | Root Cause | Solution Implemented in EMS |
| :--- | :--- | :--- |
| **Duplicate Registrations** | Multiple Excel sheets & email threads with no uniqueness checks | Database partial unique index `idx_unique_active_booking` + transactional check returning `409 Conflict` |
| **Seat / Capacity Overruns** | Concurrent manual sign-ups without real-time seat locking | Atomic DB transactions (`BEGIN IMMEDIATE` in SQLite / `SELECT ... FOR UPDATE` in PostgreSQL) |
| **No Secure Login or Roles** | Shared files editable by anyone | `bcryptjs` password hashing, signed JWTs, and `requireRole(...)` route guards |
| **Manual Tracking & Reporting** | Manual spreadsheet consolidation | Real-time KPI dashboard, per-event utilization bars, and 1-click CSV exports |

---

## 3. User Roles & Functional Coverage

### 3.1 Role Matrix

| Capability | Super Admin (`SUPER_ADMIN`) | Event Organiser (`ORGANISER`) | Participant (`PARTICIPANT`) |
| :--- | :---: | :---: | :---: |
| Self-register & JWT login | Yes | Yes | Yes |
| Browse published events & live seat counts | Yes | Yes | Yes |
| Register for events & cancel own bookings | Yes | Yes | Yes |
| View personal booking history & ticket codes | Yes | Yes | Yes |
| Create, edit, publish, cancel & delete events | All events | Own events | No (`403`) |
| View event participant roster & check in attendees | All events | Own events | No (`403`) |
| Export participant rosters & reports to CSV | All events | Own events | No (`403`) |
| Analytics & capacity utilization dashboard | System-wide | Own events | No (`403`) |
| Manage users, assign roles & enable/disable accounts | Yes | No (`403`) | No (`403`) |

### 3.2 Functional Requirements Status

| Module | Implemented Features | Reference / Future Enhancements |
| :--- | :--- | :--- |
| **User Management** | Participant registration, JWT login, `/api/auth/me`, Super Admin user creation, role promotion, account activation/deactivation | Self-service password reset email flow & profile edit form |
| **Event Management** | Create, edit, publish, cancel, delete (when no active bookings), categories, capacity floor validation | Recurring event templates |
| **Booking Management** | Transactional seat booking, duplicate prevention, unique ticket codes (`XYZ-XXXXXX`), cancellation (releases seat), booking history, attendee check-in | Automated waitlist queue promotion when a seat is cancelled |
| **Notifications & Reports** | In-app confirmation & feedback banners, live KPI & category analytics, per-event utilization, RFC-4180 CSV exports | Automated email/Teams reminder notifications |

---

## 4. System Architecture

The application uses a unified single-origin deployment model ideal for **Azure App Service Free F1**: the Express backend serves all `/api/*` endpoints as well as the static production React bundle (`client/dist`), eliminating cross-origin deployment complexity and keeping hosting costs at zero.

```mermaid
flowchart LR
    U["Browser SPA (React 19 + Vite + Tailwind)"] -->|"/api/* (HTTPS + Bearer JWT)"| E["Express API Server (Node.js 22 + TypeScript)"]
    U -->|"Static Assets & SPA Fallback"| E
    E -->|"Auth & RBAC Middleware"| R["API Routes (auth, users, events, bookings, reports)"]
    R -->|"Unified DbClient Interface"| DB["Database Adapter"]
    DB -->|"Default: Zero-Config"| SQ["SQLite (node:sqlite /home/data/xyz-events.db)"]
    DB -->|"Optional: DATABASE_URL"| PG["PostgreSQL (Azure / External)"]
```

### 4.1 Layered Backend Structure (`server/src/`)
- **`config/env.ts`**: Environment configuration (`PORT`, `JWT_SECRET`, `DATABASE_URL`, `SQLITE_PATH`, `CORS_ORIGIN`), auto-detecting Azure Linux `/home/data` persistent storage.
- **`db/index.ts`, `schema.ts`, `seed.ts`**: Dual-dialect database client (`sqlite` / `postgres`), idempotent schema creation, and demo dataset seeding.
- **`middleware/auth.ts`, `errorHandler.ts`**: JWT verification, live active-user/role lookup, RBAC middleware (`requireRole`), Zod error formatting, and `HttpError` handling.
- **`routes/`**: Modular REST routers for `auth`, `users`, `events`, `bookings`, and `reports`.
- **`utils/csv.ts`**: CSV generator with Excel formula-injection sanitization.

---

## 5. Database Design

```mermaid
erDiagram
    USERS ||--o{ EVENTS : "organises"
    USERS ||--o{ BOOKINGS : "books"
    EVENTS ||--o{ BOOKINGS : "receives"

    USERS {
        text id PK
        text name
        text email UK
        text password_hash
        text role
        text department
        integer is_active
        text created_at
        text updated_at
    }

    EVENTS {
        text id PK
        text title
        text description
        text category
        text location
        text start_at
        text end_at
        integer capacity
        text status
        text organiser_id FK
        text created_at
        text updated_at
    }

    BOOKINGS {
        text id PK
        text booking_code UK
        text event_id FK
        text user_id FK
        text status
        text notes
        text booked_at
        text cancelled_at
        text checked_in_at
    }
```

### 5.1 Atomic Booking & Duplicate Prevention Flow

```mermaid
sequenceDiagram
    participant P as Participant UI
    participant API as POST /api/bookings
    participant DB as SQLite / Postgres TX

    P->>API: Request booking (JWT + eventId)
    API->>DB: BEGIN IMMEDIATE / SELECT FOR UPDATE
    DB-->>API: Event row (status, capacity)
    API->>DB: Check active booking for (eventId, userId)
    alt Active booking exists
        API-->>P: 409 Conflict (Duplicate registration blocked)
    else No active booking
        API->>DB: Count CONFIRMED + ATTENDED bookings
        alt bookedCount >= capacity
            API-->>P: 409 Conflict (Event at full capacity)
        else Seat available
            API->>DB: INSERT booking (status = CONFIRMED)
            DB-->>API: COMMIT
            API-->>P: 201 Created (Booking + XYZ ticket code)
        end
    end
```

---

## 6. REST API Summary

| Endpoint | Method | Access | Purpose |
| :--- | :---: | :--- | :--- |
| `/api/health` | `GET` | Public | Server & database connectivity health check |
| `/api/auth/register` | `POST` | Public | Register a new `PARTICIPANT` account |
| `/api/auth/login` | `POST` | Public | Authenticate user and issue JWT |
| `/api/auth/me` | `GET` | Authenticated | Return current user profile |
| `/api/users` | `GET`, `POST` | `SUPER_ADMIN` | List users with activity counts; create user with any role |
| `/api/users/:id` | `PATCH` | `SUPER_ADMIN` | Update user role, department, or active status |
| `/api/events` | `GET` | Public / Optional Auth | Browse published events or manage scoped events with filters |
| `/api/events/:id` | `GET` | Public / Scoped | Get event details and computed remaining seats |
| `/api/events` | `POST` | `ORGANISER`, `SUPER_ADMIN` | Create draft or published event |
| `/api/events/:id` | `PATCH` | Owner / `SUPER_ADMIN` | Edit event (enforces `capacity >= activeBookings`) |
| `/api/events/:id/publish` | `POST` | Owner / `SUPER_ADMIN` | Publish a draft event |
| `/api/events/:id/cancel` | `POST` | Owner / `SUPER_ADMIN` | Cancel event and close confirmed bookings |
| `/api/events/:id` | `DELETE` | Owner / `SUPER_ADMIN` | Delete event (blocked if active bookings exist) |
| `/api/events/:id/bookings` | `GET` | Owner / `SUPER_ADMIN` | Fetch event participant roster |
| `/api/events/:id/bookings/export` | `GET` | Owner / `SUPER_ADMIN` | Download participant roster as CSV |
| `/api/bookings/my` | `GET` | Authenticated | View current user's booking history |
| `/api/bookings` | `POST` | Authenticated | Register for published event (atomic capacity check) |
| `/api/bookings/:id/cancel` | `POST` | Owner / Event Organiser / Admin | Cancel confirmed booking and release seat |
| `/api/bookings/:id/checkin` | `POST` | Event Organiser / `SUPER_ADMIN` | Mark participant as `ATTENDED` |
| `/api/reports/overview` | `GET` | `ORGANISER`, `SUPER_ADMIN` | KPIs, per-event utilization, category & recent booking stats |
| `/api/reports/export` | `GET` | `ORGANISER`, `SUPER_ADMIN` | Download summary report as CSV |

---

## 7. Security & Input Validation

- **Password Security:** Passwords are hashed using `bcryptjs` (cost factor `10`) and never returned in API responses.
- **Role-Privilege Protection:** Public `/api/auth/register` always assigns `PARTICIPANT`; only `SUPER_ADMIN` can assign `ORGANISER` or `SUPER_ADMIN` roles. Self-demotion or self-deactivation by a Super Admin is blocked.
- **Schema Validation:** All request bodies are validated with `zod` schemas before database writes.
- **HTTP Hardening:** `helmet` security headers and environment-scoped `cors` middleware are applied in `server/src/app.ts`.
- **CSV Formula Injection Guard:** Values beginning with `=`, `+`, `-`, `@`, tab, or CR are neutralized in `server/src/utils/csv.ts` before export.

---

## 8. GitHub Practices & CI/CD Pipeline

### 8.1 Repository Organization
- **Root:** `package.json`, `.env.example`, `.gitignore`, `README.md`
- **Backend:** `server/src/` and `server/tests/`
- **Frontend:** `client/src/` (`api`, `components`, `context`, `pages`, `types`)
- **Documentation:** `docs/PROJECT_REPORT.md`
- **CI/CD:** `.github/workflows/ci-cd.yml`

### 8.2 GitHub Actions Workflow (`.github/workflows/ci-cd.yml`)
1. **Trigger:** Runs on every `push` and `pull_request` targeting `main`.
2. **Job 1 — `build-and-test`:**
   - Checks out code and sets up Node.js 22.
   - Installs root, server, and client dependencies.
   - Runs `npm run typecheck` (TypeScript verification for both server and client).
   - Runs `npm test` (automated backend integration test suite).
   - Runs `npm run build` (Vite frontend build + Express TypeScript compile).
   - Assembles a lean `./deploy` production bundle (`server/dist`, production `server/node_modules`, `client/dist`, and `deploy/package.json`) and uploads it as a workflow artifact.
3. **Job 2 — `deploy-azure`:**
   - Runs on `push` to `main` after `build-and-test` succeeds.
   - Deploys `./deploy` to Azure App Service via `azure/webapps-deploy@v3` when `AZURE_WEBAPP_NAME` and `AZURE_WEBAPP_PUBLISH_PROFILE` repository secrets are configured (gracefully skips with a notice if secrets are not yet added).

---

## 9. Azure Deployment Architecture (Free F1 Tier)

- **Target Service:** Azure App Service (Linux, Node 22 LTS, Free F1 plan).
- **Port Binding:** Reads `process.env.PORT` injected by Azure App Service.
- **Persistent Storage:** Defaults SQLite database path to `/home/data/xyz-events.db` when running on Azure Linux (`WEBSITE_INSTANCE_ID` detected), persisting across container restarts; optionally switches to Azure Database for PostgreSQL via `DATABASE_URL` App Setting.
- **Configuration & Secrets:** `NODE_ENV=production` and `JWT_SECRET` configured via Azure Portal **Environment variables** (never committed to source control).
- **Health Monitoring:** `/api/health` validates database connectivity and returns HTTP `200` with dialect and UTC timestamp.

---

## 10. Testing & Verification Results

All checks were executed locally against the final codebase:

| Check | Command | Result |
| :--- | :--- | :--- |
| **TypeScript Typecheck** | `npm run typecheck` | Passed (`server` and `client`, 0 errors) |
| **Integration Tests** | `npm test` | **5/5 subtests passed** (`0` failed, `0` skipped) |
| **Production Build** | `npm run build` | Passed (`client/dist` built in 17.21s; `server/dist` compiled) |
| **Production Smoke Test** | `node --no-warnings server/dist/index.js` | `GET /api/health` → `200`; `GET /` → `200` |

### Integration Test Cases Verified (`server/tests/api.test.ts`)
1. Health endpoint returns `200 OK` with active SQLite dialect.
2. New participant registration succeeds (`201`) and duplicate email is rejected (`409`).
3. Role-based access control rejects participant event creation (`403`), participant report access (`403`), and organiser user listing (`403`), while permitting Super Admin access (`200`).
4. Full booking lifecycle: draft booking blocked (`400`), event published (`200`), seat booked (`201`), duplicate booking blocked (`409`), concurrent `Promise.all` race for last seat yields strictly one `201` and one `409`, shrinking capacity below active bookings blocked (`409`), cancellation frees seat (`200`), and CSV roster export succeeds (`200`).
5. Super Admin role promotion (`PARTICIPANT` → `ORGANISER`) and analytics/CSV report generation (`200`).

---

## 11. Capstone Demo Walkthrough Flow (5–10 Minutes)

1. **Authentication & Roles:** Open the login screen, demonstrate Participant self-registration or 1-click demo login as **Super Admin** (`admin@xyzevents.com`), and show the **Users & Roles** panel.
2. **Event Creation & Publishing:** Switch to **Event Organiser** (`organiser@xyzevents.com`), create a low-capacity event (e.g., 2 seats) as `DRAFT`, then publish it.
3. **Booking, Duplicate Guard & Capacity Control:** Sign in as **Participant** (`participant@xyzevents.com`), register for the event (receive `XYZ-XXXXXX` ticket), attempt a second registration (blocked as duplicate), fill the final seat with another user, and verify the event displays **Sold Out**.
4. **Cancellation & Roster Check-In:** Cancel a booking to show immediate seat release, then open the Organiser **Participant Roster** modal, check in an attendee, and export the CSV roster.
5. **Reports, CI/CD & Azure:** Show the **Reports & Analytics** dashboard + CSV export, then walk through `.github/workflows/ci-cd.yml` and the Azure App Service deployment configuration.
