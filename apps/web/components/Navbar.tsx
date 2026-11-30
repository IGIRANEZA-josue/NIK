'use client';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { clearTokens } from '@/lib/api';
import { Scissors, LogOut, LayoutDashboard } from 'lucide-react';

export function Navbar() {
  const { user } = useAuth();
  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-cream/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-serif text-xl font-bold">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-gold"><Scissors size={18} /></span>
          NIK <span className="text-gold">Salon</span>
        </Link>
        <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
          <Link href="/services" className="hover:text-gold">Services</Link>
          <Link href="/barbers" className="hover:text-gold">Barbers</Link>
          <Link href="/branches" className="hover:text-gold">Branches</Link>
          <Link href="/book" className="hover:text-gold">Book</Link>
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <Link href="/dashboard" className="btn-ghost !px-3 !py-2 text-xs"><LayoutDashboard size={14} /> Dashboard</Link>
              <button className="btn-ghost !px-3 !py-2 text-xs" onClick={() => { clearTokens(); window.location.href = '/'; }}>
                <LogOut size={14} /> Logout
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-ghost !px-4 !py-2 text-xs">Login</Link>
              <Link href="/register" className="btn-primary !px-4 !py-2 text-xs">Register</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
