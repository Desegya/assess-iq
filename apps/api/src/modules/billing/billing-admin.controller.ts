import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common'
import { Transform } from 'class-transformer'
import { IsString, MaxLength, MinLength } from 'class-validator'
import { AuthUser } from '@assessiq/types'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { NightklassAdminGuard } from '../admin/admin.guard'
import { BillingService } from './billing.service'
class VerifyDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string
}
@Controller('admin/nightklass/monetization/payments')
@UseGuards(NightklassAdminGuard)
export class BillingAdminController {
  constructor(private readonly billing: BillingService) {}
  @Get() overview() {
    return this.billing.operations()
  }
  @Post(':reference/verify') verify(
    @Param('reference') reference: string,
    @Body() dto: VerifyDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.billing.verifyAsAdmin(reference, dto.reason, u.id)
  }
}
