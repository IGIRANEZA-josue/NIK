import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { toMinutes, overlaps, addMinutes } from '../common/utils/time';
import { AttendanceStatus, AppointmentStatus, HoldStatus } from '@prisma/client';

@Injectable()
export class BarbersService {
  constructor(private prisma: PrismaService) {}

  async list(branchId?: string) {
    const where: Record<string, unknown> = { isActive: true };
    if (branchId) {
      where.assignments = { some: { branchId, isActive: true } };
    }
    return this.prisma.barberProfile.findMany({
      where,
      include: {
        user: { select: { firstName: true, lastName: true, avatarUrl: true } },
        assignments: { where: { isActive: true }, include: { branch: true } },
        services: { include: { service: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getById(id: string) {
    const barber = await this.prisma.barberProfile.findUnique({
      where: { id },
      include: {
        user: { select: { firstName: true, lastName: true, avatarUrl: true, phone: true } },
        assignments: { where: { isActive: true }, include: { branch: true } },
        services: { include: { service: true } },
        schedules: true,
      },
    });
    if (!barber) throw new NotFoundException('Barber not found');
    return barber;
  }

  async update(id: string, data: Partial<{ bio: string; experienceYears: number; specialty: string; avatarUrl: string; isActive: boolean }>) {
    const barber = await this.prisma.barberProfile.findUnique({ where: { id } });
    if (!barber) throw new NotFoundException('Barber not found');
    return this.prisma.barberProfile.update({ where: { id }, data });
  }

  async assignBranch(barberId: string, branchId: string, isPrimary = false) {
    const barber = await this.prisma.barberProfile.findUnique({ where: { id: barberId } });
    if (!barber) throw new NotFoundException('Barber not found');
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException('Branch not found');
    return this.prisma.barberBranchAssignment.upsert({
      where: { barberId_branchId: { barberId, branchId } },
      update: { isActive: true, isPrimary, unassignedAt: null },
      create: { barberId, branchId, isPrimary, isActive: true },
    });
  }

  async unassignBranch(barberId: string, branchId: string) {
    return this.prisma.barberBranchAssignment.updateMany({
      where: { barberId, branchId, isActive: true },
      data: { isActive: false, unassignedAt: new Date() },
    });
  }

  /**
   * Compute genuinely available slots for a barber on a date.
   * Subtracts: non-working days, breaks, absences, existing appointments (+buffers), active holds.
   */
  async availability(barberId: string, branchId: string, dateStr: string, serviceId?: string) {
    const barber = await this.prisma.barberProfile.findUnique({ where: { id: barberId } });
    if (!barber) throw new NotFoundException('Barber not found');

    const assignment = await this.prisma.barberBranchAssignment.findUnique({
      where: { barberId_branchId: { barberId, branchId } },
    });
    if (!assignment?.isActive) {
      throw new BadRequestException('Barber is not assigned to this branch');
    }

    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) throw new BadRequestException('Invalid date');
    const dayOfWeek = date.getDay();

    const schedule = await this.prisma.barberSchedule.findUnique({
      where: { barberId_branchId_dayOfWeek: { barberId, branchId, dayOfWeek } },
    });
    if (!schedule?.isWorking) return { barberId, branchId, date: dateStr, slots: [] };

    // Attendance: ABSENT / ON_LEAVE blocks the whole day
    const attendance = await this.prisma.barberAttendance.findUnique({
      where: { barberId_date: { barberId, date: new Date(date.toDateString()) } },
    });
    if (attendance && (attendance.status === AttendanceStatus.ABSENT || attendance.status === AttendanceStatus.ON_LEAVE)) {
      return { barberId, branchId, date: dateStr, slots: [], reason: 'Barber absent' };
    }

    let duration = 45;
    let buffer = 5;
    if (serviceId) {
      const service = await this.prisma.service.findUnique({ where: { id: serviceId } });
      if (!service) throw new NotFoundException('Service not found');
      duration = service.durationMinutes;
      buffer = service.bufferMinutes;
    }

    const dayStart = new Date(date); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(date); dayEnd.setHours(23, 59, 59, 999);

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

    const busy: Array<[number, number]> = [];
    for (const a of appointments) busy.push([a.scheduledAt.getTime(), addMinutes(a.endsAt, buffer).getTime()]);
    for (const h of holds) busy.push([h.scheduledAt.getTime(), h.endsAt.getTime()]);

    const workStart = toMinutes(schedule.startTime);
    const workEnd = toMinutes(schedule.endTime);
    const breakStart = schedule.breakStart ? toMinutes(schedule.breakStart) : null;
    const breakEnd = schedule.breakEnd ? toMinutes(schedule.breakEnd) : null;

    const slots: Array<{ start: string; end: string; startAt: string }> = [];
    // 15-minute granularity
    for (let t = workStart; t + duration <= workEnd; t += 15) {
      const slotStart = t;
      const slotEnd = t + duration;
      if (breakStart !== null && breakEnd !== null && overlaps(slotStart, slotEnd, breakStart, breakEnd)) continue;
      const candidateStart = new Date(date); candidateStart.setHours(0, 0, 0, 0);
      candidateStart.setMinutes(slotStart);
      const candidateEnd = new Date(candidateStart.getTime() + duration * 60_000);
      const clash = busy.some(([bs, be]) => overlaps(candidateStart.getTime(), candidateEnd.getTime(), bs, be));
      if (clash) continue;
      if (candidateStart < new Date()) continue; // no past slots
      const hh = String(Math.floor(t / 60)).padStart(2, '0');
      const mm = String(t % 60).padStart(2, '0');
      slots.push({
        start: `${hh}:${mm}`,
        end: `${String(Math.floor(slotEnd / 60)).padStart(2, '0')}:${String(slotEnd % 60).padStart(2, '0')}`,
        startAt: candidateStart.toISOString(),
      });
    }
    return { barberId, branchId, date: dateStr, durationMinutes: duration, slots };
  }
}
