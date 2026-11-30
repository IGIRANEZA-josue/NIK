import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Get('overview')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.BRANCH_MANAGER, Role.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiQuery({ name: 'branchId', required: false })
  overview(@Query('branchId') branchId?: string) {
    return this.reports.overview(branchId);
  }

  @Get('revenue-by-branch')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.BRANCH_MANAGER, Role.SUPER_ADMIN)
  @ApiBearerAuth()
  revenueByBranch() { return this.reports.revenueByBranch(); }

  @Get('barber-performance')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.BRANCH_MANAGER, Role.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiQuery({ name: 'branchId', required: false })
  barberPerformance(@Query('branchId') branchId?: string) {
    return this.reports.barberPerformance(branchId);
  }
}
