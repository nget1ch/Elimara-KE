CREATE TYPE "StudentTransferType" AS ENUM ('INTERNAL', 'INTER_SCHOOL');
CREATE TYPE "StudentTransferStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED');

ALTER TABLE "students"
  ALTER COLUMN "admission_application_id" DROP NOT NULL,
  ADD COLUMN "received_from_transfer_id" UUID,
  ADD CONSTRAINT "students_transfer_origin_check" CHECK (
    ("admission_application_id" IS NOT NULL AND "received_from_transfer_id" IS NULL)
    OR ("admission_application_id" IS NULL AND "received_from_transfer_id" IS NOT NULL)
  );

ALTER TABLE "student_placements"
  ADD COLUMN "branch_id" UUID,
  ADD COLUMN "transfer_id" UUID;

DROP INDEX "student_placements_school_student_year_key";
CREATE UNIQUE INDEX "student_placements_school_student_year_current_key"
  ON "student_placements"("school_id", "student_id", "academic_year_id")
  WHERE "ended_at" IS NULL;
CREATE INDEX "student_placements_school_student_year_current_idx"
  ON "student_placements"("school_id", "student_id", "academic_year_id", "ended_at");
CREATE UNIQUE INDEX "student_placements_school_id_id_key"
  ON "student_placements"("school_id", "id");
CREATE UNIQUE INDEX "student_placements_school_id_transfer_id_key"
  ON "student_placements"("school_id", "transfer_id");
CREATE UNIQUE INDEX "students_school_id_received_from_transfer_id_key"
  ON "students"("school_id", "received_from_transfer_id");

CREATE TABLE "student_transfers" (
  "id" UUID NOT NULL,
  "source_school_id" UUID NOT NULL,
  "destination_school_id" UUID NOT NULL,
  "source_student_id" UUID NOT NULL,
  "source_placement_id" UUID NOT NULL,
  "source_branch_id" UUID,
  "destination_branch_id" UUID,
  "destination_academic_year_id" UUID,
  "destination_class_id" UUID,
  "destination_stream_id" UUID,
  "type" "StudentTransferType" NOT NULL,
  "status" "StudentTransferStatus" NOT NULL DEFAULT 'PENDING',
  "reason" VARCHAR(2000) NOT NULL,
  "effective_date" DATE NOT NULL,
  "source_school_name" VARCHAR(200) NOT NULL,
  "given_name" VARCHAR(100) NOT NULL,
  "middle_name" VARCHAR(100),
  "family_name" VARCHAR(100) NOT NULL,
  "date_of_birth" DATE,
  "created_by_user_id" UUID NOT NULL,
  "approved_by_user_id" UUID,
  "approved_at" TIMESTAMPTZ(6),
  "destination_accepted_by_id" UUID,
  "destination_accepted_at" TIMESTAMPTZ(6),
  "completed_by_user_id" UUID,
  "completed_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "student_transfers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "student_transfers_scope_check" CHECK (
    (
      "type" = 'INTERNAL'
      AND "source_school_id" = "destination_school_id"
      AND "destination_academic_year_id" IS NOT NULL
      AND "destination_class_id" IS NOT NULL
    )
    OR ("type" = 'INTER_SCHOOL' AND "source_school_id" <> "destination_school_id")
  ),
  CONSTRAINT "student_transfers_placement_pair_check" CHECK (
    ("destination_academic_year_id" IS NULL) = ("destination_class_id" IS NULL)
    AND ("destination_stream_id" IS NULL OR "destination_class_id" IS NOT NULL)
  ),
  CONSTRAINT "student_transfers_review_actor_check" CHECK (
    ("approved_at" IS NULL) = ("approved_by_user_id" IS NULL)
  ),
  CONSTRAINT "student_transfers_acceptance_actor_check" CHECK (
    ("destination_accepted_at" IS NULL) = ("destination_accepted_by_id" IS NULL)
  ),
  CONSTRAINT "student_transfers_completion_actor_check" CHECK (
    ("status" = 'COMPLETED' AND "completed_at" IS NOT NULL AND "completed_by_user_id" IS NOT NULL)
    OR ("status" <> 'COMPLETED' AND "completed_at" IS NULL AND "completed_by_user_id" IS NULL)
  )
);

