/**
 * NIK Salon — Sandbox demo server (preview only, NOT production).
 *
 * Why this exists: this sandbox cannot download Prisma native engines
 * (binaries.prisma.sh is blocked), so the production NestJS API
 * (apps/api/src, Prisma + PostgreSQL) cannot boot here.
 * This zero-dependency server implements the SAME REST surface with
 * in-memory sample data so the web app can be previewed end-to-end.
 *
 * Production: run the NestJS API with Docker (postgres + redis) instead:
 *   docker compose up -d postgres redis && npm run dev:api
 * This file is never used in production.
 */
const http = require('http');
const crypto = require('crypto');

const PORT = process.env.API_PORT || 3001;
const SECRET = process.env.JWT_SECRET || 'dev-only-change-me';
const POLICY = { gracePeriodMinutes: 5, depositAmountRwf: 2000, holdExpiryMinutes: 15, noShowWaitingMinutes: 15, bufferMinutes: 5, currency: 'RWF' };

// ── Sample data (mirrors prisma/seed.ts) ──
const branches = [
  { id: 'branch-kicukiro', name: 'NIK Salon — Kicukiro', slug: 'kicukiro', address: 'Sample address, Kicukiro, Kigali', city: 'Kigali', phone: '+250 700 000 001', email: 'kicukiro@niksalon.rw', description: 'Sample branch.', openingTime: '08:00', closingTime: '20:00', isActive: true },
  { id: 'branch-giporoso', name: 'NIK Salon — Giporoso', slug: 'giporoso', address: 'Sample address, Giporoso, Kigali', city: 'Kigali', phone: '+250 700 000 002', email: 'giporoso@niksalon.rw', description: 'Sample branch.', openingTime: '08:00', closingTime: '20:00', isActive: true },
  { id: 'branch-kibagabaga', name: 'NIK Salon — Kibagabaga', slug: 'kibagabaga', address: 'Sample address, Kibagabaga, Kigali', city: 'Kigali', phone: '+250 700 000 003', email: 'kibagabaga@niksalon.rw', description: 'Sample branch.', openingTime: '08:00', closingTime: '20:00', isActive: true },
];
const services = [
  { id: 'svc-cut', name: 'Classic Haircut (sample)', description: 'Sample service', priceRwf: 5000, durationMinutes: 45, bufferMinutes: 5, isActive: true },
  { id: 'svc-fade', name: 'Fade + Beard (sample)', description: 'Sample service', priceRwf: 8000, durationMinutes: 60, bufferMinutes: 5, isActive: true },
  { id: 'svc-kids', name: 'Kids Cut (sample)', description: 'Sample service', priceRwf: 3500, durationMinutes: 30, bufferMinutes: 5, isActive: true },
];
const users = [
  { id: 'u-admin', email: 'admin@niksalon.rw', password: 'Admin123!', role: 'SUPER_ADMIN', firstName: 'Super', lastName: 'Admin', phone: '+250 700 000 000' },
  { id: 'u-manager', email: 'manager@niksalon.rw', password: 'Manager123!', role: 'BRANCH_MANAGER', firstName: 'Branch', lastName: 'Manager', phone: '+250 700 000 000' },
  { id: 'u-reception', email: 'reception@niksalon.rw', password: 'Reception123!', role: 'RECEPTIONIST', firstName: 'Front', lastName: 'Desk', phone: '+250 700 000 000' },
  { id: 'u-barber', email: 'barber@niksalon.rw', password: 'Barber123!', role: 'BARBER', firstName: 'Sample', lastName: 'Barber', phone: '+250 700 000 000', barberProfile: { id: 'barber-1' } },
  { id: 'u-customer', email: 'customer@niksalon.rw', password: 'Customer123!', role: 'CUSTOMER', firstName: 'Sample', lastName: 'Customer', phone: '+250 700 000 000', customerProfile: { id: 'cust-1' } },
];
const barbers = [
  { id: 'barber-1', bio: 'Sample barber bio.', experienceYears: 5, specialty: 'Fades & classic cuts (sample)', user: { firstName: 'Sample', lastName: 'Barber' }, assignments: branches.map((b) => ({ branch: b })), services: services.map((s) => ({ service: s })) },
];
let appointments = [];
let payments = [];
let notifications = [];
let holds = [];
let seq = 0;
const uid = (p) => `${p}-${++seq}-${crypto.randomBytes(3).toString('hex')}`;

