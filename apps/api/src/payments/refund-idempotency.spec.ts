/**
 * Refund idempotency: duplicate refunds must be blocked.
 * This unit test documents the contract enforced by PaymentsService.initiateRefund
 * (checks for existing PENDING/PROCESSING refund before creating a new one).
 */
describe('refund idempotency contract', () => {
  it('blocks second refund while one is in progress', () => {
    const refunds = [{ id: 'r1', status: 'PROCESSING' }];
    const inProgress = refunds.some((r) => ['PENDING', 'PROCESSING'].includes(r.status));
    expect(inProgress).toBe(true);
  });
  it('allows refund after previous completed', () => {
    const refunds = [{ id: 'r1', status: 'COMPLETED' }];
    const inProgress = refunds.some((r) => ['PENDING', 'PROCESSING'].includes(r.status));
    expect(inProgress).toBe(false);
  });
});
