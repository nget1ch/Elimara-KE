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
import { useAcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { DeputyHeadteacherDashboardPage } from "@/pages/role-dashboards";
import { jsonResponse } from "@/test-utils/mock-response";
import { DeputyScheduleCoordination } from "./deputy-schedule-coordination";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

// The dashboard integration test renders every Deputy section.
configure({ asyncUtilTimeout: 4000 });

const fetchMock = vi.fn<typeof fetch>();

/**
 * Test fixture only: the recorded TD-3 Deputy baseline keys this view uses (not activated).
 * `timetable.publish`, `results.finalize` and `results.publish` are denied in that baseline.
 */
const deputyPermissions = [
  "academics.configuration.read",
  "timetable.read",
  "timetable.manage",
  "assessments.read",
  "assessments.manage",
  "staff.profile.read",
  "staff.assignment.read",
];
const readOnlyPermissions = deputyPermissions.filter((key) => !key.endsWith(".manage"));

const lesson = (
  id: string,
  classId: string,
  classSubjectAssignmentId: string,
  staffId: string,
  weekday: string,
  period: string,
  roomId: string | null = null,
) => ({
  id,
  classId,
  streamId: null,
  classSubjectAssignmentId,
  staffId,
  roomId,
  weekday,
  startPeriodId: period,
  endPeriodId: period,
});

const assessment = (
  id: string,
  name: string,
  status: string,
  startsOn: string,
  endsOn: string,
  missingCount = 0,
) => ({
  id,
  name,
  academicYearId: "year-1",
  termId: "term-1",
  classId: "class-7",
  streamId: null,
  subjectId: "math",
  subjectName: "Mathematics",
  status,
  startsOn,
  endsOn,
  eligibleCount: 30,
  enteredCount: 30 - missingCount,
  missingCount,
});

type SchoolFixture = {
  timetables: Array<{ id: string; name: string; status: string }>;
  lessons: Record<string, unknown[]>;
  classes: Array<{ id: string; name: string; status: string }>;
  subjects: Array<{ id: string; name: string }>;
  classSubjects: Record<
    string,
    Array<{ id: string; classId: string; subjectId: string; status: string }>
  >;
  staff: Array<{ id: string; givenName: string; familyName: string; status: string }>;
  assignments: Record<string, unknown[]>;
  availability: Record<string, unknown[]>;
  assessments: unknown[];
};

const fixtures: Record<string, SchoolFixture> = {
  "school-1": {
    timetables: [
      { id: "tt-p", name: "2026 Weekly", status: "PUBLISHED" },
      { id: "tt-d", name: "2026 Draft", status: "DRAFT" },
    ],
    lessons: {
      "tt-d": [
        // Outside Jane's Monday availability (08:40 onwards).
        lesson("L1", "class-7", "cs-7m", "s1", "MONDAY", "p1", "room-1"),
        // Peter is no longer active.
        lesson("L2", "class-7", "cs-7e", "s2", "TUESDAY", "p1"),
        // Mary's assignment to Grade 8 Mathematics has ended.
        lesson("L3", "class-8", "cs-8m", "s3", "MONDAY", "p2"),
        // The class has been closed.
        lesson("L4", "class-old", "cs-om", "s1", "WEDNESDAY", "p2"),
        // Jane and room 1 are already booked by L1.
        lesson("L6", "class-8", "cs-8m", "s1", "MONDAY", "p1", "room-1"),
      ],
      "tt-p": [lesson("L9", "class-7", "cs-7m", "s1", "TUESDAY", "p2")],
    },
    classes: [
      { id: "class-7", name: "Grade 7", status: "ACTIVE" },
      { id: "class-8", name: "Grade 8", status: "ACTIVE" },
      { id: "class-old", name: "Grade 9 (closed)", status: "INACTIVE" },
    ],
    subjects: [
      { id: "math", name: "Mathematics" },
      { id: "eng", name: "English" },
    ],
    classSubjects: {
      "class-7": [
        { id: "cs-7m", classId: "class-7", subjectId: "math", status: "ACTIVE" },
        { id: "cs-7e", classId: "class-7", subjectId: "eng", status: "ACTIVE" },
      ],
      "class-8": [
        { id: "cs-8m", classId: "class-8", subjectId: "math", status: "ACTIVE" },
        { id: "cs-8e", classId: "class-8", subjectId: "eng", status: "ACTIVE" },
      ],
      "class-old": [{ id: "cs-om", classId: "class-old", subjectId: "math", status: "ACTIVE" }],
    },
    staff: [
      { id: "s1", givenName: "Jane", familyName: "Achieng", status: "ACTIVE" },
      { id: "s2", givenName: "Peter", familyName: "Otieno", status: "INACTIVE" },
      { id: "s3", givenName: "Mary", familyName: "Wanjiku", status: "ACTIVE" },
    ],
    assignments: {
      s1: [
        { kind: "SUBJECT", classSubjectAssignmentId: "cs-7m", endedAt: null },
        { kind: "SUBJECT", classSubjectAssignmentId: "cs-8m", endedAt: null },
        { kind: "SUBJECT", classSubjectAssignmentId: "cs-om", endedAt: null },
      ],
      s2: [{ kind: "SUBJECT", classSubjectAssignmentId: "cs-7e", endedAt: null }],
      s3: [
        {
          kind: "SUBJECT",
          classSubjectAssignmentId: "cs-8m",
          endedAt: "2026-10-01T00:00:00.000Z",
        },
      ],
    },
    availability: {
      s1: [{ weekday: "MONDAY", startsAt: "08:40", endsAt: "12:00" }],
    },
    assessments: [
      assessment("a1", "Mid-term Mathematics", "DRAFT", "2026-11-16", "2026-11-20"),
      assessment("a2", "Mathematics quiz", "DRAFT", "2026-11-25", "2026-11-25"),
      assessment("a3", "Opener Mathematics", "OPEN", "2026-11-02", "2026-11-06", 5),
      assessment("a4", "Mathematics paper 1", "FINALIZED", "2026-11-17", "2026-11-19"),
      assessment("a5", "End-term Mathematics", "OPEN", "2026-12-20", "2026-12-21"),
    ],
  },
  "school-2": {
    timetables: [{ id: "tt-z", name: "Form 1 Plan", status: "DRAFT" }],
    lessons: { "tt-z": [] },
    classes: [],
    subjects: [],
    classSubjects: {},
    staff: [],
    assignments: {},
    availability: {},
    assessments: [],
  },
};

let failTimetables: number | null = null;

const page = (rows: unknown[], url: URL) => {
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? 25);
  return jsonResponse(200, {
    data: rows.slice(offset, offset + limit),
    meta: { total: rows.length, limit, offset },
  });
};

