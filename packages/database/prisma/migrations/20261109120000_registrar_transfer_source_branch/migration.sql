ALTER TABLE "student_transfers"
  DROP CONSTRAINT "student_transfers_source_school_id_source_branch_id_fkey",
  DROP COLUMN "source_branch_id";
