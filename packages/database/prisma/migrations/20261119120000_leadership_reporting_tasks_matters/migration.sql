-- TD-9 Stage 1: Deputy-to-Headteacher reporting, delegated tasks and matters.
-- Source: docs/architecture/deputy-headteacher-reporting-proposal.md (approved in principle and
-- authorized under TD-9, active 2026-11-19; not joint approval).
-- Additive only: six enums, seven tables, indexes, composite foreign keys, CHECK constraints and
-- six permission catalog rows. No existing table, column or row is changed. No permission is
-- granted to any role. Apply only to the designated disposable database.

-- CreateEnum
CREATE TYPE "LeadershipReportStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'FOLLOW_UP_REQUESTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "LeadershipReportSectionKey" AS ENUM ('ACADEMIC', 'STAFF', 'ATTENDANCE_WELFARE', 'DISCIPLINE', 'TIMETABLE_ACTIVITIES', 'DELEGATED_TASKS', 'CONCERNS_RECOMMENDATIONS');

-- CreateEnum
CREATE TYPE "LeadershipReportEntryKind" AS ENUM ('RESPONSE', 'FOLLOW_UP_REQUESTED', 'FOLLOW_UP_PROVIDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "LeadershipTaskStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LeadershipTaskEntryKind" AS ENUM ('ASSIGNED', 'EDITED', 'STARTED', 'NOTE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LeadershipMatterStatus" AS ENUM ('OPEN', 'RESPONDED', 'CLOSED');

-- CreateTable
CREATE TABLE "leadership_reports" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "academic_year_id" UUID,
    "term_id" UUID,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "status" "LeadershipReportStatus" NOT NULL DEFAULT 'DRAFT',
    "author_membership_id" UUID NOT NULL,
    "submitted_at" TIMESTAMPTZ(6),
    "supersedes_report_id" UUID,
    "figures" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "leadership_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leadership_report_sections" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "section" "LeadershipReportSectionKey" NOT NULL,
    "body" VARCHAR(4000) NOT NULL,

    CONSTRAINT "leadership_report_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leadership_report_entries" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "kind" "LeadershipReportEntryKind" NOT NULL,
    "body" VARCHAR(2000),
    "author_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leadership_report_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leadership_tasks" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "detail" VARCHAR(2000),
    "assigned_by_membership_id" UUID NOT NULL,
    "assignee_membership_id" UUID NOT NULL,
    "due_on" DATE,
    "status" "LeadershipTaskStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "leadership_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leadership_task_entries" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "kind" "LeadershipTaskEntryKind" NOT NULL,
    "note" VARCHAR(1000),
    "author_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leadership_task_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leadership_matters" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "subject" VARCHAR(160) NOT NULL,
    "raised_by_membership_id" UUID NOT NULL,
    "addressed_to_membership_id" UUID NOT NULL,
    "status" "LeadershipMatterStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "leadership_matters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leadership_matter_entries" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "matter_id" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "closes_matter" BOOLEAN NOT NULL DEFAULT false,
    "author_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leadership_matter_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "leadership_reports_school_author_status_idx" ON "leadership_reports"("school_id", "author_membership_id", "status");

-- CreateIndex
CREATE INDEX "leadership_reports_school_status_submitted_idx" ON "leadership_reports"("school_id", "status", "submitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "leadership_reports_school_id_id_key" ON "leadership_reports"("school_id", "id");

-- CreateIndex
CREATE INDEX "leadership_report_sections_school_report_idx" ON "leadership_report_sections"("school_id", "report_id");

-- CreateIndex
CREATE UNIQUE INDEX "leadership_report_sections_report_section_key" ON "leadership_report_sections"("report_id", "section");

-- CreateIndex
CREATE INDEX "leadership_report_entries_school_report_created_idx" ON "leadership_report_entries"("school_id", "report_id", "created_at");

-- CreateIndex
CREATE INDEX "leadership_tasks_school_assignee_status_idx" ON "leadership_tasks"("school_id", "assignee_membership_id", "status");

-- CreateIndex
CREATE INDEX "leadership_tasks_school_status_due_idx" ON "leadership_tasks"("school_id", "status", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "leadership_tasks_school_id_id_key" ON "leadership_tasks"("school_id", "id");

-- CreateIndex
CREATE INDEX "leadership_task_entries_school_task_created_idx" ON "leadership_task_entries"("school_id", "task_id", "created_at");

-- CreateIndex
CREATE INDEX "leadership_matters_school_raiser_status_idx" ON "leadership_matters"("school_id", "raised_by_membership_id", "status");

-- CreateIndex
CREATE INDEX "leadership_matters_school_addressee_status_idx" ON "leadership_matters"("school_id", "addressed_to_membership_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "leadership_matters_school_id_id_key" ON "leadership_matters"("school_id", "id");

-- CreateIndex
CREATE INDEX "leadership_matter_entries_school_matter_created_idx" ON "leadership_matter_entries"("school_id", "matter_id", "created_at");

-- AddForeignKey
ALTER TABLE "leadership_reports" ADD CONSTRAINT "leadership_reports_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_reports" ADD CONSTRAINT "leadership_reports_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_years"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_reports" ADD CONSTRAINT "leadership_reports_school_id_academic_year_id_term_id_fkey" FOREIGN KEY ("school_id", "academic_year_id", "term_id") REFERENCES "terms"("school_id", "academic_year_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_reports" ADD CONSTRAINT "leadership_reports_school_id_author_membership_id_fkey" FOREIGN KEY ("school_id", "author_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_reports" ADD CONSTRAINT "leadership_reports_school_id_supersedes_report_id_fkey" FOREIGN KEY ("school_id", "supersedes_report_id") REFERENCES "leadership_reports"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_report_sections" ADD CONSTRAINT "leadership_report_sections_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_report_sections" ADD CONSTRAINT "leadership_report_sections_school_id_report_id_fkey" FOREIGN KEY ("school_id", "report_id") REFERENCES "leadership_reports"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_report_entries" ADD CONSTRAINT "leadership_report_entries_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_report_entries" ADD CONSTRAINT "leadership_report_entries_school_id_report_id_fkey" FOREIGN KEY ("school_id", "report_id") REFERENCES "leadership_reports"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_report_entries" ADD CONSTRAINT "leadership_report_entries_school_id_author_membership_id_fkey" FOREIGN KEY ("school_id", "author_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_tasks" ADD CONSTRAINT "leadership_tasks_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_tasks" ADD CONSTRAINT "leadership_tasks_school_id_assigned_by_membership_id_fkey" FOREIGN KEY ("school_id", "assigned_by_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_tasks" ADD CONSTRAINT "leadership_tasks_school_id_assignee_membership_id_fkey" FOREIGN KEY ("school_id", "assignee_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_task_entries" ADD CONSTRAINT "leadership_task_entries_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_task_entries" ADD CONSTRAINT "leadership_task_entries_school_id_task_id_fkey" FOREIGN KEY ("school_id", "task_id") REFERENCES "leadership_tasks"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_task_entries" ADD CONSTRAINT "leadership_task_entries_school_id_author_membership_id_fkey" FOREIGN KEY ("school_id", "author_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_matters" ADD CONSTRAINT "leadership_matters_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_matters" ADD CONSTRAINT "leadership_matters_school_id_raised_by_membership_id_fkey" FOREIGN KEY ("school_id", "raised_by_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_matters" ADD CONSTRAINT "leadership_matters_school_id_addressed_to_membership_id_fkey" FOREIGN KEY ("school_id", "addressed_to_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_matter_entries" ADD CONSTRAINT "leadership_matter_entries_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_matter_entries" ADD CONSTRAINT "leadership_matter_entries_school_id_matter_id_fkey" FOREIGN KEY ("school_id", "matter_id") REFERENCES "leadership_matters"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leadership_matter_entries" ADD CONSTRAINT "leadership_matter_entries_school_id_author_membership_id_fkey" FOREIGN KEY ("school_id", "author_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Workflow invariants enforced by the database as well as the API.
ALTER TABLE "leadership_reports"
  ADD CONSTRAINT "leadership_reports_period_check" CHECK ("period_from" <= "period_to"),
  ADD CONSTRAINT "leadership_reports_term_requires_year_check" CHECK ("term_id" IS NULL OR "academic_year_id" IS NOT NULL),
  ADD CONSTRAINT "leadership_reports_submitted_at_check" CHECK (("status" = 'DRAFT') = ("submitted_at" IS NULL)),
  ADD CONSTRAINT "leadership_reports_not_self_superseding_check" CHECK ("supersedes_report_id" IS NULL OR "supersedes_report_id" <> "id");

ALTER TABLE "leadership_report_sections"
  ADD CONSTRAINT "leadership_report_sections_body_check" CHECK (length(btrim("body")) > 0);

ALTER TABLE "leadership_report_entries"
  ADD CONSTRAINT "leadership_report_entries_body_check" CHECK ("kind" = 'CLOSED' OR ("body" IS NOT NULL AND length(btrim("body")) > 0));

ALTER TABLE "leadership_tasks"
  ADD CONSTRAINT "leadership_tasks_title_check" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "leadership_tasks_not_self_assigned_check" CHECK ("assigned_by_membership_id" <> "assignee_membership_id");

ALTER TABLE "leadership_matters"
  ADD CONSTRAINT "leadership_matters_subject_check" CHECK (length(btrim("subject")) > 0),
  ADD CONSTRAINT "leadership_matters_not_self_addressed_check" CHECK ("raised_by_membership_id" <> "addressed_to_membership_id");

ALTER TABLE "leadership_matter_entries"
  ADD CONSTRAINT "leadership_matter_entries_body_check" CHECK (length(btrim("body")) > 0);

-- Permission catalog rows (definitions only; no role is granted any of them).
INSERT INTO "permissions" ("key", "description") VALUES
  ('leadership.reports.submit', 'Prepare, submit and follow up own leadership reports to the Headteacher'),
  ('leadership.reports.review', 'Review submitted leadership reports, respond, request follow-up and close'),
  ('leadership.tasks.assign', 'Assign, edit and cancel delegated leadership tasks'),
  ('leadership.tasks.work', 'Read and work on leadership tasks assigned to oneself'),
  ('leadership.matters.raise', 'Raise a leadership matter and read own matters'),
  ('leadership.matters.respond', 'Respond to and close leadership matters addressed to oneself')
ON CONFLICT ("key") DO UPDATE SET "description" = EXCLUDED."description";
