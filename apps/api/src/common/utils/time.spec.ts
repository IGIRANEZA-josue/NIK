import { isWithinGrace, isPriorNotification, overlaps } from './time';

describe('grace period', () => {
  const scheduled = new Date('2026-01-01T10:00:00Z');
  it('on time at 10:00', () => expect(isWithinGrace(scheduled, new Date('2026-01-01T10:00:00Z'), 5)).toBe(true));
  it('on time at 10:03', () => expect(isWithinGrace(scheduled, new Date('2026-01-01T10:03:00Z'), 5)).toBe(true));
  it('within grace at 10:05', () => expect(isWithinGrace(scheduled, new Date('2026-01-01T10:05:00Z'), 5)).toBe(true));
  it('late at 10:06', () => expect(isWithinGrace(scheduled, new Date('2026-01-01T10:06:00Z'), 5)).toBe(false));
});

describe('prior notification', () => {
  const scheduled = new Date('2026-01-01T10:00:00Z');
  it('before start qualifies', () => expect(isPriorNotification(scheduled, new Date('2026-01-01T09:59:00Z'))).toBe(true));
  it('after start does not qualify', () => expect(isPriorNotification(scheduled, new Date('2026-01-01T10:01:00Z'))).toBe(false));
});

describe('overlaps', () => {
  it('detects overlap', () => expect(overlaps(0, 60, 30, 90)).toBe(true));
  it('allows adjacent', () => expect(overlaps(0, 60, 60, 120)).toBe(false));
});
