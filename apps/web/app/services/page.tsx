'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { catalogApi, Service, formatRWF } from '@/lib/api';
import { Clock } from 'lucide-react';

export default function ServicesPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    catalogApi.services().then(setServices).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12">
      <h1 className="font-serif text-4xl font-bold">Services & prices</h1>
      <p className="mt-2 text-stone-600">All prices in RWF. A refundable attendance deposit is added at booking and refunded on on-time arrival.</p>
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {services.map((s) => (
          <div key={s.id} className="card">
            <h3 className="text-lg font-bold">{s.name}</h3>
            <p className="mt-1 text-sm text-stone-600">{s.description}</p>
            <p className="mt-3 flex items-center gap-1 text-xs text-stone-500"><Clock size={12} /> {s.durationMinutes} minutes + {s.bufferMinutes} min buffer</p>
            <div className="mt-4 flex items-center justify-between">
              <p className="text-xl font-bold">{formatRWF(s.priceRwf)}</p>
              <Link href="/book" className="btn-primary !px-4 !py-2 text-xs">Book</Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
