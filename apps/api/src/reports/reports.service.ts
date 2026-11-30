import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentStatus, TransactionStatus } from '@prisma/client';

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  async overview(branchId?: string) {
    const where = branchId ? { branchId } : {};
    const [totalBookings, completed, cancelled, noShows, revenue, refunds, customers, barbers] = await Promise.all([
      this.prisma.appointment.count({ where }),
      this.prisma.appointment.count({ where: { ...where, status: AppointmentStatus.COMPLETED } }),
      this.prisma.appointment.count({ where: { ...where, status: AppointmentStatus.CANCELLED } }),
      this.prisma.appointment.count({ where: { ...where, status: AppointmentStatus.NO_SHOW } }),
      this.prisma.payment.aggregate({
        where: { status: TransactionStatus.SUCCEEDED, appointment: where },
        _sum: { amountRwf: true },
      }),
      this.prisma.refund.aggregate({
        where: { status: 'COMPLETED' },
        _sum: { amountRwf: true },
      }),
      this.prisma.user.count({ where: { role: 'CUSTOMER' } }),
      this.prisma.user.count({ where: { role: 'BARBER' } }),
    ]);
    const branches = await this.prisma.branch.findMany({
      include: { _count: { select: { appointments: true } } },
    });
    return {
      totalBookings, completed, cancelled, noShows,
      revenueRwf: Number(revenue._sum.amountRwf ?? 0),
      refundedRwf: Number(refunds._sum.amountRwf ?? 0),
      customers, barbers, branches,
    };
  }

  async revenueByBranch() {
    const branches = await this.prisma.branch.findMany({ include: { appointments: { include: { payments: true } } } });
    return branches.map((b) => {
      const revenue = b.appointments
        .flatMap((a) => a.payments)
        .filter((p) => p.status === TransactionStatus.SUCCEEDED)
        .reduce((s, p) => s + Number(p.amountRwf), 0);
      return { branchId: b.id, branchName: b.name, revenueRwf: revenue, bookings: b.appointments.length };
    });
  }

  async barberPerformance(branchId?: string) {
    const barbers = await this.prisma.barberProfile.findMany({
      include: {
        user: { select: { firstName: true, lastName: true } },
        appointments: { where: { ...(branchId ? { branchId } : {}) } },
      },
    });
    return barbers.map((b) => ({
      barberId: b.id,
      name: `${b.user.firstName} ${b.user.lastName}`,
      total: b.appointments.length,
      completed: b.appointments.filter((a) => a.status === AppointmentStatus.COMPLETED).length,
      cancelled: b.appointments.filter((a) => a.status === AppointmentStatus.CANCELLED).length,
      noShows: b.appointments.filter((a) => a.status === AppointmentStatus.NO_SHOW).length,
    }));
  }
}
