import { BillingReconciliationService } from './billing-reconciliation.service'
import { Module } from '@nestjs/common'
import { RuntimeSettingsModule } from '../operations/runtime-settings.module'
import { BillingController } from './billing.controller'
import { BillingService } from './billing.service'
import { PaystackClient } from './paystack.client'

@Module({
  imports: [RuntimeSettingsModule],
  controllers: [BillingController],
  providers: [BillingService, PaystackClient, BillingReconciliationService],
  exports: [BillingService],
})
export class BillingModule {}
