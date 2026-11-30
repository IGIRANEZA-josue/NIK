# NIK Salon — Smart Salon Booking & Management Platform

Premium multi-branch salon platform for **Kicukiro, Giporoso, Kibagabaga** — customer booking, barber scheduling, attendance, payments with refundable attendance deposits, late-arrival & rescheduling, notifications and multi-branch administration.

> **Sample data notice:** No real business information, prices, barber names or photos are hardcoded. All business data is manageable via the admin dashboard. Seed data is clearly identified sample data for development only.

## Architecture (summary)

```
NIK/
├── apps/
│   ├── api/          # NestJS + TypeScript REST API + WebSockets (Socket.IO)
│   └── web/          # Next.js (App Router) + React + TypeScript + Tailwind + shadcn/ui-style components
├── packages/
│   └── shared/       # Shared types, enums, constants (RWF, roles, policies)
├── prisma/
│   ├── schema.prisma # PostgreSQL schema (normalized, indexed, Decimal money in RWF)
│   └── seed.ts       # Sample data seed
├── docker-compose.yml
└── ARCHITECTURE.md   # Full architecture, DB relationships, API & phase plan
```

**Stack:** React · TypeScript · Next.js · Tailwind CSS · shadcn/ui components · Lucide React · React Hook Form + Zod · Node.js · NestJS · REST · WebSockets · JWT + Refresh tokens · RBAC · PostgreSQL · Prisma · Redis (holds/cache/jobs) · Docker · Background jobs (reminders, holds expiry) · Email/SMS adapters · Payment gateway abstraction (sandbox mock for dev, Flutterwave-ready).

**Roles:** `CUSTOMER` · `BARBER` · `RECEPTIONIST` · `BRANCH_MANAGER` · `SUPER_ADMIN` — enforced on frontend **and** backend (guards + service-level ownership checks).

**Money rule (core):** `Total = Service price (RWF) + Refundable attendance deposit (RWF)`. Deposit is recorded separately (`Payment.type = DEPOSIT`). On-time arrival → deposit refunded. Prior-notified late + approved reschedule → deposit refunded + service payment credited to replacement (no double charge). No-show / unnotified late → per disclosed policy, decision + reason recorded. Refunds only marked `COMPLETED` after provider confirmation; duplicate refunds prevented.

**Booking integrity:** DB transactions + `SELECT … FOR UPDATE` on barber row + overlap check (working hours, breaks, attendance, approved absences, existing appointments, buffers, active holds) + Redis-backed temporary holds with expiry. Overlapping appointments are rejected.

See **[ARCHITECTURE.md](./ARCHITECTURE.md)** for full DB relationships, API surface, and phase-by-phase plan.

## Quick start

### Prerequisites
- Node.js 20+, npm 10+
- PostgreSQL 16 + Redis 7 (via Docker or local install)

### 1. Environment
```bash
cp .env.example .env
# Edit DATABASE_URL, JWT secrets, Redis URL, payment keys
```

### 2. Infrastructure
```bash
docker compose up -d postgres redis
```

### 3. Install & migrate
```bash
npm install
npx prisma migrate dev
npx prisma db seed
```

### 4. Run
```bash
npm run dev          # API (:3001) + Web (:3000)
# or separately:
npm run dev:api
npm run dev:web
```

### Demo accounts (from seed — change in production)
| Role | Email | Password |
|---|---|---|
| Super Admin | `admin@niksalon.rw` | `Admin123!` |
| Branch Manager (Kicukiro) | `manager@niksalon.rw` | `Manager123!` |
| Receptionist | `reception@niksalon.rw` | `Reception123!` |
| Barber (sample) | `barber@niksalon.rw` | `Barber123!` |
| Customer (sample) | `customer@niksalon.rw` | `Customer123!` |

### Sandbox preview (this environment)

This sandbox cannot download Prisma native engines (`binaries.prisma.sh` is blocked), so the production NestJS API cannot boot here. For preview, a zero-dependency demo server (`apps/api/mock-server.js`) implements the same REST surface with in-memory sample data on port 3001, and the web app proxies `/api/v1/*` to it. It is **preview-only** — production always uses the NestJS API with Docker (PostgreSQL + Redis + Prisma). Run `node apps/api/mock-server.js` for the preview, or `npm run dev:api` with Docker for production.

### Payments in development
`PAYMENT_PROVIDER=mock` (default in `.env.example`) uses a **sandbox mock gateway** that is clearly labelled and **disabled in production** (`NODE_ENV=production` requires a real provider). Webhook verification is enforced. Set `PAYMENT_PROVIDER=flutterwave` + keys for real payments.

## Docs
- [ARCHITECTURE.md](./ARCHITECTURE.md) — system design, DB ERD, API, security, phases
- [apps/api/README.md](./apps/api/README.md) — API reference
- REST docs: `GET /api/docs` (Swagger, when `SWAGGER_ENABLED=true`)

## Scripts
```bash
npm run build        # build api + web
npm run test         # api unit tests (booking conflicts, grace period, refunds)
npm run lint
```
