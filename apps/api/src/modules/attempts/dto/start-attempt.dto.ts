import { IsOptional, IsString, MaxLength } from 'class-validator'
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'

export class StartAttemptDto {
  @ApiProperty({ example: 'cldAssessmentId' })
  @IsString()
  assessmentId!: string

  @ApiPropertyOptional({ example: 'K7MQ2P', description: 'The test code, when the lecturer requires one' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  accessCode?: string
}
