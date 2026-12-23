import { IsOptional, IsString, Matches } from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  refreshToken!: string

  /**
   * One new random ID per renewal, kept and reused when retrying it. If the reply was lost on a bad
   * network, the retry is then recognised instead of looking like a stolen token.
   */
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{16,100}$/)
  requestId?: string
}
