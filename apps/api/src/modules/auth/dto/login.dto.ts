import { IsEmail, IsIn, IsOptional, IsString, MinLength } from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'

export const SESSION_CLIENTS = ['web', 'app'] as const
export type SessionClient = (typeof SESSION_CLIENTS)[number]

export class LoginDto {
  @ApiProperty({ example: 'admin@school.com' })
  @IsEmail({}, { message: 'Please provide a valid email address' })
  email!: string

  @ApiProperty({ example: 'strongpassword123' })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  password!: string

  /** The mobile app asks for a longer session, because students study offline for weeks. */
  @IsOptional()
  @IsIn(SESSION_CLIENTS)
  client?: SessionClient
}
