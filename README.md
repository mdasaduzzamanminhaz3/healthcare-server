# Healthcare & Diagnostic Center — Backend API

Multi-branch healthcare and diagnostic center management platform. It solves the
day-to-day problems of a growing diagnostic business: patients finding available
doctors and slots, double-booked appointments, long unexplained queues, lab
reports that are ready but never delivered, records edited by two people at
once with no accountability, and consultation/diagnostic billing with partial
payments, discounts and refunds.

All patient and medical data in this project is fictional.

## Tech stack

- **Runtime / framework:** Node.js, Express 5, TypeScript
- **Database:** PostgreSQL (Supabase) via TypeORM
- **Auth:** Better Auth (email/password) + JWT bridge for API access
- **Real-time:** Socket.io (live queue updates)
- **Validation:** Zod
- **API docs:** Swagger UI (OpenAPI 3)

## Features

- **Auth & RBAC** — six roles: `PATIENT`, `DOCTOR`, `RECEPTIONIST`,
  `LAB_TECH`, `PATHOLOGIST`, `ADMIN`. Every endpoint checks the caller's role
  on the server; patients can only ever see their own records.
- **Branches, doctors & slots** — public branch/doctor listing and real slot
  availability computed from each doctor's schedule and existing bookings.
- **Appointment booking without double-booking** — booking runs in a
  transaction with a row lock on the schedule, backed by a partial unique
  index on `(doctor, date, slot)` for non-cancelled appointments. Concurrent
  requests for the same slot produce exactly one success and one `409`.
  `Idempotency-Key` support makes retries/double-clicks safe. Each booking
  gets a serial number; cancelled slots can be rebooked.
- **Live queue** — reception check-in, call-next, current serial, waiting
  count and next patients. Queue changes are pushed over Socket.io
  (`queue:updated` in room `doctor:{doctorId}:{date}`), so patients do not
  need to refresh or crowd the reception desk.
- **Schedule-change alerts** — when a doctor's schedule becomes unavailable,
  affected patients with confirmed appointments get a notification.
- **Diagnostic lab workflow** — strict state machine
  `ORDERED → SAMPLE_COLLECTED → IN_LAB_PROCESSING → PENDING_APPROVAL →
  APPROVED → DELIVERED`. Skipped or backward transitions return `400`. Only a
  pathologist (or authorized doctor) can approve; patients get `403` for
  unapproved reports and are notified when a report is ready. Corrections
  create a new report version with a mandatory revision reason — approved
  reports are never edited in place.
- **Unified patient profile** — one global Health ID (`PT-YYYY-0001`) works
  across all branches; no branch-wise re-registration. Patient edits use
  optimistic locking (`version`), so a stale edit returns `409` instead of
  silently overwriting someone else's change.
- **Billing ledger** — invoices with an append-only transaction ledger
  (`PAYMENT` / `DISCOUNT` / `REFUND`). Partial payments are supported,
  overpayment and over-refund are rejected, invoice status
  (`UNPAID` / `PARTIAL` / `PAID` / `REFUNDED`) is derived from the ledger,
  and transactions are never edited or deleted.
- **Admin analytics & audit log** — branch-wise billed/collected/discount/due
  summary, operational counts, and a read-only audit log recording who changed
  what, when, with old/new values.

## Project structure

```
src/
  app.ts            Express app, route mounting, Swagger
  server.ts         HTTP + Socket.io server bootstrap
  config/           database, Better Auth, socket, swagger
  entities/         TypeORM entities (models)
  middlewares/      auth, RBAC, validation, error handling
  modules/          one folder per feature, each split into
                    routes / controller / service
  seeds/            demo data seed
  types.ts          shared TypeScript types
tests/              automated tests for critical workflows
docs/erd.dbml       database schema (open in dbdiagram.io)
```

## Getting started

### Prerequisites

- Node.js 20+
- A PostgreSQL database (e.g. a free Supabase project)

### Setup

```bash
git clone https://github.com/mdasaduzzamanminhaz3/healthcare-server.git
cd healthcare-server
npm install
cp .env.example .env   # then fill in your values
```

Create all database tables (including the Better Auth tables) and seed
demo data:

```bash
npm run migration:run
npm run seed
```

