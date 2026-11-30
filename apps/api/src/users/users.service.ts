import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '@prisma/client';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async list(role?: Role) {
    const users = await this.prisma.user.findMany({
      where: { ...(role ? { role } : {}) },
      include: { barberProfile: true, customerProfile: true },
      orderBy: { createdAt: 'desc' },
    });
    return users.map(({ passwordHash, ...u }) => { void passwordHash; return u; });
  }

  async updateProfile(userId: string, data: Partial<{ firstName: string; lastName: string; phone: string; avatarUrl: string }>) {
    return this.prisma.user.update({ where: { id: userId }, data });
  }

  async setActive(userId: string, isActive: boolean, isSuspended = false) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    return this.prisma.user.update({ where: { id: userId }, data: { isActive, isSuspended } });
  }

  async auditLogs(limit = 100) {
    return this.prisma.auditLog.findMany({
      include: { user: { select: { email: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
