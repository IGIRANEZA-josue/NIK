import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { Role, AppointmentStatus } from '@prisma/client';
import { AppointmentsService } from './appointments.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';

export class HoldDto {
  @IsString() customerId: string;
  @IsString() barberId: string;
  @IsString() branchId: string;
  @IsString() serviceId: string;
  @IsString() scheduledAt: string;
}

export class CreateAppointmentDto extends HoldDto {
  @IsOptional() @IsString() holdId?: string;
}

export class StatusDto {
  @IsEnum(AppointmentStatus) status: AppointmentStatus;
}

export class LateNotifyDto {
  @IsString() message: string;
}

export class RescheduleRequestDto {
  @IsOptional() @IsString() reason?: string;
  @IsOptional() @IsString() proposedAt?: string;
}

export class ReviewRescheduleDto {
  @IsEnum(['APPROVED', 'REJECTED']) decision: 'APPROVED' | 'REJECTED';
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsString() newScheduledAt?: string;
}

export class NoShowDto {
  @IsOptional() @IsString() reason?: string;
}

@ApiTags('appointments')
@Controller('appointments')
export class AppointmentsController {
  constructor(private appointments: AppointmentsService) {}

  @Get('policy')
  policy() { return this.appointments.getPolicy(); }

  @Post('hold')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  hold(@Body() dto: HoldDto) { return this.appointments.createHold(dto); }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  create(@Body() dto: CreateAppointmentDto) { return this.appointments.createAppointment(dto); }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiQuery({ name: 'branchId', required: false })
  list(@CurrentUser() user: JwtUser, @Query('branchId') branchId?: string) {
    return this.appointments.listForUser(user.sub, user.role as Role, branchId);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getById(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.appointments.getById(id, user.sub, user.role as Role);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.BARBER, Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN)
  @ApiBearerAuth()
  updateStatus(@Param('id') id: string, @Body() dto: StatusDto, @CurrentUser() user: JwtUser) {
    return this.appointments.updateStatus(id, dto.status, user.sub, user.role as Role);
  }

  @Post(':id/confirm-arrival')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN, Role.BARBER)
  @ApiBearerAuth()
  confirmArrival(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.appointments.confirmArrival(id, user.sub);
  }

  @Post(':id/late-notify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  lateNotify(@Param('id') id: string, @Body() dto: LateNotifyDto, @CurrentUser() user: JwtUser) {
    return this.appointments.lateNotify(id, user.sub, dto.message);
  }

  @Post(':id/reschedule-request')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  requestReschedule(@Param('id') id: string, @Body() dto: RescheduleRequestDto, @CurrentUser() user: JwtUser) {
    return this.appointments.requestReschedule(id, user.sub, dto.reason, dto.proposedAt);
  }

  @Post(':id/no-show')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN)
  @ApiBearerAuth()
  markNoShow(@Param('id') id: string, @Body() dto: NoShowDto, @CurrentUser() user: JwtUser) {
    return this.appointments.markNoShow(id, user.sub, dto.reason);
  }
}

@ApiTags('reschedule-requests')
@Controller('reschedule-requests')
export class RescheduleRequestsController {
  constructor(private appointments: AppointmentsService) {}

  @Post(':id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN)
  @ApiBearerAuth()
  review(@Param('id') id: string, @Body() dto: ReviewRescheduleDto, @CurrentUser() user: JwtUser) {
    return this.appointments.reviewReschedule(id, user.sub, dto.decision, dto.note, dto.newScheduledAt);
  }
}
