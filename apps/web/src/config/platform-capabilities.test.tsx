import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PlatformAccessProvider,
  PlatformRoleRoute,
} from "@/components/superadmin/superadmin-access-gate";
import type { PlatformRole } from "@/lib/api/platform-types";
import { SuperadminOverviewPage } from "@/pages/superadmin/superadmin-overview-page";
import { jsonResponse } from "@/test-utils/mock-response";
import {
  hasPlatformCapability,
  type PlatformCapability,
  platformCapabilityRoles,
} from "./platform-capabilities";
import { getSuperadminSidebarSections, superadminNavigationItems } from "./superadmin-navigation";

const roles: PlatformRole[] = [
  "PLATFORM_OWNER",
  "PLATFORM_ADMINISTRATOR",
  "PLATFORM_SECURITY_ADMINISTRATOR",
  "PLATFORM_ANALYST",
  "PLATFORM_SUPPORT",
];

/**
 * The expected capability matrix, written out per role so any change to who can do what has to
 * be made deliberately in two places. It mirrors the server's runtime permission map.
 */
const expected: Record<PlatformRole, PlatformCapability[]> = {
  PLATFORM_OWNER: [
    "viewOverview",
    "readSchools",
    "readPlansAndSubscriptions",
    "readPayments",
    "readAuditEvents",
    "viewSecurityStatus",
    "useAccountSettings",
  ],
  PLATFORM_ADMINISTRATOR: [
    "viewOverview",
    "readSchools",
    "manageSchools",
    "readPlansAndSubscriptions",
    "managePlansAndSubscriptions",
    "readPayments",
    "recordPayments",
    "readAuditEvents",
    "viewSecurityStatus",
    "useAccountSettings",
    "editSupportContacts",
  ],
  PLATFORM_SECURITY_ADMINISTRATOR: ["viewOverview", "viewSecurityStatus"],
  PLATFORM_ANALYST: ["viewOverview", "viewSecurityStatus", "useAccountSettings"],
  PLATFORM_SUPPORT: [],
};

const capabilities = Object.keys(platformCapabilityRoles) as PlatformCapability[];

describe("platform capabilities", () => {
  it.each(roles)("grants %s exactly its approved capabilities", (role) => {
    const granted = capabilities.filter((capability) => hasPlatformCapability(role, capability));
    expect(granted.sort()).toEqual([...expected[role]].sort());
  });

  it("gives no role the platform directory, which the server grants to no one", () => {
    expect(roles.filter((role) => hasPlatformCapability(role, "readPlatformUsers"))).toEqual([]);
  });

  it("keeps every write capability with the Platform Administrator only", () => {
    for (const capability of [
      "manageSchools",
      "managePlansAndSubscriptions",
      "recordPayments",
      "editSupportContacts",
    ] as const) {
      expect(platformCapabilityRoles[capability]).toEqual(["PLATFORM_ADMINISTRATOR"]);
    }
  });
});

describe("Superadmin navigation per role", () => {
  const sidebar: Record<PlatformRole, { primary: string[]; administration: string[] }> = {
    PLATFORM_OWNER: {
      primary: ["Overview", "Schools", "Plans & subscriptions", "Audit logs"],
      administration: ["Security"],
    },
    PLATFORM_ADMINISTRATOR: {
      primary: ["Overview", "Schools", "Plans & subscriptions", "Audit logs"],
      administration: ["Security"],
    },
    PLATFORM_SECURITY_ADMINISTRATOR: { primary: ["Overview"], administration: ["Security"] },
    PLATFORM_ANALYST: { primary: ["Overview"], administration: ["Security"] },
    PLATFORM_SUPPORT: { primary: [], administration: [] },
  };

  it.each(roles)("shows %s only the areas the server serves", (role) => {
    const sections = getSuperadminSidebarSections(role);
    expect({
      primary: sections.primary.map((item) => item.label),
      administration: sections.administration.map((item) => item.label),
    }).toEqual(sidebar[role]);
  });

  it("drives every area's route guard from the capability module", () => {
    const guard = (href: string) =>
      superadminNavigationItems.find((item) => item.href === href)?.allowedRoles;
    expect(guard("/superadmin")).toBe(platformCapabilityRoles.viewOverview);
    expect(guard("/superadmin/schools")).toBe(platformCapabilityRoles.readSchools);
    expect(guard("/superadmin/subscriptions")).toBe(
      platformCapabilityRoles.readPlansAndSubscriptions,
    );
    expect(guard("/superadmin/audit-logs")).toBe(platformCapabilityRoles.readAuditEvents);
    expect(guard("/superadmin/platform-users")).toBe(platformCapabilityRoles.readPlatformUsers);
    expect(guard("/superadmin/security")).toBe(platformCapabilityRoles.viewSecurityStatus);
  });
});

describe("direct route access per role", () => {
  afterEach(cleanup);

  const areas = [
    ["/superadmin/schools", ["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"]],
    ["/superadmin/subscriptions", ["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"]],
    ["/superadmin/audit-logs", ["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"]],
    ["/superadmin/platform-users", []],
  ] as const;

  it.each(
    areas.flatMap(([href, allowed]) =>
      roles.map((role) => [href, role, (allowed as readonly string[]).includes(role)] as const),
    ),
  )("%s for %s: allowed=%s", (href, role, allowed) => {
    const item = superadminNavigationItems.find((entry) => entry.href === href);
    render(
      <MemoryRouter>
        <PlatformAccessProvider access={{ access: "platform", role }}>
          <PlatformRoleRoute allowedRoles={item?.allowedRoles ?? []}>
            <p>Area content</p>
          </PlatformRoleRoute>
        </PlatformAccessProvider>
      </MemoryRouter>,
    );
    expect(Boolean(screen.queryByText("Area content"))).toBe(allowed);
  });
});

describe("Overview content per role", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/platform/summary")) {
        return jsonResponse(200, {
          data: {
            schools: { ACTIVE: 1, PAUSED: 0, SUSPENDED: 0, CLOSED: 0 },
            activePlans: 0,
            activeSubscriptions: 0,
          },
        });
      }
      if (url.includes("/platform/audit-events")) {
        return jsonResponse(200, { data: [], meta: { limit: 5, offset: 0, total: 0 } });
      }
      if (url.includes("/platform/revenue")) {
        return jsonResponse(200, { data: { fromMonth: "2026-01-01", months: [] } });
      }
      if (url.includes("/platform/schools?")) {
        return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  function requested(fragment: string) {
    return fetchMock.mock.calls.some(([input]) => String(input).includes(fragment));
  }

  it.each(roles.filter((role) => role !== "PLATFORM_SUPPORT"))(
    "requests and shows only what %s may read",
    async (role) => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <MemoryRouter>
          <QueryClientProvider client={client}>
            <PlatformAccessProvider access={{ access: "platform", role }}>
              <SuperadminOverviewPage />
            </PlatformAccessProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      );
      await screen.findByText("Active schools");
      const operational = role === "PLATFORM_OWNER" || role === "PLATFORM_ADMINISTRATOR";
      expect(Boolean(screen.queryByText("Recent platform activity"))).toBe(operational);
      expect(requested("/platform/audit-events")).toBe(operational);
      expect(requested("/platform/revenue")).toBe(operational);
      expect(requested("/platform/schools?")).toBe(operational);
      expect(screen.queryByRole("link", { name: /^Platform Users/ })).toBeNull();
    },
  );
});
