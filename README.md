# XYZ Events Pvt Ltd — Event Management System (EMS)

A full-stack digital Event Management System built to replace manual Excel sheets, emails, and Teams threads with role-based access control, atomic seat capacity enforcement, duplicate registration prevention, live reporting, and automated CI/CD to Azure App Service.

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js 22, Express, TypeScript, Zod validation, JWT (`jsonwebtoken`), `bcryptjs`, Helmet
- **Database:** Dual-mode adapter (`node:sqlite` out-of-the-box for zero-cost local & Azure Free F1 deployment, or PostgreSQL via `DATABASE_URL`)
- **Testing:** Node.js built-in test runner + Supertest integration suite
- **CI/CD & Hosting:** GitHub Actions + Azure App Service (Linux, Free F1 tier) serving both `/api/*` and the built React SPA from a single origin

---

## Key Features Implemented

### 1. User Login & Role-Based Access Control (JWT)
- **Super Admin (`SUPER_ADMIN`):** Manage all users, create Event Organisers, update roles, enable/disable accounts, manage all events, and view system-wide analytics.
- **Event Organiser (`ORGANISER`):** Create, edit, publish, and cancel events; inspect participant rosters; check in attendees; export CSV rosters and summary reports.
- **Participant (`PARTICIPANT`):** Self-register or sign in, browse published events, register for events, cancel bookings, and view booking history with unique ticket codes (`XYZ-XXXXXX`).

### 2. Duplicate Prevention & Atomic Capacity Control
- **Database-level uniqueness:** Partial unique index (`idx_unique_active_booking`) prevents a user from holding more than one active (`CONFIRMED` or `ATTENDED`) booking per event.
- **Transactional seat locking:** Booking requests run inside serialized DB transactions (`BEGIN IMMEDIATE` in SQLite / `SELECT ... FOR UPDATE` in PostgreSQL) to prevent race-condition overbooking when multiple users book the final seat simultaneously.
- **Capacity guardrails:** Organisers cannot shrink an event's capacity below its current active bookings.

### 3. Reports & CSV Exports
- Live KPI cards (total events, active registrations, capacity utilization %, cancelled bookings)
- Per-event capacity utilization bars, category breakdowns, and recent booking activity
- One-click RFC-4180 CSV export (with formula-injection protection) for event participant rosters and summary reports.

---

## Pre-Seeded Demo Accounts

On first startup into an empty database, the server seeds sample events, bookings, and accounts (all sharing password `Password@123`):

| Role | Email | Password |
| :--- | :--- | :--- |
| Super Admin | `admin@xyzevents.com` | `Password@123` |
| Event Organiser | `organiser@xyzevents.com` | `Password@123` |
| Participant | `participant@xyzevents.com` | `Password@123` |

---

## Local Development

```bash
# 1. Install dependencies (root, server, client)
npm run install:all

# 2. Configure environment (optional — works with sensible defaults)
cp .env.example .env

# 3. Run API (:5000) and Vite dev server (:5173) concurrently
npm run dev
```

### Verification Commands

```bash
npm run typecheck   # TypeScript check for server and client
npm test            # Run automated integration tests (RBAC, capacity races, duplicate check, CSV)
npm run build       # Build client/dist and server/dist
npm start           # Run production server (serves API + built React SPA on :5000)
```

---

## GitHub Repository & Azure Free Tier Deployment Guide

### Step 1: Push to Your GitHub Account
1. Create a new repository on GitHub (e.g., `xyz-events-ems`).
2. Push this codebase to the `main` branch:
   ```bash
   git remote add origin https://github.com/<your-username>/xyz-events-ems.git
   git branch -M main
   git push -u origin main
   ```

### Step 2: Create Azure App Service (Free F1 Tier)
1. Sign in to the [Azure Portal](https://portal.azure.com).
2. Create a **Web App**:
   - **Publish:** Code
   - **Runtime stack:** Node 22 LTS
   - **Operating System:** Linux
   - **Pricing Plan:** Free F1
3. Under **Settings → Environment variables**, add:
   - `NODE_ENV` = `production`
   - `JWT_SECRET` = `<generate-a-long-random-secret>`
   - *(Optional)* `DATABASE_URL` = `<your-postgres-connection-string>` (if omitted, the app stores SQLite at `/home/data/xyz-events.db`, which persists on Azure App Service `/home` storage).
4. Under **Overview**, click **Download publish profile** (or enable Basic Auth under Configuration → General Settings if disabled, then download the `.PublishSettings` XML).

### Step 3: Connect GitHub Actions CD
1. In your GitHub repository, open **Settings → Secrets and variables → Actions**.
2. Add two **Repository secrets**:
   - `AZURE_WEBAPP_NAME`: Your Azure Web App name (e.g., `xyz-events-ems`)
   - `AZURE_WEBAPP_PUBLISH_PROFILE`: Full XML contents of the downloaded `.PublishSettings` file.
3. Push to `main` (or re-run the workflow in the **Actions** tab) — GitHub Actions will typecheck, run all automated tests, build the bundle, and deploy directly to Azure!
