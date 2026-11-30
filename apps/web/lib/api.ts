/**
 * Typed API client for NIK Salon backend.
 * All business logic stays server-side; this is transport + auth only.
 */

const BASE = process.env.NEXT_PUBLIC_API_URL || '/api/v1';

export type Role = 'CUSTOMER' | 'BARBER' | 'RECEPTIONIST' | 'BRANCH_MANAGER' | 'SUPER_ADMIN';

export interface User {
  id: string;
  email: string;
  role: Role;
  firstName: string;
  lastName: string;
  phone?: string;
  avatarUrl?: string;
  barberProfile?: { id: string };
  customerProfile?: { id: string };
}

export interface Branch {
  id: string;
  name: string;
  slug: string;
  address: string;
  city: string;
  phone?: string;
  email?: string;
  description?: string;
  openingTime: string;
  closingTime: string;
  isActive: boolean;
}

export interface Service {
  id: string;
  name: string;
  description?: string;
  priceRwf: string | number;
  durationMinutes: number;
  bufferMinutes: number;
  imageUrl?: string;
  isActive: boolean;
}

export interface Barber {
  id: string;
  bio?: string;
  experienceYears: number;
  specialty?: string;
  avatarUrl?: string;
  user: { firstName: string; lastName: string; avatarUrl?: string };
  assignments?: Array<{ branch: Branch }>;
  services?: Array<{ service: Service }>;
}

export interface Appointment {
  id: string;
  scheduledAt: string;
  endsAt: string;
  status: string;
  paymentStatus: string;
  arrivalStatus: string;
  service: Service;
  branch: Branch;
  barber: { id: string; user: { firstName: string; lastName: string } };
  customer?: { id: string; user: { firstName: string; lastName: string } };
  payments?: Array<{ id: string; type: string; amountRwf: string | number; status: string }>;
}

function token(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('nik_access_token');
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init.headers as Record<string, string> || {}) };
  const t = token();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { message?: string }).message || `Request failed (${res.status})`;
    throw new Error(Array.isArray(msg) ? msg.join(', ') : msg);
  }
  return data as T;
}

export const authApi = {
  login: (email: string, password: string) =>
    api<{ accessToken: string; refreshToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: { email: string; password: string; firstName: string; lastName: string; phone?: string }) =>
    api<{ accessToken: string; refreshToken: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => api<User>('/auth/me'),
};

export const catalogApi = {
  branches: () => api<Branch[]>('/branches'),
  services: () => api<Service[]>('/services'),
  barbers: (branchId?: string) => api<Barber[]>(`/barbers${branchId ? `?branchId=${branchId}` : ''}`),
  availability: (barberId: string, branchId: string, date: string, serviceId?: string) =>
    api<{ slots: Array<{ start: string; end: string; startAt: string }>; durationMinutes?: number }>(
      `/barbers/${barberId}/availability?branchId=${branchId}&date=${date}${serviceId ? `&serviceId=${serviceId}` : ''}`,
    ),
  policy: () => api<{ gracePeriodMinutes: number; depositAmountRwf: number; holdExpiryMinutes: number; currency: string }>('/appointments/policy'),
};

export const bookingApi = {
  hold: (payload: { customerId: string; barberId: string; branchId: string; serviceId: string; scheduledAt: string }) =>
    api<{ hold: { id: string; expiresAt: string }; servicePriceRwf: number; depositRwf: number; totalRwf: number }>('/appointments/hold', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  create: (payload: { customerId: string; barberId: string; branchId: string; serviceId: string; scheduledAt: string; holdId?: string }) =>
    api<Appointment>('/appointments', { method: 'POST', body: JSON.stringify(payload) }),
  list: (branchId?: string) => api<Appointment[]>(`/appointments${branchId ? `?branchId=${branchId}` : ''}`),
  get: (id: string) => api<Appointment>(`/appointments/${id}`),
  updateStatus: (id: string, status: string) =>
    api(`/appointments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  confirmArrival: (id: string) => api<{ onTime: boolean }>(`/appointments/${id}/confirm-arrival`, { method: 'POST' }),
  lateNotify: (id: string, message: string) =>
    api(`/appointments/${id}/late-notify`, { method: 'POST', body: JSON.stringify({ message }) }),
  requestReschedule: (id: string, reason?: string, proposedAt?: string) =>
    api(`/appointments/${id}/reschedule-request`, { method: 'POST', body: JSON.stringify({ reason, proposedAt }) }),
  reviewReschedule: (id: string, decision: string, note?: string, newScheduledAt?: string) =>
    api(`/reschedule-requests/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, note, newScheduledAt }) }),
  markNoShow: (id: string, reason?: string) =>
    api(`/appointments/${id}/no-show`, { method: 'POST', body: JSON.stringify({ reason }) }),
};

export const paymentApi = {
  initiate: (appointmentId: string) =>
    api<{ provider: string; providerRef: string; totalRwf: number; sandbox: boolean }>('/payments/initiate', {
      method: 'POST',
      body: JSON.stringify({ appointmentId }),
    }),
  webhook: (providerRef: string) =>
    api('/payments/webhook', { method: 'POST', body: JSON.stringify({ providerRef, payload: { sandbox: true } }) }),
  list: () => api<Array<{ id: string; type: string; amountRwf: string | number; status: string; refunds: unknown[] }>>('/payments'),
  refund: (paymentId: string, reason: string) =>
    api(`/payments/${paymentId}/refund`, { method: 'POST', body: JSON.stringify({ reason }) }),
  refundDeposit: (appointmentId: string) =>
    api(`/payments/appointments/${appointmentId}/refund-deposit`, { method: 'POST' }),
};

export const notificationApi = {
  list: () => api<Array<{ id: string; title: string; message: string; isRead: boolean; createdAt: string }>>('/notifications'),
  markRead: (id: string) => api(`/notifications/${id}/read`, { method: 'PATCH' }),
};

export const reportApi = {
  overview: (branchId?: string) => api<Record<string, unknown>>(`/reports/overview${branchId ? `?branchId=${branchId}` : ''}`),
  revenueByBranch: () => api<Array<{ branchName: string; revenueRwf: number; bookings: number }>>('/reports/revenue-by-branch'),
  barberPerformance: () => api<Array<{ name: string; total: number; completed: number }>>('/reports/barber-performance'),
};

export function formatRWF(amount: string | number): string {
  return `${Number(amount).toLocaleString('en-RW')} RWF`;
}

export function saveTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem('nik_access_token', accessToken);
  localStorage.setItem('nik_refresh_token', refreshToken);
}

export function clearTokens() {
  localStorage.removeItem('nik_access_token');
  localStorage.removeItem('nik_refresh_token');
}
