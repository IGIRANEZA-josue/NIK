import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ServicesService {
  constructor(private prisma: PrismaService) {}

  list() {
    return this.prisma.service.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } });
  }

  async getById(id: string) {
    const s = await this.prisma.service.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Service not found');
    return s;
  }

  create(data: { name: string; description?: string; priceRwf: number; durationMinutes: number; bufferMinutes?: number; imageUrl?: string }) {
    return this.prisma.service.create({ data: { ...data, priceRwf: data.priceRwf } });
  }

  async update(id: string, data: Partial<{ name: string; description: string; priceRwf: number; durationMinutes: number; bufferMinutes: number; imageUrl: string; isActive: boolean }>) {
    const s = await this.prisma.service.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Service not found');
    return this.prisma.service.update({ where: { id }, data });
  }

  async assignBarbers(serviceId: string, barberIds: string[]) {
    const s = await this.prisma.service.findUnique({ where: { id: serviceId } });
    if (!s) throw new NotFoundException('Service not found');
    await this.prisma.barberService.deleteMany({ where: { serviceId } });
    if (barberIds.length) {
      await this.prisma.barberService.createMany({
        data: barberIds.map((barberId) => ({ barberId, serviceId })),
      });
    }
    return { serviceId, barberIds };
  }
}
