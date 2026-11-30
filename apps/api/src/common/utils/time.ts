/** "HH:mm" helpers for schedule math. */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

/** Is `now` within grace period after scheduled time? */
export function isWithinGrace(scheduledAt: Date, now: Date, graceMinutes: number): boolean {
  const diffMs = now.getTime() - scheduledAt.getTime();
  return diffMs >= 0 && diffMs <= graceMinutes * 60_000;
}

/** Was notification submitted strictly before appointment start? */
export function isPriorNotification(scheduledAt: Date, notifiedAt: Date): boolean {
  return notifiedAt.getTime() < scheduledAt.getTime();
}
