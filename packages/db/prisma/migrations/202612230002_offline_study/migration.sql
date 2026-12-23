-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN "rotationKey" TEXT,
ADD COLUMN "client" TEXT NOT NULL DEFAULT 'web';

-- CreateTable
CREATE TABLE "study_actions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "result" JSONB,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offline_courses" (
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "offline_courses_pkey" PRIMARY KEY ("userId","courseId")
);

-- CreateIndex
CREATE UNIQUE INDEX "study_actions_userId_actionId_key" ON "study_actions"("userId", "actionId");

-- CreateIndex
CREATE INDEX "offline_courses_courseId_idx" ON "offline_courses"("courseId");

-- AddForeignKey
ALTER TABLE "study_actions" ADD CONSTRAINT "study_actions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offline_courses" ADD CONSTRAINT "offline_courses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offline_courses" ADD CONSTRAINT "offline_courses_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
