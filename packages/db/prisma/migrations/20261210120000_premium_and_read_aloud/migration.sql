-- CreateEnum
CREATE TYPE "PremiumPlan" AS ENUM ('MONTH', 'SEMESTER');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILED');

-- CreateEnum
CREATE TYPE "PremiumSource" AS ENUM ('PAYSTACK', 'ADMIN');

-- CreateEnum
CREATE TYPE "LessonAudioStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'paystack',
    "reference" TEXT NOT NULL,
    "plan" "PremiumPlan" NOT NULL,
    "amountKobo" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "channel" TEXT,
    "paidAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "premium_passes" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "plan" "PremiumPlan",
    "source" "PremiumSource" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "paymentId" TEXT,
    "grantedById" TEXT,
    "note" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "premium_passes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_audio_clips" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "blockId" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "voice" TEXT NOT NULL,
    "status" "LessonAudioStatus" NOT NULL DEFAULT 'PENDING',
    "jobId" TEXT,
    "storageKey" TEXT,
    "chars" INTEGER NOT NULL,
    "error" TEXT,
    "requestedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lesson_audio_clips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payments_reference_key" ON "payments"("reference");

-- CreateIndex
CREATE INDEX "payments_userId_createdAt_idx" ON "payments"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "payments_status_createdAt_idx" ON "payments"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "premium_passes_paymentId_key" ON "premium_passes"("paymentId");

-- CreateIndex
CREATE INDEX "premium_passes_userId_endsAt_idx" ON "premium_passes"("userId", "endsAt");

-- CreateIndex
CREATE INDEX "lesson_audio_clips_requestedById_createdAt_idx" ON "lesson_audio_clips"("requestedById", "createdAt");

-- CreateIndex
CREATE INDEX "lesson_audio_clips_createdAt_idx" ON "lesson_audio_clips"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_audio_clips_lessonId_blockId_textHash_voice_key" ON "lesson_audio_clips"("lessonId", "blockId", "textHash", "voice");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "premium_passes" ADD CONSTRAINT "premium_passes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "premium_passes" ADD CONSTRAINT "premium_passes_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "premium_passes" ADD CONSTRAINT "premium_passes_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_audio_clips" ADD CONSTRAINT "lesson_audio_clips_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "topic_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_audio_clips" ADD CONSTRAINT "lesson_audio_clips_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