function respond() {
  fetchMock.mockImplementation(async (input, init) => {
    if (init?.method && init.method !== "GET") {
      return jsonResponse(500, { error: { message: "Unexpected write" } });
    }
    const url = new URL(String(input), "http://local");
    const match = /\/schools\/([^/]+)(\/.*)$/.exec(url.pathname);
    const data = fixtures[match?.[1] ?? ""];
    const path = match?.[2] ?? "";
    if (!data) return jsonResponse(404, { error: { message: "Unknown school" } });
    if (path === "/academic-years") {
      return page(
        [
          {
            id: "year-1",
            name: "2026",
            status: "ACTIVE",
            startsOn: "2026-01-05",
            endsOn: "2026-12-04",
          },
        ],
        url,
      );
    }
    if (path === "/terms") {
      return page(
        [
          {
            id: "term-1",
            name: "Term 3",
            status: "ACTIVE",
            startsOn: "2026-08-31",
            endsOn: "2026-12-04",
          },
          {
            id: "term-0",
            name: "Term 2",
            status: "ACTIVE",
            startsOn: "2026-05-04",
            endsOn: "2026-08-07",
          },
        ],
        url,
      );
    }
    if (path === "/academic-years/year-1/timetables") {
      if (failTimetables) return jsonResponse(failTimetables, { error: { message: "No" } });
      return jsonResponse(200, { data: data.timetables });
    }
    const lessons = /^\/timetables\/([^/]+)\/lessons$/.exec(path);
    if (lessons) return jsonResponse(200, { data: data.lessons[lessons[1] ?? ""] ?? [] });
    if (path === "/timetable-periods") {
      return jsonResponse(200, {
        data: [
          { id: "p1", name: "Period 1", position: 1, startsAt: "08:00", endsAt: "08:40" },
          { id: "p2", name: "Period 2", position: 2, startsAt: "08:40", endsAt: "09:20" },
        ],
      });
    }
    if (path === "/classes") return page(data.classes, url);
    if (path === "/subjects") return page(data.subjects, url);
    if (path === "/class-subjects") {
      return page(data.classSubjects[url.searchParams.get("classId") ?? ""] ?? [], url);
    }
    if (path === "/staff") return page(data.staff, url);
    const assignments = /^\/staff\/([^/]+)\/assignments$/.exec(path);
    if (assignments) return page(data.assignments[assignments[1] ?? ""] ?? [], url);
    const availability = /^\/staff\/([^/]+)\/availability$/.exec(path);
    if (availability) {
      return jsonResponse(200, { data: data.availability[availability[1] ?? ""] ?? [] });
    }
    if (path === "/assessments") return page(data.assessments, url);
    return jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } });
  });
}

