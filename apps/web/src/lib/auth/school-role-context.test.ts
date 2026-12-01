import { describe, expect, it } from "vitest";
import {
  heldSchoolLeadershipRoles,
  holdsSchoolLeadershipRole,
  parseSchoolRoleContext,
} from "./school-role-context";

const schoolId = "school-1";

function accessPayload(extra: Record<string, unknown> = {}, id = schoolId) {
  return {
    data: {
      school: { id, name: "Authorized School", permissions: ["reports.dashboard.read"] },
      ...extra,
    },
  };
}

const owner = { key: "school_owner_director", scope: { type: "school" } };
const principal = { key: "principal_headteacher", scope: { type: "school" } };
const deputy = { key: "deputy_headteacher", scope: { type: "school" } };

describe("parseSchoolRoleContext", () => {
  it("is unavailable for today's access response, which carries no role context", () => {
    expect(parseSchoolRoleContext(accessPayload(), schoolId)).toEqual({ status: "unavailable" });
  });

  it("is unavailable without a selected school", () => {
    expect(parseSchoolRoleContext(accessPayload({ roles: [owner] }), null).status).toBe(
      "unavailable",
    );
  });

  it("never infers a role from permissions", () => {
    const payload = {
      data: {
        school: {
          id: schoolId,
          name: "Authorized School",
          permissions: ["school.profile.update", "finance.reports.read", "reports.dashboard.read"],
        },
      },
    };
    const context = parseSchoolRoleContext(payload, schoolId);

    expect(context.status).toBe("unavailable");
    expect(holdsSchoolLeadershipRole(context, "school_owner_director")).toBe(false);
  });

  it.each([
    ["a non-object payload", "owner"],
    ["a payload without data", { school: { id: schoolId } }],
    ["a missing school", { data: { roles: [owner] } }],
    ["roles that are not a list", accessPayload({ roles: { key: "school_owner_director" } })],
    ["a role without a key", accessPayload({ roles: [{ scope: { type: "school" } }] })],
    ["a role without a scope", accessPayload({ roles: [{ key: "school_owner_director" }] })],
    [
      "an unknown scope type",
      accessPayload({ roles: [{ key: "school_owner_director", scope: { type: "platform" } }] }),
    ],
    [
      "a branch scope without a branch",
      accessPayload({ roles: [{ key: "principal_headteacher", scope: { type: "branch" } }] }),
    ],
    ["malformed presentation", accessPayload({ roles: [owner], presentation: "owner" })],
  ])("fails closed for %s", (_case, payload) => {
    const context = parseSchoolRoleContext(payload, schoolId);

    expect(context.status).toBe("invalid");
    expect(heldSchoolLeadershipRoles(context)).toEqual([]);
  });

  it("rejects role context issued for a different school", () => {
    const context = parseSchoolRoleContext(accessPayload({ roles: [owner] }, "school-2"), schoolId);

    expect(context.status).toBe("invalid");
    expect(holdsSchoolLeadershipRole(context, "school_owner_director")).toBe(false);
  });

  it("resolves a valid Owner/Director context without granting Principal/Headteacher", () => {
    const context = parseSchoolRoleContext(accessPayload({ roles: [owner] }), schoolId);

    expect(context.status).toBe("resolved");
    expect(holdsSchoolLeadershipRole(context, "school_owner_director")).toBe(true);
    expect(holdsSchoolLeadershipRole(context, "principal_headteacher")).toBe(false);
  });

  it("resolves a Principal/Headteacher grant without implying Owner/Director", () => {
    const context = parseSchoolRoleContext(accessPayload({ roles: [principal] }), schoolId);

    expect(context.status).toBe("resolved");
    expect(holdsSchoolLeadershipRole(context, "principal_headteacher")).toBe(true);
    expect(holdsSchoolLeadershipRole(context, "school_owner_director")).toBe(false);
    expect(heldSchoolLeadershipRoles(context)).toEqual(["principal_headteacher"]);
  });

  it("keeps unknown role keys without treating them as leadership roles", () => {
    const context = parseSchoolRoleContext(
      accessPayload({ roles: [{ key: "school_admin", scope: { type: "school" } }] }),
      schoolId,
    );

    expect(context.status).toBe("resolved");
    expect(heldSchoolLeadershipRoles(context)).toEqual([]);
  });

  it("does not open a leadership role from a branch-limited grant", () => {
    const context = parseSchoolRoleContext(
      accessPayload({
        roles: [{ key: "principal_headteacher", scope: { type: "branch", branchId: "branch-1" } }],
        presentation: { primaryRoleKey: "principal_headteacher" },
      }),
      schoolId,
    );

    expect(context.status).toBe("resolved");
    expect(holdsSchoolLeadershipRole(context, "principal_headteacher")).toBe(false);
    expect(context.status === "resolved" && context.landingRoleKey).toBe(null);
  });

  it("keeps every role for a user with multiple roles and removes duplicates", () => {
    const context = parseSchoolRoleContext(
      accessPayload({ roles: [principal, deputy, owner, owner] }),
      schoolId,
    );

    expect(heldSchoolLeadershipRoles(context)).toEqual([
      "school_owner_director",
      "principal_headteacher",
      "deputy_headteacher",
    ]);
    expect(context.status === "resolved" && context.roles).toHaveLength(3);
  });

  it("honours a landing role only when the user holds it school-wide", () => {
    const held = parseSchoolRoleContext(
      accessPayload({
        roles: [owner, principal],
        presentation: { primaryRoleKey: "principal_headteacher" },
      }),
      schoolId,
    );
    const notHeld = parseSchoolRoleContext(
      accessPayload({ roles: [owner], presentation: { primaryRoleKey: "principal_headteacher" } }),
      schoolId,
    );
    const unknown = parseSchoolRoleContext(
      accessPayload({ roles: [owner], presentation: { primaryRoleKey: "school_admin" } }),
      schoolId,
    );

    expect(held.status === "resolved" && held.landingRoleKey).toBe("principal_headteacher");
    expect(notHeld.status === "resolved" && notHeld.landingRoleKey).toBe(null);
    expect(unknown.status === "resolved" && unknown.landingRoleKey).toBe(null);
  });

  it("does not let the landing role change which roles are held", () => {
    const ownerFirst = parseSchoolRoleContext(
      accessPayload({
        roles: [owner, principal, deputy],
        presentation: { primaryRoleKey: "school_owner_director" },
      }),
      schoolId,
    );
    const principalFirst = parseSchoolRoleContext(
      accessPayload({
        roles: [owner, principal, deputy],
        presentation: { primaryRoleKey: "principal_headteacher" },
      }),
      schoolId,
    );

    expect(heldSchoolLeadershipRoles(ownerFirst)).toEqual(
      heldSchoolLeadershipRoles(principalFirst),
    );
  });
});
