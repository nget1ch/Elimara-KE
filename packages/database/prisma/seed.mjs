import { createDatabaseClient } from "../dist/index.js";
import fs from "fs";
import path from "path";
import { createRequire } from "module";
const apiRequire = createRequire(path.resolve("apps/api/package.json"));
const argon2 = apiRequire("argon2");

// Load environment from root .env
const envPath = path.resolve("../../.env");
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, "utf8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx !== -1) {
      process.env[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
    }
  }
}

const client = createDatabaseClient(process.env.DATABASE_URL);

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
const PLATFORM_ADMIN_USER_ID = "77777777-7777-7777-7777-777777777777";

async function hashPassword(plain) {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

async function main() {
  console.log("Seeding Elimara School OS initial development data...");

  // 1. Seed Permissions
  console.log(`Seeding ${ALL_PERMISSIONS.length} permissions...`);
  for (const permKey of ALL_PERMISSIONS) {
    await client.permission.upsert({
      where: { key: permKey },
      create: { key: permKey },
      update: {},
    });
  }

  // 2. Seed Initial School & Branch
  console.log("Seeding School and Branch...");
  const school = await client.school.upsert({
    where: { id: SCHOOL_ID },
    create: {
      id: SCHOOL_ID,
      name: "Elimara Development Academy",
      contactEmail: "contact@elimara.dev",
      contactPhone: "+254700000000",
      status: "ACTIVE",
    },
    update: {
      name: "Elimara Development Academy",
    },
  });

  const branch = await client.branch.upsert({
    where: { id: BRANCH_ID },
    create: {
      id: BRANCH_ID,
      schoolId: school.id,
      name: "Main Campus",
      active: true,
    },
    update: {
      name: "Main Campus",
    },
  });

  // 3. Seed School Administrator User
  console.log("Seeding School Admin User (admin@elimara.dev)...");
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || process.env.ADMIN_DEFAULT_PASSWORD;
  if (!adminPassword) {
    throw new Error(
      "SEED_ADMIN_PASSWORD or ADMIN_DEFAULT_PASSWORD environment variable must be set to seed the administrator user.",
    );
  }
  const adminPasswordHash = await hashPassword(adminPassword);
  const adminUser = await client.user.upsert({
    where: { email: "admin@elimara.dev" },
    create: {
      id: ADMIN_USER_ID,
      email: "admin@elimara.dev",
      passwordHash: adminPasswordHash,
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
    },
    update: {
      passwordHash: adminPasswordHash,
      status: "ACTIVE",
    },
  });

  // 4. Seed School Membership
  console.log("Seeding School Membership...");
  const membership = await client.schoolMembership.upsert({
    where: { id: MEMBERSHIP_ID },
    create: {
      id: MEMBERSHIP_ID,
      schoolId: school.id,
      userId: adminUser.id,
      status: "ACTIVE",
    },
    update: {
      status: "ACTIVE",
    },
  });

  // 5. Seed Roles
  console.log("Seeding School Roles...");
  const adminRole = await client.schoolRole.upsert({
    where: { id: SCHOOL_ADMIN_ROLE_ID },
    create: {
      id: SCHOOL_ADMIN_ROLE_ID,
      schoolId: school.id,
      key: "school_admin",
      displayName: "School Administrator",
      active: true,
    },
    update: {
      displayName: "School Administrator",
      active: true,
    },
  });

  // 6. Assign all permissions to School Administrator Role
  console.log("Assigning all 61 permissions to School Admin role...");
  for (const permKey of ALL_PERMISSIONS) {
    await client.schoolRolePermission.upsert({
      where: {
        schoolId_roleId_permissionKey: {
          schoolId: school.id,
          roleId: adminRole.id,
          permissionKey: permKey,
        },
      },
      create: {
        schoolId: school.id,
        roleId: adminRole.id,
        permissionKey: permKey,
      },
      update: {},
    });
  }

  // 7. Grant School Admin role to Membership
  console.log("Granting School Admin role to Admin membership...");
  const grantId = "66666666-6666-6666-6666-666666666666";
  await client.membershipRoleGrant.upsert({
    where: { id: grantId },
    create: {
      id: grantId,
      schoolId: school.id,
      membershipId: membership.id,
      roleId: adminRole.id,
      branchId: branch.id,
    },
    update: {
      roleId: adminRole.id,
      branchId: branch.id,
    },
  });

  // 8. Seed Platform Admin User & Assignment
  console.log("Seeding Platform Admin User (platform.admin@elimara.dev)...");
  const platformPassword =
    process.env.SEED_PLATFORM_PASSWORD || process.env.PLATFORM_ADMIN_DEFAULT_PASSWORD;
  if (!platformPassword) {
    throw new Error(
      "SEED_PLATFORM_PASSWORD or PLATFORM_ADMIN_DEFAULT_PASSWORD environment variable must be set to seed the platform administrator user.",
    );
  }
  const platformPasswordHash = await hashPassword(platformPassword);
  const platformUser = await client.user.upsert({
    where: { email: "platform.admin@elimara.dev" },
    create: {
      id: PLATFORM_ADMIN_USER_ID,
      email: "platform.admin@elimara.dev",
      passwordHash: platformPasswordHash,
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
    },
    update: {
      passwordHash: platformPasswordHash,
      status: "ACTIVE",
    },
  });

  await client.platformAdminAssignment.upsert({
    where: { userId: platformUser.id },
    create: {
      userId: platformUser.id,
      active: true,
    },
    update: {
      active: true,
    },
  });

  console.log("\n=======================================================");
  console.log("Elimara School OS Seeding Complete!");
  console.log("Initial School: Elimara Development Academy");
  console.log("School ID:      " + SCHOOL_ID);
  console.log("Main Branch ID: " + BRANCH_ID);
  console.log("School Admin:   admin@elimara.dev");
  console.log("Admin Pass:     [Configured via SEED_ADMIN_PASSWORD]");
  console.log("Platform Admin: platform.admin@elimara.dev");
  console.log("Platform Pass:  [Configured via SEED_PLATFORM_PASSWORD]");
  console.log("=======================================================\n");
}

main()
  .catch((e) => {
    console.error("Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await client.$disconnect();
  });