CREATE TABLE "student_transfer_events" (
  "id" UUID NOT NULL,
  "school_id" UUID NOT NULL,
  "transfer_id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "from_status" "StudentTransferStatus",
  "to_status" "StudentTransferStatus" NOT NULL,
  "action" VARCHAR(30) NOT NULL,
  "reason" VARCHAR(2000),
  "request_id" VARCHAR(80),
  "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_transfer_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "student_transfers_source_school_id_id_key"
  ON "student_transfers"("source_school_id", "id");
CREATE UNIQUE INDEX "student_transfers_destination_school_id_id_key"
  ON "student_transfers"("destination_school_id", "id");
CREATE INDEX "student_transfers_source_school_id_status_created_at_idx"
  ON "student_transfers"("source_school_id", "status", "created_at");
CREATE INDEX "student_transfers_destination_school_id_status_created_at_idx"
  ON "student_transfers"("destination_school_id", "status", "created_at");
CREATE INDEX "student_transfers_source_school_id_source_student_id_create_idx"
  ON "student_transfers"("source_school_id", "source_student_id", "created_at");
CREATE UNIQUE INDEX "student_transfers_one_pending_per_student_key"
  ON "student_transfers"("source_school_id", "source_student_id")
  WHERE "status" IN ('PENDING', 'APPROVED');
CREATE INDEX "student_transfer_events_school_id_transfer_id_occurred_at_idx"
  ON "student_transfer_events"("school_id", "transfer_id", "occurred_at");

ALTER TABLE "student_transfers"
  ADD CONSTRAINT "student_transfers_source_school_id_fkey"
    FOREIGN KEY ("source_school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_destination_school_id_fkey"
    FOREIGN KEY ("destination_school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_source_school_id_source_student_id_fkey"
    FOREIGN KEY ("source_school_id", "source_student_id") REFERENCES "students"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_source_school_id_source_placement_id_fkey"
    FOREIGN KEY ("source_school_id", "source_placement_id") REFERENCES "student_placements"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_source_school_id_source_branch_id_fkey"
    FOREIGN KEY ("source_school_id", "source_branch_id") REFERENCES "branches"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_destination_school_id_destination_branch_fkey"
    FOREIGN KEY ("destination_school_id", "destination_branch_id") REFERENCES "branches"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_destination_year_fkey"
    FOREIGN KEY ("destination_school_id", "destination_academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_destination_class_fkey"
    FOREIGN KEY ("destination_school_id", "destination_academic_year_id", "destination_class_id") REFERENCES "academic_classes"("school_id", "academic_year_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_destination_school_id_destination_class__fkey"
    FOREIGN KEY ("destination_school_id", "destination_class_id", "destination_stream_id") REFERENCES "class_streams"("school_id", "class_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_created_by_user_id_fkey"
    FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_approved_by_user_id_fkey"
    FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_destination_accepted_by_id_fkey"
    FOREIGN KEY ("destination_accepted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfers_completed_by_user_id_fkey"
    FOREIGN KEY ("completed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "student_transfer_events"
  ADD CONSTRAINT "student_transfer_events_school_id_fkey"
    FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfer_events_transfer_id_fkey"
    FOREIGN KEY ("transfer_id") REFERENCES "student_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_transfer_events_actor_user_id_fkey"
    FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "students"
  ADD CONSTRAINT "students_school_id_received_from_transfer_id_fkey"
    FOREIGN KEY ("school_id", "received_from_transfer_id") REFERENCES "student_transfers"("destination_school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "student_placements"
  ADD CONSTRAINT "student_placements_school_id_branch_id_fkey"
    FOREIGN KEY ("school_id", "branch_id") REFERENCES "branches"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "student_placements_school_id_transfer_id_fkey"
    FOREIGN KEY ("school_id", "transfer_id") REFERENCES "student_transfers"("destination_school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
