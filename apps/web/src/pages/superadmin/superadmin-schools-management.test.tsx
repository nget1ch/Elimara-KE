import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformAccessProvider } from "@/components/superadmin/superadmin-access-gate";
import type {
  PlatformRole,
  PlatformSchool,
  PlatformSchoolStatus,
  PlatformSubscription,
} from "@/lib/api/platform-types";
import {
  availableStatusActions,
  describeLatestSubscription,
  subscriptionTimeRemaining,
} from "@/lib/school-subscription-term";
import { jsonResponse } from "@/test-utils/mock-response";
import { SuperadminSchoolsPage } from "./superadmin-schools-page";

const fetchMock = vi.fn<typeof fetch>();

function school(id: string, name: string, status: PlatformSchoolStatus): PlatformSchool {
  return {
    id,
    name,
    contactEmail: null,
    contactPhone: null,
    status,
    createdAt: "2026-10-20T00:00:00.000Z",
    updatedAt: "2026-10-20T00:00:00.000Z",
  };
}

function subscription(schoolId: string, endedAt: string | null): PlatformSubscription {
  return {
    id: `subscription-${schoolId}`,
    schoolId,
    schoolName: schoolId,
    planId: "plan-1",
    planCode: "BASIC",
    planName: "Basic",
    entitlements: {},
    assignedByUserId: "operator-1",
    assignedAt: "2026-10-21T00:00:00.000Z",
    endedAt,
    termEndsAt: null,
    graceEndsAt: null,
    state: endedAt ? "ENDED" : "OPEN_ENDED",
  };
}

let schools: PlatformSchool[];
let subscriptions: Record<string, PlatformSubscription[]>;
let statusResponse: (body: { status: PlatformSchoolStatus }) => Response;

function serve(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input), "http://local");
  const method = init?.method ?? "GET";
  if (url.pathname === "/api/v1/platform/schools" && method === "GET") {
    return jsonResponse(200, {
      data: schools,
      meta: { limit: 25, offset: 0, total: schools.length },
    });
  }
  const subscriptionMatch = url.pathname.match(
    /^\/api\/v1\/platform\/schools\/([^/]+)\/subscriptions$/,
  );
  if (subscriptionMatch && method === "GET") {
    const records = subscriptions[subscriptionMatch[1] ?? ""] ?? [];
    return jsonResponse(200, {
      data: records.slice(0, Number(url.searchParams.get("limit"))),
      meta: { limit: 1, offset: 0, total: records.length },
    });
  }
  if (url.pathname.endsWith("/status") && method === "PATCH") {
    return statusResponse(JSON.parse(String(init?.body)));
  }
  if (url.pathname === "/api/v1/platform/plans") {
    return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
  }
  throw new Error(`Unexpected endpoint: ${method} ${url.pathname}`);
}

function renderPage(role: PlatformRole = "PLATFORM_ADMINISTRATOR") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformAccessProvider access={{ access: "platform", role }}>
          <SuperadminSchoolsPage />
        </PlatformAccessProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function statusCalls() {
  return fetchMock.mock.calls.filter(
    ([input, init]) => String(input).endsWith("/status") && init?.method === "PATCH",
  );
}

