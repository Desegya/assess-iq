-- Per-test access code and manual lock for KwikEval tests
ALTER TABLE "assessments" ADD COLUMN     "accessCode" TEXT,
ADD COLUMN     "lockedAt" TIMESTAMP(3);
