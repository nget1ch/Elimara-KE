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
import { LeadershipCoordinationPage } from "./leadership-coordination-page";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

configure({ asyncUtilTimeout: 4000 });

/** Test fixtures only: the proposed Stage 1 mappings (proposal §6). Nothing is granted. */
const deputyKeys = [
  "leadership.reports.submit",
  "leadership.tasks.work",
  "leadership.matters.raise",
  "leadership.matters.respond",
];
const headKeys = [
  "leadership.reports.review",
  "leadership.tasks.assign",
  "leadership.matters.raise",
  "leadership.matters.respond",
];

const deputy = { membershipId: "m-deputy", name: "Grace Wanjiru" };
const head = { membershipId: "m-head", name: "Samuel Kiptoo" };

const report = (overrides: Record<string, unknown> = {}) => ({
  id: "r-1",
  status: "SUBMITTED",
  academicYearId: null,
  termId: null,
  periodFrom: "2026-11-09",
  periodTo: "2026-11-13",
  author: deputy,
  viewerIsAuthor: false,
  supersedesReportId: null,
  submittedAt: "2026-11-14T08:00:00.000Z",
  createdAt: "2026-11-13T08:00:00.000Z",
  updatedAt: "2026-11-14T08:00:00.000Z",
  sections: [{ section: "ACADEMIC", body: "Grade 7 marks are behind schedule." }],
  entries: [],
  figures: { delegatedTasks: { open: 1, inProgress: 0, overdue: 0, items: [] } },
  outstandingTasks: [],
  ...overrides,
});

const task = (overrides: Record<string, unknown> = {}) => ({
  id: "t-1",
  title: "Confirm cover for Thursday",
  detail: null,
  status: "OPEN",
  dueOn: "2026-11-20",
  assignedBy: head,
  assignee: deputy,
  viewerIsAssignee: true,
  createdAt: "2026-11-18T08:00:00.000Z",
  updatedAt: "2026-11-18T08:00:00.000Z",
  entries: [
    {
      id: "e-1",
      kind: "ASSIGNED",
      note: null,
      author: head,
      createdAt: "2026-11-18T08:00:00.000Z",
    },
  ],
  ...overrides,
});

const matter = (overrides: Record<string, unknown> = {}) => ({
  id: "x-1",
  subject: "Hall double-booked",
  status: "OPEN",
  raisedBy: deputy,
  addressedTo: head,
  viewerIsRaiser: true,
  viewerIsAddressee: false,
  createdAt: "2026-11-18T08:00:00.000Z",
  updatedAt: "2026-11-18T08:00:00.000Z",
  entries: [
    {
      id: "me-1",
      body: "Two exams in the hall on Friday.",
      closesMatter: false,
      author: deputy,
      createdAt: "2026-11-18T08:00:00.000Z",
    },
  ],
  ...overrides,
});

type Fixture = {
  mine?: unknown[];
  submitted?: unknown[];
  reportDetail?: unknown;
  tasksMine?: unknown[];
  tasksAll?: unknown[];
  taskDetail?: unknown;
  matters?: unknown[];
  matterDetail?: unknown;
  failSubmitted?: number;
  /** TD-9 Stage 4d: whole-school calendar events, for task links. */
  calendarEvents?: unknown[];
};

const fetchMock = vi.fn<typeof fetch>();
const list = (rows: unknown[] = []) =>
  jsonResponse(200, { data: rows, meta: { limit: 50, offset: 0, total: rows.length } });

function respond(fixture: Fixture) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://local");
    if (url.pathname.endsWith("/calendar/events")) return list(fixture.calendarEvents);
    const path = url.pathname.replace(/^\/api\/v1\/schools\/[^/]+\/leadership/, "");
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      if (path === "/reports")
        return jsonResponse(201, {
          data: report({ id: "r-new", status: "DRAFT", viewerIsAuthor: true }),
        });
      if (path.startsWith("/reports/"))
        return jsonResponse(200, { data: fixture.reportDetail ?? report() });
      if (path.startsWith("/tasks"))
        return jsonResponse(201, { data: fixture.taskDetail ?? task() });
      if (path.startsWith("/matters"))
        return jsonResponse(201, { data: fixture.matterDetail ?? matter() });
      return jsonResponse(404, { error: { message: "Unknown" } });
    }
    if (path === "/reports") {
      if (url.searchParams.get("scope") === "submitted") {
        if (fixture.failSubmitted)
          return jsonResponse(fixture.failSubmitted, {
            error: { code: "FORBIDDEN", message: "Not allowed." },
          });
        return list(fixture.submitted);
      }
      return list(fixture.mine);
    }
    if (path.startsWith("/reports/")) {
      return jsonResponse(200, {
        data: fixture.reportDetail ?? report({ id: path.split("/")[2] }),
      });
    }
    if (path === "/tasks") {
      return list(url.searchParams.get("scope") === "mine" ? fixture.tasksMine : fixture.tasksAll);
    }
    if (path === "/tasks/assignees") return jsonResponse(200, { data: [deputy] });
    if (path.startsWith("/tasks/"))
      return jsonResponse(200, { data: fixture.taskDetail ?? task() });
    if (path === "/matters") return list(fixture.matters);
    if (path === "/matters/recipients") return jsonResponse(200, { data: [head] });
    if (path.startsWith("/matters/"))
      return jsonResponse(200, { data: fixture.matterDetail ?? matter() });
    return list([]);
  });
}

