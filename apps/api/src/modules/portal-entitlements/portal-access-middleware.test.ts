import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const checkPortalAccess = vi.fn();
vi.mock("./portal-access-enforcer.js", () => ({
  PortalAccessEnforcer: class {
    checkPortalAccess = checkPortalAccess;
  },
}));

const { requirePortalAccess } = await import("./portal-access-middleware.js");

async function run(portalKeys: Parameters<typeof requirePortalAccess>[1]) {
  const next = vi.fn();
  const request = { params: { schoolId: "school-1" } } as never;
  const response = { locals: { auth: { user: { id: "user-1" } } } } as never;
  await requirePortalAccess({} as never, portalKeys)(request, response, next);
  return next.mock.calls[0]?.[0];
}

describe("requirePortalAccess", () => {
  const previousIntegrationDb = process.env["ELIMARA_INTEGRATION_DB"];

  beforeEach(() => {
    // Exercise real enforcement rather than the unit-test bypass.
    process.env["ELIMARA_INTEGRATION_DB"] = "disposable";
    checkPortalAccess.mockReset();
  });

  afterEach(() => {
    if (previousIntegrationDb === undefined) delete process.env["ELIMARA_INTEGRATION_DB"];
    else process.env["ELIMARA_INTEGRATION_DB"] = previousIntegrationDb;
  });

  it("keeps single-portal behaviour", async () => {
    checkPortalAccess.mockResolvedValue({ allowed: true });
    expect(await run("FINANCE")).toBeUndefined();
    expect(checkPortalAccess).toHaveBeenCalledWith("user-1", "school-1", "FINANCE");

    checkPortalAccess.mockResolvedValue({ allowed: false, reason: "UNKNOWN_ROLE" });
    expect(await run("FINANCE")).toMatchObject({ statusCode: 403, code: "PORTAL_ACCESS_DENIED" });
  });

  it("allows a shared module when the user can enter any of its portals", async () => {
    // An HR Manager: not a School Admin, but entitled to HR.
    checkPortalAccess.mockImplementation(async (_user, _school, key) =>
      key === "HR" ? { allowed: true } : { allowed: false, reason: "UNKNOWN_ROLE" },
    );

    expect(await run(["SCHOOL_ADMIN", "HR"])).toBeUndefined();
  });

  it("denies a shared module when the user can enter none of its portals", async () => {
    checkPortalAccess.mockResolvedValue({ allowed: false, reason: "PORTAL_NOT_ENTITLED" });

    expect(await run(["SCHOOL_ADMIN", "HR"])).toMatchObject({
      statusCode: 403,
      code: "PORTAL_ACCESS_DENIED",
    });
    expect(checkPortalAccess).toHaveBeenCalledTimes(2);
  });
});
