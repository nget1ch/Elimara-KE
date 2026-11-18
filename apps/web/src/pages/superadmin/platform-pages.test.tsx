import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PlatformAccessProvider,
  PlatformRoleRoute,
} from "@/components/superadmin/superadmin-access-gate";
import { superadminNavigationItems } from "@/config/superadmin-navigation";
import type { PlatformRole } from "@/lib/api/platform-types";
import { jsonResponse, noContentResponse } from "@/test-utils/mock-response";
import { PlatformAuditPage } from "./platform-audit-page";
import { PlatformPlansPage } from "./platform-plans-page";
import { PlatformSecurityPage } from "./platform-security-page";
import { PlatformSettingsPage } from "./platform-settings-page";
import { PlatformUsersPage } from "./platform-users-page";
import { SuperadminOverviewPage } from "./superadmin-overview-page";
import { SuperadminSchoolsPage } from "./superadmin-schools-page";

const fetchMock = vi.fn<typeof fetch>();

function renderPage(page: ReactNode, role: PlatformRole = "PLATFORM_ADMINISTRATOR") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformAccessProvider access={{ access: "platform", role }}>
          {page}
        </PlatformAccessProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function mockPlanSubscriptionReads() {
  const plan = {
    id: "plan-1",
    code: "BASIC",
    name: "Basic",
    description: null,
    entitlements: { seats: 50 },
    active: true,
    createdAt: "2026-10-20T00:00:00.000Z",
    updatedAt: "2026-10-20T00:00:00.000Z",
  };
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (
      url.endsWith("/platform/plans?limit=25&offset=0") ||
      url.endsWith("/platform/plans?limit=100&offset=0&active=true")
    ) {
      const limit = url.includes("limit=100") ? 100 : 25;
      return jsonResponse(200, { data: [plan], meta: { limit, offset: 0, total: 1 } });
    }
    if (url.endsWith("/platform/schools?limit=25&offset=0")) {
      return jsonResponse(200, {
        data: [
          {
            id: "school-1",
            name: "North School",
            contactEmail: null,
            contactPhone: null,
            status: "ACTIVE",
            createdAt: "2026-10-20T00:00:00.000Z",
            updatedAt: "2026-10-20T00:00:00.000Z",
          },
        ],
        meta: { limit: 25, offset: 0, total: 1 },
      });
    }
    if (url.endsWith("/platform/schools/school-1/subscriptions?limit=25&offset=0")) {
      return jsonResponse(200, {
        data: [
          {
            id: "subscription-1",
            schoolId: "school-1",
            schoolName: "North School",
            planId: plan.id,
            planCode: plan.code,
            planName: plan.name,
            entitlements: plan.entitlements,
            assignedByUserId: "operator-1",
            assignedAt: "2026-10-21T00:00:00.000Z",
            endedAt: null,
          },
        ],
        meta: { limit: 25, offset: 0, total: 1 },
      });
    }
    throw new Error(`Unexpected endpoint: ${url}`);
  });
}

