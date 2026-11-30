export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    CONFIRMED: 'bg-emerald-100 text-emerald-800',
    PENDING: 'bg-amber-100 text-amber-800',
    COMPLETED: 'bg-stone-200 text-stone-800',
    CANCELLED: 'bg-red-100 text-red-800',
    NO_SHOW: 'bg-red-100 text-red-800',
    RESCHEDULED: 'bg-blue-100 text-blue-800',
    IN_PROGRESS: 'bg-violet-100 text-violet-800',
    PAID: 'bg-emerald-100 text-emerald-800',
    UNPAID: 'bg-amber-100 text-amber-800',
    SUCCEEDED: 'bg-emerald-100 text-emerald-800',
    REFUNDED: 'bg-stone-200 text-stone-800',
    ARRIVED_ON_TIME: 'bg-emerald-100 text-emerald-800',
    ARRIVED_LATE: 'bg-amber-100 text-amber-800',
    NOTIFIED_LATE: 'bg-blue-100 text-blue-800',
  };
  return <span className={`badge ${map[status] || 'bg-stone-100 text-stone-700'}`}>{status.replace(/_/g, ' ')}</span>;
}