beforeEach(() => {
  schools = [
    {
      ...school("school-1", "North School", "ACTIVE"),
      operations: {
        activeStaff: 1250,
        activeStudents: 340,
        administrators: [{ name: "Amina Otieno" }, { name: null }],
      },
    },
    {
      ...school("school-2", "South School", "SUSPENDED"),
      operations: { activeStaff: 0, activeStudents: 0, administrators: [] },
    },
    school("school-3", "East School", "CLOSED"),
  ];
  subscriptions = {
    "school-1": [subscription("school-1", null)],
    "school-2": [subscription("school-2", "2026-11-01T08:00:00.000Z")],
  };
  statusResponse = (body) => {
    const target = schools.find((item) => item.id === "school-1");
    if (target) target.status = body.status;
    return jsonResponse(200, { data: { ...target, status: body.status } });
  };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => serve(input, init));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("school subscription wording", () => {
  it("counts whole UTC days so every time zone sees the same wording", () => {
    const now = new Date("2026-11-12T23:30:00.000Z");
    expect(subscriptionTimeRemaining("2026-12-27T00:10:00.000Z", now)).toBe("45 days remaining");
    expect(subscriptionTimeRemaining("2026-11-13T00:00:00.000Z", now)).toBe("1 day remaining");
    expect(subscriptionTimeRemaining("2026-11-12T00:00:01.000Z", now)).toBe("Expires today");
    expect(subscriptionTimeRemaining("2026-11-09T23:59:59.000Z", now)).toBe("Expired 3 days ago");
    expect(subscriptionTimeRemaining("2026-11-12T04:00:00+05:00", now)).toBe("Expired 1 day ago");
    expect(subscriptionTimeRemaining("not a date", now)).toBeNull();
  });

  it("describes the latest record without inventing an expiry", () => {
    expect(describeLatestSubscription(undefined).label).toBe("No active subscription");
    expect(describeLatestSubscription(subscription("a", "2026-11-01T08:00:00Z"))).toMatchObject({
      label: "No active subscription",
      detail: "Basic ended 1 Nov 2026 (UTC).",
      active: false,
    });
    expect(describeLatestSubscription(subscription("a", null))).toMatchObject({
      label: "Basic",
      detail: "Open-ended plan: no end date.",
      active: true,
    });
  });

  it("shows the server's term dates as a countdown, grace period or expiry", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-12T09:00:00.000Z"));
    try {
      const termed = {
        ...subscription("a", null),
        termEndsAt: "2026-12-27T10:00:00.000Z",
        graceEndsAt: "2027-01-10T10:00:00.000Z",
      };
      expect(describeLatestSubscription({ ...termed, state: "ACTIVE" })).toMatchObject({
        label: "Basic",
        detail: "45 days remaining · ends 27 Dec 2026 (UTC)",
      });
      expect(
        describeLatestSubscription({
          ...termed,
          termEndsAt: "2026-11-01T00:00:00.000Z",
          graceEndsAt: "2026-11-20T00:00:00.000Z",
          state: "GRACE",
        }),
      ).toMatchObject({
        label: "Basic · Grace period",
        detail: "Term ended 1 Nov 2026; grace ends 20 Nov 2026 (UTC).",
      });
      expect(
        describeLatestSubscription({
          ...termed,
          termEndsAt: "2026-10-20T00:00:00.000Z",
          graceEndsAt: "2026-11-09T00:00:00.000Z",
          state: "EXPIRED",
        }),
      ).toMatchObject({ label: "Basic · Expired", detail: "Expired 3 days ago", active: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers only the transitions the server accepts", () => {
    expect(availableStatusActions("ACTIVE")).toEqual([
      { target: "PAUSED", label: "Pause" },
      { target: "SUSPENDED", label: "Suspend" },
    ]);
    expect(availableStatusActions("PAUSED")).toEqual([
      { target: "ACTIVE", label: "Resume" },
      { target: "SUSPENDED", label: "Suspend" },
    ]);
    expect(availableStatusActions("SUSPENDED")).toEqual([{ target: "ACTIVE", label: "Activate" }]);
    expect(availableStatusActions("CLOSED")).toEqual([]);
  });
});

describe("SuperadminSchoolsPage management table", () => {
  it("shows real statuses and subscriptions, and unavailable counts instead of zeros", async () => {
    renderPage();
    const table = await screen.findByRole("table", { name: "Platform school records" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual([
      "School",
      "Administrator",
      "Staff",
      "Students",
      "Status",
      "Subscription",
      "Actions",
    ]);
    const north = within(table).getByRole("row", { name: /North School/ });
    const northCells = within(north).getAllByRole("cell");
    expect(within(northCells[0] as HTMLElement).getByText("Amina Otieno")).toBeTruthy();
    expect(within(northCells[0] as HTMLElement).getByText("Name not recorded")).toBeTruthy();
    expect(northCells[1]?.textContent).toBe("1,250");
    expect(northCells[2]?.textContent).toBe("340");
    expect(within(north).queryByText("Not available")).toBeNull();
    expect(within(north).getByText("Active")).toBeTruthy();
    expect(await within(north).findByText("Basic")).toBeTruthy();
    expect(within(north).getByText("Open-ended plan: no end date.")).toBeTruthy();

    const south = within(table).getByRole("row", { name: /South School/ });
    expect(await within(south).findByText("No active subscription")).toBeTruthy();
    expect(within(south).getByText("Basic ended 1 Nov 2026 (UTC).")).toBeTruthy();

    const southCells = within(south).getAllByRole("cell");
    expect(southCells.slice(0, 3).map((cell) => cell.textContent)).toEqual([
      "None assigned",
      "0",
      "0",
    ]);

    const east = within(table).getByRole("row", { name: /East School/ });
    expect(await within(east).findByText("No plan has been assigned.")).toBeTruthy();
    // No figures from the server: shown as unavailable, never as zero.
    expect(within(east).getAllByText("Not available")).toHaveLength(3);
    expect(within(east).queryByText("0")).toBeNull();
    expect(within(north).getByRole("link", { name: "North School" }).getAttribute("href")).toBe(
      "/superadmin/schools/school-1",
    );
  });

  it("offers only valid actions per status, never softening a suspension to a pause", async () => {
    schools.push(school("school-4", "West School", "PAUSED"));
    renderPage();
    expect(await screen.findByRole("button", { name: "Pause North School" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Suspend North School" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Activate South School" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pause South School" })).toBeNull();
    expect(screen.getByRole("button", { name: "Resume West School" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Suspend West School" })).toBeTruthy();
    expect(screen.getByRole("row", { name: /West School/ }).textContent).toContain("Paused");
    expect(screen.queryByRole("button", { name: /East School/ })?.textContent).toBe("Manage");
    expect(
      screen.queryByRole("button", { name: /^(Pause|Resume|Suspend|Activate) East School$/ }),
    ).toBeNull();
    expect(screen.getByText("Closed: no status actions.")).toBeTruthy();
  });

  it("pauses a school after confirmation and shows the returned status", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Pause North School" }));
    const dialog = screen.getByRole("dialog", { name: "Pause North School?" });
    expect(dialog.textContent).toContain("from Active to Paused");
    fireEvent.change(within(dialog).getByLabelText("Reason"), {
      target: { value: "Term break" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Pause" }));
    expect(await screen.findByText("North School is now Paused.")).toBeTruthy();
    expect(statusCalls()[0]?.[1]?.body).toBe(
      JSON.stringify({ status: "PAUSED", reason: "Term break" }),
    );
    expect(await screen.findByRole("button", { name: "Resume North School" })).toBeTruthy();
  });

  it("requires confirmation and a reason, then shows the status the server returned", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suspend North School" }));
    const dialog = screen.getByRole("dialog", { name: "Suspend North School?" });
    expect(dialog.textContent).toContain("from Active to Suspended");

    fireEvent.click(within(dialog).getByRole("button", { name: "Suspend" }));
    expect(within(dialog).getByRole("alert").textContent).toBe("Enter a reason for this change.");
    expect(statusCalls()).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText("Reason"), {
      target: { value: "  Unpaid review  " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Suspend" }));

    expect(await screen.findByText("North School is now Suspended.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(statusCalls()).toHaveLength(1);
    expect(String(statusCalls()[0]?.[0])).toContain("/platform/schools/school-1/status");
    expect(statusCalls()[0]?.[1]?.body).toBe(
      JSON.stringify({ status: "SUSPENDED", reason: "Unpaid review" }),
    );
    expect(await screen.findByRole("button", { name: "Activate North School" })).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) => /subscription(\/end)?$/.test(String(input)) && init?.method !== "GET",
      ),
    ).toBe(false);
  });

  it("keeps the dialog open with the server's refusal and changes nothing", async () => {
    statusResponse = () =>
      jsonResponse(409, {
        error: {
          code: "INVALID_TRANSITION",
          message: "School status cannot transition from ACTIVE to SUSPENDED.",
        },
      });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suspend North School" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "Review" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Suspend" }));
    expect(await within(dialog).findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByText(/is now/)).toBeNull();
  });

  it("cancels without sending a request", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Activate South School" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(statusCalls()).toHaveLength(0);
  });

  it("opens the existing registration workflow from Onboard school", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Onboard school" }));
    expect(await screen.findByRole("dialog", { name: "Register a primary school" })).toBeTruthy();
  });

  it("gives Owners a read-only table with no onboarding or status actions", async () => {
    renderPage("PLATFORM_OWNER");
    const table = await screen.findByRole("table", { name: "Platform school records" });
    expect(await within(table).findByText("Basic")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Onboard school" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Suspend|Activate|Manage) / })).toBeNull();
    expect(screen.queryByText("Closed: no status actions.")).toBeNull();
  });

  it("lets a failed subscription read be retried", async () => {
    let failures = 1;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).includes("/school-1/subscriptions") && failures > 0) {
        failures -= 1;
        return jsonResponse(500, { error: { code: "INTERNAL", message: "Unavailable" } });
      }
      return serve(input, init);
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Retry subscription" }));
    const north = screen.getByRole("row", { name: /North School/ });
    expect(await within(north).findByText("Basic")).toBeTruthy();
  });
});
