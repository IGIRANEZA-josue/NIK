import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AttendanceStatus } from '@prisma/client';

@Injectable()
export class SchedulesService {
  constructor(private prisma: PrismaService) {}

  async upsertSchedule(data: {
    barberId: string; branchId: string; dayOfWeek: number;
    startTime: string; endTime: string; breakStart?: string; breakEnd?: string; isWorking?: boolean;
  }) {
    return this.prisma.barberSchedule.upsert({
      where: {
        barberId_branchId_dayOfWeek: {
          barberId: data.barberId, branchId: data.branchId, dayOfWeek: data.dayOfWeek,
        },
      },
      update: {
        startTime: data.startTime, endTime: data.endTime,
        breakStart: data.breakStart, breakEnd: data.breakEnd,
        isWorking: data.isWorking ?? true,
      },
      create: data,
    });
  }

  listForBarber(barberId: string) {
    return this.prisma.barberSchedule.findMany({ where: { barberId }, orderBy: [{ branchId: 'asc' }, { dayOfWeek: 'asc' }] });
  }

  async reportAttendance(data: {
    barberId: string; branchId: string; date: string;
    status: AttendanceStatus; checkInAt?: string; checkOutAt?: string; notes?: string;
    approvedById?: string;
  }) {
    const date = new Date(data.date);
    return this.prisma.barberAttendance.upsert({
      where: { barberId_date: { barberId: data.barberId, date: new Date(date.toDateString()) } },
      update: {
        status: data.status, branchId: data.branchId,
        checkInAt: data.checkInAt ? new Date(data.checkInAt) : undefined,
        checkOutAt: data.checkOutAt ? new Date(data.checkOutAt) : undefined,
        notes: data.notes, approvedById: data.approvedById,
      },
      create: {
        barberId: data.barberId, branchId: data.branchId,
        date: new Date(date.toDateString()), status: data.status,
        checkInAt: data.checkInAt ? new Date(data.checkInAt) : undefined,
        checkOutAt: data.checkOutAt ? new Date(data.checkOutAt) : undefined,
        notes: data.notes, approvedById: data.approvedById,
      },
    });
  }

  async listAttendance(branchId?: string, date?: string) {
    const where: Record<string, unknown> = {};
    if (branchId) where.branchId = branchId;
    if (date) where.date = new Date(new Date(date).toDateString());
    return this.prisma.barberAttendance.findMany({
      where,
      include: { barber: { include: { user: { select: { firstName: true, lastName: true } } } } },
      orderBy: { date: 'desc' },
    });
  }

  async markAbsentAndNotify(barberId: string, branchId: string, date: string, notes?: string) {
    const record = await this.reportAttendance({
      barberId, branchId, date, status: AttendanceStatus.ABSENT, notes,
    });
    const affected = await this.prisma.appointment.findMany({
      where: {
        barberId, branchId,
        scheduledAt: { gte: new Date(new Date(date).toDateString()), lte: new Date(new Date(date).setDate(new Date(date).getDate() + 1)) },
        status: { in: ['CONFIRMED', 'PENDING'] },
      },
    });
    return { attendance: record, affectedAppointments: affected.length };
  }
}
