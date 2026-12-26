import { IsArray, IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator'
import { ApiPropertyOptional } from '@nestjs/swagger'
import { QuestionDifficulty, QuestionType } from '@assessiq/types'

export class GenerateQuizDto {
  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 20, description: 'Leave out, with difficulty and types, for the quiz that suits the lesson' })
  @IsInt()
  @Min(1)
  @Max(20)
  @IsOptional()
  count?: number

  @ApiPropertyOptional({ enum: QuestionDifficulty, example: QuestionDifficulty.MEDIUM })
  @IsEnum(QuestionDifficulty)
  @IsOptional()
  difficulty?: QuestionDifficulty

  @ApiPropertyOptional({
    enum: QuestionType,
    isArray: true,
    description: 'Question types to include; defaults to MCQ + TRUE_FALSE. THEORY = structured/essay, SHORT_ANSWER includes calculations',
  })
  @IsArray()
  @IsEnum(QuestionType, { each: true })
  @IsOptional()
  types?: QuestionType[]
}
