import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  list() {
    return this.prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
  }

  async upsert(key: string, value: unknown, description?: string) {
    return this.prisma.systemSetting.upsert({
      where: { key },
      update: { value: value as never, description },
      create: { key, value: value as never, description },
    });
  }
}