function Harness() {
  const period = useAcademicPeriodSelection(
    Boolean(useAuthMock().school?.permissions.includes("academics.configuration.read")),
  );
  return <DeputyScheduleCoordination academicPeriod={period} />;
}

function setSchool(id: string, permissions: readonly string[]) {
  useAuthMock.mockReturnValue({ school: { id, name: `School ${id}`, permissions } });
}

function renderWith(
  element: () => ReactNode = () => <Harness />,
  permissions: readonly string[] = deputyPermissions,
) {
  setSchool("school-1", permissions);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{element()}</MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree());
  return {
    rerenderAs: (schoolId: string) => {
      setSchool(schoolId, permissions);
      view.rerender(tree());
    },
  };
}

const calls = () => fetchMock.mock.calls.map(([input]) => new URL(String(input), "http://local"));
const requests = (pattern: RegExp) => calls().filter((url) => pattern.test(url.pathname));
const panel = (name: string) => screen.getByRole("region", { name });
const attribute = (name: string, table: string) =>
  [...screen.getByRole("table", { name: table }).querySelectorAll(`tr[data-${name}]`)].map((row) =>
    row.getAttribute(`data-${name}`),
  );

async function checkTimetable(name?: string) {
  const select = await screen.findByLabelText("Timetable");
  if (name) {
    const option = within(select).getByRole("option", { name: new RegExp(name) });
    fireEvent.change(select, { target: { value: (option as HTMLOptionElement).value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Check this timetable" }));
}

beforeEach(() => {
  // Wednesday 18 November 2026. Only Date is faked, so request timing stays real.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 18, 9, 0));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  failTimetables = null;
  respond();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Deputy schedule coordination: timetable check", () => {
  it("checks a draft only on request and lists its conflicts and gaps", async () => {
    renderWith();
    const select = (await screen.findByLabelText("Timetable")) as HTMLSelectElement;
    // Drafts come first: they are what the Deputy prepares.
    expect(select.value).toBe("tt-d");
    expect(requests(/\/lessons$/)).toHaveLength(0);

    await checkTimetable();

    await waitFor(() =>
      expect(screen.getByRole("table", { name: "Timetable problems" })).toBeTruthy(),
    );
    expect(new Set(attribute("problem", "Timetable problems"))).toEqual(
      new Set([
        "OUTSIDE_AVAILABILITY",
        "TEACHER_INACTIVE",
        "TEACHER_NOT_ASSIGNED",
        "CLASS_INACTIVE",
        "TEACHER_DOUBLE_BOOKED",
        "ROOM_DOUBLE_BOOKED",
      ]),
    );
    const problems = screen.getByRole("table", { name: "Timetable problems" });
    expect(within(problems).getAllByText("Teacher no longer active")).toHaveLength(1);
    expect(within(problems).getByText(/English, Peter Otieno/)).toBeTruthy();
    // L1 and L6 are both Jane's Monday Period 1 lessons, before her 08:40 start.
    expect(within(problems).getAllByText(/Mathematics, Jane Achieng: 08:00 to 08:40/)).toHaveLength(
      2,
    );
    // Grade 8 English has no lesson; the closed class's subject is not listed as a gap.
    expect(attribute("unscheduled", "Class subjects with no lesson in this timetable")).toEqual([
      "cs-8e",
    ]);
    expect(requests(/\/timetables\/tt-d\/lessons$/)).toHaveLength(1);
    expect(requests(/\/timetables\/tt-p\/lessons$/)).toHaveLength(0);
  });

  it("finds no problem in a clean published timetable and says it is locked", async () => {
    renderWith();

    await checkTimetable("2026 Weekly");

    expect(
      await within(panel("Timetable check")).findByText("No problem was found in 1 lesson."),
    ).toBeTruthy();
    expect(screen.getByTestId("timetable-authority").textContent).toContain(
      "Published timetables are locked.",
    );
  });

  it("does not check what the user's permissions do not cover", async () => {
    renderWith(
      undefined,
      deputyPermissions.filter(
        (key) => key !== "staff.profile.read" && key !== "staff.assignment.read",
      ),
    );

    await checkTimetable();

    expect(
      await screen.findByText(
        /Not checked, because your permissions do not include it: whether each teacher is still active; whether each teacher still holds the subject/,
      ),
    ).toBeTruthy();
    expect(attribute("problem", "Timetable problems")).not.toContain("TEACHER_INACTIVE");
    expect(requests(/\/staff$|\/assignments$/)).toHaveLength(0);
  });

  it("shows a refused timetable list as not authorized", async () => {
    failTimetables = 403;
    renderWith();

    expect(
      await within(panel("Timetable check")).findByText(
        "The server did not authorize this information for this workspace.",
      ),
    ).toBeTruthy();
  });
});

describe("Deputy schedule coordination: publication restrictions", () => {
  it("keeps publishing with the Headteacher when timetable.publish is not granted", async () => {
    renderWith();

    const authority = await screen.findByTestId("timetable-authority");
    expect(authority.textContent).toContain("You can prepare this draft.");
    expect(authority.textContent).toContain(
      "Publishing and unpublishing stay with the Headteacher",
    );
    expect(screen.queryByRole("button", { name: /publish/i })).toBeNull();
    const link = screen.getByRole("link", { name: "Prepare drafts on the Timetable page" });
    expect(link.parentElement?.textContent).toContain("You can act");
  });

  it("mentions publishing only when the server grants timetable.publish", async () => {
    renderWith(undefined, [...deputyPermissions, "timetable.publish"]);

    expect((await screen.findByTestId("timetable-authority")).textContent).toContain(
      "Your permissions also allow publishing timetables.",
    );
    // Even then, publishing happens on the Timetable page, never here.
    expect(screen.queryByRole("button", { name: /publish/i })).toBeNull();
  });

  it("is read-only without timetable.manage and makes no writes", async () => {
    renderWith(undefined, readOnlyPermissions);

    expect((await screen.findByTestId("timetable-authority")).textContent).toContain(
      "You can review this draft.",
    );
    const link = screen.getByRole("link", { name: "View the school timetable" });
    expect(link.parentElement?.textContent).toContain("Read-only");
    await checkTimetable();
    await screen.findByRole("table", { name: "Timetable problems" });
    expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(
      true,
    );
  });
});

describe("Deputy schedule coordination: examination schedule", () => {
  it("lists assessments under way or starting soon, and outstanding preparation", async () => {
    renderWith();

    const table = await screen.findByRole("table", {
      name: "Assessments under way or starting by 2026-12-02",
    });
    expect(attribute("assessment", "Assessments under way or starting by 2026-12-02")).toEqual([
      "a1",
      "a4",
      "a2",
    ]);
    const cells = (id: string) =>
      [...(table.querySelector(`tr[data-assessment="${id}"]`)?.querySelectorAll("td") ?? [])].map(
        (cell) => cell.textContent,
      );
    expect(cells("a1")).toEqual([
      "Mid-term Mathematics",
      "Grade 7",
      "Draft",
      "Draft: you can change the dates",
    ]);
    // A finalized assessment's schedule is locked, whatever the user's permissions.
    expect(cells("a4")?.[3]).toBe("Locked");
    const preparation = [...screen.getByTestId("exam-preparation").querySelectorAll("dd")].map(
      (value) => value.textContent,
    );
    expect(preparation).toEqual(["1", "1", "1"]);
    expect(
      screen
        .getByRole("link", { name: "Adjust draft schedules on the Examinations page" })
        .getAttribute("href"),
    ).toBe("/examinations?status=DRAFT&termId=term-1");
  });

  it("offers no schedule change without assessments.manage", async () => {
    renderWith(undefined, readOnlyPermissions);

    const table = await screen.findByRole("table", { name: /Assessments under way/ });
    expect(within(table).queryByText(/you can change the dates/)).toBeNull();
    const link = screen.getByRole("link", { name: "Review the examination schedule" });
    expect(link.parentElement?.textContent).toContain("Read-only");
    expect(link.getAttribute("href")).toBe("/examinations?termId=term-1");
  });

  it("shows the selected year's term dates and marks the current term", async () => {
    renderWith();

    const terms = await screen.findByTestId("term-dates");
    const items = within(terms)
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    expect(items).toEqual([
      "Term 2: 2026-05-04 to 2026-08-07",
      "Term 3: 2026-08-31 to 2026-12-04Current term",
    ]);
  });
});

describe("Deputy schedule coordination: availability and permissions", () => {
  it("names the scheduling features that need approval", async () => {
    renderWith();

    const list = await screen.findByTestId("schedule-not-available");
    // Events and checklists are built (TD-9 Stage 4d): they are no longer listed as missing.
    expect(within(list).queryByText(/calendar of events and activities/)).toBeNull();
    expect(within(list).queryByText(/Preparation checklists/)).toBeNull();
    expect(screen.getByTestId("schedule-calendar-link").textContent).toBe(
      "The school calendar needs calendar.read.",
    );
    for (const text of [
      /Examination sittings/,
      /Submitting a draft timetable to the Headteacher/,
    ]) {
      expect(within(list).getByText(text)).toBeTruthy();
    }
    expect(
      screen.getByText(/Raise scheduling problems with the Headteacher as a matter/),
    ).toBeTruthy();
  });

  it("is not shown and requests nothing without timetable or assessment access", async () => {
    renderWith(undefined, ["academics.configuration.read"]);

    await waitFor(() => expect(requests(/\/academic-years$/).length).toBeGreaterThan(0));
    expect(
      screen.queryByRole("region", { name: "Timetable and examination coordination" }),
    ).toBeNull();
    expect(requests(/timetable|\/assessments|\/staff/)).toHaveLength(0);
  });
});

describe("Deputy schedule coordination: school isolation", () => {
  it("requests only the selected school and replaces its timetables on a school change", async () => {
    const view = renderWith();
    await screen.findByRole("option", { name: /2026 Draft/ });
    expect(calls().every((url) => url.pathname.includes("/schools/school-1/"))).toBe(true);
    const before = calls().length;

    view.rerenderAs("school-2");

    expect(await screen.findByRole("option", { name: /Form 1 Plan/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /2026 Draft/ })).toBeNull();
    expect(
      calls()
        .slice(before)
        .every((url) => url.pathname.includes("/schools/school-2/")),
    ).toBe(true);
  });
});

describe("Deputy Headteacher dashboard integration", () => {
  it("shows schedule coordination and shares the term's assessment request", async () => {
    setSchool("school-1", [...deputyPermissions, "reports.academics.read"]);
    renderWith(() => <DeputyHeadteacherDashboardPage />);

    expect(
      await screen.findByRole("region", { name: "Timetable and examination coordination" }),
    ).toBeTruthy();
    await screen.findByRole("table", { name: /Assessments under way/ });
    // Academic supervision and this schedule read the term's assessments through one request.
    const termReads = requests(/\/assessments$/).filter(
      (url) => !url.searchParams.has("status") && url.searchParams.get("offset") === "0",
    );
    expect(termReads).toHaveLength(1);
  });
});
