CREATE TYPE "StudentTransferEventSide" AS ENUM ('SOURCE', 'DESTINATION');

ALTER TABLE "student_transfer_events"
  ADD COLUMN "side" "StudentTransferEventSide";

UPDATE "student_transfer_events" AS event
SET "side" = CASE
  WHEN event."school_id" = transfer."source_school_id" THEN 'SOURCE'::"StudentTransferEventSide"
  WHEN event."school_id" = transfer."destination_school_id" THEN 'DESTINATION'::"StudentTransferEventSide"
  ELSE NULL
END
FROM "student_transfers" AS transfer
WHERE transfer."id" = event."transfer_id";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "student_transfer_events"
    WHERE "side" IS NULL
  ) THEN
    RAISE EXCEPTION 'A student transfer event is not owned by either participating school.';
  END IF;
END
$$;

ALTER TABLE "student_transfer_events"
  ALTER COLUMN "side" SET NOT NULL,
  DROP CONSTRAINT "student_transfer_events_school_id_fkey";

DROP INDEX "student_transfer_events_school_id_transfer_id_occurred_at_idx";

ALTER TABLE "student_transfer_events"
  DROP COLUMN "school_id";

CREATE INDEX "student_transfer_events_transfer_id_occurred_at_idx"
  ON "student_transfer_events"("transfer_id", "occurred_at");
