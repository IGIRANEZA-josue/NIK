'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { catalogApi, Branch, Service, formatRWF } from '@/lib/api';
import { MapPin, Clock, Star, ArrowRight, ShieldCheck, CalendarCheck, CreditCard } from 'lucide-react';

export default function Home() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([catalogApi.branches(), catalogApi.services()])
      .then(([b, s]) => { setBranches(b); setServices(s.slice(0, 3)); })
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div>
      {/* Hero */}
      <section className="bg-ink text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 md:py-24">
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-gold">Kicukiro · Giporoso · Kibagabaga</p>
          <h1 className="mt-4 max-w-2xl font-serif text-4xl font-bold leading-tight md:text-6xl">
            Look sharp. Book in seconds.
          </h1>
          <p className="mt-4 max-w-xl text-stone-300">
            NIK Salon&apos;s smart booking platform — choose your branch, service and barber, pay securely with a refundable attendance deposit, and manage everything from one account.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/book" className="btn-gold">Book an appointment <ArrowRight size={16} /></Link>
            <Link href="/services" className="btn-ghost !bg-transparent !text-white !border-stone-600">View services</Link>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-stone-700 p-4">
              <CalendarCheck className="text-gold" size={20} />
              <p className="mt-2 text-sm font-semibold">Real-time availability</p>
              <p className="text-xs text-stone-400">Only genuinely free slots — no double booking.</p>
            </div>
            <div className="rounded-2xl border border-stone-700 p-4">
              <ShieldCheck className="text-gold" size={20} />
              <p className="mt-2 text-sm font-semibold">Refundable deposit</p>
              <p className="text-xs text-stone-400">Arrive on time within the 5-minute grace period and get your deposit back.</p>
            </div>
            <div className="rounded-2xl border border-stone-700 p-4">
              <CreditCard className="text-gold" size={20} />
              <p className="mt-2 text-sm font-semibold">Secure payments</p>
              <p className="text-xs text-stone-400">Service price + deposit, recorded separately with full history.</p>
            </div>
          </div>
        </div>
      </section>

      {error && <p className="mx-auto max-w-7xl px-4 pt-4 text-sm text-red-600">Could not load live data: {error}. Is the API running on port 3001?</p>}

      {/* Branches */}
      <section className="mx-auto max-w-7xl px-4 py-14">
        <h2 className="font-serif text-3xl font-bold">Our branches</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {branches.map((b) => (
            <div key={b.id} className="card">
              <div className="flex items-center gap-2"><MapPin size={16} className="text-gold" /><h3 className="font-bold">{b.name}</h3></div>
              <p className="mt-2 text-sm text-stone-600">{b.address}</p>
              <p className="mt-1 flex items-center gap-1 text-xs text-stone-500"><Clock size={12} /> {b.openingTime} – {b.closingTime}</p>
              <Link href={`/book?branch=${b.id}`} className="btn-primary mt-4 !px-4 !py-2 text-xs">Book at this branch</Link>
            </div>
          ))}
          {!branches.length && !error && <p className="text-sm text-stone-500">Loading branches…</p>}
        </div>
      </section>

      {/* Services */}
      <section className="bg-white py-14">
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex items-end justify-between">
            <h2 className="font-serif text-3xl font-bold">Popular services</h2>
            <Link href="/services" className="text-sm font-semibold text-gold hover:underline">All services →</Link>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {services.map((s) => (
              <div key={s.id} className="card">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold">{s.name}</h3>
                  <span className="flex items-center gap-1 text-xs text-stone-500"><Star size={12} className="text-gold" /> {s.durationMinutes} min</span>
                </div>
                <p className="mt-1 text-sm text-stone-600">{s.description}</p>
                <p className="mt-3 font-bold">{formatRWF(s.priceRwf)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
