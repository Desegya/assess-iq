import { Transform } from 'class-transformer'
import { IsIn, IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator'

export class CheckoutDto {
  @IsIn(['MONTH', 'SEMESTER']) plan!: 'MONTH' | 'SEMESTER'
}

/** Admin grant: days > 0 adds a pass; days = 0 revokes every active pass. */
export class AdminPremiumDto {
  @IsInt() @Min(0) @Max(366) days!: number
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string
}