function renderAs(permissions: readonly string[], fixture: Fixture = {}) {
  useAuthMock.mockReturnValue({ school: { id: "school-1", name: "School", permissions } });
  respond(fixture);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LeadershipCoordinationPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const writes = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method && init.method !== "GET")
    .map(([input, init]) => ({
      method: init?.method,
      path: new URL(String(input), "http://local").pathname,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    }));
const requestedPaths = () =>
  fetchMock.mock.calls.map(([input]) => new URL(String(input), "http://local").pathname);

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

describe("Leadership coordination: access", () => {
  it("is unavailable and requests nothing without a leadership permission", () => {
    renderAs(["timetable.read", "students.profile.read"]);

    expect(screen.getByText("Leadership coordination unavailable")).toBeTruthy();
    expect(requestedPaths().filter((path) => path.includes("/leadership"))).toHaveLength(0);
  });

  it("appears in navigation only with a leadership permission", () => {
    const hrefs = (permissions: string[]) =>
      getVisibleSchoolNavigationItems({ permissions }).map((item) => item.href);
    expect(hrefs(["timetable.read"])).not.toContain("/leadership-coordination");
    expect(hrefs(["leadership.tasks.work"])).toContain("/leadership-coordination");
    // A branch-only grant never adds the school-wide leadership module.
    expect(
      getVisibleSchoolNavigationItems({ permissions: [] }, deputyKeys).map((item) => item.href),
    ).not.toContain("/leadership-coordination");
  });

  it("shows only the sections the permissions allow, with the privacy rule", async () => {
    renderAs(["leadership.matters.raise"]);

    expect(screen.getByRole("button", { name: "Matters" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reports" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delegated tasks" })).toBeNull();
    expect(screen.getByTestId("leadership-privacy-note").textContent).toContain(
      "Do not include student names",
    );
    await screen.findByText("No matter has been raised with you or by you.");
    expect(requestedPaths().some((path) => path.endsWith("/leadership/reports"))).toBe(false);
  });
});

