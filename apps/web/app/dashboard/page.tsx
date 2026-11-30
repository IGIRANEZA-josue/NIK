'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { bookingApi, paymentApi, notificationApi, reportApi, Appointment, formatRWF } from '@/lib/api';
import { StatusBadge } from '@/components/ui/badge';
import { StatCard } from '@/components/ui/card';
import { Bell, Calendar, CreditCard, Clock, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';

export default function DashboardPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [payments, setPayments] = useState<Array<{ id: string; type: string; amountRwf: string | number; status: string; refunds: unknown[] }>>([]);
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; message: string; isRead: boolean; createdAt: string }>>([]);
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');
  const [lateMsg, setLateMsg] = useState<Record<string, string>>({});
  const [rescheduleReason, setRescheduleReason] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!user) return;
    bookingApi.list().then(setAppointments).catch((e) => setError(e.message));
    paymentApi.list().then(setPayments).catch(() => {});
    notificationApi.list().then(setNotifications).catch(() => {});
    if (user.role === 'BRANCH_MANAGER' || user.role === 'SUPER_ADMIN') {
      reportApi.overview().then(setOverview).catch(() => {});
    }
  }, [user]);

  if (loading) return <p className="p-16 text-center text-sm text-stone-500">Loading…</p>;
  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="font-serif text-2xl font-bold">Login required</p>
        <button className="btn-primary mt-4" onClick={() => router.push('/login')}>Go to login</button>
      </div>
    );
  }

  const upcoming = appointments.filter((a) => ['CONFIRMED', 'PENDING'].includes(a.status));
  const history = appointments.filter((a) => !['CONFIRMED', 'PENDING'].includes(a.status));

  async function act(fn: () => Promise<unknown>, msg: string) {
    try { await fn(); alert(msg); window.location.reload(); }
    catch (e) { alert(e instanceof Error ? e.message : 'Action failed'); }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-bold">{user.firstName} {user.lastName}</h1>
          <p className="text-sm text-stone-600">Role: <span className="font-semibold">{user.role.replace(/_/g, ' ')}</span></p>
        </div>
        {user.role === 'CUSTOMER' && <button className="btn-gold" onClick={() => router.push('/book')}>New booking</button>}
        {user.role === 'SUPER_ADMIN' && <button className="btn-gold" onClick={() => router.push('/admin')}>Admin console</button>}
      </div>

      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {/* Stats */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Upcoming" value={String(upcoming.length)} />
        <StatCard label="History" value={String(history.length)} />
        <StatCard label="Payments" value={String(payments.length)} />
        <StatCard label="Notifications" value={String(notifications.filter((n) => !n.isRead).length)} sub="unread" />
      </div>

      {overview && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total bookings" value={String(overview.totalBookings ?? 0)} />
          <StatCard label="Completed" value={String(overview.completed ?? 0)} />
          <StatCard label="Revenue (RWF)" value={Number(overview.revenueRwf ?? 0).toLocaleString()} />
          <StatCard label="Refunded (RWF)" value={Number(overview.refundedRwf ?? 0).toLocaleString()} />
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        {/* Appointments */}
        <div className="card lg:col-span-2">
          <h2 className="flex items-center gap-2 font-bold"><Calendar size={16} className="text-gold" /> Appointments</h2>
          {appointments.length === 0 && <p className="mt-4 text-sm text-stone-500">No appointments yet. Book your first visit!</p>}
          <div className="mt-4 space-y-3">
            {appointments.map((a) => (
              <div key={a.id} className="rounded-xl border border-stone-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{a.service.name} · {a.branch.name}</p>
                    <p className="text-xs text-stone-500">
                      {new Date(a.scheduledAt).toLocaleString()} · {a.barber.user.firstName} {a.barber.user.lastName}
                      {a.customer ? ` · ${a.customer.user.firstName} ${a.customer.user.lastName}` : ''}
                    </p>
                  </div>
                  <div className="flex gap-2"><StatusBadge status={a.status} /><StatusBadge status={a.paymentStatus} /></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(user.role === 'RECEPTIONIST' || user.role === 'BRANCH_MANAGER' || user.role === 'SUPER_ADMIN' || user.role === 'BARBER') && a.status === 'CONFIRMED' && (
                    <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => act(() => bookingApi.confirmArrival(a.id), 'Arrival confirmed')}>
                      <CheckCircle2 size={12} /> Confirm arrival
                    </button>
                  )}
                  {(user.role === 'BARBER') && a.status === 'IN_PROGRESS' && (
                    <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => act(() => bookingApi.updateStatus(a.id, 'COMPLETED'), 'Marked completed')}>
                      Complete
                    </button>
                  )}
                  {(user.role === 'CUSTOMER') && ['CONFIRMED', 'PENDING'].includes(a.status) && (
                    <>
                      <div className="flex flex-1 gap-2">
                        <input className="input !py-1.5 text-xs" placeholder="Running late? Tell us why…"
                          value={lateMsg[a.id] || ''} onChange={(e) => setLateMsg({ ...lateMsg, [a.id]: e.target.value })} />
                        <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => act(() => bookingApi.lateNotify(a.id, lateMsg[a.id] || 'Running late'), 'Late notification sent')}>
                          <AlertTriangle size={12} /> Notify late
                        </button>
                      </div>
                      <div className="flex flex-1 gap-2">
                        <input className="input !py-1.5 text-xs" placeholder="Reschedule reason…"
                          value={rescheduleReason[a.id] || ''} onChange={(e) => setRescheduleReason({ ...rescheduleReason, [a.id]: e.target.value })} />
                        <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => act(() => bookingApi.requestReschedule(a.id, rescheduleReason[a.id]), 'Reschedule requested')}>
                          <Clock size={12} /> Request reschedule
                        </button>
                      </div>
                    </>
                  )}
                  {(user.role === 'RECEPTIONIST' || user.role === 'BRANCH_MANAGER' || user.role === 'SUPER_ADMIN') && a.status === 'CONFIRMED' && (
                    <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => act(() => bookingApi.markNoShow(a.id, 'No-show'), 'Marked no-show')}>
                      <XCircle size={12} /> Mark no-show
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Side column */}
        <div className="space-y-6">
          <div className="card">
            <h2 className="flex items-center gap-2 font-bold"><Bell size={16} className="text-gold" /> Notifications</h2>
            <div className="mt-3 space-y-2">
              {notifications.slice(0, 8).map((n) => (
                <div key={n.id} className={`rounded-xl border p-3 text-sm ${n.isRead ? 'border-stone-200' : 'border-gold/50 bg-cream'}`}>
                  <p className="font-semibold">{n.title}</p>
                  <p className="text-stone-600">{n.message}</p>
                  <p className="mt-1 text-xs text-stone-400">{new Date(n.createdAt).toLocaleString()}</p>
                </div>
              ))}
              {!notifications.length && <p className="text-sm text-stone-500">No notifications.</p>}
            </div>
          </div>
          <div className="card">
            <h2 className="flex items-center gap-2 font-bold"><CreditCard size={16} className="text-gold" /> Payments & refunds</h2>
            <div className="mt-3 space-y-2">
              {payments.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-xl border border-stone-200 p-3 text-sm">
                  <div>
                    <p className="font-semibold">{p.type} · {formatRWF(p.amountRwf)}</p>
                    <p className="text-xs text-stone-500">{p.refunds.length} refund(s)</p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
              ))}
              {!payments.length && <p className="text-sm text-stone-500">No payments yet.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
