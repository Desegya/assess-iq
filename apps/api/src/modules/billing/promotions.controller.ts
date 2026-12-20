import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common'
import { Transform } from 'class-transformer'
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator'
import { AuthUser } from '@assessiq/types'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { NightklassAdminGuard } from '../admin/admin.guard'
import { PromotionsService } from './promotions.service'
class ReasonDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string
}
class PromotionDto extends ReasonDto {
  @IsString() @MinLength(3) @MaxLength(40) code!: string
  @IsIn(['PERCENT', 'FIXED']) kind!: string
  @IsInt() @Min(1) @Max(2_000_000_000) value!: number
  @IsDateString() startsAt!: string
  @IsDateString() expiresAt!: string
  @IsInt() @Min(1) @Max(1_000_000) maxUses!: number
  @IsInt() @Min(1) @Max(1_000_000) maxPerUser!: number
  @IsArray() @ArrayMaxSize(2) @IsIn(['MONTH', 'SEMESTER'], { each: true }) plans!: string[]
  @IsArray() @ArrayMaxSize(100) @IsEmail({}, { each: true }) targetEmails!: string[]
}
class StateDto extends ReasonDto {
  @IsBoolean() enabled!: boolean
}
@Controller('admin/nightklass/monetization/promotions')
@UseGuards(NightklassAdminGuard)
export class PromotionsController {
  constructor(private readonly service: PromotionsService) {}
  @Get() list() {
    return this.service.list()
  }
  @Post() create(@Body() dto: PromotionDto, @CurrentUser() u: AuthUser) {
    return this.service.create(dto, u.id)
  }
  @Patch(':id') state(@Param('id') id: string, @Body() dto: StateDto, @CurrentUser() u: AuthUser) {
    return this.service.toggle(id, dto.enabled, dto.reason, u.id)
  }
}
