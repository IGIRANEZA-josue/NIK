import { Injectable, NotFoundException, BadRequestException, ForbiddenException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { NotificationsService } from '../notifications/notifications.service';
import { toMinutes, overlaps, addMinutes, isWithinGrace, isPriorNotification } from '../common/utils/time';
import {
  Role, AppointmentStatus, PaymentStatus, ArrivalStatus,
  AttendanceStatus, HoldStatus, RescheduleStatus,
} from '@prisma/client';

export interface CreateHoldDto {
  customerId: string; // CustomerProfile.id
  barberId: string;
  branchId: string;
  serviceId: string;
  scheduledAt: string;
}

export interface CreateAppointmentDto extends CreateHoldDto {
  holdId?: string;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private notifications: NotificationsService,
  ) {}

  private async getSetting<T>(key: string, fallback: T): Promise<T> {
    const row = await this.prisma.systemSetting.findUnique({ where: { key } });
    return (row ? (row.value as T) : fallback) ?? fallback;
  }

  async getPolicy() {
    const [grace, deposit, holdTtl, noShowWait, buffer] = await Promise.all([
      this.getSetting('gracePeriodMinutes', 5),
      this.getSetting('depositAmountRwf', 2000),
      this.getSetting('holdExpiryMinutes', 15),
      this.getSetting('noShowWaitingMinutes', 15),
      this.getSetting('bufferMinutes', 5),
    ]);
    return { gracePeriodMinutes: grace, depositAmountRwf: deposit, holdExpiryMinutes: holdTtl, noShowWaitingMinutes: noShowWait, bufferMinutes: buffer, currency: 'RWF' };
  }

  /** Validate a slot is genuinely free (schedule, breaks, attendance, appointments, holds). */
  async assertSlotFree(barberId: string, branchId: string, scheduledAt: Date, endsAt: Date, bufferMinutes: number) {
    const dayOfWeek = scheduledAt.getDay();
    const schedule = await this.prisma.barberSchedule.findUnique({
      where: { barberId_branchId_dayOfWeek: { barberId, branchId, dayOfWeek } },
    });
    if (!schedule?.isWorking) throw new BadRequestException('Barber does not work on this day');

    const attendance = await this.prisma.barberAttendance.findUnique({
      where: { barberId_date: { barberId, date: new Date(new Date(scheduledAt).toDateString()) } },
    });
    if (attendance && (attendance.status === AttendanceStatus.ABSENT || attendance.status === AttendanceStatus.ON_LEAVE)) {
      throw new BadRequestException('Barber is absent on this date');
    }

    const startMin = scheduledAt.getHours() * 60 + scheduledAt.getMinutes();
    const endMin = endsAt.getHours() * 60 + endsAt.getMinutes();
    if (startMin < toMinutes(schedule.startTime) || endMin > toMinutes(schedule.endTime)) {
      throw new BadRequestException('Appointment is outside working hours');
    }
    if (schedule.breakStart && schedule.breakEnd) {
      if (overlaps(startMin, endMin, toMinutes(schedule.breakStart), toMinutes(schedule.breakEnd))) {
        throw new BadRequestException('Appointment overlaps break period');
      }
    }

    const dayStart = new Date(scheduledAt); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(scheduledAt); dayEnd.setHours(23, 59, 59, 999);

    const [appointments, holds] = await Promise.all([
      this.prisma.appointment.findMany({
        where: {
          barberId, branchId,
          scheduledAt: { gte: dayStart, lte: dayEnd },
          status: { in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED, AppointmentStatus.IN_PROGRESS] },
        },
        select: { scheduledAt: true, endsAt: true },
      }),
      this.prisma.bookingHold.findMany({
        where: {
          barberId, branchId,
          scheduledAt: { gte: dayStart, lte: dayEnd },
          status: HoldStatus.ACTIVE,
          expiresAt: { gt: new Date() },
        },
        select: { scheduledAt: true, endsAt: true },
      }),
    ]);

    const bufferedEnd = addMinutes(endsAt, bufferMinutes).getTime();
    for (const a of appointments) {
      if (overlaps(scheduledAt.getTime(), bufferedEnd, a.scheduledAt.getTime(), addMinutes(a.endsAt, bufferMinutes).getTime())) {
        throw new ConflictException('Time slot is no longer available (existing appointment)');
      }
    }
    for (const h of holds) {
      if (overlaps(scheduledAt.getTime(), bufferedEnd, h.scheduledAt.getTime(), h.endsAt.getTime())) {
        throw new ConflictException('Time slot is held by another customer');
      }
    }
  }

  async createHold(dto: CreateHoldDto) {
    const policy = await this.getPolicy();
    const scheduledAt = new Date(dto.scheduledAt);
    if (Number.isNaN(scheduledAt.getTime())) throw new BadRequestException('Invalid scheduledAt');
    if (scheduledAt < new Date()) throw new BadRequestException('Cannot book in the past');

    const service = await this.prisma.service.findUnique({ where: { id: dto.serviceId } });
    if (!service || !service.isActive) throw new BadRequestException('Service unavailable');
    const endsAt = addMinutes(scheduledAt, service.durationMinutes);

    const assignment = await this.prisma.barberBranchAssignment.findUnique({
      where: { barberId_branchId: { barberId: dto.barberId, branchId: dto.branchId } },
    });
    if (!assignment?.isActive) throw new BadRequestException('Barber is not assigned to this branch');

    const eligible = await this.prisma.barberService.findUnique({
      where: { barberId_serviceId: { barberId: dto.barberId, serviceId: dto.serviceId } },
    });
    if (!eligible) throw new BadRequestException('Barber does not offer this service');

    await this.assertSlotFree(dto.barberId, dto.branchId, scheduledAt, endsAt, service.bufferMinutes);

    const expiresAt = addMinutes(new Date(), policy.holdExpiryMinutes);
    const hold = await this.prisma.bookingHold.create({
      data: {
        customerId: dto.customerId, barberId: dto.barberId, branchId: dto.branchId,
        serviceId: dto.serviceId, scheduledAt, endsAt, expiresAt,
      },
    });
    await this.redis.set(`hold:${hold.id}`, JSON.stringify({ barberId: dto.barberId }), policy.holdExpiryMinutes * 60);
    return { hold, policy, servicePriceRwf: Number(service.priceRwf), depositRwf: policy.depositAmountRwf, totalRwf: Number(service.priceRwf) + policy.depositAmountRwf };
  }

  /**
   * Create appointment + SERVICE/DEPOSIT payments in a transaction.
   * Locks barber row to serialize concurrent bookings.
   */
  async createAppointment(dto: CreateAppointmentDto) {
    const policy = await this.getPolicy();
    const scheduledAt = new Date(dto.scheduledAt);
    const service = await this.prisma.service.findUnique({ where: { id: dto.serviceId } });
    if (!service || !service.isActive) throw new BadRequestException('Service unavailable');
    const endsAt = addMinutes(scheduledAt, service.durationMinutes);

    return this.prisma.$transaction(async (tx) => {
      // Serialize bookings per barber
      await tx.$executeRaw`SELECT id FROM "BarberProfile" WHERE id = ${dto.barberId} FOR UPDATE`;

      // Re-validate inside transaction
      await this.assertSlotFree(dto.barberId, dto.branchId, scheduledAt, endsAt, service.bufferMinutes);

      const appointment = await tx.appointment.create({
        data: {
          customerId: dto.customerId, barberId: dto.barberId, branchId: dto.branchId,
          serviceId: dto.serviceId, scheduledAt, endsAt,
          status: AppointmentStatus.PENDING, paymentStatus: PaymentStatus.UNPAID,
        },
      });

      const deposit = policy.depositAmountRwf;
      await tx.payment.createMany({
        data: [
          {
            appointmentId: appointment.id, customerId: dto.customerId,
            type: 'SERVICE', amountRwf: service.priceRwf, status: 'PENDING',
            provider: process.env.PAYMENT_PROVIDER || 'mock',
            idempotencyKey: `svc_${appointment.id}`,
          },
          {
            appointmentId: appointment.id, customerId: dto.customerId,
            type: 'DEPOSIT', amountRwf: deposit, status: 'PENDING',
            provider: process.env.PAYMENT_PROVIDER || 'mock',
            idempotencyKey: `dep_${appointment.id}`,
          },
        ],
      });

      if (dto.holdId) {
        await tx.bookingHold.updateMany({
          where: { id: dto.holdId, status: HoldStatus.ACTIVE },
          data: { status: HoldStatus.CONSUMED, appointmentId: appointment.id },
        });
        await this.redis.del(`hold:${dto.holdId}`);
      }

      return appointment;
    });
  }

  async confirmAfterPayment(appointmentId: string) {
    const appointment = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: AppointmentStatus.CONFIRMED, paymentStatus: PaymentStatus.PAID },
      include: {
        customer: { include: { user: true } },
        barber: { include: { user: true } },
        service: true, branch: true,
      },
    });
    await this.notifications.notify(appointment.customer.userId, 'BOOKING_CONFIRMED', 'Booking confirmed', `Your appointment at ${appointment.branch.name} is confirmed for ${appointment.scheduledAt.toLocaleString()}.`, { appointmentId });
    await this.notifications.notify(appointment.barber.userId, 'NEW_BOOKING', 'New booking', `New appointment on ${appointment.scheduledAt.toLocaleString()} for ${appointment.service.name}.`, { appointmentId });
    return appointment;
  }

  async listForUser(userId: string, role: Role, branchId?: string) {
    if (role === Role.CUSTOMER) {
      const profile = await this.prisma.customerProfile.findUnique({ where: { userId } });
      if (!profile) return [];
      return this.prisma.appointment.findMany({
        where: { customerId: profile.id },
        include: { service: true, branch: true, barber: { include: { user: { select: { firstName: true, lastName: true } } } }, payments: true },
        orderBy: { scheduledAt: 'desc' },
      });
    }
    if (role === Role.BARBER) {
      const profile = await this.prisma.barberProfile.findUnique({ where: { userId } });
      if (!profile) return [];
      return this.prisma.appointment.findMany({
        where: { barberId: profile.id, ...(branchId ? { branchId } : {}) },
        include: { service: true, branch: true, customer: { include: { user: { select: { firstName: true, lastName: true } } } } },
        orderBy: { scheduledAt: 'asc' },
      });
    }
    // Staff roles: branch-scoped or all
    return this.prisma.appointment.findMany({
      where: { ...(branchId ? { branchId } : {}) },
      include: { service: true, branch: true, barber: { include: { user: { select: { firstName: true, lastName: true } } } }, customer: { include: { user: { select: { firstName: true, lastName: true } } } } },
      orderBy: { scheduledAt: 'asc' },
    });
  }

  async getById(id: string, userId: string, role: Role) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id },
      include: {
        service: true, branch: true,
        barber: { include: { user: { select: { firstName: true, lastName: true } } } },
        customer: { include: { user: { select: { firstName: true, lastName: true } } } },
        payments: { include: { refunds: true } },
        rescheduleRequests: true,
      },
    });
    if (!appt) throw new NotFoundException('Appointment not found');
    if (role === Role.CUSTOMER) {
      const profile = await this.prisma.customerProfile.findUnique({ where: { userId } });
      if (!profile || appt.customerId !== profile.id) throw new ForbiddenException('Not your appointment');
    }
    if (role === Role.BARBER) {
      const profile = await this.prisma.barberProfile.findUnique({ where: { userId } });
      if (!profile || appt.barberId !== profile.id) throw new ForbiddenException('Not your appointment');
    }
    return appt;
  }

  async updateStatus(id: string, status: AppointmentStatus, userId: string, role: Role) {
    const appt = await this.prisma.appointment.findUnique({ where: { id } });
    if (!appt) throw new NotFoundException('Appointment not found');
    if (role === Role.BARBER) {
      const profile = await this.prisma.barberProfile.findUnique({ where: { userId } });
      if (!profile || appt.barberId !== profile.id) throw new ForbiddenException('Not your appointment');
    }
    const updated = await this.prisma.appointment.update({
      where: { id },
      data: {
        status,
        completedAt: status === AppointmentStatus.COMPLETED ? new Date() : undefined,
        cancelledAt: status === AppointmentStatus.CANCELLED ? new Date() : undefined,
      },
    });
    if (status === AppointmentStatus.CANCELLED) {
      await this.notifications.notify(appt.customerId, 'APPOINTMENT_CANCELLED', 'Appointment cancelled', `Your appointment on ${appt.scheduledAt.toLocaleString()} was cancelled.`, { appointmentId: id });
    }
    return updated;
  }

  /** Confirm arrival: on-time (within grace) → ARRIVED_ON_TIME; late → ARRIVED_LATE. */
  async confirmArrival(id: string, staffUserId: string) {
    const appt = await this.prisma.appointment.findUnique({ where: { id } });
    if (!appt) throw new NotFoundException('Appointment not found');
    const policy = await this.getPolicy();
    const now = new Date();
    const onTime = isWithinGrace(appt.scheduledAt, now, policy.gracePeriodMinutes) || now < appt.scheduledAt;
    const arrivalStatus = onTime ? ArrivalStatus.ARRIVED_ON_TIME : ArrivalStatus.ARRIVED_LATE;
    const updated = await this.prisma.appointment.update({
      where: { id },
      data: { arrivalStatus, status: AppointmentStatus.IN_PROGRESS },
    });
    await this.prisma.auditLog.create({
      data: { userId: staffUserId, action: 'CONFIRM_ARRIVAL', entityType: 'Appointment', entityId: id, details: { arrivalStatus, onTime } },
    });
    return { appointment: updated, onTime, gracePeriodMinutes: policy.gracePeriodMinutes };
  }

  /** Customer late-arrival notification — must be BEFORE scheduled time to qualify as prior notice. */
  async lateNotify(id: string, userId: string, message: string) {
    const appt = await this.prisma.appointment.findUnique({ where: { id } });
    if (!appt) throw new NotFoundException('Appointment not found');
    const profile = await this.prisma.customerProfile.findUnique({ where: { userId } });
    if (!profile || appt.customerId !== profile.id) throw new ForbiddenException('Not your appointment');
    const now = new Date();
    const prior = isPriorNotification(appt.scheduledAt, now);
    const updated = await this.prisma.appointment.update({
      where: { id },
      data: {
        lateNotifiedAt: now,
        lateNotificationMessage: message,
        arrivalStatus: prior ? ArrivalStatus.NOTIFIED_LATE : ArrivalStatus.ARRIVED_LATE,
      },
    });
    // Notify branch staff (receptionists/managers/admins)
    const staff = await this.prisma.user.findMany({
      where: { role: { in: [Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN] }, isActive: true },
    });
    for (const s of staff) {
      await this.notifications.notify(s.id, 'LATE_ARRIVAL', 'Late-arrival notification', `Customer notified ${prior ? 'before' : 'after'} appointment time: ${message}`, { appointmentId: id, prior });
    }
    return { appointment: updated, priorNotification: prior };
  }

  async requestReschedule(id: string, userId: string, reason?: string, proposedAt?: string) {
    const appt = await this.prisma.appointment.findUnique({ where: { id } });
    if (!appt) throw new NotFoundException('Appointment not found');
    const profile = await this.prisma.customerProfile.findUnique({ where: { userId } });
    if (!profile || appt.customerId !== profile.id) throw new ForbiddenException('Not your appointment');
    const existing = await this.prisma.rescheduleRequest.findFirst({
      where: { appointmentId: id, status: RescheduleStatus.PENDING },
    });
    if (existing) throw new ConflictException('A reschedule request is already pending');
    const req = await this.prisma.rescheduleRequest.create({
      data: {
        appointmentId: id, customerId: profile.id, requestedById: userId,
        reason, proposedAt: proposedAt ? new Date(proposedAt) : undefined,
      },
    });
    const staff = await this.prisma.user.findMany({
      where: { role: { in: [Role.RECEPTIONIST, Role.BRANCH_MANAGER] }, isActive: true },
    });
    for (const s of staff) {
      await this.notifications.notify(s.id, 'RESCHEDULE_REQUESTED', 'Reschedule requested', `Reschedule requested for appointment on ${appt.scheduledAt.toLocaleString()}.`, { appointmentId: id });
    }
    return req;
  }

  /**
   * Approve/reject reschedule. On approval: original → RESCHEDULED, replacement created + linked,
   * service payment credited, deposit refund initiated (via PaymentsService in controller flow).
   */
  async reviewReschedule(requestId: string, reviewerId: string, decision: 'APPROVED' | 'REJECTED', note?: string, newScheduledAt?: string) {
    const req = await this.prisma.rescheduleRequest.findUnique({
      where: { id: requestId },
      include: { appointment: { include: { service: true } } },
    });
    if (!req) throw new NotFoundException('Reschedule request not found');
    if (req.status !== RescheduleStatus.PENDING) throw new ConflictException('Request already reviewed');

    if (decision === 'REJECTED') {
      const updated = await this.prisma.rescheduleRequest.update({
        where: { id: requestId },
        data: { status: RescheduleStatus.REJECTED, reviewedById: reviewerId, reviewNote: note, reviewedAt: new Date() },
      });
      await this.notifications.notify(req.requestedById, 'RESCHEDULE_REJECTED', 'Reschedule rejected', note || 'Your reschedule request was rejected.', { appointmentId: req.appointmentId });
      return { request: updated, replacement: null };
    }

    const target = newScheduledAt ? new Date(newScheduledAt) : req.proposedAt;
    if (!target) throw new BadRequestException('New appointment time is required for approval');
    const original = req.appointment;
    const service = original.service;
    const endsAt = addMinutes(target, service.durationMinutes);
    await this.assertSlotFree(original.barberId, original.branchId, target, endsAt, service.bufferMinutes);

    const result = await this.prisma.$transaction(async (tx) => {
      const replacement = await tx.appointment.create({
        data: {
          customerId: original.customerId, barberId: original.barberId, branchId: original.branchId,
          serviceId: original.serviceId, scheduledAt: target, endsAt,
          status: AppointmentStatus.CONFIRMED, paymentStatus: PaymentStatus.PAID,
          rescheduledFromId: original.id,
        },
      });
      await tx.appointment.update({
        where: { id: original.id },
        data: { status: AppointmentStatus.RESCHEDULED, rescheduledToId: replacement.id },
      });
      // Credit original service payment to replacement (no double charge)
      const servicePayment = await tx.payment.findFirst({
        where: { appointmentId: original.id, type: 'SERVICE', status: 'SUCCEEDED' },
      });
      if (servicePayment) {
        await tx.paymentCredit.create({
          data: {
            appointmentId: replacement.id,
            sourceAppointmentId: original.id,
            amountRwf: servicePayment.amountRwf,
            type: 'SERVICE',
          },
        });
      }
      const updatedReq = await tx.rescheduleRequest.update({
        where: { id: requestId },
        data: { status: RescheduleStatus.APPROVED, reviewedById: reviewerId, reviewNote: note, reviewedAt: new Date() },
      });
      return { updatedReq, replacement };
    });

    await this.notifications.notify(req.requestedById, 'RESCHEDULE_APPROVED', 'Reschedule approved', `Your appointment was moved to ${target.toLocaleString()}. Your service payment was credited — no extra charge. Deposit refund initiated.`, { appointmentId: original.id, replacementId: result.replacement.id });
    return { request: result.updatedReq, replacement: result.replacement, creditApplied: true };
  }

  async markNoShow(id: string, staffUserId: string, reason?: string) {
    const appt = await this.prisma.appointment.findUnique({ where: { id } });
    if (!appt) throw new NotFoundException('Appointment not found');
    const policy = await this.getPolicy();
    const waitUntil = addMinutes(appt.scheduledAt, policy.noShowWaitingMinutes);
    if (new Date() < waitUntil) {
      throw new BadRequestException(`No-show can only be marked after ${policy.noShowWaitingMinutes} minutes`);
    }
    const updated = await this.prisma.appointment.update({
      where: { id },
      data: { status: AppointmentStatus.NO_SHOW, arrivalStatus: ArrivalStatus.NO_SHOW, cancelReason: reason },
    });
    await this.prisma.auditLog.create({
      data: { userId: staffUserId, action: 'MARK_NO_SHOW', entityType: 'Appointment', entityId: id, details: { reason } },
    });
    return updated;
  }
}
