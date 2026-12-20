ALTER TABLE "payment_events" ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "lastError" TEXT;
CREATE INDEX "payments_nextVerifyAt_idx" ON "payments"("nextVerifyAt");
