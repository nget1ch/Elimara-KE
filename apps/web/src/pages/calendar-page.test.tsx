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
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { jsonResponse } from "@/test-utils/mock-response";
import { CalendarPage } from "./calendar-page";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

configure({ asyncUtilTimeout: 4000 });

/** Test fixtures only: proposed calendar mappings (proposal §4.2). Nothing is granted. */
const deputyKeys = ["calendar.read", "calendar.manage"];
const headKeys = ["calendar.read", "calendar.manage", "calendar.confirm"];
const north = "b-north";

type Event = Record<string, unknown> & { id: string; status: string };
const event = (overrides: Partial<Event> = {}): Event => ({
  id: "e-1",
  branchId: null,
  category: "SPORTS",
  title: "Inter-house athletics",
  startsOn: "2026-12-01",
  endsOn: "2026-12-01",
  startsAt: "08:00",
  endsAt: "12:00",
  location: "Main field",
  status: "DRAFT",
  createdAt: "2026-11-18T08:00:00.000Z",
  updatedAt: "2026-11-18T08:00:00.000Z",
  ...overrides,
});
const item = (overrides: Record<string, unknown> = {}) => ({
  id: "i-1",
  eventId: "e-1",
  title: "Book the field",
  dueOn: "2026-11-25",
  completed: false,
  completedAt: null,
  createdAt: "2026-11-18T08:00:00.000Z",
  updatedAt: "2026-11-18T08:00:00.000Z",
  ...overrides,
});

type Fixture = {
  branches?: unknown[];
  branchStatus?: number;
  events?: Record<string, Event[]>;
  eventsStatus?: number;
  checklist?: unknown[];
  /** Status and body for the next write. */
  write?: { status: number; body: unknown; afterWrite?: () => void };
  terms?: unknown[];
  assessmentsStatus?: number;
};

const fetchMock = vi.fn<typeof fetch>();
const list = (rows: unknown[]) =>
  jsonResponse(200, { data: rows, meta: { limit: 100, offset: 0, total: rows.length } });

function respond(fixture: Fixture) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://local");
    const path = url.pathname.replace(/^\/api\/v1\/schools\/s-1/, "");
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      const write = fixture.write ?? { status: 200, body: { data: event() } };
      write.afterWrite?.();
      return jsonResponse(write.status, write.body);
    }
    if (path === "/calendar/branches") {
      return fixture.branchStatus
        ? jsonResponse(fixture.branchStatus, { error: { code: "X", message: "Branches failed." } })
        : jsonResponse(200, { data: fixture.branches ?? [] });
    }
    const scope = path.startsWith("/branches/") ? (path.split("/")[2] ?? "") : "school";
    if (/\/calendar\/events$/.test(path)) {
      if (fixture.eventsStatus) {
        return jsonResponse(fixture.eventsStatus, {
          error: { code: "X", message: "Events failed." },
        });
      }
      return list(fixture.events?.[scope] ?? []);
    }
    if (path.endsWith("/checklist")) return jsonResponse(200, { data: fixture.checklist ?? [] });
    if (path === "/academic-years") {
      return list([
        { id: "y-1", name: "2026", status: "ACTIVE", startsOn: "2026-01-05", endsOn: "2026-12-04" },
      ]);
    }
    if (path === "/terms") return list(fixture.terms ?? []);
    if (path === "/assessments") {
      if (fixture.assessmentsStatus) {
        return jsonResponse(fixture.assessmentsStatus, {
          error: { message: "Assessments failed." },
        });
      }
      return list([
        {
          id: "a-1",
          name: "End of term maths",
          classId: "c-1",
          subjectId: "s-math",
          subjectName: "Mathematics",
          status: "OPEN",
          startsOn: "2026-11-23",
          endsOn: "2026-11-27",
          eligibleCount: 40,
          enteredCount: 0,
          missingCount: 40,
        },
      ]);
    }
    return list([]);
  });
}

