import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { BillingService } from './billing.service'
import { ReferralsService } from '../referrals/referrals.service'
import { PaystackClient } from './paystack.client'

@Injectable()
export class BillingReconciliationService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>
  private running = false
  private readonly logger = new Logger(BillingReconciliationService.name)
  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
    private readonly provider: PaystackClient,
    private readonly referrals: ReferralsService,
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.run(), 30_000)
    this.timer.unref()
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer)
  }
  async run() {
    if (this.running || !this.provider.isConfigured()) return
    this.running = true
    try {
      const now = new Date()
      const events = await this.prisma.paymentEvent.findMany({
        where: { processedAt: null, nextAttemptAt: { lte: now } },
        orderBy: { createdAt: 'asc' },
        take: 10,
      })
      for (const event of events) {
        const claim = await this.prisma.paymentEvent.updateMany({
          where: { id: event.id, processedAt: null, nextAttemptAt: { lte: now } },
          data: { nextAttemptAt: new Date(Date.now() + 300_000), attempts: { increment: 1 } },
        })
        if (!claim.count) continue
        try {
          if (event.reference && event.event.startsWith('transfer.'))
            await this.referrals.checkPayout(event.reference)
          else if (event.reference)
            await this.billing.settle(await this.provider.verify(event.reference))
          await this.prisma.paymentEvent.update({
            where: { id: event.id },
            data: { processedAt: new Date(), lastError: null },
          })
        } catch (error) {
          await this.prisma.paymentEvent.update({
            where: { id: event.id },
            data: {
              lastError:
                error instanceof Error ? error.message.slice(0, 200) : 'Verification unavailable',
            },
          })
        }
      }
      const rows = await this.prisma.payment.findMany({
        where: {
          provider: 'paystack',
          initializedAt: { not: null },
          status: { in: ['PENDING', 'REVIEW', 'SUCCESS'] },
          nextVerifyAt: { lte: now },
        },
        orderBy: { nextVerifyAt: 'asc' },
        take: 10,
      })
      for (const payment of rows) {
        // Claim before network access; multiple API processes cannot all verify the same row.
        const claimed = await this.prisma.payment.updateMany({
          where: { id: payment.id, nextVerifyAt: { lte: now } },
          data: { nextVerifyAt: new Date(Date.now() + 300_000) },
        })
        if (!claimed.count) continue
        try {
          await this.billing.settle(await this.provider.verify(payment.reference))
          await this.prisma.payment.update({
            where: { id: payment.id },
            data: {
              lastVerifiedAt: new Date(),
              nextVerifyAt: new Date(
                Date.now() + (payment.status === 'SUCCESS' ? 86_400_000 : 300_000),
              ),
            },
          })
        } catch {
          this.logger.warn(`event=payment_reconciliation_failed reference=${payment.reference}`)
        }
      }
      await this.referrals.checkSending()
    } catch {
      this.logger.error('event=payment_reconciliation_unavailable')
    } finally {
      this.running = false
    }
  }
}
