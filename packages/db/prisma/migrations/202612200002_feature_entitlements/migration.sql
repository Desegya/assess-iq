ALTER TABLE "payments" ADD COLUMN "benefits" JSONB, ADD COLUMN "policyVersion" INTEGER;
ALTER TABLE "premium_passes" ADD COLUMN "benefits" JSONB, ADD COLUMN "policyVersion" INTEGER;
CREATE TABLE "feature_policies" ("tier" TEXT PRIMARY KEY, "version" INTEGER NOT NULL DEFAULT 1, "limits" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE TABLE "feature_overrides" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "feature" TEXT NOT NULL, "limit" INTEGER, "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3), "reason" TEXT NOT NULL, "actorId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "feature_overrides_userId_expiresAt_idx" ON "feature_overrides"("userId", "expiresAt");
CREATE TABLE "feature_usage" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "feature" TEXT NOT NULL, "requestKey" TEXT NOT NULL, "units" INTEGER NOT NULL DEFAULT 1, "status" TEXT NOT NULL DEFAULT 'PENDING', "windowStart" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "feature_usage_userId_feature_requestKey_key" ON "feature_usage"("userId", "feature", "requestKey");
CREATE INDEX "feature_usage_userId_feature_windowStart_idx" ON "feature_usage"("userId", "feature", "windowStart");
