import { Controller, Get, Patch, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsOptional, IsString } from 'class-validator';
import { Role } from '@prisma/client';
import { BarbersService } from './barbers.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

export class UpdateBarberDto {
  @IsOptional() @IsString() bio?: string;
  @IsOptional() @IsNumber() experienceYears?: number;
  @IsOptional() @IsString() specialty?: string;
  @IsOptional() @IsString() avatarUrl?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AssignBranchDto {
  @IsString() branchId: string;
  @IsOptional() @IsBoolean() isPrimary?: boolean;
}

@ApiTags('barbers')
@Controller('barbers')
export class BarbersController {
  constructor(private barbers: BarbersService) {}

  @Get()
  @ApiQuery({ name: 'branchId', required: false })
  list(@Query('branchId') branchId?: string) { return this.barbers.list(branchId); }

  @Get(':id/availability')
  @ApiQuery({ name: 'branchId', required: true })
  @ApiQuery({ name: 'date', required: true, description: 'YYYY-MM-DD' })
  @ApiQuery({ name: 'serviceId', required: false })
  availability(
    @Param('id') id: string,
    @Query('branchId') branchId: string,
    @Query('date') date: string,
    @Query('serviceId') serviceId?: string,
  ) {
    return this.barbers.availability(id, branchId, date, serviceId);
  }

  @Get(':id')
  getById(@Param('id') id: string) { return this.barbers.getById(id); }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.BARBER)
  @ApiBearerAuth()
  update(@Param('id') id: string, @Body() dto: UpdateBarberDto) {
    return this.barbers.update(id, dto);
  }

  @Post(':id/branches')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.BRANCH_MANAGER)
  @ApiBearerAuth()
  assignBranch(@Param('id') id: string, @Body() dto: AssignBranchDto) {
    return this.barbers.assignBranch(id, dto.branchId, dto.isPrimary ?? false);
  }
}