That is the whole database setup: the initial migration creates the Better
Auth tables (`user`, `session`, `account`, `verification`) as well as every
domain table, so no separate Better Auth CLI step is needed. It works the
same against a local PostgreSQL and a cloud one (Supabase/Render/Neon):
SSL is enabled automatically for cloud connection strings, and can be
forced either way with `DATABASE_SSL=true` or `DATABASE_SSL=false`.

### Run

```bash
npm run dev     # development, http://localhost:5000
npm run build   # compile TypeScript
npm start       # run the compiled server
```

- Health check: `GET http://localhost:5000/health`
- Swagger UI: `http://localhost:5000/api-docs`

### Environment variables

See [`.env.example`](.env.example). Required: `DATABASE_URL`,
`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `JWT_ACCESS_SECRET`,
`JWT_REFRESH_SECRET`. Optional: `PORT` (default `5000`), `FRONTEND_URL`
(CORS origin), token lifetimes.

## Demo accounts

Seeded by `npm run seed`. Password for every account: `Demo@1234`

| Role         | Email                    |
|--------------|--------------------------|
| Admin        | admin@demo.health        |
| Receptionist | reception@demo.health    |
| Lab Tech     | labtech@demo.health      |
| Pathologist  | pathologist@demo.health  |
| Doctor       | doctor@demo.health       |
| Patient      | patient@demo.health      |

The seed also creates two branches (Dhanmondi, Uttara), a doctor with a
Tuesday 10:00–14:00 schedule, and a demo patient with Health ID
`PT-2026-0001`.

## Authentication flow

1. Sign in through Better Auth: `POST /api/auth/sign-in/email`
2. Exchange the session for API tokens: `POST /api/auth/token`
   → `{ accessToken, refreshToken, user }`
3. Send `Authorization: Bearer <accessToken>` on API calls.
4. Refresh with `POST /api/auth/refresh`; `GET /api/auth/me` returns the
   current user.

## API overview

Full request/response documentation is in Swagger UI at `/api-docs`.

| Area          | Endpoints |
|---------------|-----------|
| Branches      | `GET /api/branches` |
| Doctors       | `GET /api/doctors`, `GET /api/doctors/:id/slots?date=`, `PATCH /api/doctors/:id/schedule` |
| Patients      | `GET /api/patients/search?q=`, `GET /api/patients/:id/history`, `PATCH /api/patients/:id` |
| Appointments  | `POST /api/appointments`, `GET /api/appointments`, `PATCH /api/appointments/:id/cancel` |
| Queue         | `POST /api/queue/check-in/:appointmentId`, `GET /api/queue/:doctorId/:date`, `POST /api/queue/:doctorId/call-next`, `PATCH /api/queue/:id/status` |
| Lab           | `POST /api/lab/orders`, `GET /api/lab/orders`, `PATCH /api/lab/orders/:id/status`, `POST /api/lab/orders/:id/report`, `POST /api/lab/orders/:id/approve`, `GET /api/lab/orders/:id/report` |
| Billing       | `POST /api/billing/invoices`, `GET /api/billing/invoices`, `GET /api/billing/invoices/:id`, `POST /api/billing/invoices/:id/transactions`, `GET /api/billing/summary` |
| Notifications | `GET /api/notifications`, `PATCH /api/notifications/:id/read` |
| Admin         | `GET /api/admin/analytics`, `GET /api/audit-logs` |

## Database schema

The ERD is in [`docs/erd.dbml`](docs/erd.dbml) — paste it into
[dbdiagram.io](https://dbdiagram.io) to view/export the diagram. 13 tables:
branches, users, patients, doctors, doctor_schedules, appointments,
queue_entries, lab_orders, lab_reports, invoices, transactions,
notifications, audit_logs.

## Tests

Automated tests cover the critical business rules: concurrent booking of the
same slot (exactly one `201`, one `409`), audit-log creation on cancellation,
the lab state machine rejecting invalid transitions, RBAC on report approval
(patient and lab tech both `403`), and the report approval gate.

```bash
npm run seed   # once, tests run against the seeded demo database
npm test
```

## Notes & assumptions

- Notifications are stored in the database and pushed over Socket.io; SMS and
  email delivery are simulated (no paid third-party services).
- Payments are recorded in the ledger as cash/card entries; no real payment
  gateway is integrated.
- All demo data is fictional.
