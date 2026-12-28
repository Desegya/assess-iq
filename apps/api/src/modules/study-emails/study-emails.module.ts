import { Module } from '@nestjs/common'
import { AiModule } from '../ai/ai.module'
import { StudyEmailsAdminController } from './study-emails-admin.controller'
import { StudyEmailsController } from './study-emails.controller'
import { StudyEmailsService } from './study-emails.service'

@Module({
  imports: [AiModule],
  controllers: [StudyEmailsController, StudyEmailsAdminController],
  providers: [StudyEmailsService],
})
export class StudyEmailsModule {}
