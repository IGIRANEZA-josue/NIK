'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { catalogApi, reportApi, bookingApi, Service, Branch, Barber, formatRWF } from '@/lib/api';
import { StatCard } from '@/components/ui/card';

export default function AdminPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [revenue, setRevenue] = useState<Array<{ branchName: string; revenueRwf: number; bookings: number }>>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', priceRwf: '', durationMinutes: '45' });

  useEffect(() => {
    if (!user) return;
    if (user.role !== 'SUPER_ADMIN' && user.role !== 'BRANCH_MANAGER') { router.push('/dashboard'); return; }
    reportApi.overview().then(setOverview).catch((e) => setError(e.message));
    reportApi.revenueByBranch().then(setRevenue).catch(() => {});
    catalogApi.services().then(setServices).catch(() => {});
    catalogApi.branches().then(setBranches).catch(() => {});
    catalogApi.barbers().then(setBarbers).catch(() => {});
  }, [user, router]);

  if (loading) return <p className="p-16 text-center text-sm text-stone-500">Loading…</p>;
  if (!user || (user.role !== 'SUPER_ADMIN' && user.role !== 'BRANCH_MANAGER')) return null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10">
      <h1 className="font-serif text-3xl font-bold">Admin console</h1>
      <p className="text-sm text-stone-600">Manage branches, services, barbers, revenue and performance.</p>
      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Bookings" value={String(overview?.totalBookings ?? 0)} />
        <StatCard label="Completed" value={String(overview?.completed ?? 0)} />
        <StatCard label="Revenue (RWF)" value={Number(overview?.revenueRwf ?? 0).toLocaleString()} />
        <StatCard label="No-shows" value={String(overview?.noShows ?? 0)} />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="font-bold">Revenue by branch</h2>
          <div className="mt-3 space-y-2">
            {revenue.map((r) => (
              <div key={r.branchName} className="flex justify-between rounded-xl border border-stone-200 p-3 text-sm">
                <span>{r.branchName}</span>
                <span className="font-semibold">{formatRWF(r.revenueRwf)} · {r.bookings} bookings</span>
              </div>
            ))}
            {!revenue.length && <p className="text-sm text-stone-500">No revenue data yet.</p>}
          </div>
        </div>
        <div className="card">
          <h2 className="font-bold">Branches ({branches.length})</h2>
          <div className="mt-3 space-y-2">
            {branches.map((b) => (
              <div key={b.id} className="rounded-xl border border-stone-200 p-3 text-sm">
                <p className="font-semibold">{b.name}</p>
                <p className="text-stone-500">{b.address} · {b.openingTime}–{b.closingTime}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h2 className="font-bold">Services ({services.length})</h2>
          <div className="mt-3 space-y-2">
            {services.map((s) => (
              <div key={s.id} className="flex justify-between rounded-xl border border-stone-200 p-3 text-sm">
                <span>{s.name} ({s.durationMinutes} min)</span>
                <span className="font-semibold">{formatRWF(s.priceRwf)}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-stone-500">Create/edit services via API: POST /services (manager/admin). Prices are never hardcoded.</p>
          <div className="mt-3 flex gap-2">
            <input className="input" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="input" placeholder="Price RWF" type="number" value={form.priceRwf} onChange={(e) => setForm({ ...form, priceRwf: e.target.value })} />
            <input className="input" placeholder="Minutes" type="number" value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} />
          </div>
          <button className="btn-primary mt-3 !px-4 !py-2 text-xs" onClick={async () => {
            try {
              const token = localStorage.getItem('nik_access_token');
              const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1'}/services`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ name: form.name, priceRwf: Number(form.priceRwf), durationMinutes: Number(form.durationMinutes) }),
              });
              if (!res.ok) throw new Error('Create failed');
              alert('Service created'); window.location.reload();
            } catch (e) { alert(e instanceof Error ? e.message : 'Failed'); }
          }}>Create service</button>
        </div>
        <div className="card">
          <h2 className="font-bold">Barbers ({barbers.length})</h2>
          <div className="mt-3 space-y-2">
            {barbers.map((b) => (
              <div key={b.id} className="rounded-xl border border-stone-200 p-3 text-sm">
                <p className="font-semibold">{b.user.firstName} {b.user.lastName}</p>
                <p className="text-stone-500">{b.experienceYears} yrs · {b.specialty || 'General'}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
