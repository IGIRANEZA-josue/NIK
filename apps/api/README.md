# NIK Salon API (NestJS)

REST API + Socket.IO realtime for the NIK Salon platform.

## Run
```bash
cp ../../.env.example ../../.env
docker compose up -d postgres redis
npm install
npx prisma migrate dev
npx prisma db seed
npm run start:dev   # http://localhost:3001/api/v1
```

## Endpoints
- `GET /health`
- `POST /auth/register|login|refresh|logout` · `GET /auth/me` · `POST /auth/staff` (admin)
- `GET /branches` · `GET /branches/:id` · `POST/PATCH /branches`
- `GET /services` · `POST/PATCH /services` · `POST /services/:id/barbers`
- `GET /barbers` · `GET /barbers/:id/availability` · `POST /barbers/:id/branches`
- `POST /appointments/hold` · `POST /appointments` · `GET /appointments` · `PATCH /appointments/:id/status`
- `POST /appointments/:id/confirm-arrival|late-notify|reschedule-request|no-show`
- `POST /reschedule-requests/:id/review`
- `POST /payments/initiate|webhook` · `POST /payments/:id/refund` · `POST /payments/refunds/:id/confirm`
- `GET /notifications` · `PATCH /notifications/:id/read` · WS `/notifications`
- `GET /reports/overview|revenue-by-branch|barber-performance`
- `GET/PATCH /settings` · `GET /users` · `GET /users/audit-logs`

Swagger: `GET /api/docs` (when `SWAGGER_ENABLED=true`).

## Payments
`PAYMENT_PROVIDER=mock` = sandbox (dev only, disabled in production). `flutterwave` = production adapter.
Refunds stay `PROCESSING` until provider confirms via `POST /payments/refunds/:id/confirm`.
