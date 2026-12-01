import { randomUUID } from "node:crypto";
import { PrismaIdentityStore } from "@elimara/database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestSchool,
  ensureDatabaseConnected,
  getTestPrismaClient,
  type TestSchoolFixture,
} from "./setup.js";

/**
 * School Leadership Role Context (§4.2, approved under delegation TD-1).
 *
 * Runs only against the disposable integration database accepted by `database-safety.ts`
 * (ELIMARA_INTEGRATION_DB=disposable, local or GitHub Actions service host, elimara_test/ci).
 * Every row created here is test fixture data in that disposable database and is removed in
 * afterAll. Nothing here provisions roles or grants in any real environment.
 */
describe("PostgreSQL integration: school leadership role context", () => {
  const prisma = getTestPrismaClient();
  const store = new PrismaIdentityStore(prisma);
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let schoolA: TestSchoolFixture;
  let schoolB: TestSchoolFixture;
  let suspendedSchool: TestSchoolFixture;
  const users = {
    owner: "",
    both: "",
    principalBranchOnly: "",
    inactiveMember: "",
    inactiveRoleOnly: "",
    custom: "",
    deputyOnly: "",
    allThree: "",
    deputyBranchOnly: "",
  };

  async function createUser(label: string, status: "ACTIVE" = "ACTIVE") {
    const user = await prisma.user.create({
      data: { email: `role-context-${label}-${randomUUID()}@example.test`, status },
    });
    userIds.push(user.id);
    return user.id;
  }

  async function createRole(schoolId: string, key: string, permissionKey: string, active = true) {
    const role = await prisma.schoolRole.create({
      data: { schoolId, key, displayName: `Test ${key}`, active },
    });
    await prisma.schoolRolePermission.create({
      data: { schoolId, roleId: role.id, permissionKey },
    });
    return role.id;
  }

  async function createMembership(
    schoolId: string,
    userId: string,
    status: "ACTIVE" | "SUSPENDED" = "ACTIVE",
  ) {
    const membership = await prisma.schoolMembership.create({ data: { schoolId, userId, status } });
    return membership.id;
  }

  async function grant(schoolId: string, membershipId: string, roleId: string, branchId?: string) {
    await prisma.membershipRoleGrant.create({
      data: { schoolId, membershipId, roleId, branchId: branchId ?? null },
    });
  }

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
    schoolA = await createTestSchool(prisma, "Role Context School A");
    schoolB = await createTestSchool(prisma, "Role Context School B");
    suspendedSchool = await createTestSchool(prisma, "Role Context Suspended School");
    schoolIds.push(schoolA.id, schoolB.id, suspendedSchool.id);
    await prisma.school.update({
      where: { id: suspendedSchool.id },
      data: { status: "SUSPENDED" },
    });

    const ownerRole = await createRole(
      schoolA.id,
      "school_owner_director",
      "school.profile.update",
    );
    const principalRole = await createRole(
      schoolA.id,
      "principal_headteacher",
      "students.profile.read",
    );
    const customRole = await createRole(schoolA.id, "school_admin", "timetable.read");
    const deputyRole = await createRole(
      schoolA.id,
      "deputy_headteacher",
      "attendance.register.read",
    );
    const inactivePrincipalB = await createRole(
      schoolB.id,
      "principal_headteacher",
      "staff.profile.read",
      false,
    );
    const ownerB = await createRole(schoolB.id, "school_owner_director", "finance.reports.read");
    const ownerSuspended = await createRole(
      suspendedSchool.id,
      "school_owner_director",
      "school.profile.read",
    );
    const branch = await prisma.branch.create({
      data: { schoolId: schoolA.id, name: `Branch ${randomUUID().slice(0, 8)}` },
    });

    users.owner = await createUser("owner");
    const ownerMembership = await createMembership(schoolA.id, users.owner);
    await grant(schoolA.id, ownerMembership, ownerRole);
    // Owner of school B as well, so cross-school isolation is checked against a real grant.
    await grant(schoolB.id, await createMembership(schoolB.id, users.owner), ownerB);

    users.both = await createUser("both");
    const bothMembership = await createMembership(schoolA.id, users.both);
    await grant(schoolA.id, bothMembership, principalRole);
    await grant(schoolA.id, bothMembership, ownerRole);
    // A second school-wide Owner grant: the unique index treats NULL branch IDs as distinct.
    await grant(schoolA.id, bothMembership, ownerRole);

    users.principalBranchOnly = await createUser("branch");
    const branchMembership = await createMembership(schoolA.id, users.principalBranchOnly);
    await grant(schoolA.id, branchMembership, principalRole, branch.id);

    users.inactiveMember = await createUser("inactive-member");
    const inactiveMembership = await createMembership(
      schoolA.id,
      users.inactiveMember,
      "SUSPENDED",
    );
    await grant(schoolA.id, inactiveMembership, ownerRole);

    users.inactiveRoleOnly = await createUser("inactive-role");
    await grant(
      schoolB.id,
      await createMembership(schoolB.id, users.inactiveRoleOnly),
      inactivePrincipalB,
    );

    users.custom = await createUser("custom");
    const customMembership = await createMembership(schoolA.id, users.custom);
    await grant(schoolA.id, customMembership, customRole);
    await grant(
      suspendedSchool.id,
      await createMembership(suspendedSchool.id, users.custom),
      ownerSuspended,
    );

    // deputy_headteacher (TD-1 scope amendment, 2026-11-18).
    users.deputyOnly = await createUser("deputy");
    await grant(schoolA.id, await createMembership(schoolA.id, users.deputyOnly), deputyRole);

    users.allThree = await createUser("all-three");
    const allThreeMembership = await createMembership(schoolA.id, users.allThree);
    await grant(schoolA.id, allThreeMembership, deputyRole);
    await grant(schoolA.id, allThreeMembership, principalRole);
    await grant(schoolA.id, allThreeMembership, ownerRole);

    users.deputyBranchOnly = await createUser("deputy-branch");
    await grant(
      schoolA.id,
      await createMembership(schoolA.id, users.deputyBranchOnly),
      deputyRole,
      branch.id,
    );
  });

  afterAll(async () => {
    // Explicit reverse-dependency cleanup of only this test's rows. The shared
    // `cleanupTestSchools` helper references models that no longer exist in the schema.
    const bySchool = { where: { schoolId: { in: schoolIds } } };
    try {
      await prisma.membershipRoleGrant.deleteMany(bySchool);
      await prisma.branch.deleteMany(bySchool);
      await prisma.schoolRolePermission.deleteMany(bySchool);
      await prisma.schoolRole.deleteMany(bySchool);
      await prisma.schoolMembership.deleteMany(bySchool);
      await prisma.school.deleteMany({ where: { id: { in: schoolIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("returns the Owner role from an active school-wide grant, with matching permissions", async () => {
    const context = await store.getSchoolAccessContext(users.owner, schoolA.id);
    const access = await store.getSchoolAccess(users.owner, schoolA.id);

    expect(context?.leadershipRoleKeys).toEqual(["school_owner_director"]);
    expect(context?.access).toEqual(access);
    expect(context?.access.permissions).toEqual(["school.profile.update"]);
  });

  it("isolates each school's grants for the same user", async () => {
    const contextB = await store.getSchoolAccessContext(users.owner, schoolB.id);

    expect(contextB?.leadershipRoleKeys).toEqual(["school_owner_director"]);
    expect(contextB?.access.permissions).toEqual(["finance.reports.read"]);
  });

  it("returns both roles once, Owner first, with additive permissions", async () => {
    const context = await store.getSchoolAccessContext(users.both, schoolA.id);

    expect(context?.leadershipRoleKeys).toEqual(["school_owner_director", "principal_headteacher"]);
    expect(context?.access.permissions).toEqual(["school.profile.update", "students.profile.read"]);
    expect(context?.access).toEqual(await store.getSchoolAccess(users.both, schoolA.id));
  });

  it("excludes branch-limited grants", async () => {
    const context = await store.getSchoolAccessContext(users.principalBranchOnly, schoolA.id);

    expect(context?.leadershipRoleKeys).toEqual([]);
    expect(context?.access.permissions).toEqual([]);
  });

  it("excludes inactive roles", async () => {
    const context = await store.getSchoolAccessContext(users.inactiveRoleOnly, schoolB.id);

    expect(context?.leadershipRoleKeys).toEqual([]);
    expect(context?.access.permissions).toEqual([]);
  });

  it("returns nothing for an inactive membership, a suspended school, or a non-member", async () => {
    expect(await store.getSchoolAccessContext(users.inactiveMember, schoolA.id)).toBeNull();
    expect(await store.getSchoolAccessContext(users.custom, suspendedSchool.id)).toBeNull();
    expect(await store.getSchoolAccessContext(users.principalBranchOnly, schoolB.id)).toBeNull();
  });

  it("returns the Deputy Headteacher role from an active school-wide grant", async () => {
    const context = await store.getSchoolAccessContext(users.deputyOnly, schoolA.id);

    expect(context?.leadershipRoleKeys).toEqual(["deputy_headteacher"]);
    expect(context?.access.permissions).toEqual(["attendance.register.read"]);
  });

  it("orders all three leadership roles Owner, Headteacher, then Deputy", async () => {
    const context = await store.getSchoolAccessContext(users.allThree, schoolA.id);

    expect(context?.leadershipRoleKeys).toEqual([
      "school_owner_director",
      "principal_headteacher",
      "deputy_headteacher",
    ]);
    expect(context?.access.permissions).toEqual([
      "attendance.register.read",
      "school.profile.update",
      "students.profile.read",
    ]);
  });

  it("excludes branch-limited Deputy grants", async () => {
    const context = await store.getSchoolAccessContext(users.deputyBranchOnly, schoolA.id);

    expect(context?.leadershipRoleKeys).toEqual([]);
    expect(context?.access.permissions).toEqual([]);
  });

  it("does not disclose non-reserved role keys", async () => {
    const context = await store.getSchoolAccessContext(users.custom, schoolA.id);

    expect(context?.leadershipRoleKeys).toEqual([]);
    expect(context?.access.permissions).toEqual(["timetable.read"]);
  });
});
