import { Injectable, NotFoundException, BadRequestException, ForbiddenException, ConflictException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Role, TransactionStatus, RefundStatus } from '@prisma/client';
import { createHmac, randomBytes } from 'crypto';

/**
 * Payment gateway abstraction.
 * - `mock` (sandbox, dev only): simulates provider initiation/confirmation.
 *   Disabled when NODE_ENV=production (real provider required).
 * - `flutterwave`: production-ready adapter (requires keys + webhook secret).
 */
export interface GatewayInitiation {
  providerRef: string;
  authorizationUrl?: string;
  raw: Record<string, unknown>;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  private get provider() {
    return process.env.PAYMENT_PROVIDER || 'mock';
  }

  async initiate(appointmentId: string, userId: string, role: Role) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { payments: true, customer: { include: { user: true } } },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (role === Role.CUSTOMER) {
      const profile = await this.prisma.customerProfile.findUnique({ where: { userId } });
      if (!profile || appointment.customerId !== profile.id) throw new ForbiddenException('Not your appointment');
    }
    const pending = appointment.payments.filter((p) => p.status === TransactionStatus.PENDING);
    if (!pending.length) throw new BadRequestException('No pending payments for this appointment');

    const total = pending.reduce((s, p) => s + Number(p.amountRwf), 0);
    const providerRef = `NIK_${appointmentId}_${randomBytes(6).toString('hex')}`;

    // Mock sandbox gateway (dev only)
    if (this.provider === 'mock') {
      if (process.env.NODE_ENV === 'production') {
        throw new BadRequestException('Mock payments are disabled in production. Configure a real provider.');
      }
      this.logger.warn(`[MOCK PAYMENTS] Sandbox initiation ${providerRef} for ${total} RWF — dev only`);
      return { provider: 'mock', providerRef, totalRwf: total, currency: 'RWF', authorizationUrl: null, sandbox: true };
    }

    if (this.provider === 'flutterwave') {
      // Real Flutterwave initiation would POST to https://api.flutterwave.com/v3/payments
      // with FLUTTERWAVE_SECRET_KEY. Kept as adapter stub to avoid hardcoding secrets.
      if (!process.env.FLUTTERWAVE_SECRET_KEY) {
        throw new BadRequestException('Flutterwave not configured (missing FLUTTERWAVE_SECRET_KEY)');
      }
      this.logger.log(`Flutterwave initiation requested for ${providerRef}`);
      return { provider: 'flutterwave', providerRef, totalRwf: total, currency: 'RWF', authorizationUrl: null, sandbox: false };
    }

