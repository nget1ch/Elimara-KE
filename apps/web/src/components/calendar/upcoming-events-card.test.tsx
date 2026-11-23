import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DeputyHeadteacherDashboardPage,
  PrincipalHeadteacherDashboardPage,
} from "@/pages/role-dashboards";
import { jsonResponse } from "@/test-utils/mock-response";
import { UpcomingEventsCard } from "./upcoming-events-card";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));
vi.mock("@/pages/dashboard-page", () => ({
  DashboardPage: () => <p>Shared live school overview</p>,
}));
vi.mock("@/components/dashboard/assessment-stages-panel", () => ({
  AssessmentStagesPanel: () => <p>Assessments by stage panel</p>,
}));

configure({ asyncUtilTimeout: 4000 });

const fetchMock = vi.fn<typeof fetch>();
const event = (id: string, title: string, status: string) => ({
  id,
  branchId: null,
  category: "MEETING",
  title,
  startsOn: "2026-12-01",
  endsOn: "2026-12-01",
  startsAt: null,
  endsAt: null,
  location: null,
  status,
  createdAt: "2026-11-18T08:00:00.000Z",
  updatedAt: "2026-11-18T08:00:00.000Z",
});

function respond(eventsStatus = 200) {
  fetchMock.mockImplementation(async (input) => {
    const path = new URL(String(input), "http://local").pathname;
    if (path === "/api/v1/schools/s-1/calendar/events") {
      if (eventsStatus !== 200) {
        return jsonResponse(eventsStatus, { error: { code: "X", message: "Events failed." } });
      }
      return jsonResponse(200, {
        data: [
          event("e-1", "Board meeting", "CONFIRMED"),
          event("e-2", "Called-off fair", "CANCELLED"),
          event("e-3", "Prize giving", "DRAFT"),
        ],
        meta: { limit: 20, offset: 0, total: 3 },
      });
    }
    return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
  });
}

function renderWith(element: ReactNode, permissions: readonly string[]) {
  useAuthMock.mockReturnValue({ school: { id: "s-1", name: "School", permissions } });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const calendarRequests = () =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input), "http://local"))
    .filter((url) => url.pathname.includes("/calendar"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 18, 9, 0));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  respond();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Upcoming events card", () => {
  it("shows upcoming whole-school events read-only, without cancelled ones", async () => {
    renderWith(<UpcomingEventsCard />, ["calendar.read", "calendar.manage", "calendar.confirm"]);
    const card = await screen.findByTestId("upcoming-events-card");
    expect(await within(card).findByText("Board meeting")).toBeTruthy();
    expect(within(card).getByText("Prize giving")).toBeTruthy();
    expect(within(card).queryByText("Called-off fair")).toBeNull();
    // No actions on the card, even for a calendar.confirm holder.
    expect(within(card).queryAllByRole("button")).toHaveLength(0);
    expect(
      within(card).getByRole("link", { name: "Open the school calendar" }).getAttribute("href"),
    ).toBe("/calendar");
    const url = calendarRequests()[0];
    expect(url?.pathname).toBe("/api/v1/schools/s-1/calendar/events");
    expect(url?.searchParams.get("from")).toBe("2026-11-18");
  });

  it("renders nothing, and requests nothing, without school-wide calendar.read", () => {
    renderWith(<UpcomingEventsCard />, ["timetable.read"]);
    expect(screen.queryByTestId("upcoming-events-card")).toBeNull();
    expect(calendarRequests()).toHaveLength(0);
  });

  it("shows an error with a retry", async () => {
    respond(500);
    renderWith(<UpcomingEventsCard />, ["calendar.read"]);
    fireEvent.click(await screen.findByRole("button", { name: "Retry events" }));
    await waitFor(() => expect(calendarRequests().length).toBeGreaterThanOrEqual(2));
  });
});

describe("Upcoming events card on the leadership dashboards", () => {
  it.each([
    ["Headteacher", <PrincipalHeadteacherDashboardPage key="head" />],
    ["Deputy", <DeputyHeadteacherDashboardPage key="deputy" />],
  ])("appears read-only on the %s dashboard with calendar.read", async (_name, page) => {
    renderWith(page, ["calendar.read", "calendar.confirm"]);
    const card = await screen.findByTestId("upcoming-events-card");
    expect(await within(card).findByText("Board meeting")).toBeTruthy();
    expect(within(card).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Confirm event|Cancel event/ })).toBeNull();
  });

  it.each([
    ["Headteacher", <PrincipalHeadteacherDashboardPage key="head" />],
    ["Deputy", <DeputyHeadteacherDashboardPage key="deputy" />],
  ])("is absent from the %s dashboard without calendar.read", (_name, page) => {
    renderWith(page, ["timetable.read"]);
    expect(screen.queryByTestId("upcoming-events-card")).toBeNull();
    expect(calendarRequests()).toHaveLength(0);
  });
});