function renderAs(permissions: readonly string[], fixture: Fixture = {}) {
  useAuthMock.mockReturnValue({ school: { id: "s-1", name: "School", permissions } });
  respond(fixture);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CalendarPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const requests = () =>
  fetchMock.mock.calls.map(([input, init]) => {
    const url = new URL(String(input), "http://local");
    return {
      method: init?.method ?? "GET",
      path: url.pathname.replace(/^\/api\/v1/, ""),
      search: url.searchParams,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
  });
const writes = () => requests().filter((call) => call.method !== "GET");
const eventLists = () =>
  requests().filter((call) => call.path.endsWith("/calendar/events") && call.method === "GET");

async function openDetails(title = "Inter-house athletics") {
  fireEvent.click(await screen.findByRole("button", { name: `Open ${title}` }));
  return screen.findByRole("dialog");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 18, 9, 0));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Calendar: access and scopes", () => {
  it("is unavailable, and lists no events, without calendar.read anywhere", async () => {
    renderAs(["timetable.read"], { branches: [] });
    expect(await screen.findByText("School calendar unavailable")).toBeTruthy();
    expect(eventLists()).toHaveLength(0);
  });

  it("appears in navigation only with school-wide calendar.read", () => {
    const hrefs = (permissions: string[]) =>
      getVisibleSchoolNavigationItems({ permissions }).map((entry) => entry.href);
    expect(hrefs(["timetable.read"])).not.toContain("/calendar");
    expect(hrefs(["calendar.read"])).toContain("/calendar");
  });

  it("uses the school scope for school-wide calendar.read, never a branch path", async () => {
    renderAs(["calendar.read"], { events: { school: [event()] } });
    expect(await screen.findByText("Inter-house athletics")).toBeTruthy();
    expect(screen.getByTestId("single-scope").textContent).toBe("Whole school");
    expect(eventLists().every((call) => call.path === "/schools/s-1/calendar/events")).toBe(true);
  });

  it("opens a discovered branch for a branch-only user, without the school scope", async () => {
    renderAs([], {
      branches: [{ id: north, name: "North", permissions: ["calendar.read"] }],
      events: { [north]: [event({ branchId: north, title: "North sports" })] },
    });
    expect(await screen.findByText("North sports")).toBeTruthy();
    expect(screen.getByTestId("single-scope").textContent).toBe("Branch: North");
    expect(eventLists().map((call) => call.path)).toEqual([
      `/schools/s-1/branches/${north}/calendar/events`,
    ]);
    expect(screen.queryByRole("button", { name: "New draft event" })).toBeNull();
  });

  it("switches scope and applies only that scope's own permissions", async () => {
    renderAs(headKeys, {
      branches: [{ id: north, name: "North", permissions: ["calendar.read"] }],
      events: {
        school: [event()],
        [north]: [event({ id: "e-n", title: "North fair", branchId: north })],
      },
    });
    expect(await screen.findByRole("button", { name: "New draft event" })).toBeTruthy();
    fireEvent.change(await screen.findByLabelText("Calendar"), {
      target: { value: `branch:${north}` },
    });
    expect(await screen.findByText("North fair")).toBeTruthy();
    // School-wide calendar.manage and calendar.confirm do not reach the branch.
    expect(screen.queryByRole("button", { name: "New draft event" })).toBeNull();
    const sheet = await openDetails("North fair");
    expect(within(sheet).queryByRole("button", { name: "Confirm event" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Edit event" })).toBeNull();
  });

  it("keeps the school calendar when branch discovery fails, with a retry", async () => {
    renderAs(["calendar.read"], { branchStatus: 500, events: { school: [event()] } });
    expect(await screen.findByText("Inter-house athletics")).toBeTruthy();
    expect(await screen.findByTestId("branch-discovery-error")).toBeTruthy();
  });

  it("shows a retry when branch discovery fails and there is no school scope", async () => {
    renderAs([], { branchStatus: 500 });
    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
  });
});

describe("Calendar: listing, filters and details", () => {
  it("groups events by month and sends the filters", async () => {
    renderAs(["calendar.read"], {
      events: {
        school: [
          event(),
          event({
            id: "e-2",
            title: "Carol service",
            startsOn: "2027-01-12",
            endsOn: "2027-01-12",
            status: "CONFIRMED",
          }),
        ],
      },
    });
    expect(await screen.findByRole("heading", { name: "December 2026" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "January 2027" })).toBeTruthy();
    expect(eventLists()[0]?.search.get("from")).toBe("2026-11-18");

    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "SPORTS" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "CONFIRMED" } });
    await waitFor(() => {
      const last = eventLists().at(-1)?.search;
      expect([last?.get("category"), last?.get("status")]).toEqual(["SPORTS", "CONFIRMED"]);
    });

    const before = eventLists().length;
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-01" } });
    expect(await screen.findByText(/start of the range must be on or before/)).toBeTruthy();
    expect(eventLists()).toHaveLength(before);
  });

  it("shows empty, error and retry states", async () => {
    renderAs(["calendar.read"], { events: { school: [] } });
    expect(await screen.findByText("No events match these filters.")).toBeTruthy();
    cleanup();
    renderAs(["calendar.read"], { eventsStatus: 500 });
    fireEvent.click(await screen.findByRole("button", { name: "Retry events" }));
    await waitFor(() => expect(eventLists().length).toBeGreaterThanOrEqual(2));
  });

  it("shows details and a read-only checklist to calendar.read only", async () => {
    renderAs(["calendar.read"], { events: { school: [event()] }, checklist: [item()] });
    const sheet = await openDetails();
    expect(within(sheet).getByText(/Sports · 2026-12-01, 08:00–12:00 · Main field/)).toBeTruthy();
    expect(await within(sheet).findByText("Book the field")).toBeTruthy();
    for (const name of ["Edit event", "Confirm event", "Cancel event", "Add item"]) {
      expect(within(sheet).queryByRole("button", { name })).toBeNull();
    }
    expect(within(sheet).queryByRole("button", { name: "Complete Book the field" })).toBeNull();
  });
});

