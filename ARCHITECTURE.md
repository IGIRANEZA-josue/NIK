# NIK Salon — Architecture, Database & Development Plan

## 1. System overview

NIK Salon is a **multi-branch business management system**, not a marketing site. One platform serves five roles across three branches (Kicukiro, Giporoso, Kibagabaga) and is designed for future branches.

```
┌──────────────────────────────────────────────────────────────┐
│  Next.js Web (App Router) — public site + 5 role dashboards  │
│  Booking wizard · Calendars · Payments · Notifications (WS)  │
└───────────────────────────┬──────────────────────────────────┘
                            │ HTTPS / WSS (JWT Bearer)
┌───────────────────────────▼──────────────────────────────────┐
│  NestJS API — REST + Socket.IO Gateway                       │
│  Auth (JWT+Refresh) · RBAC · Booking engine · Payments       │
│  Notifications · Reports · Audit · Settings                  │
└──────┬───────────────┬───────────────┬───────────────────────┘
       │               │               │
       ▼               ▼               ▼
  PostgreSQL        Redis          Payment Gateway
  (Prisma)    holds/cache/jobs   (mock sandbox / Flutterwave)
       │               │
       ▼               ▼
  Email/SMS        Background jobs
  adapters         (reminders, hold expiry, refunds)
```

**Monorepo:** `apps/api` (NestJS), `apps/web` (Next.js), `packages/shared` (types/enums), `prisma/` (schema + seed). Frontend and backend concerns are separated; business logic lives in NestJS services, never in UI components.

## 2. Database relationships (PostgreSQL via Prisma)

All money is `Decimal(12,2)` in **RWF**. All tables have `id` (UUID/CUID), `createdAt`, `updatedAt` where applicable. Financial rows are **never deleted** — refunds/credits are new rows.

```
User ──1:1── BarberProfile ──1:N── BarberBranchAssignment ──N:1── Branch
 │                │──1:N── BarberService ──N:1── Service
 │                │──1:N── BarberSchedule (per branch, per weekday)
 │                │──1:N── BarberAttendance (per barber+date)
 │                └──1:N── Appointment
 │──1:1── CustomerProfile ──1:N── Appointment
 │──1:N── Notification / AuditLog / RescheduleRequest / Payment
 │
Branch ──1:N── Appointment / BarberSchedule / BarberAttendance / BarberBranchAssignment
Service ──1:N── Appointment / BarberService
Appointment ──1:N── Payment ──1:N── Refund
Appointment ──1:1── RescheduleRequest (latest) · ──1:N── PaymentCredit
Appointment ──1:1── BookingHold (while unpaid)
SystemSetting (key/value) — grace period, deposit, hold TTL, no-show window, buffers
```

### Key tables & constraints
| Table | Purpose | Notable constraints |
|---|---|---|
| `users` | All accounts | `email` unique; `role` enum; `isActive`/`isSuspended` |
| `branches` | Kicukiro/Giporoso/Kibagabaga | `slug` unique; hours, contact, manager |
| `barber_profiles` / `customer_profiles` | Role profiles | `userId` unique |
| `barber_branch_assignments` | Staff ↔ branch (transfer preserves history) | unique(barber,branch) where active |
| `services` / `barber_services` | Catalog + eligibility | price RWF, duration + buffer |
| `barber_schedules` | Weekly hours + breaks per branch | unique(barber,branch,weekday) |
| `barber_attendance` | Daily PRESENT/ABSENT/LATE/ON_LEAVE | unique(barber,date) |
| `appointments` | Core booking | status + arrivalStatus enums; `rescheduledFrom/To` links |
| `booking_holds` | Temporary unpaid holds | `expiresAt`; Redis mirrors TTL |
| `payments` | SERVICE vs DEPOSIT split | `providerRef` unique; status machine |
| `refunds` / `payment_credits` | Refund + reschedule credit | idempotency keys; provider-confirmed completion |
| `reschedule_requests` | Late/reschedule workflow | PENDING→APPROVED/REJECTED + reviewer |
| `notifications` | In-app (+ email/SMS adapters) | userId index, `isRead` |
| `audit_logs` | Sensitive admin actions | actor, entity, IP, details JSON |
| `system_settings` | Configurable policies | key unique (grace=5min, deposit, hold TTL…) |

**Indexes:** appointments(barberId, scheduledAt), appointments(customerId, scheduledAt), appointments(branchId, scheduledAt), payments(appointmentId), notifications(userId, isRead), auditLogs(createdAt).

**Booking integrity:** creation runs in a Prisma transaction: lock barber row (`SELECT … FOR UPDATE`), re-check overlaps (schedule, breaks, attendance/absence, existing CONFIRMED appointments, buffers, active holds), insert appointment + payments + hold. Partial unique index on `(barberId, scheduledAt)` for non-cancelled rows as a backstop.

