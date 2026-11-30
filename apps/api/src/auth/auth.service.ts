import { Injectable, UnauthorizedException, ConflictException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';

export interface RegisterDto {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role?: Role;
}

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  private hashToken(t: string) {
    return createHash('sha256').update(t).digest('hex');
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('An account with this email already exists');

    // Public registration is always CUSTOMER. Staff accounts are created by admins.
    const role: Role = Role.CUSTOMER;
    const passwordHash = await bcrypt.hash(dto.password, 12);

    const user = await this.prisma.user.create({
      data: {
        email, passwordHash, role,
        firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone,
        customerProfile: { create: {} },
      },
    });
    return this.issueTokens(user.id, user.email, user.role);
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (!user) throw new UnauthorizedException('Invalid email or password');
    if (user.isSuspended) throw new UnauthorizedException('Account suspended. Contact the salon.');
    if (!user.isActive) throw new UnauthorizedException('Account deactivated. Contact the salon.');
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid email or password');

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.issueTokens(user.id, user.email, user.role);
  }

  async refresh(refreshToken: string) {
    const hash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    // Rotate: revoke old, issue new
    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    const user = await this.prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user || !user.isActive) throw new UnauthorizedException('Account unavailable');
    return this.issueTokens(user.id, user.email, user.role);
  }

  async logout(refreshToken: string) {
    const hash = this.hashToken(refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hash },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { barberProfile: true, customerProfile: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    const { passwordHash, ...safe } = user;
    void passwordHash;
    return safe;
  }

  private async issueTokens(userId: string, email: string, role: Role) {
    const accessToken = await this.jwt.signAsync({ sub: userId, email, role });
    const refreshToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    await this.prisma.refreshToken.create({
      data: { userId, tokenHash: this.hashToken(refreshToken), expiresAt },
    });
    return { accessToken, refreshToken, tokenType: 'Bearer', expiresIn: 900 };
  }

  /** Admin-only staff creation (SUPER_ADMIN). */
  async createStaff(dto: RegisterDto & { role: Role }) {
    if (!dto.role || dto.role === Role.CUSTOMER) {
      throw new BadRequestException('Staff role is required');
    }
    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Email already in use');
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        email, passwordHash, role: dto.role,
        firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone,
        ...(dto.role === Role.BARBER ? { barberProfile: { create: {} } } : {}),
        ...(dto.role === Role.CUSTOMER ? { customerProfile: { create: {} } } : {}),
      },
      include: { barberProfile: true },
    });
    const { passwordHash: _h, ...safe } = user;
    void _h;
    return safe;
  }
}
