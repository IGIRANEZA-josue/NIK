'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { catalogApi, bookingApi, paymentApi, authApi, Branch, Service, Barber, formatRWF } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { CheckCircle2, Clock, CreditCard, Loader2 } from 'lucide-react';

function BookInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [slots, setSlots] = useState<Array<{ start: string; end: string; startAt: string }>>([]);
  const [branchId, setBranchId] = useState(params.get('branch') || '');
  const [serviceId, setServiceId] = useState('');
  const [barberId, setBarberId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [slot, setSlot] = useState('');
  const [summary, setSummary] = useState<{ holdId: string; totalRwf: number; depositRwf: number; servicePriceRwf: number; expiresAt: string } | null>(null);
  const [appointmentId, setAppointmentId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    catalogApi.branches().then(setBranches).catch(() => {});
    catalogApi.services().then(setServices).catch(() => {});
  }, []);

  useEffect(() => {
    if (branchId) catalogApi.barbers(branchId).then(setBarbers).catch(() => {});
  }, [branchId]);

  useEffect(() => {
    if (barberId && branchId && date) {
      catalogApi.availability(barberId, branchId, date, serviceId || undefined)
        .then((r) => setSlots(r.slots))
        .catch(() => setSlots([]));
    }
  }, [barberId, branchId, date, serviceId]);

  async function createHold() {
    if (!user?.customerProfile?.id) { setError('Please login as a customer to book.'); return; }
    if (!branchId || !serviceId || !barberId || !slot) { setError('Select branch, service, barber and time.'); return; }
    setBusy(true); setError('');
    try {
      const res = await bookingApi.hold({ customerId: user.customerProfile.id, barberId, branchId, serviceId, scheduledAt: slot });
      setSummary({ holdId: res.hold.id, totalRwf: res.totalRwf, depositRwf: res.depositRwf, servicePriceRwf: res.servicePriceRwf, expiresAt: res.hold.expiresAt });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not hold slot');
    } finally { setBusy(false); }
  }

  async function confirmBooking() {
    if (!user?.customerProfile?.id || !summary) return;
    if (!accepted) { setError('Please accept the booking and cancellation policies.'); return; }
    setBusy(true); setError('');
    try {
      const appt = await bookingApi.create({ customerId: user.customerProfile.id, barberId, branchId, serviceId, scheduledAt: slot, holdId: summary.holdId });
      setAppointmentId(appt.id);
      // Initiate payment (sandbox mock in dev)
      const init = await paymentApi.initiate(appt.id);
      // In sandbox, confirm via webhook
      await paymentApi.webhook(init.providerRef);
      router.push('/dashboard');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Booking failed');
    } finally { setBusy(false); }
  }

  if (authLoading) return <p className="mx-auto max-w-3xl px-4 py-16 text-center text-sm text-stone-500">Loading…</p>;
  if (!user) return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="font-serif text-2xl font-bold">Login required</p>
      <p className="mt-2 text-sm text-stone-600">Please login or register to book an appointment.</p>
      <button className="btn-primary mt-4" onClick={() => router.push('/login')}>Go to login</button>
    </div>
  );

  const selectedService = services.find((s) => s.id === serviceId);
  const selectedBarber = barbers.find((b) => b.id === barberId);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-serif text-4xl font-bold">Book appointment</h1>
      <p className="mt-1 text-sm text-stone-600">Step-by-step booking with real-time availability. No double booking.</p>

      <div className="card mt-8 space-y-5">
        <div>
          <label className="label">1. Select branch</label>
          <select className="input" value={branchId} onChange={(e) => { setBranchId(e.target.value); setBarberId(''); setSlot(''); setSummary(null); }}>
            <option value="">Choose a branch…</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">2. Select service</label>
          <select className="input" value={serviceId} onChange={(e) => { setServiceId(e.target.value); setSlot(''); setSummary(null); }}>
            <option value="">Choose a service…</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name} — {formatRWF(s.priceRwf)} ({s.durationMinutes} min)</option>)}
          </select>
        </div>
        <div>
          <label className="label">3. Select barber</label>
          <select className="input" value={barberId} onChange={(e) => { setBarberId(e.target.value); setSlot(''); setSummary(null); }}>
            <option value="">Choose a barber…</option>
            {barbers.map((b) => <option key={b.id} value={b.id}>{b.user.firstName} {b.user.lastName} ({b.experienceYears} yrs)</option>)}
          </select>
        </div>
        <div>
          <label className="label">4. Select date</label>
          <input className="input" type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => { setDate(e.target.value); setSlot(''); setSummary(null); }} />
        </div>
        <div>
          <label className="label">5. Select time (genuinely available slots)</label>
          {barberId ? (
            slots.length ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slots.map((s) => (
                  <button key={s.startAt} type="button"
                    onClick={() => { setSlot(s.startAt); setSummary(null); }}
                    className={`rounded-xl border px-3 py-2 text-sm font-medium ${slot === s.startAt ? 'border-ink bg-ink text-white' : 'border-stone-300 hover:bg-stone-50'}`}>
                    {s.start}
                  </button>
                ))}
              </div>
            ) : <p className="text-sm text-stone-500">No available slots for this date. Try another date.</p>
          ) : <p className="text-sm text-stone-500">Select a barber first.</p>}
        </div>

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        {!summary ? (
          <button className="btn-primary w-full" disabled={busy || !slot} onClick={createHold}>
            {busy ? <Loader2 className="animate-spin" size={16} /> : <Clock size={16} />} Hold this slot & view summary
          </button>
        ) : (
          <div className="rounded-2xl border border-gold/50 bg-cream p-5">
            <h3 className="flex items-center gap-2 font-bold"><CreditCard size={16} className="text-gold" /> Booking summary</h3>
            <dl className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between"><dt>Branch</dt><dd>{branches.find((b) => b.id === branchId)?.name}</dd></div>
              <div className="flex justify-between"><dt>Barber</dt><dd>{selectedBarber?.user.firstName} {selectedBarber?.user.lastName}</dd></div>
              <div className="flex justify-between"><dt>Service</dt><dd>{selectedService?.name} ({selectedService?.durationMinutes} min)</dd></div>
              <div className="flex justify-between"><dt>Date & time</dt><dd>{new Date(slot).toLocaleString()}</dd></div>
              <div className="flex justify-between"><dt>Service price</dt><dd>{formatRWF(summary.servicePriceRwf)}</dd></div>
              <div className="flex justify-between"><dt>Refundable deposit</dt><dd>{formatRWF(summary.depositRwf)}</dd></div>
              <div className="flex justify-between border-t pt-2 font-bold"><dt>Total to pay</dt><dd>{formatRWF(summary.totalRwf)}</dd></div>
            </dl>
            <p className="mt-3 text-xs text-stone-600">
              Policies: 5-minute grace period. Arrive on time for deposit refund. Notify before appointment time if late.
              Hold expires {new Date(summary.expiresAt).toLocaleString()}.
            </p>
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-1" />
              I accept the booking, late-arrival and cancellation policies.
            </label>
            <button className="btn-gold mt-4 w-full" disabled={busy} onClick={confirmBooking}>
              {busy ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle2 size={16} />} Pay & confirm booking
            </button>
            <p className="mt-2 text-center text-xs text-stone-500">Sandbox payment in development — no real charge.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function BookPage() {
  return (
    <Suspense fallback={<p className="p-8 text-center text-sm">Loading…</p>}>
      <BookInner />
    </Suspense>
  );
}
