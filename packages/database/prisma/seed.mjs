/**
 * Development seed. DISPOSABLE LOCAL DATABASES ONLY.
 *
 * Safety rules (see packages/database/scripts/lib/disposable-database-guard.cjs):
 * - The target is checked before anything else, using only the environment the shell provided:
 *   ELIMARA_INTEGRATION_DB=disposable, and DATABASE_URL (plus DIRECT_URL, if set) pointing at a
 *   local host and an approved database name such as elimara_test. Hosted, production, staging
 *   and unknown targets are refused before any connection is opened.
 * - The root .env file is read afterwards, only to fill variables the shell did not set. It can
 *   never replace a shell value, supply the database target, or supply the disposable marker.
 * - Every write is create-only. Existing accounts, passwords, statuses, memberships, roles,
 *   role permissions and grants are left exactly as they are.
 * - A platform administrator is created only when the shell sets
 *   ELIMARA_SEED_PLATFORM_ADMIN=create, only if that account does not already exist, and never
 *   by attaching platform authority to an existing account.
 * - Passwords and connection strings are never printed.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  assertDisposableDatabaseTarget,
  UnsafeDatabaseTargetError,
} = require("../scripts/lib/disposable-database-guard.cjs");
const { loadEnvFileWithoutOverride } = require("../scripts/lib/env-file.cjs");

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../../..");

// 1. Refuse unsafe targets using the shell environment only, before any .env file is read.
const shellEnvironment = { ...process.env };
let approved;
try {
  approved = assertDisposableDatabaseTarget(shellEnvironment);
} catch (error) {
  if (error instanceof UnsafeDatabaseTargetError) {
    console.error(`Seed ${error.message}`);
    process.exit(1);
  }
  throw error;
}
const platformAdminRequested = shellEnvironment.ELIMARA_SEED_PLATFORM_ADMIN === "create";

// 2. Fill only unset, non-target settings (such as seed passwords) from the root .env file.
loadEnvFileWithoutOverride(path.join(repositoryRoot, ".env"), process.env);

// 3. Load the database client and the password hasher only after the target is approved.
const { createDatabaseClient } = await import("../dist/index.js");
const argon2 = createRequire(path.join(repositoryRoot, "apps/api/package.json"))("argon2");
const client = createDatabaseClient(approved.databaseUrl);

const ALL_PERMISSIONS = [
  "school.profile.read",
  "school.profile.update",
  "academics.configuration.read",
  "academics.configuration.manage",
  "admissions.application.read",
  "admissions.application.create",
  "admissions.application.review",
  "admissions.application.admit",
  "students.profile.read",
  "students.profile.update",
  "students.profile.status",
  "guardians.profile.read",
  "guardians.profile.manage",
  "students.guardian.manage",
  "students.placement.manage",
  "staff.profile.read",
  "staff.profile.manage",
  "staff.employment.read",
  "staff.employment.manage",
  "staff.assignment.read",
  "staff.assignment.manage",
  "attendance.register.read",
  "attendance.register.manage",
  "attendance.register.correct",
  "timetable.read",
  "timetable.manage",
  "timetable.publish",
  "assessments.read",
  "assessments.manage",
  "results.enter",
  "results.correct",
  "results.moderate",
  "results.finalize",
  "results.publish",
  "finance.fees.read",
  "finance.fees.manage",
  "finance.accounts.read",
  "finance.charges.post",
  "finance.payments.read",
  "finance.payments.record",
  "finance.payments.reconcile",
  "finance.adjustments.manage",
  "finance.refunds.manage",
  "finance.reports.read",
  "finance.receipts.read",
  "communication.notifications.read",
  "reports.dashboard.read",
  "reports.students.read",
  "reports.attendance.read",
  "reports.academics.read",
  "reports.finance.read",
  "reports.staff.read",
  "reports.exports.generate",
  "library.catalog.read",
  "library.catalog.manage",
  "library.loans.read",
  "library.loans.manage",
  "library.reservations.read",
  "library.reservations.manage",
  "library.policy.manage",
  "library.reports.read",
];

const SCHOOL_ID = "11111111-1111-1111-1111-111111111111";
const BRANCH_ID = "22222222-2222-2222-2222-222222222222";
const ADMIN_USER_ID = "33333333-3333-3333-3333-333333333333";
const MEMBERSHIP_ID = "44444444-4444-4444-4444-444444444444";
const SCHOOL_ADMIN_ROLE_ID = "55555555-5555-5555-5555-555555555555";
const GRANT_ID = "66666666-6666-6666-6666-666666666666";
const PLATFORM_ADMIN_USER_ID = "77777777-7777-7777-7777-777777777777";

async function hashPassword(plain) {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

/** Creates a record only when it is absent; an existing record is never changed. */
async function createIfMissing(label, find, create) {
  const existing = await find();
  if (existing) {
    console.log(`- ${label}: already present, left unchanged`);
    return { record: existing, created: false };
  }
  const record = await create();
  console.log(`- ${label}: created`);
  return { record, created: true };
}