// ── Tiny auth (HMAC tokens, scrypt passwords) ──
function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`; }
function verifyPw(pw, stored) { const [salt, hash] = stored.split(':'); return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), crypto.scryptSync(pw, salt, 64)); }
users.forEach((u) => { u.passwordHash = hashPw(u.password); delete u.password; });
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}
function verify(token) {
  try {
    const [body, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    return JSON.parse(Buffer.from(body, 'base64url').toString());
  } catch { return null; }
}
function publicUser(u) { const { passwordHash, ...rest } = u; return rest; }

function notify(userId, title, message) {
  notifications.unshift({ id: uid('ntf'), userId, title, message, isRead: false, createdAt: new Date().toISOString() });
}

// ── Helpers ──
function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); } });
  });
}
function authUser(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  const payload = verify(h.slice(7));
  if (!payload) return null;
  return users.find((u) => u.id === payload.sub) || null;
}
function overlaps(aS, aE, bS, bE) { return aS < bE && bS < aE; }
function slotsFor(barberId, branchId, dateStr, serviceId) {
  const service = services.find((s) => s.id === serviceId) || services[0];
  const date = new Date(dateStr);
  const slots = [];
  const busy = appointments
    .filter((a) => a.barberId === barberId && a.branchId === branchId && new Date(a.scheduledAt).toDateString() === date.toDateString() && ['PENDING', 'CONFIRMED', 'IN_PROGRESS'].includes(a.status))
    .map((a) => [new Date(a.scheduledAt).getTime(), new Date(a.endsAt).getTime()]);
  for (let t = 8 * 60; t + service.durationMinutes <= 20 * 60; t += 15) {
    if (overlaps(t, t + service.durationMinutes, 13 * 60, 14 * 60)) continue; // break 13:00-14:00
    const start = new Date(date); start.setHours(0, 0, 0, 0); start.setMinutes(t);
    const end = new Date(start.getTime() + service.durationMinutes * 60000);
    if (start < new Date()) continue;
    if (busy.some(([bs, be]) => overlaps(start.getTime(), end.getTime(), bs, be))) continue;
    slots.push({ start: `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, end: `${String(Math.floor((t + service.durationMinutes) / 60)).padStart(2, '0')}:${String((t + service.durationMinutes) % 60).padStart(2, '0')}`, startAt: start.toISOString() });
  }
  return { slots, durationMinutes: service.durationMinutes };
}

