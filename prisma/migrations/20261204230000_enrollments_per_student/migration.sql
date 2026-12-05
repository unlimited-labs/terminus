ALTER TABLE "exam" ADD COLUMN "enrollmentsPerStudent" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "enrollment" ADD COLUMN "nr" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "enrollment" DROP CONSTRAINT "enrollment_pkey",
ADD CONSTRAINT "enrollment_pkey" PRIMARY KEY ("examId", "studentNumber", "nr");

-- Odroczone: zamiana slotów dwóch zespołów ze wspólną osobą narusza unikalność tylko w trakcie transakcji.
ALTER TABLE "enrollment" ADD CONSTRAINT "enrollment_examId_studentNumber_slotId_key"
UNIQUE ("examId", "studentNumber", "slotId") DEFERRABLE INITIALLY DEFERRED;
