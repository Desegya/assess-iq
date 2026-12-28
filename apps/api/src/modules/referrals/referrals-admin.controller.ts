import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common'
import { Transform } from 'class-transformer'
import { IsString, Matches, MaxLength, MinLength } from 'class-validator'
import { AuthUser } from '@assessiq/types'
import { NightklassAdminGuard } from '../admin/admin.guard'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { ReferralsService } from './referrals.service'

class RejectDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string
}
class OtpDto {
  @IsString() @Matches(/^\d{4,8}$/, { message: 'Enter the code Paystack sent you' }) otp!: string
}

/** Every change needs an OWNER; the service checks inside its transaction. */
@Controller('admin/nightklass/referrals')
@UseGuards(NightklassAdminGuard)
export class ReferralsAdminController {
  constructor(private readonly referrals: ReferralsService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser) {
    return this.referrals.adminOverview(user.id)
  }

  @Post('payouts/:id/approve')
  @HttpCode(200)
  approve(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.referrals.approve(id, user.id)
  }

  @Post('payouts/:id/reject')
  @HttpCode(200)
  reject(@Param('id') id: string, @Body() dto: RejectDto, @CurrentUser() user: AuthUser) {
    return this.referrals.reject(id, dto.reason, user.id)
  }

  @Post('payouts/:id/otp')
  @HttpCode(200)
  otp(@Param('id') id: string, @Body() dto: OtpDto, @CurrentUser() user: AuthUser) {
    return this.referrals.finishWithOtp(id, dto.otp, user.id)
  }
}
