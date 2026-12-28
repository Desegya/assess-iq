import { IsEmail, IsIn, IsOptional, IsString, MinLength, MaxLength } from 'class-validator'
import { PRODUCT_APPS, ProductApp } from '../../email/email.service'
import { ApiProperty } from '@nestjs/swagger'
import { SESSION_CLIENTS, type SessionClient } from './login.dto'

/** Must match PRIVACY_NOTICE_VERSION in apps/nightklass/src/lib/privacy.ts. */
export const PRIVACY_NOTICE_VERSION = '2026-10-23'

export class RegisterStudentDto {
  @ApiProperty({ example: 'Amaka Obi' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string

  @ApiProperty({ example: 'amaka@example.com' })
  @IsEmail({}, { message: 'Please provide a valid email address' })
  email!: string

  @ApiProperty({ example: 'mypassword123', minLength: 8 })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  password!: string

  // Optional while older frontends roll over; the Nightklass form always sends it.
  @IsOptional()
  @IsIn([PRIVACY_NOTICE_VERSION], { message: 'Please review the current privacy notice' })
  privacyNoticeVersion?: string

  /** Which product's links and name to use in emails. Defaults to Nightklass. */
  @IsOptional()
  @IsIn(PRODUCT_APPS)
  app?: ProductApp

  /** A friend's invite code. A wrong one never stops the sign-up. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  referralCode?: string

  @IsOptional()
  @IsIn(SESSION_CLIENTS)
  client?: SessionClient
}
