import { Transform } from 'class-transformer'
import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common'
import {
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  ValidateIf,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator'
import { AuthUser } from '@assessiq/types'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { NightklassAdminGuard } from '../admin/admin.guard'
import { EntitlementsService } from './entitlements.service'
import { FEATURES, Feature } from './features'
class ReasonDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string
}
class PolicyDto extends ReasonDto {
  @IsObject() limits!: Record<string, number | null>
  @IsInt() @Min(0) version!: number
}
class GrantDto extends ReasonDto {
  @IsIn(Object.keys(FEATURES)) feature!: Feature
  @ValidateIf((_o, value) => value !== null) @IsInt() @Min(0) limit!: number | null
  @IsDateString() expiresAt!: string
}
@Controller('billing/access')
export class AccessController {
  constructor(private readonly service: EntitlementsService) {}
  @Get() me(@CurrentUser() u: AuthUser) {
    return this.service.overview(u.id)
  }
}
@Controller('admin/nightklass/monetization')
@UseGuards(NightklassAdminGuard)
export class EntitlementsAdminController {
  constructor(private readonly service: EntitlementsService) {}
  @Get('plans') async plans() {
    return {
      catalogue: FEATURES,
      plans: await Promise.all(['FREE', 'PREMIUM'].map((tier) => this.service.policy(tier))),
    }
  }
  @Put('plans/:tier') publish(
    @Param('tier') tier: string,
    @Body() dto: PolicyDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.service.publish(tier, dto.limits, dto.version, dto.reason, u.id)
  }
  @Get('users/:id') user(@Param('id') id: string) {
    return this.service.overview(id)
  }
  @Post('users/:id/grants') grant(
    @Param('id') id: string,
    @Body() dto: GrantDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.service.grant(
      id,
      dto.feature,
      dto.limit ?? null,
      new Date(dto.expiresAt),
      dto.reason,
      u.id,
    )
  }
  @Delete('grants/:id') revoke(
    @Param('id') id: string,
    @Body() dto: ReasonDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.service.revoke(id, u.id, dto.reason)
  }
}
