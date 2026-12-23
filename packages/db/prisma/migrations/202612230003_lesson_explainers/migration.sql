-- CreateTable
CREATE TABLE "lesson_explainers" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "sectionIndex" INTEGER NOT NULL,
    "visual" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_explainers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lesson_explainers_lessonId_sectionIndex_key" ON "lesson_explainers"("lessonId", "sectionIndex");

-- AddForeignKey
ALTER TABLE "lesson_explainers" ADD CONSTRAINT "lesson_explainers_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "topic_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
