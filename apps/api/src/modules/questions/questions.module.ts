import { Module } from '@nestjs/common'
import { QuestionsController } from './questions.controller'
import { QuestionsService } from './questions.service'
import { QuestionBanksController } from './question-banks.controller'
import { QuestionBanksService } from './question-banks.service'
import { AiModule } from '../ai/ai.module'

@Module({
  imports: [AiModule],
  controllers: [QuestionsController, QuestionBanksController],
  providers: [QuestionsService, QuestionBanksService],
  exports: [QuestionsService],
})
export class QuestionsModule {}
