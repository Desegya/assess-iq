import { BillingAdminController } from './billing-admin.controller'
import { PromotionsController } from './promotions.controller'
import { PromotionsService } from './promotions.service'
import { NightklassAdminGuard } from '../admin/admin.guard'
import { BillingReconciliationService } from './billing-reconciliation.service'
import { Module } from '@nestjs/common'
import { RuntimeSettingsModule } from '../operations/runtime-settings.module'
import { BillingController } from './billing.controller'
import { BillingService } from './billing.service'
import { PaystackClient } from './paystack.client'

@Module({
  imports: [RuntimeSettingsModule],
  controllers: [BillingController, PromotionsController, BillingAdminController],
  providers: [
    PromotionsService,
    NightklassAdminGuard,
    BillingService,
    PaystackClient,
    BillingReconciliationService,
  ],
  exports: [BillingService],
})
export class BillingModule {}
