import { Module } from '@nestjs/common'
import { NightklassAdminGuard } from '../admin/admin.guard'
import { PaystackClient } from '../billing/paystack.client'
import { ReferralsAdminController } from './referrals-admin.controller'
import { ReferralsController } from './referrals.controller'
import { ReferralsService } from './referrals.service'

@Module({
  controllers: [ReferralsController, ReferralsAdminController],
  providers: [ReferralsService, PaystackClient, NightklassAdminGuard],
  exports: [ReferralsService, PaystackClient],
})
export class ReferralsModule {}
