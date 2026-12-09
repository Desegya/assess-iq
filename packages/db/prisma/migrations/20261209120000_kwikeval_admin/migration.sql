-- CreateEnum
CREATE TYPE "KwikevalAdminRole" AS ENUM ('ADMIN', 'OWNER');

-- CreateTable
CREATE TABLE "kwikeval_admins" (
    "userId" TEXT NOT NULL,
    "role" "KwikevalAdminRole" NOT NULL DEFAULT 'ADMIN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kwikeval_admins_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "kwikeval_admin_audits" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kwikeval_admin_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "kwikeval_admin_audits_createdAt_idx" ON "kwikeval_admin_audits"("createdAt");

-- CreateIndex
CREATE INDEX "kwikeval_admin_audits_resourceType_resourceId_idx" ON "kwikeval_admin_audits"("resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "kwikeval_admin_audits_actorId_idx" ON "kwikeval_admin_audits"("actorId");

-- AddForeignKey
ALTER TABLE "kwikeval_admins" ADD CONSTRAINT "kwikeval_admins_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kwikeval_admin_audits" ADD CONSTRAINT "kwikeval_admin_audits_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

