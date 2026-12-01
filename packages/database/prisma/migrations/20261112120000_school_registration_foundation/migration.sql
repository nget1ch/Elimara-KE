-- School Registration foundation. No existing School records are backfilled.

CREATE TYPE "SchoolRegistrationWorkflowStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED');
CREATE TYPE "SchoolRegistrationOwnership" AS ENUM ('PUBLIC', 'PRIVATE');
CREATE TYPE "SchoolRegistrationType" AS ENUM ('DAY', 'BOARDING', 'MIXED');
CREATE TYPE "SchoolRegistrationEducationLevel" AS ENUM ('PRIMARY');
CREATE TYPE "SchoolRegulatoryStatus" AS ENUM ('REGISTERED', 'PENDING', 'NOT_REGISTERED');
CREATE TYPE "SchoolRegulatoryVerificationOutcome" AS ENUM ('NOT_REVIEWED', 'VERIFIED', 'DISCREPANCY');
CREATE TYPE "SchoolRegistrationChecklistOutcome" AS ENUM ('PENDING', 'VERIFIED', 'NOT_VERIFIED', 'NOT_APPLICABLE');

CREATE TABLE "school_registration_profiles" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "cycle_number" INTEGER NOT NULL,
    "workflow_status" "SchoolRegistrationWorkflowStatus" NOT NULL DEFAULT 'DRAFT',
    "ownership" "SchoolRegistrationOwnership",
    "school_type" "SchoolRegistrationType",
    "county" VARCHAR(100),
    "sub_county" VARCHAR(100),
    "physical_location" VARCHAR(500),
    "owner_or_sponsor" VARCHAR(200),
    "headteacher_full_name" VARCHAR(200),
    "headteacher_phone" VARCHAR(40),
    "headteacher_email" VARCHAR(320),
    "education_level" "SchoolRegistrationEducationLevel" NOT NULL DEFAULT 'PRIMARY',
    "curriculum" VARCHAR(120),
    "approximate_learner_count" INTEGER,
    "approximate_teacher_count" INTEGER,
    "approximate_non_teaching_count" INTEGER,
    "primary_contact_person" VARCHAR(200),
    "primary_contact_phone" VARCHAR(40),
    "submitted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "school_registration_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_regulatory_records" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "registration_number" VARCHAR(120),
    "status" "SchoolRegulatoryStatus",
    "issuing_authority" VARCHAR(160),
    "certificate_type" VARCHAR(120),
    "certificate_issue_date" DATE,
    "certificate_expiry_date" DATE,
    "verification_outcome" "SchoolRegulatoryVerificationOutcome" NOT NULL DEFAULT 'NOT_REVIEWED',
    "verification_reviewer_user_id" UUID,
    "verification_reviewed_at" TIMESTAMPTZ(6),
    "verification_comments" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "school_regulatory_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_registration_checklist_templates" (
    "id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "education_level" "SchoolRegistrationEducationLevel" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "school_registration_checklist_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_registration_checklist_items" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "key" VARCHAR(80) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "ownership_applies" "SchoolRegistrationOwnership",
    "source_reference" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "school_registration_checklist_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_registration_checklist_results" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "checklist_item_id" UUID NOT NULL,
    "outcome" "SchoolRegistrationChecklistOutcome" NOT NULL DEFAULT 'PENDING',
    "reviewer_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "comments" TEXT,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "school_registration_checklist_results_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_registration_decisions" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "from_status" "SchoolRegistrationWorkflowStatus",
    "to_status" "SchoolRegistrationWorkflowStatus" NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "comments" TEXT,
    "reason" TEXT,
    CONSTRAINT "school_registration_decisions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "school_registration_profiles_school_id_workflow_status_idx"
    ON "school_registration_profiles"("school_id", "workflow_status");
CREATE UNIQUE INDEX "school_registration_profiles_school_id_cycle_number_key"
    ON "school_registration_profiles"("school_id", "cycle_number");
CREATE UNIQUE INDEX "school_registration_profiles_school_id_id_key"
    ON "school_registration_profiles"("school_id", "id");
CREATE UNIQUE INDEX "school_registration_profiles_one_open_cycle_per_school_key"
    ON "school_registration_profiles"("school_id")
    WHERE "workflow_status" IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'CHANGES_REQUESTED');

