import { Controller, Get, Post, Patch, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsOptional, IsString, IsArray } from 'class-validator';
import { Role } from '@prisma/client';
import { ServicesService } from './services.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

export class CreateServiceDto {
  @IsString() name: string;
  @IsOptional() @IsString() description?: string;
  @IsNumber() priceRwf: number;
  @IsNumber() durationMinutes: number;
  @IsOptional() @IsNumber() bufferMinutes?: number;
  @IsOptional() @IsString() imageUrl?: string;
}

export class UpdateServiceDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsNumber() priceRwf?: number;
  @IsOptional() @IsNumber() durationMinutes?: number;
  @IsOptional() @IsNumber() bufferMinutes?: number;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AssignBarbersDto {
  @IsArray() @IsString({ each: true }) barberIds: string[];
}

@ApiTags('services')
@Controller('services')
export class ServicesController {
  constructor(private services: ServicesService) {}

  @Get()
  list() { return this.services.list(); }

  @Get(':id')
  getById(@Param('id') id: string) { return this.services.getById(id); }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.BRANCH_MANAGER)
  @ApiBearerAuth()
  create(@Body() dto: CreateServiceDto) { return this.services.create(dto); }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.BRANCH_MANAGER)
  @ApiBearerAuth()
  update(@Param('id') id: string, @Body() dto: UpdateServiceDto) {
    return this.services.update(id, dto);
  }

  @Post(':id/barbers')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.BRANCH_MANAGER)
  @ApiBearerAuth()
  assignBarbers(@Param('id') id: string, @Body() dto: AssignBarbersDto) {
    return this.services.assignBarbers(id, dto.barberIds);
  }
}
