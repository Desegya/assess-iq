import { Module } from '@nestjs/common'
import { AssessmentsController } from './assessments.controller'
import { AssessmentsService } from './assessments.service'
import { AttemptsModule } from '../attempts/attempts.module'

@Module({
  imports: [AttemptsModule],
  controllers: [AssessmentsController],
  providers: [AssessmentsService],
  exports: [AssessmentsService],
})
export class AssessmentsModule {}