describe("Calendar: drafts and editing", () => {
  it("creates a draft with the exact request body", async () => {
    renderAs(deputyKeys, {
      events: { school: [] },
      write: { status: 201, body: { data: event({ id: "e-new" }) } },
    });
    fireEvent.click(await screen.findByRole("button", { name: "New draft event" }));
    const form = await screen.findByRole("form", { name: "New draft event" });
    fireEvent.change(within(form).getByLabelText("Category"), { target: { value: "MEETING" } });
    fireEvent.change(within(form).getByLabelText("Title"), {
      target: { value: "  Staff briefing " },
    });
    fireEvent.change(within(form).getByLabelText("Start date"), {
      target: { value: "2026-12-02" },
    });
    fireEvent.change(within(form).getByLabelText("End date"), { target: { value: "2026-12-01" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save draft" }));
    expect(await within(form).findByText(/end date cannot be before/)).toBeTruthy();
    expect(writes()).toHaveLength(0);

    fireEvent.change(within(form).getByLabelText("End date"), { target: { value: "2026-12-02" } });
    fireEvent.change(within(form).getByLabelText("Start time (optional)"), {
      target: { value: "07:30" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: "POST",
      path: "/schools/s-1/calendar/events",
      body: {
        category: "MEETING",
        title: "Staff briefing",
        startsOn: "2026-12-02",
        endsOn: "2026-12-02",
        startsAt: "07:30",
        endsAt: null,
        location: null,
      },
    });
  });

  it("warns a calendar.manage holder that editing a confirmed event returns it to Draft", async () => {
    renderAs(deputyKeys, { events: { school: [event({ status: "CONFIRMED" })] } });
    const sheet = await openDetails();
    fireEvent.click(within(sheet).getByRole("button", { name: "Edit event" }));
    expect(within(sheet).getByTestId("returns-to-draft-warning")).toBeTruthy();
    fireEvent.change(within(sheet).getByLabelText("Location (optional)"), {
      target: { value: "Hall" },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: "PATCH",
      path: "/schools/s-1/calendar/events/e-1",
      body: { location: "Hall" },
    });
  });

  it("does not warn a calendar.confirm holder, and refuses an unchanged save", async () => {
    renderAs(headKeys, { events: { school: [event({ status: "CONFIRMED" })] } });
    const sheet = await openDetails();
    fireEvent.click(within(sheet).getByRole("button", { name: "Edit event" }));
    expect(within(sheet).queryByTestId("returns-to-draft-warning")).toBeNull();
    fireEvent.click(within(sheet).getByRole("button", { name: "Save changes" }));
    expect(await within(sheet).findByText("Nothing has changed.")).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });

  it("treats a cancelled event as final", async () => {
    renderAs(headKeys, {
      events: { school: [event({ status: "CANCELLED" })] },
      checklist: [item()],
    });
    const sheet = await openDetails();
    expect(within(sheet).getByTestId("cancelled-final")).toBeTruthy();
    for (const name of ["Edit event", "Confirm event", "Cancel event", "Add item"]) {
      expect(within(sheet).queryByRole("button", { name })).toBeNull();
    }
    expect(await within(sheet).findByText("Book the field")).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: "Complete Book the field" })).toBeNull();
  });

  it("shows the server's validation issues", async () => {
    renderAs(deputyKeys, {
      events: { school: [event()] },
      write: {
        status: 400,
        body: {
          error: {
            code: "VALIDATION_FAILED",
            message: "The request is invalid.",
            issues: [{ path: "title", message: "Title is too long." }],
          },
        },
      },
    });
    const sheet = await openDetails();
    fireEvent.click(within(sheet).getByRole("button", { name: "Edit event" }));
    fireEvent.change(within(sheet).getByLabelText("Title"), { target: { value: "Renamed" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Save changes" }));
    expect(await within(sheet).findByText("Title is too long.")).toBeTruthy();
  });
});

describe("Calendar: confirmation and cancellation", () => {
  it("offers no confirm or cancel without calendar.confirm", async () => {
    renderAs(deputyKeys, { events: { school: [event()] } });
    const sheet = await openDetails();
    expect(within(sheet).getByRole("button", { name: "Edit event" })).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: "Confirm event" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Cancel event" })).toBeNull();
  });

  it("confirms after the dialog, and sends nothing when kept as is", async () => {
    renderAs(headKeys, {
      events: { school: [event()] },
      write: { status: 200, body: { data: event({ status: "CONFIRMED" }) } },
    });
    const sheet = await openDetails();
    fireEvent.click(within(sheet).getByRole("button", { name: "Cancel event" }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep as is" }));
    expect(writes()).toHaveLength(0);

    fireEvent.click(within(sheet).getByRole("button", { name: "Confirm event" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, confirm" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: "POST",
      path: "/schools/s-1/calendar/events/e-1/confirm",
    });
  });

  it("on 409 explains the conflict and shows the refetched status", async () => {
    const fixture: Fixture = { events: { school: [event()] } };
    fixture.write = {
      status: 409,
      body: { error: { code: "INVALID_STATE", message: "Only a draft event can be confirmed." } },
      // Someone else cancelled it meanwhile.
      afterWrite: () => {
        fixture.events = { school: [event({ status: "CANCELLED" })] };
      },
    };
    renderAs(headKeys, fixture);
    const sheet = await openDetails();
    fireEvent.click(within(sheet).getByRole("button", { name: "Confirm event" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, confirm" }));
    expect(await within(sheet).findByText(/changed since it was shown/)).toBeTruthy();
    expect(await within(sheet).findByTestId("cancelled-final")).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: "Confirm event" })).toBeNull();
  });

  it.each([
    [403, /do not allow this/],
    [404, /not available in this calendar scope/],
  ])("explains a %i answer", async (status, text) => {
    renderAs(headKeys, {
      events: { school: [event()] },
      write: { status, body: { error: { code: "X", message: "Refused." } } },
    });
    const sheet = await openDetails();
    fireEvent.click(within(sheet).getByRole("button", { name: "Cancel event" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, cancel event" }));
    expect(await within(sheet).findByText(text)).toBeTruthy();
  });
});

describe("Calendar: preparation checklist", () => {
  it("adds, completes, reopens and edits items with calendar.manage", async () => {
    renderAs(deputyKeys, {
      events: { school: [event()] },
      checklist: [
        item(),
        item({
          id: "i-2",
          title: "Order medals",
          completed: true,
          completedAt: "2026-11-18T09:00:00.000Z",
        }),
      ],
      write: { status: 200, body: { data: item() } },
    });
    const sheet = await openDetails();
    const form = await within(sheet).findByRole("form", { name: "Add checklist item" });
    fireEvent.click(within(form).getByRole("button", { name: "Add item" }));
    expect(await within(form).findByText(/item of 1 to 120/)).toBeTruthy();
    fireEvent.change(within(form).getByLabelText("New item"), {
      target: { value: " Print programmes " },
    });
    fireEvent.change(within(form).getByLabelText("Item due date"), {
      target: { value: "2026-11-28" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Add item" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    fireEvent.click(await within(sheet).findByRole("button", { name: "Complete Book the field" }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    fireEvent.click(within(sheet).getByRole("button", { name: "Reopen Order medals" }));
    await waitFor(() => expect(writes()).toHaveLength(3));
    // Each row has one mutation; wait until the completion has settled before editing.
    await waitFor(() =>
      expect(
        (
          within(sheet).getByRole("button", {
            name: "Complete Book the field",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    fireEvent.click(within(sheet).getByRole("button", { name: "Edit Book the field" }));
    fireEvent.change(within(sheet).getByLabelText("Item"), {
      target: { value: "Book the main field" },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Save item" }));

    await waitFor(() => expect(writes()).toHaveLength(4));
    expect(writes()).toEqual([
      expect.objectContaining({
        method: "POST",
        path: "/schools/s-1/calendar/events/e-1/checklist",
        body: { title: "Print programmes", dueOn: "2026-11-28" },
      }),
      expect.objectContaining({
        method: "PATCH",
        path: "/schools/s-1/calendar/events/e-1/checklist/i-1",
        body: { completed: true },
      }),
      expect.objectContaining({
        method: "PATCH",
        path: "/schools/s-1/calendar/events/e-1/checklist/i-2",
        body: { completed: false },
      }),
      expect.objectContaining({
        method: "PATCH",
        path: "/schools/s-1/calendar/events/e-1/checklist/i-1",
        body: { title: "Book the main field" },
      }),
    ]);
  });

  it("offers no checklist changes to calendar.confirm without calendar.manage", async () => {
    renderAs(["calendar.read", "calendar.confirm"], {
      events: { school: [event()] },
      checklist: [item()],
    });
    const sheet = await openDetails();
    expect(await within(sheet).findByText("Book the field")).toBeTruthy();
    expect(within(sheet).queryByRole("form", { name: "Add checklist item" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Complete Book the field" })).toBeNull();
  });
});

describe("Calendar: term overview lanes", () => {
  const terms = [
    { id: "t-3", name: "Term 3", status: "ACTIVE", startsOn: "2026-09-01", endsOn: "2026-12-04" },
  ];

  it("loads each lane independently: a failing lane leaves the others", async () => {
    renderAs(["calendar.read", "academics.configuration.read", "assessments.read"], {
      terms,
      assessmentsStatus: 500,
      events: { school: [event()] },
    });
    const termsLane = await screen.findByTestId("lane-terms");
    expect(await within(termsLane).findByText(/2026-09-01 to 2026-12-04/)).toBeTruthy();
    const assessmentsLane = screen.getByTestId("lane-assessments");
    expect(
      await within(assessmentsLane).findByRole("button", { name: "Retry assessments" }),
    ).toBeTruthy();
    const eventsLane = screen.getByTestId("lane-events");
    expect(await within(eventsLane).findByText("Inter-house athletics")).toBeTruthy();
    const termEvents = eventLists().find((call) => call.search.get("to") === "2026-12-04");
    expect(termEvents?.search.get("from")).toBe("2026-09-01");
  });

  it("shows assessment dates when they load", async () => {
    renderAs(["calendar.read", "academics.configuration.read", "assessments.read"], {
      terms,
      events: { school: [] },
    });
    const lane = await screen.findByTestId("lane-assessments");
    expect(await within(lane).findByText(/2026-11-23 to 2026-11-27/)).toBeTruthy();
  });

  it("explains lanes the viewer cannot read, and requests nothing for them", async () => {
    renderAs(["calendar.read"], { events: { school: [] } });
    expect(
      await within(await screen.findByTestId("lane-terms")).findByText(
        /need academics.configuration.read/,
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId("lane-assessments")).getByText(/need assessments.read/),
    ).toBeTruthy();
    expect(
      requests().some((call) => call.path.includes("/assessments") || call.path.includes("/terms")),
    ).toBe(false);
  });
});
