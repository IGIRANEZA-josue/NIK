'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { catalogApi, Barber, Branch } from '@/lib/api';
import { Award } from 'lucide-react';

export default function BarbersPage() {
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    catalogApi.branches().then(setBranches).catch(() => {});
  }, []);

  useEffect(() => {
    catalogApi.barbers(branchId || undefined).then(setBarbers).catch((e) => setError(e.message));
  }, [branchId]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12">
      <h1 className="font-serif text-4xl font-bold">Our barbers</h1>
      <div className="mt-4 flex items-center gap-3">
        <label className="text-sm font-medium">Branch:</label>
        <select className="input !w-56" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
          <option value="">All branches</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {barbers.map((b) => (
          <div key={b.id} className="card">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-ink font-bold text-gold">
                {b.user.firstName[0]}{b.user.lastName[0]}
              </div>
              <div>
                <h3 className="font-bold">{b.user.firstName} {b.user.lastName}</h3>
                <p className="flex items-center gap-1 text-xs text-stone-500"><Award size={12} className="text-gold" /> {b.experienceYears} yrs · {b.specialty || 'General'}</p>
              </div>
            </div>
            <p className="mt-3 text-sm text-stone-600">{b.bio}</p>
            <p className="mt-2 text-xs text-stone-500">
              Branches: {b.assignments?.map((a) => a.branch.name.replace('NIK Salon — ', '')).join(', ') || '—'}
            </p>
            <Link href="/book" className="btn-primary mt-4 !px-4 !py-2 text-xs">Book with {b.user.firstName}</Link>
          </div>
        ))}
      </div>
    </div>
  );
}
