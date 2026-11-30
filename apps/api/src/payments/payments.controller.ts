import { Controller, Get, Post, Param, Body, Headers, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsOptional } from 'class-validator';
import { Role } from '@prisma/client';
import { PaymentsService } from './payments.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';

export class InitiateDto {
  @IsString() appointmentId: string;
}

export class RefundDto {
  @IsString() reason: string;
}

export class WebhookDto {
  @IsString() providerRef: string;
  @IsOptional() payload?: Record<string, unknown>;
}

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private payments: PaymentsService) {}

  @Post('initiate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  initiate(@Body() dto: InitiateDto, @CurrentUser() user: JwtUser) {
    return this.payments.initiate(dto.appointmentId, user.sub, user.role as Role);
  }

  @Post('webhook')
  webhook(@Body() dto: WebhookDto, @Headers('x-webhook-signature') signature: string) {
    return this.payments.handleWebhook(dto.providerRef, signature || '', dto.payload || {});
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  list(@CurrentUser() user: JwtUser) {
    return this.payments.listForUser(user.sub, user.role as Role);
  }

  @Post(':id/refund')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.BRANCH_MANAGER, Role.SUPER_ADMIN)
  @ApiBearerAuth()
  refund(@Param('id') id: string, @Body() dto: RefundDto, @CurrentUser() user: JwtUser) {
    return this.payments.initiateRefund(id, dto.reason, user.sub);
  }

  @Post('refunds/:refundId/confirm')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.BRANCH_MANAGER, Role.SUPER_ADMIN)
  @ApiBearerAuth()
  confirmRefund(@Param('refundId') refundId: string, @Body() dto: { providerRef: string }) {
    return this.payments.confirmRefund(refundId, dto.providerRef);
  }

  @Post('appointments/:appointmentId/refund-deposit')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN)
  @ApiBearerAuth()
  refundDeposit(@Param('appointmentId') appointmentId: string, @CurrentUser() user: JwtUser) {
    return this.payments.refundDepositOnTimeArrival(appointmentId, user.sub);
  }
}
