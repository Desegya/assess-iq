import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator'
import type { FlashcardRating } from '../study/dto/review-flashcard.dto'

export const ACTION_TYPES = ['flashcard.review', 'session.complete', 'quiz.submit'] as const

class SyncAnswerDto {
  @IsString()
  @MaxLength(40)
  questionId!: string

  @IsOptional()
  @IsString()
  @MaxLength(10)
  selectedAnswer?: string
}

export class SyncActionDto {
  /** Made on the phone when the work happens, and reused for every retry of it. */
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{16,100}$/)
  id!: string

  @IsIn(ACTION_TYPES)
  type!: (typeof ACTION_TYPES)[number]

  @IsDateString()
  occurredAt!: string

  @ValidateIf((a: SyncActionDto) => a.type === 'flashcard.review')
  @IsString()
  @MaxLength(40)
  flashcardId?: string

  @ValidateIf((a: SyncActionDto) => a.type === 'flashcard.review')
  @IsIn(['again', 'hard', 'good', 'easy'])
  rating?: FlashcardRating

  @ValidateIf((a: SyncActionDto) => a.type === 'session.complete')
  @IsString()
  @MaxLength(40)
  sessionId?: string

  /** Needed for quizzes; for sessions, finds the right one if the plan was rebuilt meanwhile. */
  @ValidateIf((a: SyncActionDto) => a.type === 'quiz.submit' || a.topicId !== undefined)
  @IsString()
  @MaxLength(40)
  topicId?: string

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  confidenceRating?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  actualMinutes?: number

  @ValidateIf((a: SyncActionDto) => a.type === 'quiz.submit')
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SyncAnswerDto)
  answers?: SyncAnswerDto[]
}

export class SyncDto {
  /** The phone's clock as it sends this, so a clock that is simply wrong can be corrected. */
  @IsDateString()
  sentAt!: string

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SyncActionDto)
  actions!: SyncActionDto[]
}
