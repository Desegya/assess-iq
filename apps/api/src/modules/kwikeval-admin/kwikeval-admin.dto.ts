import { Transform, Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator'

export class KwikevalAdminQueryDto {
  @IsOptional() @IsString() @MaxLength(100) search?: string
  @IsOptional() @IsIn(['ACTIVE', 'SUSPENDED', 'INACTIVE', 'PENDING']) status?: string
  @IsOptional() @IsIn(['lecturer', 'student']) kind?: 'lecturer' | 'student'
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20
}

export class KwikevalSpendQueryDto {
  @IsOptional() @Type(() => Number) @IsIn([7, 30, 90, 365]) days = 30
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20
}

const trimmed = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))

export class KwikevalStatusDto {
  @IsIn(['ACTIVE', 'SUSPENDED']) status!: 'ACTIVE' | 'SUSPENDED'
  @trimmed() @IsString() @MinLength(5) @MaxLength(500) reason!: string
}

export class KwikevalAccessDto {
  @IsIn(['ADMIN', 'OWNER', 'NONE']) role!: 'ADMIN' | 'OWNER' | 'NONE'
  @trimmed() @IsString() @MinLength(5) @MaxLength(500) reason!: string
}