describe("Leadership coordination: Deputy reports", () => {
  it("prepares a draft for the selected school and submits it after confirmation", async () => {
    renderAs(deputyKeys, {
      reportDetail: report({
        id: "r-new",
        status: "DRAFT",
        viewerIsAuthor: true,
        submittedAt: null,
      }),
    });
    expect(await screen.findByText("You have not prepared a report yet.")).toBeTruthy();
    expect(screen.queryByText("Reports submitted for review")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Prepare a new report" }));
    fireEvent.change(screen.getByLabelText("Academic progress"), {
      target: { value: "Grade 7 marks are behind schedule." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByRole("button", { name: "Submit to the Headteacher" })).toBeTruthy();
    expect(writes()[0]).toEqual({
      method: "POST",
      path: "/api/v1/schools/school-1/leadership/reports",
      body: {
        academicYearId: null,
        termId: null,
        periodFrom: "2026-11-16",
        periodTo: "2026-11-18",
        supersedesReportId: null,
        sections: { ACADEMIC: "Grade 7 marks are behind schedule." },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit to the Headteacher" }));
    expect(writes()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Confirm submission" }));
    await waitFor(() =>
      expect(writes()[1]?.path).toBe("/api/v1/schools/school-1/leadership/reports/r-new/submit"),
    );
    expect(requestedPaths().every((path) => path.startsWith("/api/v1/schools/school-1/"))).toBe(
      true,
    );
  });

  it("lets the author provide requested follow-up but not review", async () => {
    renderAs(deputyKeys, {
      mine: [report({ status: "FOLLOW_UP_REQUESTED", viewerIsAuthor: true })],
      reportDetail: report({ status: "FOLLOW_UP_REQUESTED", viewerIsAuthor: true }),
    });
    fireEvent.click(await screen.findByRole("button", { name: /Open report for 2026-11-09/ }));

    fireEvent.change(await screen.findByLabelText("Your follow-up"), {
      target: { value: "Grade 7 East and West." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send follow-up" }));

    await waitFor(() =>
      expect(writes()[0]?.body).toEqual({
        kind: "FOLLOW_UP_PROVIDED",
        body: "Grade 7 East and West.",
      }),
    );
    for (const name of ["Send response", "Request follow-up", "Close report"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });
});

describe("Leadership coordination: Headteacher review", () => {
  it("reviews submitted reports: responds, requests follow-up and closes", async () => {
    renderAs(headKeys, { submitted: [report()] });
    expect(screen.queryByRole("button", { name: "Prepare a new report" })).toBeNull();

    fireEvent.click(await screen.findByRole("button", { name: /Open report .* by Grace Wanjiru/ }));
    expect(await screen.findByText("Grade 7 marks are behind schedule.")).toBeTruthy();
    expect(screen.getByText(/Delegated tasks: 1 open/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Submit to the Headteacher" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Your response"), {
      target: { value: "Which teachers are behind?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Request follow-up" }));
    await waitFor(() =>
      expect(writes()[0]?.body).toEqual({
        kind: "FOLLOW_UP_REQUESTED",
        body: "Which teachers are behind?",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Close report" }));
    await waitFor(() => expect(writes()[1]?.body).toEqual({ kind: "CLOSED", body: null }));
  });

  it("shows a refused review list as an error", async () => {
    renderAs(headKeys, { failSubmitted: 403 });

    expect(await screen.findByText(/Not allowed/)).toBeTruthy();
  });
});

describe("Leadership coordination: delegated tasks", () => {
  it("lets the Headteacher assign a task to an eligible person", async () => {
    renderAs(headKeys);
    fireEvent.click(screen.getByRole("button", { name: "Delegated tasks" }));

    await screen.findByRole("option", { name: deputy.name });
    fireEvent.change(screen.getByLabelText("Assign to"), {
      target: { value: deputy.membershipId },
    });
    fireEvent.change(screen.getByLabelText("Task"), { target: { value: "Check registers" } });
    fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2026-11-25" } });
    fireEvent.click(screen.getByRole("button", { name: "Assign task" }));

    await waitFor(() =>
      expect(writes()[0]).toEqual({
        method: "POST",
        path: "/api/v1/schools/school-1/leadership/tasks",
        body: {
          title: "Check registers",
          detail: null,
          assigneeMembershipId: deputy.membershipId,
          dueOn: "2026-11-25",
        },
      }),
    );
  });

  it("lets the Deputy start and complete, but not cancel or edit, a delegated task", async () => {
    renderAs(deputyKeys, { tasksMine: [task()] });
    fireEvent.click(screen.getByRole("button", { name: "Delegated tasks" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Open task Confirm cover for Thursday" }),
    );

    fireEvent.click(await screen.findByRole("button", { name: "Start task" }));
    await waitFor(() => expect(writes()[0]?.body).toEqual({ action: "START", note: null }));
    fireEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    await waitFor(() => expect(writes()[1]?.body).toEqual({ action: "COMPLETE", note: null }));
    expect(screen.queryByRole("button", { name: "Cancel task" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit task" })).toBeNull();
    expect(screen.queryByLabelText("Assign to")).toBeNull();
  });
});

describe("Leadership coordination: matters", () => {
  it("raises a matter with the Headteacher", async () => {
    renderAs(deputyKeys);
    fireEvent.click(screen.getByRole("button", { name: "Matters" }));

    await screen.findByRole("option", { name: head.name });
    fireEvent.change(screen.getByLabelText("Raise with"), {
      target: { value: head.membershipId },
    });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Hall double-booked" } });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "Two exams in the hall on Friday." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Raise matter" }));

    await waitFor(() =>
      expect(writes()[0]?.body).toEqual({
        subject: "Hall double-booked",
        body: "Two exams in the hall on Friday.",
        addressedToMembershipId: head.membershipId,
      }),
    );
  });

  it("offers closing only to the person the matter is addressed to", async () => {
    renderAs(headKeys, {
      matters: [matter({ viewerIsRaiser: false, viewerIsAddressee: true })],
      matterDetail: matter({ viewerIsRaiser: false, viewerIsAddressee: true }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Matters" }));
    fireEvent.click(await screen.findByRole("button", { name: "Open matter Hall double-booked" }));

    fireEvent.change(await screen.findByLabelText("Reply"), {
      target: { value: "Use the library." },
    });
    fireEvent.click(screen.getByLabelText("Close this matter with this reply"));
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await waitFor(() =>
      expect(writes()[0]?.body).toEqual({ body: "Use the library.", close: true }),
    );
    cleanup();

    renderAs(deputyKeys, { matters: [matter()], matterDetail: matter() });
    fireEvent.click(screen.getByRole("button", { name: "Matters" }));
    fireEvent.click(await screen.findByRole("button", { name: "Open matter Hall double-booked" }));
    await screen.findByLabelText("Reply");
    expect(screen.queryByLabelText("Close this matter with this reply")).toBeNull();
    expect(
      within(screen.getByRole("region", { name: "Messages" })).getByText(/Two exams/),
    ).toBeTruthy();
  });
});

describe("Leadership coordination: calendar event links on tasks (TD-9 Stage 4d)", () => {
  const calendarEvent = (id: string, title: string, status = "DRAFT") => ({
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
  const calendarEvents = [
    calendarEvent("ev-1", "Prize giving"),
    calendarEvent("ev-2", "Called-off fair", "CANCELLED"),
  ];
  const calendarRequests = () => requestedPaths().filter((path) => path.includes("/calendar/"));

  async function fillAssignForm() {
    fireEvent.click(screen.getByRole("button", { name: "Delegated tasks" }));
    await screen.findByRole("option", { name: deputy.name });
    fireEvent.change(screen.getByLabelText("Assign to"), {
      target: { value: deputy.membershipId },
    });
    fireEvent.change(screen.getByLabelText("Task"), { target: { value: "Prepare the hall" } });
  }

  async function openTask() {
    fireEvent.click(screen.getByRole("button", { name: "Delegated tasks" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Open task Confirm cover for Thursday" }),
    );
  }

  it("offers only non-cancelled events with calendar.read, and sends the chosen link", async () => {
    renderAs([...headKeys, "calendar.read"], { calendarEvents });
    await fillAssignForm();
    const select = await screen.findByLabelText("Calendar event (optional)");
    await within(select).findByRole("option", { name: /Prize giving/ });
    expect(within(select).queryByRole("option", { name: /Called-off fair/ })).toBeNull();
    fireEvent.change(select, { target: { value: "ev-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Assign task" }));
    await waitFor(() =>
      expect(writes()[0]?.body).toEqual({
        title: "Prepare the hall",
        detail: null,
        assigneeMembershipId: deputy.membershipId,
        dueOn: null,
        calendarEventId: "ev-1",
      }),
    );
  });

  it("keeps the Stage 1 request, and no selector, without calendar.read", async () => {
    renderAs(headKeys, { calendarEvents });
    await fillAssignForm();
    expect(screen.queryByLabelText("Calendar event (optional)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Assign task" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).not.toHaveProperty("calendarEventId");
    expect(calendarRequests()).toHaveLength(0);
  });

  it("shows the title of a linked event the viewer can read", async () => {
    renderAs([...deputyKeys, "calendar.read"], {
      calendarEvents,
      tasksMine: [task({ calendarEventId: "ev-1" })],
      taskDetail: task({ calendarEventId: "ev-1" }),
    });
    await openTask();
    await waitFor(() =>
      expect(screen.getByTestId("task-event-link").textContent).toBe(
        "Linked event: Prize giving (2026-12-01)",
      ),
    );
  });

  it.each([
    ["without calendar.read", deputyKeys],
    ["when the event is outside the readable calendar", [...deputyKeys, "calendar.read"]],
  ])("shows only the neutral link label %s", async (_case, permissions) => {
    renderAs(permissions, {
      calendarEvents: [],
      tasksMine: [task({ calendarEventId: "ev-branch" })],
      taskDetail: task({ calendarEventId: "ev-branch" }),
    });
    await openTask();
    const label = await screen.findByTestId("task-event-link");
    await waitFor(() => expect(label.textContent).toBe("Linked to a calendar event"));
    if (!permissions.includes("calendar.read")) expect(calendarRequests()).toHaveLength(0);
  });

  it("shows no link line for a task without a linked event", async () => {
    renderAs([...deputyKeys, "calendar.read"], { tasksMine: [task()], taskDetail: task() });
    await openTask();
    expect(await screen.findByRole("button", { name: "Back to tasks" })).toBeTruthy();
    expect(screen.queryByTestId("task-event-link")).toBeNull();
  });

  it("unlinks on edit, and leaves an unchanged link out of the request", async () => {
    const linked = task({ calendarEventId: "ev-1", viewerIsAssignee: false });
    renderAs([...headKeys, "calendar.read"], {
      calendarEvents,
      tasksAll: [linked],
      taskDetail: linked,
    });
    await openTask();
    fireEvent.click(await screen.findByRole("button", { name: "Edit task" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).not.toHaveProperty("calendarEventId");

    fireEvent.click(await screen.findByRole("button", { name: "Edit task" }));
    fireEvent.change(await screen.findByLabelText("Calendar event (optional)"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]?.body).toEqual({
      title: "Confirm cover for Thursday",
      dueOn: "2026-11-20",
      calendarEventId: null,
    });
  });
});