## 3. Booking & availability engine

Availability for a barber+date is computed as:
`schedule − breaks − approved absences − attendance ABSENT − existing appointments (with buffers) − active holds`.
Only genuinely free slots are returned. End time = start + service duration + buffer. Holds expire after `holdExpiryMinutes` (default 15) via Redis TTL + sweeper job.

## 4. Payments, deposits, grace period & rescheduling

- **Charge:** `servicePrice + deposit` (deposit default configurable, e.g. 2,000 RWF — never hardcoded; read from `system_settings`).
- **On-time (≤ grace, default 5 min):** staff confirms arrival → service retained, deposit refunded (provider-confirmed).
- **Late with prior notice (notified before `scheduledAt`):** staff reviews → approve reschedule → original `RESCHEDULED`, replacement created + linked, service payment credited (`PaymentCredit`), deposit refund initiated. No double charge/refund (idempotency keys).
- **Late without notice / no-show:** staff decision recorded with reason; deposit forfeiture per policy.
- **Barber absent:** customer never penalised — offer alternative barber or reschedule; decline → full applicable refund incl. deposit.
- **Refunds:** `PENDING → PROCESSING → COMPLETED` only on provider webhook/confirmation. Duplicate refunds blocked by unique idempotency key.

## 5. RBAC

| Capability | CUSTOMER | BARBER | RECEPTIONIST | BRANCH_MANAGER | SUPER_ADMIN |
|---|---|---|---|---|---|
| Own bookings/profile | ✓ | — | — | — | ✓ |
| Book / pay / late-notify / reschedule-request | ✓ | — | ✓ (walk-in) | ✓ | ✓ |
| Own schedule / attendance / complete appts | — | ✓ | — | ✓ (branch) | ✓ |
| Branch calendar / arrivals / offline payments | — | — | ✓ | ✓ | ✓ |
| Approve reschedules, manage branch staff/services | — | — | partial | ✓ (own branch) | ✓ |
| All branches, users, settings, audit, finance config | — | — | — | — | ✓ |

Enforced via `@Roles()` + `RolesGuard` on API **and** route guards + conditional rendering on web. Service layer re-checks ownership (customer sees only own rows; barber only own; manager only assigned branch).

## 6. API surface (REST, `/api/v1`)

```
POST /auth/register · POST /auth/login · POST /auth/refresh · POST /auth/logout · GET /auth/me
GET  /branches · GET /branches/:id · POST/PATCH /branches (admin/manager)
GET  /services · POST/PATCH /services (admin/manager) · POST /services/:id/barbers
GET  /barbers · GET /barbers/:id · POST/PATCH /barbers (admin)
GET  /barbers/:id/availability?date=&serviceId= · GET /barbers/:id/schedule
POST /appointments/hold · POST /appointments · GET /appointments · GET /appointments/:id
PATCH /appointments/:id/status · POST /appointments/:id/late-notify
POST /appointments/:id/reschedule-request · POST /reschedule-requests/:id/review
POST /payments/initiate · POST /payments/webhook · GET /payments · POST /payments/:id/refund
GET  /notifications · PATCH /notifications/:id/read · WS /notifications (Socket.IO)
GET/POST /attendance · GET /reports/* · GET/PATCH /settings · GET /audit-logs (admin)
```

Realtime (Socket.IO): booking confirmed, payment confirmed, late-arrival, reschedule approved/rejected, refund confirmed, barber absence, cancellation.

## 7. Security

Argon2id/bcrypt password hashing · JWT access (short-lived) + rotating refresh tokens · RBAC guards · Zod server validation · Prisma (SQL-injection safe) · Helmet/CORS/rate-limit · webhook HMAC verification · secrets via env · audit logs for admin/finance actions · ownership checks on every query.

## 8. Phased implementation (all delivered in this repo)

- **Phase 1:** structure, Prisma schema, auth/RBAC, branches, barbers, services. ✅
- **Phase 2:** schedules, availability, booking + conflict prevention, customer/barber dashboards. ✅
- **Phase 3:** payments + deposits, grace period, late-arrival, rescheduling, no-show. ✅
- **Phase 4:** receptionist/manager/admin dashboards, notifications, reports/analytics. ✅
- **Phase 5:** tests (booking conflicts, grace, refunds), responsive polish, Docker, docs. ✅

## 9. Configuration (no hardcoding)

`system_settings` keys: `gracePeriodMinutes` (5), `depositAmountRwf`, `depositPercentage`, `holdExpiryMinutes` (15), `noShowWaitingMinutes` (15), `bufferMinutes`, `cancellationHours`, `currency` (RWF). Editable by Super Admin via `/settings`; branch managers may edit branch-scoped values where authorized.