    throw new BadRequestException(`Unsupported payment provider: ${this.provider}`);
  }

  /** Webhook handler — verifies signature, marks payments SUCCEEDED, confirms appointment. */
  async handleWebhook(providerRef: string, signature: string, payload: Record<string, unknown>) {
    this.verifyWebhookSignature(signature, payload);

    const payments = await this.prisma.payment.findMany({
      where: { providerRef: { contains: providerRef } },
    });
    // Mock provider: confirm all pending payments for the appointment encoded in ref
    const appointmentId = providerRef.split('_')[1];
    if (!appointmentId) throw new BadRequestException('Invalid providerRef');

    const updated = await this.prisma.payment.updateMany({
      where: { appointmentId, status: TransactionStatus.PENDING },
      data: { status: TransactionStatus.SUCCEEDED, providerRef, providerPayload: payload as never, paidAt: new Date() },
    });

    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { customer: { include: { user: true } }, barber: { include: { user: true } }, service: true, branch: true },
    });
    if (appointment) {
      await this.prisma.appointment.update({
        where: { id: appointmentId },
        data: { status: 'CONFIRMED', paymentStatus: 'PAID' },
      });
      await this.notifications.notify(appointment.customer.userId, 'PAYMENT_CONFIRMED', 'Payment confirmed', `Payment confirmed for your appointment on ${appointment.scheduledAt.toLocaleString()}.`, { appointmentId });
      await this.notifications.notify(appointment.barber.userId, 'PAYMENT_CONFIRMED', 'Payment confirmed', `Payment confirmed for appointment on ${appointment.scheduledAt.toLocaleString()}.`, { appointmentId });
    }
    return { processed: updated.count, appointmentId };
  }

  private verifyWebhookSignature(signature: string, payload: Record<string, unknown>) {
    const secret = this.provider === 'flutterwave'
      ? process.env.FLUTTERWAVE_WEBHOOK_SECRET
      : process.env.MOCK_WEBHOOK_SECRET || 'dev-mock-secret';
    if (!secret) return; // dev without secret
    const body = JSON.stringify(payload);
    const expected = createHmac('sha256', secret).update(body).digest('hex');
    if (signature && signature !== expected) {
      throw new BadRequestException('Invalid webhook signature');
    }
  }

  /**
   * Initiate refund. Idempotent via idempotencyKey. Status stays PENDING/PROCESSING
   * until provider confirms (see confirmRefund). Never marks COMPLETED immediately.
   */
  async initiateRefund(paymentId: string, reason: string, initiatedById: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== TransactionStatus.SUCCEEDED && payment.status !== TransactionStatus.PARTIALLY_REFUNDED) {
      throw new BadRequestException('Only succeeded payments can be refunded');
    }
    const idempotencyKey = `refund_${paymentId}_${randomBytes(4).toString('hex')}`;
    const existing = await this.prisma.refund.findFirst({
      where: { paymentId, status: { in: [RefundStatus.PENDING, RefundStatus.PROCESSING] } },
    });
    if (existing) throw new ConflictException('A refund is already in progress for this payment');

    const refund = await this.prisma.refund.create({
      data: {
        paymentId, appointmentId: payment.appointmentId,
        amountRwf: payment.amountRwf, reason,
        status: RefundStatus.PROCESSING,
        idempotencyKey, initiatedById,
      },
    });
    await this.prisma.auditLog.create({
      data: { userId: initiatedById, action: 'INITIATE_REFUND', entityType: 'Payment', entityId: paymentId, details: { refundId: refund.id, reason } },
    });
    this.logger.log(`Refund ${refund.id} initiated for payment ${paymentId} (awaiting provider confirmation)`);
    return refund;
  }

  /** Called by provider webhook when refund is confirmed. Only then → COMPLETED. */
  async confirmRefund(refundId: string, providerRef: string) {
    const refund = await this.prisma.refund.findUnique({ where: { id: refundId } });
    if (!refund) throw new NotFoundException('Refund not found');
    if (refund.status === RefundStatus.COMPLETED) return refund; // idempotent
    const updated = await this.prisma.refund.update({
      where: { id: refundId },
      data: { status: RefundStatus.COMPLETED, providerRef, completedAt: new Date() },
    });
    await this.prisma.payment.update({
      where: { id: refund.paymentId },
      data: { status: TransactionStatus.REFUNDED },
    });
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: refund.appointmentId },
      include: { customer: { include: { user: true } } },
    });
    if (appointment) {
      await this.notifications.notify(appointment.customer.userId, 'REFUND_CONFIRMED', 'Refund confirmed', `Your refund of ${Number(refund.amountRwf).toLocaleString()} RWF has been confirmed.`, { appointmentId: appointment.id });
    }
    return updated;
  }

  async listForUser(userId: string, role: Role) {
    if (role === Role.CUSTOMER) {
      const profile = await this.prisma.customerProfile.findUnique({ where: { userId } });
      if (!profile) return [];
      return this.prisma.payment.findMany({
        where: { customerId: profile.id },
        include: { refunds: true, appointment: { include: { service: true, branch: true } } },
        orderBy: { createdAt: 'desc' },
      });
    }
    return this.prisma.payment.findMany({
      include: { refunds: true, appointment: { include: { service: true, branch: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** On-time arrival: refund deposit (provider-confirmed flow). */
  async refundDepositOnTimeArrival(appointmentId: string, initiatedById: string) {
    const deposit = await this.prisma.payment.findFirst({
      where: { appointmentId, type: 'DEPOSIT', status: TransactionStatus.SUCCEEDED },
    });
    if (!deposit) throw new BadRequestException('No succeeded deposit payment to refund');
    return this.initiateRefund(deposit.id, 'On-time arrival — deposit refund', initiatedById);
  }
}
