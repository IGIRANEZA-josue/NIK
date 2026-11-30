export enum Role {
  CUSTOMER = 'CUSTOMER',
  BARBER = 'BARBER',
  RECEPTIONIST = 'RECEPTIONIST',
  BRANCH_MANAGER = 'BRANCH_MANAGER',
  SUPER_ADMIN = 'SUPER_ADMIN',
}

export enum AppointmentStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  NO_SHOW = 'NO_SHOW',
  RESCHEDULED = 'RESCHEDULED',
}

export const CURRENCY = 'RWF';
export const DEFAULT_GRACE_PERIOD_MINUTES = 5;
export const DEFAULT_DEPOSIT_RWF = 2000;
export const DEFAULT_HOLD_EXPIRY_MINUTES = 15;

export function formatRWF(amount: number | string): string {
  const n = typeof amount === 'string' ? Number(amount) : amount;
  return `${n.toLocaleString('en-RW')} RWF`;
}
