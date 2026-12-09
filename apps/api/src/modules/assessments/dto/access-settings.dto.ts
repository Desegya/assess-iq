import { IsBoolean, IsISO8601, IsOptional, ValidateIf } from 'class-validator'
import { ApiPropertyOptional } from '@nestjs/swagger'

/**
 * Who can start a test, and when. Changeable at any time, even after publishing.
 * A time sent as null clears it; a field left out keeps its current value.
 */
export class AccessSettingsDto {
  @ApiPropertyOptional({ description: 'When students can start; null removes the opening time', nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsISO8601()
  startTime?: string | null

  @ApiPropertyOptional({ description: 'When the test closes; null removes the closing time', nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsISO8601()
  endTime?: string | null

  @ApiPropertyOptional({ description: 'Lock (true) or unlock (false): a locked test cannot be started' })
  @IsOptional()
  @IsBoolean()
  locked?: boolean

  @ApiPropertyOptional({ description: 'Require (true) or stop requiring (false) a test code' })
  @IsOptional()
  @IsBoolean()
  requireCode?: boolean

  @ApiPropertyOptional({ description: 'Replace the test code with a new one' })
  @IsOptional()
  @IsBoolean()
  newCode?: boolean
}
