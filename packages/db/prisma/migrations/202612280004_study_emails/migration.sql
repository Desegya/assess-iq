-- CreateEnum
CREATE TYPE "EmailKind" AS ENUM ('REMINDER', 'WEEKLY', 'MONTHLY', 'TIP', 'BULLETIN');

-- CreateEnum
CREATE TYPE "EmailSendStatus" AS ENUM ('SENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "BulletinStatus" AS ENUM ('DRAFT', 'SENDING', 'SENT', 'STOPPED');

-- CreateEnum
CREATE TYPE "BulletinAudience" AS ENUM ('EVERYONE', 'FREE', 'PREMIUM', 'AWAY');

-- CreateTable
CREATE TABLE "email_preferences" (
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "reminders" BOOLEAN NOT NULL DEFAULT true,
    "summaries" BOOLEAN NOT NULL DEFAULT true,
    "news" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_preferences_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "email_sends" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "EmailKind" NOT NULL,
    "slot" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "bulletinId" TEXT,
    "status" "EmailSendStatus" NOT NULL DEFAULT 'SENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_sends_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_wordings" (
    "id" TEXT NOT NULL,
    "situation" TEXT NOT NULL,
    "heading" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_wordings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bulletins" (
    "id" TEXT NOT NULL,
    "heading" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "buttonLabel" TEXT,
    "buttonUrl" TEXT,
    "audience" "BulletinAudience" NOT NULL DEFAULT 'EVERYONE',
    "status" "BulletinStatus" NOT NULL DEFAULT 'DRAFT',
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bulletins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_preferences_token_key" ON "email_preferences"("token");

-- CreateIndex
CREATE INDEX "email_sends_createdAt_idx" ON "email_sends"("createdAt");

-- CreateIndex
CREATE INDEX "email_sends_bulletinId_status_idx" ON "email_sends"("bulletinId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "email_sends_userId_slot_key" ON "email_sends"("userId", "slot");

-- CreateIndex
CREATE INDEX "email_wordings_situation_approvedAt_idx" ON "email_wordings"("situation", "approvedAt");

-- CreateIndex
CREATE INDEX "bulletins_status_idx" ON "bulletins"("status");

-- AddForeignKey
ALTER TABLE "email_preferences" ADD CONSTRAINT "email_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_sends" ADD CONSTRAINT "email_sends_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_sends" ADD CONSTRAINT "email_sends_bulletinId_fkey" FOREIGN KEY ("bulletinId") REFERENCES "bulletins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