CREATE INDEX "school_regulatory_records_school_id_registration_number_idx"
    ON "school_regulatory_records"("school_id", "registration_number");
CREATE UNIQUE INDEX "school_regulatory_records_school_id_profile_id_key"
    ON "school_regulatory_records"("school_id", "profile_id");

CREATE UNIQUE INDEX "school_registration_checklist_templates_version_education_l_key"
    ON "school_registration_checklist_templates"("version", "education_level");
CREATE UNIQUE INDEX "school_registration_checklist_items_template_id_key_key"
    ON "school_registration_checklist_items"("template_id", "key");
CREATE INDEX "school_registration_checklist_results_school_id_profile_id__idx"
    ON "school_registration_checklist_results"("school_id", "profile_id", "outcome");
CREATE UNIQUE INDEX "school_registration_checklist_results_school_id_profile_id__key"
    ON "school_registration_checklist_results"("school_id", "profile_id", "checklist_item_id");
CREATE INDEX "school_registration_decisions_school_id_profile_id_occurred_idx"
    ON "school_registration_decisions"("school_id", "profile_id", "occurred_at");

ALTER TABLE "school_registration_profiles"
    ADD CONSTRAINT "school_registration_profiles_school_id_fkey"
    FOREIGN KEY ("school_id") REFERENCES "schools"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "school_regulatory_records"
    ADD CONSTRAINT "school_regulatory_records_school_id_fkey"
    FOREIGN KEY ("school_id") REFERENCES "schools"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "school_regulatory_records_school_id_profile_id_fkey"
    FOREIGN KEY ("school_id", "profile_id")
    REFERENCES "school_registration_profiles"("school_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "school_regulatory_records_verification_reviewer_user_id_fkey"
    FOREIGN KEY ("verification_reviewer_user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "school_registration_checklist_items"
    ADD CONSTRAINT "school_registration_checklist_items_template_id_fkey"
    FOREIGN KEY ("template_id") REFERENCES "school_registration_checklist_templates"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "school_registration_checklist_results"
    ADD CONSTRAINT "school_registration_checklist_results_school_id_fkey"
    FOREIGN KEY ("school_id") REFERENCES "schools"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "school_registration_checklist_results_school_id_profile_id_fkey"
    FOREIGN KEY ("school_id", "profile_id")
    REFERENCES "school_registration_profiles"("school_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "school_registration_checklist_results_checklist_item_id_fkey"
    FOREIGN KEY ("checklist_item_id") REFERENCES "school_registration_checklist_items"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "school_registration_checklist_results_reviewer_user_id_fkey"
    FOREIGN KEY ("reviewer_user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "school_registration_decisions"
    ADD CONSTRAINT "school_registration_decisions_school_id_fkey"
    FOREIGN KEY ("school_id") REFERENCES "schools"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "school_registration_decisions_school_id_profile_id_fkey"
    FOREIGN KEY ("school_id", "profile_id")
    REFERENCES "school_registration_profiles"("school_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "school_registration_decisions_actor_user_id_fkey"
    FOREIGN KEY ("actor_user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "school_registration_checklist_templates"
    ("id", "version", "education_level")
VALUES
    ('00000000-0000-4000-8000-000000000001', 1, 'PRIMARY');

INSERT INTO "school_registration_checklist_items"
    ("id", "template_id", "key", "title", "required")
VALUES
    (
        '00000000-0000-4000-8000-000000000002',
        '00000000-0000-4000-8000-000000000001',
        'school_details_consistency',
        'Submitted school details are internally consistent',
        true
    ),
    (
        '00000000-0000-4000-8000-000000000003',
        '00000000-0000-4000-8000-000000000001',
        'regulatory_information_consistency',
        'Regulatory information is recorded consistently with the details provided',
        true
    );
