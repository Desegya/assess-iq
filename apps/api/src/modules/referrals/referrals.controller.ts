import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { IsString, Matches, MaxLength } from 'class-validator'
import { AuthUser } from '@assessiq/types'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { Public } from '../auth/decorators/public.decorator'
import { ReferralsService } from './referrals.service'

class BankAccountDto {
  @IsString() @Matches(/^[A-Za-z0-9]{2,12}$/, { message: 'Choose your bank' }) @MaxLength(12) bankCode!: string
  @IsString() @Matches(/^\d{10}$/, { message: 'An account number has 10 digits' }) accountNumber!: string
}

@ApiTags('Refer and earn')
@Controller('referrals')
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  /** Shown on the sign-up page: who invited you and what you get. */
  @Public()
  @Get('invite/:code')
  invite(@Param('code') code: string) {
    return this.referrals.invite(code)
  }

  /** Whether to show the page in the menu. */
  @ApiBearerAuth()
  @Get('open')
  open(@CurrentUser() user: AuthUser) {
    return this.referrals.open(user)
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.referrals.me(user)
  }

  @ApiBearerAuth()
  @Get('banks')
  banks() {
    return this.referrals.banks()
  }

  /** Looks the account up with the bank, so it is limited: it must not become a name finder. */
  @ApiBearerAuth()
  @Throttle({ short: { limit: 1, ttl: 1000 }, medium: { limit: 5, ttl: 10 * 60_000 } })
  @Put('bank-account')
  saveBank(@Body() dto: BankAccountDto, @CurrentUser() user: AuthUser) {
    return this.referrals.saveBank(user, dto.bankCode, dto.accountNumber)
  }

  @ApiBearerAuth()
  @Post('payouts')
  requestPayout(@CurrentUser() user: AuthUser) {
    return this.referrals.requestPayout(user)
  }
}
