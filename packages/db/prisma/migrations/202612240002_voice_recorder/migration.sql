-- The Nigerian voice is now recorded in the background, so each part remembers its place in the queue
ALTER TABLE "lesson_audio_clips"
  ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "wantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "jobKey" TEXT,
  ADD COLUMN "jobStartedAt" TIMESTAMP(3),
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "lesson_audio_clips_status_nextAttemptAt_idx" ON "lesson_audio_clips"("status", "nextAttemptAt");
