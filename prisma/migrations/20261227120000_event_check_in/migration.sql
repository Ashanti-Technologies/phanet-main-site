-- Check-in for event sessions: a session is a service row linked to an event (src/lib/check-in.ts).
-- Only adds nullable/defaulted columns.
-- AlterTable
ALTER TABLE "service" ADD COLUMN     "endsAt" TIMESTAMP(3),
ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "headcount" INTEGER,
ADD COLUMN     "isArrival" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "startedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "attendance" ADD COLUMN     "ageGroup" "AgeGroup";

-- AlterTable
ALTER TABLE "event" ADD COLUMN     "checkInCode" TEXT;

-- CreateIndex
CREATE INDEX "service_eventId_idx" ON "service"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "event_checkInCode_key" ON "event"("checkInCode");

-- AddForeignKey
ALTER TABLE "service" ADD CONSTRAINT "service_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

