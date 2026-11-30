import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { Role, AttendanceStatus } from '@prisma/client';
import { SchedulesService } from './schedules.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

export class UpsertScheduleDto {
  @IsString() barberId: string;
  @IsString() branchId: string;
  @IsNumber() dayOfWeek: number;
  @IsString() startTime: string;
  @IsString() endTime: string;
  @IsOptional() @IsString() breakStart?: string;
  @IsOptional() @IsString() breakEnd?: string;
  @IsOptional() @IsBoolean() isWorking?: boolean;
}

export class AttendanceDto {
  @IsString() barberId: string;
  @IsString() branchId: string;
  @IsString() date: string;
  @IsEnum(AttendanceStatus) status: AttendanceStatus;
  @IsOptional() @IsString() checkInAt?: string;
  @IsOptional() @IsString() checkOutAt?: string;
  @IsOptional() @IsString() notes?: string;
}

@ApiTags('schedules')
@Controller('schedules')
export class SchedulesController {
  constructor(private schedules: SchedulesService) {}

  @Get('barber/:barberId')
  listForBarber(@Param('barberId') barberId: string) {
    return this.schedules.listForBarber(barberId);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.BARBER)
  @ApiBearerAuth()
  upsert(@Body() dto: UpsertScheduleDto) { return this.schedules.upsertSchedule(dto); }

  @Get('attendance')
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'date', required: false })
  listAttendance(@Query('branchId') branchId?: string, @Query('date') date?: string) {
    return this.schedules.listAttendance(branchId, date);
  }

  @Post('attendance')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.BARBER)
  @ApiBearerAuth()
  reportAttendance(@Body() dto: AttendanceDto) {
    return this.schedules.reportAttendance(dto);
  }
}