function platformUsersResponse(offset: number, total: number, userIds: string[]) {
  return jsonResponse(200, {
    data: userIds.map((userId) => ({
      userId,
      role: "PLATFORM_ANALYST",
      assignmentStatus: "ACTIVE",
      accountStatus: "ACTIVE",
      grantedAt: "2026-10-24T10:00:00.000Z",
      revokedAt: null,
    })),
    meta: { limit: 25, offset, total },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("platform dashboards", () => {
  it("keeps the Analyst overview aggregate-only in the frontend", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        data: {
          schools: { ACTIVE: 7, SUSPENDED: 2, CLOSED: 1 },
          activePlans: 3,
          activeSubscriptions: 5,
        },
      }),
    );

    renderPage(<SuperadminOverviewPage />, "PLATFORM_ANALYST");

    expect(await screen.findByText("Active schools")).toBeTruthy();
    expect(screen.getByText("School growth unavailable")).toBeTruthy();
    expect(
      fetchMock.mock.calls.every(([input]) => !String(input).includes("/platform/schools")),
    ).toBe(true);
    expect(screen.queryByRole("region", { name: "Recent platform activity" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Manage schools/ })).toBeNull();
    expect(
      fetchMock.mock.calls.every(([input]) => !String(input).includes("/platform/audit-events")),
    ).toBe(true);
  });

  it("blocks direct access to an operational route for an Analyst", async () => {
    renderPage(
      <Routes>
        <Route
          path="*"
          element={
            <PlatformRoleRoute allowedRoles={["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"]}>
              <p>School directory data</p>
            </PlatformRoleRoute>
          }
        />
      </Routes>,
      "PLATFORM_ANALYST",
    );

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("School directory data")).toBeNull();
  });

  it("renders live summary and recent audit response data", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/platform/summary")) {
        return jsonResponse(200, {
          data: {
            schools: { ACTIVE: 7, PAUSED: 4, SUSPENDED: 2, CLOSED: 1 },
            activePlans: 3,
            activeSubscriptions: 5,
          },
        });
      }
      if (url.endsWith("/platform/revenue?months=12")) {
        return jsonResponse(200, { data: { fromMonth: "2025-12-01", months: [] } });
      }
      if (url.endsWith("/platform/audit-events?limit=5&offset=0")) {
        return jsonResponse(200, {
          data: [
            {
              id: "event-1",
              actorUserId: "operator-1",
              eventType: "PLATFORM_SCHOOL_UPDATED",
              outcome: "SUCCESS",
              requestId: "request-1",
              occurredAt: "2026-10-24T10:00:00.000Z",
              metadata: { changedFields: ["name"] },
            },
          ],
          meta: { limit: 5, offset: 0, total: 1 },
        });
      }
      if (url.includes("/platform/schools?")) {
        return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<SuperadminOverviewPage />);

    expect(await screen.findByText("PLATFORM_SCHOOL_UPDATED")).toBeTruthy();
    const lifecycle = screen.getByRole("region", { name: "School lifecycle" });
    for (const [title, value] of [
      ["Active schools", "7"],
      ["Suspended schools", "2"],
      ["Closed schools", "1"],
      ["Paused schools", "4"],
    ]) {
      expect(within(lifecycle).getByText(title as string)).toBeTruthy();
      expect(within(lifecycle).getByText(value as string)).toBeTruthy();
    }
    expect(within(lifecycle).queryByText("Active plans")).toBeNull();
    expect(await screen.findByText("No recorded revenue")).toBeTruthy();
    // Platform Users is hidden: the server grants the directory permission to no role yet.
    expect(screen.queryByRole("link", { name: /^Platform Users/ })).toBeNull();
    expect(screen.getByRole("link", { name: /^Security/ }).getAttribute("href")).toBe(
      "/superadmin/security",
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/summary", expect.any(Object));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/platform/audit-events?limit=5&offset=0",
      expect.any(Object),
    );
  });

  it("shows loading, empty activity, and errors without substituting demo metrics", async () => {
    let resolveSummary: ((response: Response) => void) | undefined;
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/platform/summary")) {
        return new Promise<Response>((resolve) => {
          resolveSummary = resolve;
        });
      }
      if (url.endsWith("/platform/audit-events?limit=5&offset=0")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [],
            meta: { limit: 5, offset: 0, total: 0 },
          }),
        );
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<SuperadminOverviewPage />);

    const metrics = screen.getByRole("region", { name: "School lifecycle" });
    expect(within(metrics).getByRole("status").getAttribute("aria-busy")).toBe("true");
    expect(
      screen.getByRole("button", { name: "Refreshing overview..." }).hasAttribute("disabled"),
    ).toBe(true);
    expect(await screen.findByText("No recent activity")).toBeTruthy();

    resolveSummary?.(
      jsonResponse(503, {
        error: { code: "SERVICE_UNAVAILABLE", message: "Platform summary is unavailable." },
      }),
    );

    expect(await within(metrics).findByRole("alert")).toBeTruthy();
    expect(
      within(metrics).getByText("This information could not be loaded. Please try again."),
    ).toBeTruthy();
    expect(within(metrics).queryByText("7")).toBeNull();
    expect(within(metrics).queryByText("Active schools")).toBeNull();
    expect(screen.getByText(/No demo figures are shown/)).toBeTruthy();
  });

  it("loads and filters real school tenant metadata", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/platform/schools?")) {
        return jsonResponse(200, {
          data: [
            {
              id: "school-1",
              name: "North School",
              contactEmail: "office@example.test",
              contactPhone: null,
              status: "ACTIVE",
              createdAt: "2026-10-20T00:00:00.000Z",
              updatedAt: "2026-10-20T00:00:00.000Z",
            },
          ],
          meta: { limit: 25, offset: 0, total: 1 },
        });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<SuperadminSchoolsPage />);

    expect(await screen.findByText("North School")).toBeTruthy();
    expect(screen.getByRole("link", { name: "North School" }).getAttribute("href")).toBe(
      "/superadmin/schools/school-1",
    );
    expect(screen.getByRole("link", { name: "View details" }).getAttribute("href")).toBe(
      "/superadmin/schools/school-1",
    );
    fireEvent.change(screen.getByRole("searchbox", { name: "Search schools" }), {
      target: { value: "North" },
    });
    expect(await screen.findByText("North School")).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/platform/schools?limit=25&offset=0&search=North"),
      ),
    ).toBe(true);
  });

  it("lets Owners read the school list without create or manage controls", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        data: [
          {
            id: "school-1",
            name: "North School",
            contactEmail: "office@example.test",
            contactPhone: "+1-555-0101",
            status: "ACTIVE",
            createdAt: "2026-10-20T00:00:00.000Z",
            updatedAt: "2026-10-20T00:00:00.000Z",
          },
        ],
        meta: { limit: 25, offset: 0, total: 1 },
      }),
    );

    renderPage(<SuperadminSchoolsPage />, "PLATFORM_OWNER");

    expect(await screen.findByText("North School")).toBeTruthy();
    expect(screen.getByText("office@example.test")).toBeTruthy();
    expect(screen.getByText("+1-555-0101")).toBeTruthy();
    expect(screen.getByRole("link", { name: "View details" }).getAttribute("href")).toBe(
      "/superadmin/schools/school-1",
    );
    expect(screen.queryByRole("button", { name: "Onboard school" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Manage North School" })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "POST" || init?.method === "PATCH"),
    ).toBe(false);
  });

  it("shows school creation and details management controls to Administrators", async () => {
    const school = {
      id: "school-1",
      name: "North School",
      contactEmail: "office@example.test",
      contactPhone: null,
      status: "ACTIVE",
      createdAt: "2026-10-20T00:00:00.000Z",
      updatedAt: "2026-10-20T00:00:00.000Z",
    };
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/platform/schools?")) {
        return jsonResponse(200, { data: [school], meta: { limit: 25, offset: 0, total: 1 } });
      }
      if (url.endsWith("/platform/schools/school-1")) {
        return jsonResponse(200, { data: school });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<SuperadminSchoolsPage />, "PLATFORM_ADMINISTRATOR");

    expect(await screen.findByRole("button", { name: "Onboard school" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Manage North School" }));
    expect(await screen.findByLabelText("School name")).toBeTruthy();
    expect(screen.getByLabelText("New status")).toBeTruthy();
  });

  it("filters schools by supported status and paginates server results", async () => {
    let listRequest = 0;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/platform/schools?")) {
        listRequest += 1;
        if (url.includes("status=SUSPENDED")) {
          return jsonResponse(200, {
            data: [
              {
                id: "school-suspended",
                name: "Suspended School",
                contactEmail: null,
                contactPhone: null,
                status: "SUSPENDED",
                createdAt: "2026-10-20T00:00:00.000Z",
                updatedAt: "2026-10-20T00:00:00.000Z",
              },
            ],
            meta: { limit: 25, offset: 0, total: 26 },
          });
        }
        return jsonResponse(200, {
          data: [
            {
              id: `school-page-${listRequest}`,
              name: `School page ${listRequest}`,
              contactEmail: null,
              contactPhone: null,
              status: "ACTIVE",
              createdAt: "2026-10-20T00:00:00.000Z",
              updatedAt: "2026-10-20T00:00:00.000Z",
            },
          ],
          meta: { limit: 25, offset: url.includes("offset=25") ? 25 : 0, total: 50 },
        });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<SuperadminSchoolsPage />);
    expect(await screen.findByText("School page 1")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("School status"), { target: { value: "SUSPENDED" } });
    expect(await screen.findByText("Suspended School")).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/platform/schools?limit=25&offset=0&status=SUSPENDED"),
      ),
    ).toBe(true);

    fireEvent.change(screen.getByLabelText("School status"), { target: { value: "all" } });
    expect(await screen.findByText("School page 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("School page 4")).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/platform/schools?limit=25&offset=25"),
      ),
    ).toBe(true);
    expect(screen.getByText("Showing 26–50 of 50 schools")).toBeTruthy();
  });

  it("shows a retryable list error and the empty state after recovery", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Network unavailable")).mockResolvedValueOnce(
      jsonResponse(200, {
        data: [],
        meta: { limit: 25, offset: 0, total: 0 },
      }),
    );

    renderPage(<SuperadminSchoolsPage />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No schools")).toBeTruthy();
    expect(screen.getByText("0 schools")).toBeTruthy();
  });

  it("creates a suspended school through the platform API and reports success", async () => {
    const activePlan = {
      id: "plan-1",
      code: "BASIC",
      name: "Basic",
      description: "Primary school starter plan",
      entitlements: { learners: 100 },
      active: true,
      createdAt: "2026-10-20T00:00:00.000Z",
      updatedAt: "2026-10-20T00:00:00.000Z",
    };
    let createdSchool: {
      id: string;
      name: string;
      contactEmail: string | null;
      contactPhone: string | null;
      status: string;
      createdAt: string;
      updatedAt: string;
    } | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/platform/plans?limit=100&offset=0&active=true")) {
        return jsonResponse(200, {
          data: [activePlan],
          meta: { limit: 100, offset: 0, total: 1 },
        });
      }
      if (url.includes("/platform/schools?")) {
        return jsonResponse(200, {
          data: createdSchool ? [createdSchool] : [],
          meta: { limit: 25, offset: 0, total: createdSchool ? 1 : 0 },
        });
      }
      if (url.endsWith("/platform/schools") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as {
          name: string;
          contactEmail?: string;
          contactPhone?: string;
          planId: string;
        };
        createdSchool = {
          id: "school-2",
          name: body.name,
          contactEmail: body.contactEmail ?? null,
          contactPhone: body.contactPhone ?? null,
          status: "SUSPENDED",
          createdAt: "2026-10-25T00:00:00.000Z",
          updatedAt: "2026-10-25T00:00:00.000Z",
        };
        return jsonResponse(201, { data: createdSchool });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<SuperadminSchoolsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Onboard school" }));
    await screen.findByRole("option", { name: /Basic \(BASIC\)/ });
    fireEvent.change(screen.getByLabelText(/Official school name/), {
      target: { value: "New School" },
    });
    fireEvent.change(screen.getByLabelText("School email (optional)"), {
      target: { value: "not-an-email" },
    });
    fireEvent.change(screen.getByLabelText(/Active subscription plan/), {
      target: { value: activePlan.id },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create suspended school draft" }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      expect.stringContaining("valid school email"),
    );
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) => String(input).endsWith("/platform/schools") && init?.method === "POST",
      ),
    ).toBe(false);

    fireEvent.change(screen.getByLabelText("School email (optional)"), {
      target: { value: "  office@new-school.test " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create suspended school draft" }));

    expect(await screen.findByText("New School")).toBeTruthy();
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      expect.stringContaining("School registration draft created"),
    );
    const createCall = fetchMock.mock.calls.find(
      ([input, init]) => String(input).endsWith("/platform/schools") && init?.method === "POST",
    );
    expect(createCall).toBeTruthy();
    expect(JSON.parse(String(createCall?.[1]?.body))).toMatchObject({
      name: "New School",
      contactEmail: "office@new-school.test",
      planId: activePlan.id,
      registration: {
        ownership: null,
        schoolType: null,
        county: null,
        primaryContactPhone: null,
        regulatory: { status: null },
      },
    });
  });

  it("keeps failed school writes visible and allows correcting or retrying them", async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/platform/plans?limit=100&offset=0&active=true")) {
        return jsonResponse(200, {
          data: [
            {
              id: "plan-1",
              code: "BASIC",
              name: "Basic",
              description: null,
              entitlements: {},
              active: true,
              createdAt: "2026-10-20T00:00:00.000Z",
              updatedAt: "2026-10-20T00:00:00.000Z",
            },
          ],
          meta: { limit: 100, offset: 0, total: 1 },
        });
      }
      if (url.includes("/platform/schools?")) {
        return jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } });
      }
      if (url.endsWith("/platform/schools") && init?.method === "POST") {
        return jsonResponse(409, {
          error: { code: "CONFLICT", message: "A school with this name already exists." },
        });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<SuperadminSchoolsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Onboard school" }));
    await screen.findByRole("option", { name: /Basic \(BASIC\)/ });
    fireEvent.change(screen.getByLabelText(/Official school name/), { target: { value: "North School" } });
    fireEvent.change(screen.getByLabelText(/Active subscription plan/), {
      target: { value: "plan-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create suspended school draft" }));

    expect(await screen.findByText("A school with this name already exists.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create suspended school draft" })).toBeTruthy();
  });

  it("edits school metadata and offers only permitted lifecycle transitions", async () => {
    let schoolStatus = "ACTIVE";
    let schoolName = "North School";
    let schoolEmail: string | null = "office@example.test";
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/platform/schools?") && init?.method === "GET") {
        return jsonResponse(200, {
          data: [
            {
              id: "school-1",
              name: "North School",
              contactEmail: "office@example.test",
              contactPhone: null,
              status: schoolStatus,
              createdAt: "2026-10-20T00:00:00.000Z",
              updatedAt: "2026-10-20T00:00:00.000Z",
            },
          ],
          meta: { limit: 25, offset: 0, total: 1 },
        });
      }
      if (url.endsWith("/platform/schools/school-1") && init?.method === "GET") {
        return jsonResponse(200, {
          data: {
            id: "school-1",
            name: schoolName,
            contactEmail: schoolEmail,
            contactPhone: null,
            status: schoolStatus,
            createdAt: "2026-10-20T00:00:00.000Z",
            updatedAt: "2026-10-20T00:00:00.000Z",
          },
        });
      }
      if (url.endsWith("/platform/schools/school-1") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as {
          name: string;
          contactEmail: string | null;
          contactPhone: string | null;
        };
        schoolName = body.name;
        schoolEmail = body.contactEmail;
        return jsonResponse(200, {
          data: {
            id: "school-1",
            name: schoolName,
            contactEmail: schoolEmail,
            contactPhone: body.contactPhone,
            status: schoolStatus,
            createdAt: "2026-10-20T00:00:00.000Z",
            updatedAt: "2026-10-25T00:00:00.000Z",
          },
        });
      }
      if (url.endsWith("/platform/schools/school-1/status") && init?.method === "PATCH") {
        schoolStatus = (JSON.parse(String(init.body)) as { status: string }).status;
        return jsonResponse(200, {
          data: {
            id: "school-1",
            name: "North School Updated",
            contactEmail: null,
            contactPhone: null,
            status: schoolStatus,
            createdAt: "2026-10-20T00:00:00.000Z",
            updatedAt: "2026-10-25T00:00:00.000Z",
          },
        });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<SuperadminSchoolsPage />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Manage North School" }, { timeout: 15_000 }),
    );
    expect(await within(screen.getByRole("dialog")).findByText("school-1")).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/platform/schools/school-1") && init?.method === "GET",
      ),
    ).toBe(true);
    fireEvent.change(screen.getByLabelText("School name"), {
      target: { value: "North School Updated" },
    });
    fireEvent.change(screen.getByLabelText("Contact email"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save school details" }));
    expect(await screen.findByText("School contact details saved.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("New status"), {
      target: { value: "SUSPENDED" },
    });
    expect(screen.queryByRole("option", { name: "CLOSED" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Reason for status change"), {
      target: { value: "Temporary review" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review status change" }));
    expect(screen.getByText("Confirm changing this school from ACTIVE to SUSPENDED?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm SUSPENDED" }));
    expect(await screen.findByText("School status updated to SUSPENDED.")).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/platform/schools/school-1/status") &&
          init?.method === "PATCH" &&
          init.body === JSON.stringify({ status: "SUSPENDED", reason: "Temporary review" }),
      ),
    ).toBe(true);
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/reopen"))).toBe(false);
  });

  it("loads plans and a selected school's assignment history from backend endpoints", async () => {
    let assignmentEnded = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/platform/plans?limit=100&offset=0&active=true")) {
        return jsonResponse(200, {
          data: [
            {
              id: "plan-1",
              code: "BASIC",
              name: "Basic",
              description: null,
              entitlements: { seats: 50 },
              active: true,
              createdAt: "2026-10-20T00:00:00.000Z",
              updatedAt: "2026-10-20T00:00:00.000Z",
            },
          ],
          meta: { limit: 100, offset: 0, total: 1 },
        });
      }
      if (url.endsWith("/platform/plans?limit=25&offset=0")) {
        return jsonResponse(200, {
          data: [
            {
              id: "plan-1",
              code: "BASIC",
              name: "Basic",
              description: null,
              entitlements: { seats: 50 },
              active: true,
              createdAt: "2026-10-20T00:00:00.000Z",
              updatedAt: "2026-10-20T00:00:00.000Z",
            },
          ],
          meta: { limit: 25, offset: 0, total: 1 },
        });
      }
      if (url.endsWith("/platform/schools?limit=25&offset=0")) {
        return jsonResponse(200, {
          data: [
            {
              id: "school-1",
              name: "North School",
              contactEmail: null,
              contactPhone: null,
              status: "ACTIVE",
              createdAt: "2026-10-20T00:00:00.000Z",
              updatedAt: "2026-10-20T00:00:00.000Z",
            },
          ],
          meta: { limit: 25, offset: 0, total: 1 },
        });
      }
      if (url.endsWith("/platform/schools/school-1/subscriptions?limit=25&offset=0")) {
        return jsonResponse(200, {
          data: assignmentEnded
            ? [
                {
                  id: "subscription-1",
                  schoolId: "school-1",
                  schoolName: "North School",
                  planId: "plan-1",
                  planCode: "BASIC",
                  planName: "Basic",
                  entitlements: { seats: 50 },
                  assignedByUserId: "operator-1",
                  assignedAt: "2026-10-21T00:00:00.000Z",
                  endedAt: "2026-10-25T00:00:00.000Z",
                },
              ]
            : [
                {
                  id: "subscription-1",
                  schoolId: "school-1",
                  schoolName: "North School",
                  planId: "plan-1",
                  planCode: "BASIC",
                  planName: "Basic",
                  entitlements: { seats: 50 },
                  assignedByUserId: "operator-1",
                  assignedAt: "2026-10-21T00:00:00.000Z",
                  endedAt: null,
                },
              ],
          meta: { limit: 25, offset: 0, total: 1 },
        });
      }
      if (url.endsWith("/platform/schools/school-1/subscription") && init?.method === "PUT") {
        return jsonResponse(200, { data: {} });
      }
      if (url.endsWith("/platform/schools/school-1/subscription/end") && init?.method === "POST") {
        assignmentEnded = true;
        return noContentResponse();
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<PlatformPlansPage />);

    expect(await screen.findByText("Basic")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "School" }), {
      target: { value: "school-1" },
    });
    expect(await screen.findByText("Current assignment")).toBeTruthy();
    expect(screen.getByRole("link", { name: "View school details" }).getAttribute("href")).toBe(
      "/superadmin/schools/school-1",
    );
    expect(screen.getByText("ACTIVE")).toBeTruthy();
    expect(
      screen
        .getByRole("table", { name: "School plan assignment history" })
        .querySelector('time[datetime="2026-10-21T00:00:00.000Z"]'),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("table", { name: "School plan assignment history" })).getByText(
        "seats: 50",
      ),
    ).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).endsWith("/platform/schools/school-1/subscriptions?limit=25&offset=0"),
      ),
    ).toBe(true);

    fireEvent.change(screen.getByRole("combobox", { name: "Active plan" }), {
      target: { value: "plan-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Assign plan" }));
    expect(await screen.findByRole("dialog", { name: "Confirm plan assignment" })).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/platform/schools/school-1/subscription") &&
          init?.method === "PUT",
      ),
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Confirm assignment" }));
    expect(
      await screen.findByText(
        "Metadata plan assignment saved. No billing or access change is implied.",
      ),
    ).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/platform/schools/school-1/subscription") &&
          init?.method === "PUT" &&
          init.body === JSON.stringify({ planId: "plan-1" }),
      ),
    ).toBe(true);

    fireEvent.click(await screen.findByRole("button", { name: "End assignment" }));
    expect(await screen.findByRole("dialog", { name: "End metadata assignment?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm end assignment" }));
    expect(
      await screen.findByText(
        "Metadata assignment ended. School access and billing were not changed.",
      ),
    ).toBeTruthy();
    expect(
      await within(
        screen.getByRole("table", { name: "School plan assignment history" }),
      ).findAllByText("Ended", { exact: true }),
    ).toHaveLength(2);
    expect(
      screen
        .getByRole("table", { name: "School plan assignment history" })
        .querySelector('time[datetime="2026-10-25T00:00:00.000Z"]'),
    ).toBeTruthy();
  });

  it("lets Owners read plans and subscription history without Administrator controls", async () => {
    mockPlanSubscriptionReads();

    renderPage(<PlatformPlansPage />, "PLATFORM_OWNER");

    expect(await screen.findByText("Basic")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Details" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit plan" })).toBeNull();

    fireEvent.change(screen.getByRole("combobox", { name: "School" }), {
      target: { value: "school-1" },
    });
    expect(await screen.findByText("Current assignment")).toBeTruthy();
    const history = screen.getByRole("table", { name: "School plan assignment history" });
    expect(within(history).getByText("Basic")).toBeTruthy();
    expect(within(history).getByText("seats: 50")).toBeTruthy();
    expect(within(history).queryByRole("columnheader", { name: "Actions" })).toBeNull();
    expect(screen.queryByText("Assign a plan")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Active plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Assign plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "End assignment" })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).endsWith("/platform/plans?limit=100&offset=0&active=true"),
      ),
    ).toBe(false);
  });

  it("shows Administrator plan and subscription management controls", async () => {
    mockPlanSubscriptionReads();

    renderPage(<PlatformPlansPage />, "PLATFORM_ADMINISTRATOR");

    expect(await screen.findByRole("button", { name: "Add plan" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Edit plan" }));
    expect(await screen.findByRole("checkbox", { name: /Active/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.change(screen.getByRole("combobox", { name: "School" }), {
      target: { value: "school-1" },
    });
    expect(await screen.findByText("Current assignment")).toBeTruthy();
    expect(screen.getByText("Assign a plan")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Active plan" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Assign plan" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "End assignment" })).toBeTruthy();
  });

  it("paginates active plans so assignments can reach records beyond the first API page", async () => {
    const activePlans = Array.from({ length: 100 }, (_, index) => ({
      id: `active-plan-${index}`,
      code: `PLAN-${index}`,
      name: `Plan ${index}`,
      description: null,
      entitlements: {},
      active: true,
      createdAt: "2026-10-20T00:00:00.000Z",
      updatedAt: "2026-10-20T00:00:00.000Z",
    }));
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/platform/plans?limit=100&offset=0&active=true")) {
        return jsonResponse(200, {
          data: activePlans,
          meta: { limit: 100, offset: 0, total: 101 },
        });
      }
      if (url.endsWith("/platform/plans?limit=100&offset=100&active=true")) {
        return jsonResponse(200, {
          data: [
            {
              id: "active-plan-100",
              code: "PLAN-100",
              name: "Plan 100",
              description: null,
              entitlements: {},
              active: true,
              createdAt: "2026-10-20T00:00:00.000Z",
              updatedAt: "2026-10-21T00:00:00.000Z",
            },
          ],
          meta: { limit: 100, offset: 100, total: 101 },
        });
      }
      if (url.endsWith("/platform/plans?limit=25&offset=0")) {
        return jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } });
      }
      if (url.endsWith("/platform/schools?limit=25&offset=0")) {
        return jsonResponse(200, {
          data: [
            {
              id: "school-1",
              name: "North School",
              contactEmail: null,
              contactPhone: null,
              status: "ACTIVE",
              createdAt: "2026-10-20T00:00:00.000Z",
              updatedAt: "2026-10-20T00:00:00.000Z",
            },
          ],
          meta: { limit: 25, offset: 0, total: 1 },
        });
      }
      if (url.endsWith("/platform/schools/school-1/subscriptions?limit=25&offset=0")) {
        return jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } });
      }
      if (url.endsWith("/platform/schools/school-1/subscription") && init?.method === "PUT") {
        return jsonResponse(200, { data: {} });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<PlatformPlansPage />);
    const schoolSelect = await screen.findByRole("combobox", { name: "School" });
    await screen.findByRole("option", { name: "North School" });
    fireEvent.change(schoolSelect, {
      target: { value: "school-1" },
    });
    expect(await screen.findByText("Showing 1–100 of 101 active plans")).toBeTruthy();
    expect(screen.getByRole("option", { name: "Plan 0 (PLAN-0)" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Plan 100 (PLAN-100)" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More plans" }));

    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/platform/plans?limit=100&offset=100&active=true",
        expect.any(Object),
      ),
    );
    expect(await screen.findByText("Showing 101–101 of 101 active plans")).toBeTruthy();
    expect(screen.getByRole("option", { name: "Plan 100 (PLAN-100)" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Plan 0 (PLAN-0)" })).toBeNull();
    expect(screen.getByRole("button", { name: "More plans" })).toHaveProperty("disabled", true);
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).endsWith("/platform/plans?limit=100&offset=100&active=true"),
      ),
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Previous plans" }));
    expect(await screen.findByRole("option", { name: "Plan 0 (PLAN-0)" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Plan 100 (PLAN-100)" })).toBeNull();
    const morePlansButton = screen.getByRole("button", { name: "More plans" });
    await waitFor(() => expect(morePlansButton).toHaveProperty("disabled", false));
    fireEvent.click(morePlansButton);
    expect(await screen.findByRole("option", { name: "Plan 100 (PLAN-100)" })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Active plan" }), {
      target: { value: "active-plan-100" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Assign plan" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm assignment" }));

    await vi.waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            String(input).endsWith("/platform/schools/school-1/subscription") &&
            init?.method === "PUT" &&
            init.body === JSON.stringify({ planId: "active-plan-100" }),
        ),
      ).toBe(true),
    );
  });

  it("searches and filters plans, shows contract-backed details, and compares raw entitlement metadata", async () => {
    const planRecords = [
      {
        id: "plan-basic",
        code: "BASIC",
        name: "Basic",
        description: "Core metadata plan",
        entitlements: { seats: 50, library: true },
        active: true,
        createdAt: "2026-10-20T00:00:00.000Z",
        updatedAt: "2026-10-21T00:00:00.000Z",
      },
      {
        id: "plan-plus",
        code: "PLUS",
        name: "Plus",
        description: null,
        entitlements: { seats: 100, support: "priority" },
        active: true,
        createdAt: "2026-10-20T00:00:00.000Z",
        updatedAt: "2026-10-21T00:00:00.000Z",
      },
      {
        id: "plan-archived",
        code: "ARCHIVED",
        name: "Archived",
        description: null,
        entitlements: {},
        active: false,
        createdAt: "2026-10-20T00:00:00.000Z",
        updatedAt: "2026-10-21T00:00:00.000Z",
      },
    ];
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/platform/plans?limit=100&offset=0&active=true")) {
        const data = planRecords.filter((plan) => plan.active);
        return jsonResponse(200, {
          data,
          meta: { limit: 100, offset: 0, total: data.length },
        });
      }
      if (url.includes("/platform/plans?")) {
        const data = url.includes("active=false")
          ? [planRecords[2]]
          : url.includes("search=Plus")
            ? [planRecords[1]]
            : planRecords;
        return jsonResponse(200, {
          data,
          meta: { limit: 25, offset: 0, total: data.length },
        });
      }
      if (url.includes("/platform/schools?")) {
        return jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<PlatformPlansPage />);

    expect(await screen.findByText("Basic")).toBeTruthy();
    expect(screen.getByText("Plus")).toBeTruthy();
    expect(screen.getByText("Archived")).toBeTruthy();
    expect(
      screen.getByRole("searchbox", { name: "Search plans" }).getAttribute("placeholder"),
    ).toBe("Search plan name or code");
    fireEvent.click(screen.getAllByRole("button", { name: "Details" })[0]);
    expect(await screen.findByRole("dialog", { name: "Basic" })).toBeTruthy();
    expect(
      screen.getByText(
        "Price, currency, billing interval, payment status, and access enforcement are not represented by the available plan contract.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("50")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));

    fireEvent.click(screen.getByRole("checkbox", { name: "Compare Basic" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Compare Plus" }));
    const comparison = screen.getByRole("table", {
      name: "Raw entitlement metadata comparison, not enforced product features",
    });
    expect(within(comparison).getByText("seats")).toBeTruthy();
    expect(within(comparison).getByText("library")).toBeTruthy();
    expect(within(comparison).getByText("support")).toBeTruthy();
    expect(within(comparison).getAllByText("Not declared").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search plans" }), {
      target: { value: "Plus" },
    });
    expect(await screen.findByText("Plus")).toBeTruthy();
    expect(screen.queryByText("Basic")).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/platform/plans?limit=25&offset=0&search=Plus"),
      ),
    ).toBe(true);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search plans" }), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("Plan status"), { target: { value: "inactive" } });
    expect(await screen.findByText("Archived")).toBeTruthy();
    expect(screen.queryByText("Basic")).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/platform/plans?limit=25&offset=0&active=false"),
      ),
    ).toBe(true);
  });

  it("validates plan metadata and creates a plan using the supported endpoint", async () => {
    let created = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/platform/plans?limit=100&offset=0&active=true")) {
        const data = created
          ? [
              {
                id: "plan-new",
                code: "STANDARD",
                name: "Standard",
                description: null,
                entitlements: { seats: 50 },
                active: true,
                createdAt: "2026-10-25T00:00:00.000Z",
                updatedAt: "2026-10-25T00:00:00.000Z",
              },
            ]
          : [];
        return jsonResponse(200, {
          data,
          meta: { limit: 100, offset: 0, total: data.length },
        });
      }
      if (url.includes("/platform/plans?")) {
        return jsonResponse(200, {
          data: created
            ? [
                {
                  id: "plan-new",
                  code: "STANDARD",
                  name: "Standard",
                  description: null,
                  entitlements: { seats: 50 },
                  active: true,
                  createdAt: "2026-10-25T00:00:00.000Z",
                  updatedAt: "2026-10-25T00:00:00.000Z",
                },
              ]
            : [],
          meta: { limit: 25, offset: 0, total: created ? 1 : 0 },
        });
      }
      if (url.includes("/platform/schools?")) {
        return jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } });
      }
      if (url.endsWith("/platform/plans") && init?.method === "POST") {
        created = true;
        return jsonResponse(201, {
          data: {
            id: "plan-new",
            code: "STANDARD",
            name: "Standard",
            description: null,
            entitlements: { seats: 50 },
            active: true,
            createdAt: "2026-10-25T00:00:00.000Z",
            updatedAt: "2026-10-25T00:00:00.000Z",
          },
        });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<PlatformPlansPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Add plan" }));
    fireEvent.change(screen.getByLabelText("Plan code"), { target: { value: "standard" } });
    fireEvent.change(screen.getByLabelText("Plan name"), { target: { value: "Standard" } });
    fireEvent.change(screen.getByLabelText("Entitlement metadata JSON"), {
      target: { value: '{"seats": []}' },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review plan changes" }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      expect.stringContaining("Entitlement values must be strings"),
    );
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) => String(input).endsWith("/platform/plans") && init?.method === "POST",
      ),
    ).toBe(false);

    fireEvent.change(screen.getByLabelText("Entitlement metadata JSON"), {
      target: { value: '{"seats": 50}' },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review plan changes" }));
    expect(await screen.findByRole("dialog", { name: "Confirm plan creation" })).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) => String(input).endsWith("/platform/plans") && init?.method === "POST",
      ),
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Confirm creation" }));
    expect(await screen.findByText("Plan created.")).toBeTruthy();
    expect(await screen.findByText("STANDARD")).toBeTruthy();
    const createCall = fetchMock.mock.calls.find(
      ([input, init]) => String(input).endsWith("/platform/plans") && init?.method === "POST",
    );
    expect(JSON.parse(String(createCall?.[1]?.body))).toEqual({
      code: "STANDARD",
      name: "Standard",
      entitlements: { seats: 50 },
      termLengthDays: null,
    });
  });

  it("sends audit search and filters to the server and shows privacy-conscious details", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        data: [
          {
            id: "event-1",
            actorUserId: "operator-1",
            eventType: "PLATFORM_PLAN_UPDATED",
            outcome: "SUCCESS",
            requestId: "request-1",
            occurredAt: "2026-10-24T10:00:00.000Z",
            metadata: { changedFields: ["name"], sensitiveValue: "must-not-render" },
          },
          {
            id: "event-2",
            actorUserId: "operator-2",
            eventType: "PLATFORM_SCHOOL_STATUS_CHANGED",
            outcome: "FAILURE",
            requestId: "request-2",
            occurredAt: "2026-10-25T10:00:00.000Z",
            metadata: {
              schoolId: "school-2",
              from: "ACTIVE",
              to: "SUSPENDED",
              changedFields: ["status"],
              sensitiveValue: "must-not-render",
            },
          },
        ],
        meta: { limit: 25, offset: 0, total: 2 },
      }),
    );

    renderPage(<PlatformAuditPage />);

    expect(await screen.findByRole("rowheader", { name: /PLATFORM_PLAN_UPDATED/ })).toBeTruthy();
    expect(screen.getByText(/changedFields, sensitiveValue/)).toBeTruthy();
    expect(screen.queryByText("must-not-render")).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/platform/audit-events?limit=25&offset=0",
      expect.any(Object),
    );

    const requested = () => fetchMock.mock.calls.map(([input]) => String(input));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search audit events" }), {
      target: { value: "request-2" },
    });
    fireEvent.change(screen.getByLabelText("Event type"), {
      target: { value: "PLATFORM_SCHOOL_STATUS_CHANGED" },
    });
    fireEvent.change(screen.getByLabelText("Outcome"), { target: { value: "FAILURE" } });
    fireEvent.change(screen.getByLabelText("Audit events from date"), {
      target: { value: "2026-10-01" },
    });
    fireEvent.change(screen.getByLabelText("Audit events to date"), {
      target: { value: "2026-10-31" },
    });
    expect(await screen.findByText("2 matching events")).toBeTruthy();
    expect(requested()).toContain(
      "/api/v1/platform/audit-events?limit=25&offset=0&search=request-2&eventType=PLATFORM_SCHOOL_STATUS_CHANGED&outcome=FAILURE&from=2026-10-01&to=2026-10-31",
    );

    const callsBefore = fetchMock.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Audit events from date"), {
      target: { value: "2026-11-01" },
    });
    expect(screen.getByRole("alert").textContent).toContain("on or after the start date");
    expect(fetchMock.mock.calls.length).toBe(callsBefore);
    fireEvent.click(screen.getAllByRole("button", { name: "Clear filters" })[0]);
    expect(await screen.findByText("2 events")).toBeTruthy();

    expect(screen.getByRole("link", { name: "School · school-2" }).getAttribute("href")).toBe(
      "/superadmin/schools/school-2",
    );
    fireEvent.click(screen.getAllByRole("button", { name: "View details" })[1]);
    const details = await screen.findByRole("dialog", { name: "Audit event details" });
    expect(within(details).getByText("operator-2")).toBeTruthy();
    expect(within(details).getByText("request-2")).toBeTruthy();
    expect(
      within(details).getByText("changedFields, from, schoolId, sensitiveValue, to"),
    ).toBeTruthy();
    expect(within(details).getByText("ACTIVE")).toBeTruthy();
    expect(within(details).getByText("SUSPENDED")).toBeTruthy();
    expect(within(details).getByText("status")).toBeTruthy();
    expect(screen.queryByText("must-not-render")).toBeNull();
  });

  it("shows a retryable audit error and the API's empty state after recovery", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Network unavailable")).mockResolvedValueOnce(
      jsonResponse(200, {
        data: [],
        meta: { limit: 25, offset: 0, total: 0 },
      }),
    );

    renderPage(<PlatformAuditPage />);

    expect(screen.getByText("Loading platform audit events...")).toBeTruthy();
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No audit events")).toBeTruthy();
    expect(screen.getAllByText("0 events").length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("paginates audit events using the documented limit and offset parameters", async () => {
    const firstPage = Array.from({ length: 25 }, (_, index) => ({
      id: `event-${index + 1}`,
      actorUserId: null,
      eventType: `PLATFORM_EVENT_${index + 1}`,
      outcome: "SUCCESS",
      requestId: null,
      occurredAt: "2026-10-24T10:00:00.000Z",
      metadata: {},
    }));
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/platform/audit-events?limit=25&offset=0")) {
        return jsonResponse(200, {
          data: firstPage,
          meta: { limit: 25, offset: 0, total: 26 },
        });
      }
      if (url.endsWith("/platform/audit-events?limit=25&offset=25")) {
        return jsonResponse(200, {
          data: [
            {
              id: "event-26",
              actorUserId: null,
              eventType: "PLATFORM_EVENT_26",
              outcome: "SUCCESS",
              requestId: null,
              occurredAt: "2026-10-25T10:00:00.000Z",
              metadata: {},
            },
          ],
          meta: { limit: 25, offset: 25, total: 26 },
        });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderPage(<PlatformAuditPage />);

    expect(await screen.findByRole("rowheader", { name: "PLATFORM_EVENT_1" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("rowheader", { name: "PLATFORM_EVENT_26" })).toBeTruthy();
    expect(screen.getByText("Events 26–26 of 26 · 1 on this page")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/platform/audit-events?limit=25&offset=25",
      expect.any(Object),
    );
  });

  it("shows the MFA and session state reported by the platform API", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { data: { enrolled: true, sessionVerified: true } }),
    );

    renderPage(<PlatformSecurityPage />);

    expect(await screen.findByText("Enrolled")).toBeTruthy();
    expect(screen.getByText("Verified")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Current factor and session" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Security sections" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Access boundary" }).getAttribute("href")).toBe(
      "#access-boundary",
    );
    expect(document.getElementById("security-status")?.className).toContain("scroll-mt-20");
    expect(document.getElementById("access-boundary")?.className).toContain("scroll-mt-20");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/mfa/status", expect.any(Object));
  });

  it("allows Analysts to open their own MFA status page", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { data: { enrolled: true, sessionVerified: false } }),
    );
    const securityItem = superadminNavigationItems.find(
      (item) => item.href === "/superadmin/security",
    );
    if (!securityItem) throw new Error("Expected the platform security navigation item.");

    renderPage(
      <Routes>
        <Route
          path="*"
          element={
            <PlatformRoleRoute allowedRoles={securityItem.allowedRoles}>
              <PlatformSecurityPage />
            </PlatformRoleRoute>
          }
        />
      </Routes>,
      "PLATFORM_ANALYST",
    );

    expect(
      await screen.findByRole("heading", { name: "Multi-factor authentication" }),
    ).toBeTruthy();
    expect(await screen.findByText("Enrolled")).toBeTruthy();
    expect(screen.getByText("Verification required")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/mfa/status", expect.any(Object));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports missing MFA enrollment and recovers from a status error", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(503, { error: { code: "UNAVAILABLE", message: "Temporarily unavailable" } }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { data: { enrolled: false, sessionVerified: false } }),
      );

    renderPage(<PlatformSecurityPage />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Not enrolled")).toBeTruthy();
    expect(screen.getByText("Verification required")).toBeTruthy();
  });

  it("explains unavailable platform configuration without issuing requests or offering fake controls", () => {
    renderPage(<PlatformSettingsPage />);

    expect(screen.getByRole("heading", { name: "Platform settings" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Platform settings sections" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Platform configuration" })).toBeTruthy();
    expect(document.getElementById("configuration")?.className).toContain("scroll-mt-20");
    expect(
      screen.getByText(/No approved platform settings fields or read\/update endpoints/),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "View platform security status" }).getAttribute("href"),
    ).toBe("/superadmin/security");
    expect(screen.getByText(/No secrets, tokens, credentials/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Platform Users renders only the server-filtered assignment directory", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        data: [
          {
            userId: "analyst-1",
            role: "PLATFORM_ANALYST",
            assignmentStatus: "ACTIVE",
            accountStatus: "SUSPENDED",
            grantedAt: "2026-10-24T10:00:00.000Z",
            revokedAt: null,
          },
        ],
        meta: { limit: 25, offset: 0, total: 1 },
      }),
    );
    renderPage(<PlatformUsersPage />);

    expect(await screen.findByRole("heading", { name: "Platform Users" })).toBeTruthy();
    expect(
      superadminNavigationItems.find((item) => item.href === "/superadmin/platform-users")?.label,
    ).toBe("Platform Users");
    expect(
      await screen.findByRole("table", {
        name: "Server-filtered platform assignment directory",
      }),
    ).toBeTruthy();
    expect(screen.getByText("analyst-1")).toBeTruthy();
    expect(screen.getByText("PLATFORM_ANALYST")).toBeTruthy();
    expect(screen.getByText("Platform Analyst")).toBeTruthy();
    expect(screen.getByText("Suspended")).toBeTruthy();
    expect(screen.getByText(/only Analyst assignments are returned/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add demo user" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/platform/admins?limit=25&offset=0",
      expect.any(Object),
    );
    expect(screen.queryByText("@example.test")).toBeNull();
  });

  it.each([
    ["PLATFORM_OWNER", true, true],
    ["PLATFORM_ADMINISTRATOR", false, false],
    ["PLATFORM_SECURITY_ADMINISTRATOR", false, true],
  ] as const)(
    "Platform Users renders only the optional columns returned for %s",
    async (role, includeEmail, includeMfa) => {
      fetchMock.mockResolvedValueOnce(
        jsonResponse(200, {
          data: [
            {
              userId: "assigned-operator",
              role: "PLATFORM_ANALYST",
              assignmentStatus: "ACTIVE",
              accountStatus: "ACTIVE",
              grantedAt: "2026-10-24T10:00:00.000Z",
              revokedAt: null,
              ...(includeEmail ? { email: "assigned@example.test" } : {}),
              ...(includeMfa ? { mfaEnrolled: true } : {}),
            },
          ],
          meta: { limit: 25, offset: 0, total: 1 },
        }),
      );

      renderPage(<PlatformUsersPage />, role);

      const table = await screen.findByRole("table", {
        name: "Server-filtered platform assignment directory",
      });
      expect(within(table).queryByRole("columnheader", { name: "Email" }) !== null).toBe(
        includeEmail,
      );
      expect(within(table).queryByRole("columnheader", { name: "MFA enrolled" }) !== null).toBe(
        includeMfa,
      );
      expect(screen.queryByText("assigned@example.test") !== null).toBe(includeEmail);
    },
  );

  it.each(["PLATFORM_ANALYST", "PLATFORM_SUPPORT"] as const)(
    "blocks direct Platform Users route access for %s",
    async (role) => {
      renderPage(
        <Routes>
          <Route
            path="*"
            element={
              <PlatformRoleRoute
                allowedRoles={[
                  "PLATFORM_OWNER",
                  "PLATFORM_ADMINISTRATOR",
                  "PLATFORM_SECURITY_ADMINISTRATOR",
                ]}
              >
                <PlatformUsersPage />
              </PlatformRoleRoute>
            }
          />
        </Routes>,
        role,
      );

      expect((await screen.findByRole("alert")).textContent).toContain(
        "This platform area is not available for your assigned role.",
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("Platform Users shows a loading skeleton while the directory request is pending", async () => {
    let resolveRequest!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );

    renderPage(<PlatformUsersPage />);

    expect(screen.getByLabelText("Loading dashboard data")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/platform/admins?limit=25&offset=0",
      expect.any(Object),
    );

    await act(async () => {
      resolveRequest(platformUsersResponse(0, 1, ["directory-user-1"]));
    });
    expect(await screen.findByText("directory-user-1")).toBeTruthy();
  });

  it("Platform Users shows an error and retries the failed request", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Network unavailable"))
      .mockResolvedValueOnce(platformUsersResponse(0, 1, ["directory-user-recovered"]));

    renderPage(<PlatformUsersPage />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(
      screen.getByText("This information could not be loaded. Please try again."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("directory-user-recovered")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("Platform Users shows the empty directory and disabled pagination when there are no records", async () => {
    fetchMock.mockResolvedValueOnce(platformUsersResponse(0, 0, []));

    renderPage(<PlatformUsersPage />);

    expect(await screen.findByText("No platform users")).toBeTruthy();
    expect(screen.getByText("No platform assignment rows are visible for this role.")).toBeTruthy();
    expect(screen.getByText("Showing 0–0 of 0 visible assignments")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Platform Users disables both pagination controls when all records fit on one page", async () => {
    fetchMock.mockResolvedValueOnce(platformUsersResponse(0, 1, ["directory-user-only-page"]));

    renderPage(<PlatformUsersPage />);

    expect(await screen.findByText("directory-user-only-page")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Platform Users navigates multiple pages with the correct offsets and boundary controls", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://localhost");
      const offset = Number(url.searchParams.get("offset"));
      if (offset === 0) {
        return platformUsersResponse(
          offset,
          51,
          Array.from({ length: 25 }, (_, index) => `directory-user-${index}`),
        );
      }
      if (offset === 25) {
        return platformUsersResponse(
          offset,
          51,
          Array.from({ length: 25 }, (_, index) => `directory-user-${index + 25}`),
        );
      }
      return platformUsersResponse(offset, 51, ["directory-user-50"]);
    });

    renderPage(<PlatformUsersPage />);

    expect(await screen.findByText("directory-user-0")).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("directory-user-25")).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("directory-user-50")).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));

    expect(await screen.findByText("directory-user-25")).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("directory-user-0")).toBeTruthy();

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.map(([input]) =>
          new URL(String(input), "http://localhost").searchParams.get("offset"),
        ),
      ).toEqual(["0", "25", "50", "25", "0"]);
    });
  });

  it("Platform Users disables pagination controls while a page request is pending", async () => {
    let resolveNextPage!: (response: Response) => void;
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://localhost");
      const offset = Number(url.searchParams.get("offset"));
      if (offset === 0) return Promise.resolve(platformUsersResponse(0, 51, ["directory-user-0"]));
      return new Promise((resolve) => {
        resolveNextPage = resolve;
      });
    });

    renderPage(<PlatformUsersPage />);

    expect(await screen.findByText("directory-user-0")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(resolveNextPage).toBeTypeOf("function"));

    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByLabelText("Loading dashboard data")).toBeTruthy();

    await act(async () => {
      resolveNextPage(platformUsersResponse(25, 51, ["directory-user-25"]));
    });
    expect(await screen.findByText("directory-user-25")).toBeTruthy();
  });

  it("Platform Users returns to the last valid page when the directory total shrinks", async () => {
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://localhost");
      const offset = Number(url.searchParams.get("offset"));
      if (offset === 0 && fetchMock.mock.calls.length === 1) {
        return Promise.resolve(
          platformUsersResponse(
            0,
            51,
            Array.from({ length: 25 }, (_, index) => `directory-user-${index}`),
          ),
        );
      }
      if (offset === 25) return Promise.resolve(platformUsersResponse(25, 10, []));
      return Promise.resolve(platformUsersResponse(0, 10, ["directory-user-current"]));
    });

    renderPage(<PlatformUsersPage />);

    expect(await screen.findByText("directory-user-0")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("directory-user-current")).toBeTruthy();
    expect(screen.getByText("Showing 1–1 of 10 visible assignments")).toBeTruthy();
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.map(([input]) =>
          new URL(String(input), "http://localhost").searchParams.get("offset"),
        ),
      ).toEqual(["0", "25", "0"]);
    });
  });

  it("keeps unavailable platform navigation destinations unimplemented", () => {
    const item = (href: string) => superadminNavigationItems.find((entry) => entry.href === href);
    expect(item("/superadmin/school-administrators")?.description).toContain("Not implemented");
    expect(item("/superadmin/analytics")?.description).toContain("Not implemented");
    expect(item("/superadmin/settings")?.description).toContain("unavailable");
    expect(item("/superadmin/platform-users")?.description).toContain(
      "does not yet grant the platform directory permission",
    );
    expect(item("/superadmin/platform-users")?.allowedRoles).toEqual([]);
  });

  it("offers retry after a school API error and renders the returned empty state", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Network unavailable")).mockResolvedValueOnce(
      jsonResponse(200, {
        data: [],
        meta: { limit: 25, offset: 0, total: 0 },
      }),
    );

    renderPage(<SuperadminSchoolsPage />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No schools")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
