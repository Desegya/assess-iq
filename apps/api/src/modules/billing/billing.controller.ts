import { SkipThrottle } from '@nestjs/throttler'
import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import type { Request } from 'express'
import { AuthUser } from '@assessiq/types'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { Public } from '../auth/decorators/public.decorator'
import { BillingService } from './billing.service'
import { CheckoutDto, QuoteDto } from './billing.dto'

@ApiTags('Billing')
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @ApiBearerAuth()
  @Get('plans')
  plans() {
    return this.billing.plans()
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.billing.me(user)
  }

  @ApiBearerAuth()
  @Post('quote')
  quote(@Body() dto: QuoteDto, @CurrentUser() user: AuthUser) {
    return this.billing.quote(user, dto.plan, dto.code)
  }

  @ApiBearerAuth()
  @Post('checkout')
  checkout(@Body() dto: CheckoutDto, @CurrentUser() user: AuthUser) {
    return this.billing.checkout(user, dto.plan, dto.reference)
  }

  @ApiBearerAuth()
  @Get('payments/:reference')
  confirm(@Param('reference') reference: string, @CurrentUser() user: AuthUser) {
    return this.billing.confirm(user, reference)
  }

  /** Paystack calls this; it is authenticated by its signature, not a sign-in. */
  @Public()
  @SkipThrottle({ short: true, medium: true })
  @Post('paystack/webhook')
  @HttpCode(200)
  webhook(@Req() req: Request & { rawBody?: Buffer }) {
    return this.billing.webhook(req.rawBody, req.headers)
  }
}
