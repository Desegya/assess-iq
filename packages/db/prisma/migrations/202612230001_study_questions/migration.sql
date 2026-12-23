-- CreateTable
CREATE TABLE "study_questions" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "topicId" TEXT,
    "question" TEXT NOT NULL,
    "selectedText" TEXT,
    "answer" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "study_questions_studentId_courseId_createdAt_idx" ON "study_questions"("studentId", "courseId", "createdAt");

-- CreateIndex
CREATE INDEX "study_questions_courseId_idx" ON "study_questions"("courseId");

-- CreateIndex
CREATE INDEX "study_questions_topicId_idx" ON "study_questions"("topicId");

-- AddForeignKey
ALTER TABLE "study_questions" ADD CONSTRAINT "study_questions_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_questions" ADD CONSTRAINT "study_questions_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_questions" ADD CONSTRAINT "study_questions_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