// ── Router ──
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname.replace(/^\/api\/v1/, '');
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const body = req.method === 'POST' || req.method === 'PATCH' ? await readBody(req) : {};
  const user = authUser(req);

  try {
    // Health
    if (path === '/health' && req.method === 'GET') return send(res, 200, { status: 'ok', service: 'nik-salon-demo', sandbox: true });

    // Auth
    if (path === '/auth/register' && req.method === 'POST') {
      if (users.some((u) => u.email === body.email)) return send(res, 409, { message: 'Email already in use' });
      const u = { id: uid('u'), email: body.email, passwordHash: hashPw(body.password), role: 'CUSTOMER', firstName: body.firstName, lastName: body.lastName, phone: body.phone, customerProfile: { id: uid('cust') } };
      users.push(u);
      return send(res, 201, { accessToken: sign({ sub: u.id, email: u.email, role: u.role }), refreshToken: crypto.randomBytes(16).toString('hex') });
    }
    if (path === '/auth/login' && req.method === 'POST') {
      const u = users.find((x) => x.email === body.email);
      if (!u || !verifyPw(body.password, u.passwordHash)) return send(res, 401, { message: 'Invalid email or password' });
      return send(res, 200, { accessToken: sign({ sub: u.id, email: u.email, role: u.role }), refreshToken: crypto.randomBytes(16).toString('hex') });
    }
    if (path === '/auth/me' && req.method === 'GET') {
      if (!user) return send(res, 401, { message: 'Unauthorized' });
      return send(res, 200, publicUser(user));
    }

    // Catalog (public)
    if (path === '/branches' && req.method === 'GET') return send(res, 200, branches);
    if (path === '/services' && req.method === 'GET') return send(res, 200, services);
    if (path === '/barbers' && req.method === 'GET') return send(res, 200, barbers);
    if (path.startsWith('/barbers/') && path.endsWith('/availability') && req.method === 'GET') {
      const barberId = path.split('/')[2];
      return send(res, 200, { barberId, ...slotsFor(barberId, url.searchParams.get('branchId'), url.searchParams.get('date'), url.searchParams.get('serviceId')) });
    }
    if (path === '/appointments/policy' && req.method === 'GET') return send(res, 200, POLICY);

    // Booking
    if (path === '/appointments/hold' && req.method === 'POST') {
      if (!user) return send(res, 401, { message: 'Unauthorized' });
      const service = services.find((s) => s.id === body.serviceId);
      const scheduledAt = new Date(body.scheduledAt);
      const endsAt = new Date(scheduledAt.getTime() + service.durationMinutes * 60000);
      const avail = slotsFor(body.barberId, body.branchId, scheduledAt.toISOString().slice(0, 10), body.serviceId);
      if (!avail.slots.some((s) => s.startAt === scheduledAt.toISOString())) return send(res, 409, { message: 'Time slot is no longer available' });
      const hold = { id: uid('hold'), ...body, scheduledAt: scheduledAt.toISOString(), endsAt: endsAt.toISOString(), expiresAt: new Date(Date.now() + POLICY.holdExpiryMinutes * 60000).toISOString() };
      holds.push(hold);
      return send(res, 201, { hold, servicePriceRwf: service.priceRwf, depositRwf: POLICY.depositAmountRwf, totalRwf: service.priceRwf + POLICY.depositAmountRwf });
    }
    if (path === '/appointments' && req.method === 'POST') {
      if (!user) return send(res, 401, { message: 'Unauthorized' });
      const service = services.find((s) => s.id === body.serviceId);
      const scheduledAt = new Date(body.scheduledAt);
      const endsAt = new Date(scheduledAt.getTime() + service.durationMinutes * 60000);
      const appt = { id: uid('appt'), customerId: body.customerId, barberId: body.barberId, branchId: body.branchId, serviceId: body.serviceId, scheduledAt: scheduledAt.toISOString(), endsAt: endsAt.toISOString(), status: 'PENDING', paymentStatus: 'UNPAID', arrivalStatus: 'NOT_ARRIVED', service, branch: branches.find((b) => b.id === body.branchId), barber: { id: body.barberId, user: { firstName: 'Sample', lastName: 'Barber' } } };
      appointments.push(appt);
      payments.push({ id: uid('pay'), appointmentId: appt.id, customerId: body.customerId, type: 'SERVICE', amountRwf: service.priceRwf, status: 'PENDING', refunds: [] });
      payments.push({ id: uid('pay'), appointmentId: appt.id, customerId: body.customerId, type: 'DEPOSIT', amountRwf: POLICY.depositAmountRwf, status: 'PENDING', refunds: [] });
      return send(res, 201, appt);
    }
    if (path === '/appointments' && req.method === 'GET') {
      if (!user) return send(res, 401, { message: 'Unauthorized' });
      let list = appointments;
      if (user.role === 'CUSTOMER') list = list.filter((a) => a.customerId === user.customerProfile?.id);
      if (user.role === 'BARBER') list = list.filter((a) => a.barberId === user.barberProfile?.id);
      return send(res, 200, list);
    }
    const apptMatch = path.match(/^\/appointments\/([^/]+)\/(confirm-arrival|late-notify|reschedule-request|no-show|status)$/);
    if (apptMatch && req.method === 'POST') {
      const appt = appointments.find((a) => a.id === apptMatch[1]);
      if (!appt) return send(res, 404, { message: 'Appointment not found' });
      if (apptMatch[2] === 'confirm-arrival') { appt.arrivalStatus = 'ARRIVED_ON_TIME'; appt.status = 'IN_PROGRESS'; return send(res, 200, { onTime: true }); }
      if (apptMatch[2] === 'late-notify') { const prior = new Date() < new Date(appt.scheduledAt); appt.arrivalStatus = prior ? 'NOTIFIED_LATE' : 'ARRIVED_LATE'; notify('u-reception', 'Late-arrival notification', body.message || 'Customer running late'); return send(res, 200, { priorNotification: prior }); }
      if (apptMatch[2] === 'reschedule-request') { notify('u-manager', 'Reschedule requested', body.reason || 'Reschedule requested'); return send(res, 201, { id: uid('rs'), status: 'PENDING' }); }
      if (apptMatch[2] === 'no-show') { appt.status = 'NO_SHOW'; appt.arrivalStatus = 'NO_SHOW'; return send(res, 200, appt); }
    }
    if (apptMatch && req.method === 'PATCH') {
      const appt = appointments.find((a) => a.id === apptMatch[1]);
      if (!appt) return send(res, 404, { message: 'Appointment not found' });
      appt.status = body.status;
      return send(res, 200, appt);
    }

    // Payments (sandbox mock)
    if (path === '/payments/initiate' && req.method === 'POST') {
      const appt = appointments.find((a) => a.id === body.appointmentId);
      if (!appt) return send(res, 404, { message: 'Appointment not found' });
      const total = payments.filter((p) => p.appointmentId === appt.id && p.status === 'PENDING').reduce((s, p) => s + Number(p.amountRwf), 0);
      return send(res, 200, { provider: 'mock', providerRef: `NIK_${appt.id}_sandbox`, totalRwf: total, currency: 'RWF', sandbox: true });
    }
    if (path === '/payments/webhook' && req.method === 'POST') {
      const apptId = (body.providerRef || '').split('_')[1];
      payments.filter((p) => p.appointmentId === apptId).forEach((p) => { p.status = 'SUCCEEDED'; });
      const appt = appointments.find((a) => a.id === apptId);
      if (appt) { appt.status = 'CONFIRMED'; appt.paymentStatus = 'PAID'; notify(user?.id || 'u-customer', 'Payment confirmed', 'Payment confirmed for your appointment.'); }
      return send(res, 200, { processed: 2, appointmentId: apptId });
    }
    if (path === '/payments' && req.method === 'GET') {
      if (!user) return send(res, 401, { message: 'Unauthorized' });
      return send(res, 200, payments);
    }

    // Notifications
    if (path === '/notifications' && req.method === 'GET') {
      if (!user) return send(res, 401, { message: 'Unauthorized' });
      return send(res, 200, notifications.filter((n) => n.userId === user.id));
    }

    // Reports
    if (path === '/reports/overview' && req.method === 'GET') {
      const revenue = payments.filter((p) => p.status === 'SUCCEEDED').reduce((s, p) => s + Number(p.amountRwf), 0);
      return send(res, 200, { totalBookings: appointments.length, completed: appointments.filter((a) => a.status === 'COMPLETED').length, cancelled: appointments.filter((a) => a.status === 'CANCELLED').length, noShows: appointments.filter((a) => a.status === 'NO_SHOW').length, revenueRwf: revenue, refundedRwf: 0, customers: users.filter((u) => u.role === 'CUSTOMER').length, barbers: users.filter((u) => u.role === 'BARBER').length, branches });
    }
    if (path === '/reports/revenue-by-branch' && req.method === 'GET') {
      return send(res, 200, branches.map((b) => ({ branchName: b.name, revenueRwf: payments.filter((p) => p.status === 'SUCCEEDED' && appointments.find((a) => a.id === p.appointmentId)?.branchId === b.id).reduce((s, p) => s + Number(p.amountRwf), 0), bookings: appointments.filter((a) => a.branchId === b.id).length })));
    }

    return send(res, 404, { message: `Not found: ${req.method} ${path}` });
  } catch (e) {
    return send(res, 500, { message: e.message });
  }
});

server.listen(PORT, '0.0.0.0', () => console.log(`NIK Salon sandbox demo server on :${PORT} (preview only)`));
