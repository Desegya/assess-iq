ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REVIEW';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REVERSED';
ALTER TABLE "payments" ADD COLUMN "durationDays" INTEGER,
 ADD COLUMN "authorizationUrl" TEXT,
 ADD COLUMN "initializedAt" TIMESTAMP(3),
 ADD COLUMN "lastVerifiedAt" TIMESTAMP(3),
 ADD COLUMN "nextVerifyAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "payments" SET "initializedAt" = "createdAt";
CREATE TABLE "payment_events" (
 "id" TEXT PRIMARY KEY, "reference" TEXT, "event" TEXT NOT NULL, "data" JSONB NOT NULL,
 "processedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "payment_events_processedAt_createdAt_idx" ON "payment_events"("processedAt", "createdAt");
