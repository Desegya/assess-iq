import { EntitlementsService } from '../entitlements/entitlements.service'
import { FeatureInterceptor } from '../entitlements/feature.interceptor'
import { AccessController, EntitlementsAdminController } from '../entitlements/entitlements.controller'
import { NightklassAdminGuard } from '../admin/admin.guard'
import { Global, Module } from '@nestjs/common'
import { RuntimeSettingsService } from './runtime-settings.service'
import { ExamAccessGuard, ExamAccessService } from './exam-access'

// No imports: lower-level modules (AI quotas, exam services) depend on these.
@Global()
@Module({
  controllers: [AccessController, EntitlementsAdminController],
  providers: [EntitlementsService, FeatureInterceptor, NightklassAdminGuard,RuntimeSettingsService, ExamAccessService, ExamAccessGuard],
  exports: [EntitlementsService, FeatureInterceptor,RuntimeSettingsService, ExamAccessService, ExamAccessGuard],
})
export class RuntimeSettingsModule {}
