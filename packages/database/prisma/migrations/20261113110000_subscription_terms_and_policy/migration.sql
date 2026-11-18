-- TD-5: subscription terms, grace periods and the platform subscription policy.
-- Additive only: every new column is nullable or defaulted, no existing row is changed, and
-- existing assignments stay open-ended (no term, never reported as expired).
-- Not applied to any database: requires separate explicit approval.

-- AlterTable
ALTER TABLE "saas_plans" ADD COLUMN     "term_length_days" INTEGER;

-- AlterTable
ALTER TABLE "school_subscriptions" ADD COLUMN     "expiry_recorded_at" TIMESTAMPTZ(6),
ADD COLUMN     "grace_ends_at" TIMESTAMPTZ(6),
ADD COLUMN     "term_ends_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "platform_subscription_policies" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "grace_period_days" INTEGER NOT NULL DEFAULT 0,
    "reminder_days_before_expiry" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "remind_on_expiry_day" BOOLEAN NOT NULL DEFAULT false,
    "grace_reminder_interval_days" INTEGER,
    "reminder_days_before_grace_end" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by_user_id" UUID,

    CONSTRAINT "platform_subscription_policies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "school_subscriptions_open_term_idx" ON "school_subscriptions"("ended_at", "term_ends_at");

-- AddForeignKey
ALTER TABLE "platform_subscription_policies" ADD CONSTRAINT "platform_subscription_policies_editor_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Integrity rules the Prisma schema cannot express.
ALTER TABLE "saas_plans" ADD CONSTRAINT "saas_plans_term_length_days_check"
    CHECK ("term_length_days" IS NULL OR "term_length_days" BETWEEN 1 AND 1095);
ALTER TABLE "school_subscriptions" ADD CONSTRAINT "school_subscriptions_term_dates_check"
    CHECK (
        ("term_ends_at" IS NULL AND "grace_ends_at" IS NULL)
        OR ("term_ends_at" IS NOT NULL AND "grace_ends_at" IS NOT NULL
            AND "term_ends_at" > "assigned_at" AND "grace_ends_at" >= "term_ends_at")
    );
ALTER TABLE "platform_subscription_policies" ADD CONSTRAINT "platform_subscription_policies_singleton_check"
    CHECK ("id" = 1);
ALTER TABLE "platform_subscription_policies" ADD CONSTRAINT "platform_subscription_policies_values_check"
    CHECK (
        "grace_period_days" BETWEEN 0 AND 90
        AND ("grace_reminder_interval_days" IS NULL OR "grace_reminder_interval_days" BETWEEN 1 AND 90)
        AND cardinality("reminder_days_before_expiry") <= 5
        AND cardinality("reminder_days_before_grace_end") <= 5
        AND 1 <= ALL("reminder_days_before_expiry") AND 365 >= ALL("reminder_days_before_expiry")
        AND 1 <= ALL("reminder_days_before_grace_end") AND 90 >= ALL("reminder_days_before_grace_end")
    );
-- Prisma creates scalar-list columns without NOT NULL, and the checks above pass for NULL.
-- This keeps both reminder arrays non-NULL without changing the column definitions.
ALTER TABLE "platform_subscription_policies" ADD CONSTRAINT "platform_subscription_policies_arrays_not_null_check"
    CHECK (
        "reminder_days_before_expiry" IS NOT NULL
        AND "reminder_days_before_grace_end" IS NOT NULL
    );
