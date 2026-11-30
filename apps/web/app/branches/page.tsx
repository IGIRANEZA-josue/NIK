'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { catalogApi, Branch } from '@/lib/api';
import { MapPin, Clock, Phone, Mail } from 'lucide-react';

export default function BranchesPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    catalogApi.branches().then(setBranches).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12">
      <h1 className="font-serif text-4xl font-bold">Branch locations</h1>
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {branches.map((b) => (
          <div key={b.id} className="card">
            <h3 className="flex items-center gap-2 font-bold"><MapPin size={16} className="text-gold" /> {b.name}</h3>
            <p className="mt-2 text-sm text-stone-600">{b.address}, {b.city}</p>
            <p className="mt-1 flex items-center gap-1 text-xs text-stone-500"><Clock size={12} /> {b.openingTime} – {b.closingTime}</p>
            {b.phone && <p className="mt-1 flex items-center gap-1 text-xs text-stone-500"><Phone size={12} /> {b.phone}</p>}
            {b.email && <p className="mt-1 flex items-center gap-1 text-xs text-stone-500"><Mail size={12} /> {b.email}</p>}
            <p className="mt-2 text-sm text-stone-600">{b.description}</p>
            <Link href={`/book?branch=${b.id}`} className="btn-primary mt-4 !px-4 !py-2 text-xs">Book here</Link>
          </div>
        ))}
      </div>
    </div>
  );
}