async function main() {
  console.log(`Seeding development data into ${approved.description} (create-only)...`);

  // 1. Permissions (catalog rows; existing rows are never changed).
  for (const permKey of ALL_PERMISSIONS) {
    await client.permission.upsert({
      where: { key: permKey },
      create: { key: permKey },
      update: {},
    });
  }
  console.log(`- ${ALL_PERMISSIONS.length} permission keys ensured`);

  // 2. School and branch.
  const { record: school } = await createIfMissing(
    "School",
    () => client.school.findUnique({ where: { id: SCHOOL_ID } }),
    () =>
      client.school.create({
        data: {
          id: SCHOOL_ID,
          name: "Elimara Development Academy",
          contactEmail: "contact@elimara.dev",
          contactPhone: "+254700000000",
          status: "ACTIVE",
        },
      }),
  );
  const { record: branch } = await createIfMissing(
    "Branch",
    () => client.branch.findUnique({ where: { id: BRANCH_ID } }),
    () =>
      client.branch.create({
        data: { id: BRANCH_ID, schoolId: school.id, name: "Main Campus", active: true },
      }),
  );

  // 3. School administrator account: created only if absent. An existing account keeps its
  //    password and status.
  const { record: adminUser } = await createIfMissing(
    "School administrator account (admin@elimara.dev)",
    () => client.user.findUnique({ where: { email: "admin@elimara.dev" } }),
    async () => {
      const adminPassword = process.env.SEED_ADMIN_PASSWORD || process.env.ADMIN_DEFAULT_PASSWORD;
      if (!adminPassword) {
        throw new Error(
          "SEED_ADMIN_PASSWORD or ADMIN_DEFAULT_PASSWORD must be set to create the administrator account.",
        );
      }
      return client.user.create({
        data: {
          id: ADMIN_USER_ID,
          email: "admin@elimara.dev",
          passwordHash: await hashPassword(adminPassword),
          status: "ACTIVE",
          emailVerifiedAt: new Date(),
        },
      });
    },
  );

  // 4. Membership: an existing membership keeps its status.
  const { record: membership } = await createIfMissing(
    "School membership",
    () =>
      client.schoolMembership.findUnique({
        where: { schoolId_userId: { schoolId: school.id, userId: adminUser.id } },
      }),
    () =>
      client.schoolMembership.create({
        data: { id: MEMBERSHIP_ID, schoolId: school.id, userId: adminUser.id, status: "ACTIVE" },
      }),
  );

  // 5. School administrator role: an existing role is not reactivated, renamed or widened.
  const { record: adminRole, created: roleCreated } = await createIfMissing(
    "School administrator role (school_admin)",
    () =>
      client.schoolRole.findUnique({
        where: { schoolId_key: { schoolId: school.id, key: "school_admin" } },
      }),
    () =>
      client.schoolRole.create({
        data: {
          id: SCHOOL_ADMIN_ROLE_ID,
          schoolId: school.id,
          key: "school_admin",
          displayName: "School Administrator",
          active: true,
        },
      }),
  );
  if (roleCreated) {
    for (const permKey of ALL_PERMISSIONS) {
      await client.schoolRolePermission.create({
        data: { schoolId: school.id, roleId: adminRole.id, permissionKey: permKey },
      });
    }
    console.log(`- ${ALL_PERMISSIONS.length} permissions attached to the new school_admin role`);
  } else {
    console.log("- school_admin role permissions left unchanged");
  }

  // 6. Role grant: an existing grant is not retargeted.
  await createIfMissing(
    "School administrator role grant",
    () =>
      client.membershipRoleGrant.findFirst({
        where: { schoolId: school.id, membershipId: membership.id, roleId: adminRole.id },
      }),
    () =>
      client.membershipRoleGrant.create({
        data: {
          id: GRANT_ID,
          schoolId: school.id,
          membershipId: membership.id,
          roleId: adminRole.id,
          branchId: branch.id,
        },
      }),
  );

  // 7. Platform administrator: explicit opt-in only, new account only.
  if (!platformAdminRequested) {
    console.log(
      "- Platform administrator: skipped (set ELIMARA_SEED_PLATFORM_ADMIN=create in the shell only for a separately authorized run)",
    );
  } else {
    const existing = await client.user.findUnique({
      where: { email: "platform.admin@elimara.dev" },
    });
    if (existing) {
      console.log(
        "- Platform administrator: account already exists; no platform authority added or changed",
      );
    } else {
      const platformPassword =
        process.env.SEED_PLATFORM_PASSWORD || process.env.PLATFORM_ADMIN_DEFAULT_PASSWORD;
      if (!platformPassword) {
        throw new Error(
          "SEED_PLATFORM_PASSWORD or PLATFORM_ADMIN_DEFAULT_PASSWORD must be set to create the platform administrator.",
        );
      }
      const platformUser = await client.user.create({
        data: {
          id: PLATFORM_ADMIN_USER_ID,
          email: "platform.admin@elimara.dev",
          passwordHash: await hashPassword(platformPassword),
          status: "ACTIVE",
          emailVerifiedAt: new Date(),
        },
      });
      await client.platformAdminAssignment.create({
        data: { userId: platformUser.id, active: true },
      });
      console.log("- Platform administrator (platform.admin@elimara.dev): created");
    }
  }

  console.log("Seeding complete. Passwords are not printed.");
}

main()
  .catch((error) => {
    console.error("Seeding failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.$disconnect();
  });
