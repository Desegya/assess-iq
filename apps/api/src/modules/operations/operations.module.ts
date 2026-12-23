import { Module } from '@nestjs/common'
import { AiModule } from '../ai/ai.module'
import { NightklassAdminGuard } from '../admin/admin.guard'
import { LearningModule } from '../learning/learning.module'
import { HealthController } from './health.controller'
import { OperationsController } from './operations.controller'

@Module({
  imports: [AiModule, LearningModule],
  controllers: [HealthController, OperationsController],
  providers: [NightklassAdminGuard],
})
export class OperationsModule {}
