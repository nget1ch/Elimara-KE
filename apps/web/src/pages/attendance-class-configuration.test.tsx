import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { AttendancePage } from "./attendance-page";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

const reader = [
  "attendance.register.read",
  "academics.configuration.read",
  "students.profile.read",
  "staff.profile.read",
  "timetable.read",
];
const operator = [...reader, "attendance.register.manage"];

const today = "2026-06-10"; // A Wednesday; Date is faked to this day.
const years = [
  { id: "y2026", name: "2026", startsOn: "2026-01-05", endsOn: "2026-11-27", status: "ACTIVE" },
  { id: "y2027", name: "2027", startsOn: "2027-01-04", endsOn: "2027-11-26", status: "ACTIVE" },
];
const classesByYear: Record<string, Array<{ id: string; name: string }>> = {
  y2026: [
    { id: "class-a", name: "Grade 5" },
    { id: "class-b", name: "Grade 6" },
    { id: "class-d", name: "Grade 8" },
  ],
  y2027: [{ id: "class-c", name: "Grade 7" }],
};
const streamsByClass: Record<string, Array<Record<string, string>>> = {
  "class-a": [
    { id: "a-east", name: "East", classId: "class-a", status: "ACTIVE" },
    { id: "a-old", name: "Old", classId: "class-a", status: "INACTIVE" },
  ],
  "class-b": [{ id: "b-west", name: "West", classId: "class-b", status: "ACTIVE" }],
  "class-c": [],
  "class-d": [],
};
const classSubjectsByClass: Record<string, Array<Record<string, string>>> = {
  "class-a": [{ id: "cs-a-math", classId: "class-a", subjectId: "sub-math", status: "ACTIVE" }],
  "class-b": [{ id: "cs-b-eng", classId: "class-b", subjectId: "sub-eng", status: "ACTIVE" }],
};
const registers = [
  {
    id: "reg-a",
    academicYearId: "y2026",
    date: today,
    type: "STUDENT_DAILY",
    classId: "class-a",
    streamId: "a-east",
    timetableLessonId: null,
    status: "OPEN",
    createdAt: "2026-06-10T07:00:00.000Z",
  },
  {
    id: "reg-b",
    academicYearId: "y2026",
    date: today,
    type: "STUDENT_DAILY",
    classId: "class-b",
    streamId: "b-west",
    timetableLessonId: null,
    status: "OPEN",
    createdAt: "2026-06-10T07:05:00.000Z",
  },
];
const lessons = [
  {
    id: "lesson-a",
    timetableId: "tt-y2026",
    academicYearId: "y2026",
    classId: "class-a",
    streamId: "a-east",
    classSubjectAssignmentId: "cs-a-math",
    staffId: "staff-1",
    roomId: null,
    weekday: "WEDNESDAY",
    startPeriodId: "p1",
    endPeriodId: "p1",
  },
  {
    id: "lesson-b",
    timetableId: "tt-y2026",
    academicYearId: "y2026",
    classId: "class-b",
    streamId: "b-west",
    classSubjectAssignmentId: "cs-b-eng",
    staffId: "staff-1",
    roomId: null,
    weekday: "WEDNESDAY",
    startPeriodId: "p1",
    endPeriodId: "p1",
  },
];

type Options = { holdStreamsFor?: string; failStreamsOnceFor?: string };

function mockRequests(options: Options = {}) {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let failOnce = options.failStreamsOnceFor;

  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), window.location.origin);
    const path = url.pathname;
    const params = url.searchParams;
    if ((init?.method ?? "GET").toUpperCase() !== "GET") {
      return jsonResponse(201, { data: { id: "register-new" } });
    }
    if (path.endsWith("/streams") || path.endsWith("/class-subjects")) {
      const classId = params.get("classId");
      // The API contract: these lists require a classId (school-configuration-router.ts).
      if (!classId) {
        return jsonResponse(400, {
          error: { code: "VALIDATION_FAILED", message: "classId is required." },
        });
      }
      if (path.endsWith("/streams")) {
        if (classId === failOnce) {
          failOnce = undefined;
          return jsonResponse(503, { error: { message: "Streams unavailable." } });
        }
        if (classId === options.holdStreamsFor) await held;
        const list = streamsByClass[classId] ?? [];
        return jsonResponse(200, {
          data: list,
          meta: { limit: 100, offset: 0, total: list.length },
        });
      }
      const list = classSubjectsByClass[classId] ?? [];
      return jsonResponse(200, { data: list, meta: { limit: 100, offset: 0, total: list.length } });
    }
    if (path.endsWith("/academic-years")) {
      return jsonResponse(200, { data: years, meta: { limit: 100, offset: 0, total: 2 } });
    }
    if (path.endsWith("/classes")) {
      const list = (classesByYear[params.get("academicYearId") ?? ""] ?? []).map((item) => ({
        ...item,
        academicYearId: params.get("academicYearId"),
        status: "ACTIVE",
      }));
      return jsonResponse(200, { data: list, meta: { limit: 100, offset: 0, total: list.length } });
    }
    if (path.endsWith("/subjects")) {
      return jsonResponse(200, {
        data: [
          { id: "sub-math", name: "Mathematics", status: "ACTIVE" },
          { id: "sub-eng", name: "English", status: "ACTIVE" },
        ],
        meta: { limit: 100, offset: 0, total: 2 },
      });
    }
    if (path.endsWith("/attendance/registers")) {
      const classId = params.get("classId");
      const list = classId ? registers.filter((item) => item.classId === classId) : registers;
      return jsonResponse(200, { data: list, meta: { limit: 100, offset: 0, total: list.length } });
    }
    if (/\/academic-years\/[^/]+\/timetables$/.test(path)) {
      return jsonResponse(200, {
        data: [{ id: "tt-y2026", name: "2026 timetable", status: "PUBLISHED" }],
      });
    }
    if (path.endsWith("/timetables/tt-y2026/lessons")) return jsonResponse(200, { data: lessons });
    if (path.endsWith("/timetable-periods")) {
      return jsonResponse(200, {
        data: [{ id: "p1", name: "Period 1", position: 1, startsAt: "08:00", endsAt: "08:40" }],
      });
    }
    if (path.endsWith("/staff")) {
      return jsonResponse(200, {
        data: [
          {
            id: "staff-1",
            givenName: "Grace",
            familyName: "Wanjiru",
            positionTitle: "Teacher",
            staffNumber: "S-1",
            status: "ACTIVE",
          },
        ],
        meta: { limit: 100, offset: 0, total: 1 },
      });
    }
    return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
  });

  return { release: () => release() };
}

function renderPage(permissions: string[]) {
  useAuthMock.mockReturnValue({ school: { id: "school-1", permissions } });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AttendancePage />
    </QueryClientProvider>,
  );
}

const requests = (pathEnd: string) =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input), window.location.origin))
    .filter((url) => url.pathname.endsWith(pathEnd));
const classIdsRequested = (pathEnd: string) =>
  requests(pathEnd).map((url) => url.searchParams.get("classId"));
const optionTexts = (select: HTMLElement) =>
  within(select)
    .getAllByRole("option")
    .map((option) => option.textContent);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 5, 10, 12, 0));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Attendance streams and class subjects", () => {
  it("requests streams per shown class and labels each register with its own stream", async () => {
    mockRequests();
    renderPage(reader);

    expect(await screen.findByText(/Class: Grade 5 \(East\)/)).toBeTruthy();
    expect(await screen.findByText(/Class: Grade 6 \(West\)/)).toBeTruthy();
    expect(classIdsRequested("/streams").sort()).toEqual(["class-a", "class-b"]);
    expect(requests("/streams").every((url) => url.searchParams.get("limit") === "100")).toBe(true);
    expect(document.body.textContent).not.toContain("undefined");
  });

  it("loads the selected class's streams when the class filter changes", async () => {
    mockRequests();
    renderPage(reader);
    await screen.findByText(/Class: Grade 5 \(East\)/);

    fireEvent.change(screen.getByRole("combobox", { name: "Class Filter" }), {
      target: { value: "class-d" },
    });
    await waitFor(() => expect(classIdsRequested("/streams")).toContain("class-d"));
    expect(classIdsRequested("/streams").filter((id) => id === "class-a")).toHaveLength(1);
  });

  it("never sends a stream or class-subject request without a classId", async () => {
    mockRequests();
    renderPage(operator);
    await screen.findByText(/Class: Grade 5 \(East\)/);
    fireEvent.click(screen.getByRole("button", { name: /New Attendance Register/ }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: /Timetable Lesson Attendance/ }));
    await screen.findByText("Mathematics");

    const scoped = [...requests("/streams"), ...requests("/class-subjects")];
    expect(scoped.length).toBeGreaterThan(0);
    expect(scoped.every((url) => Boolean(url.searchParams.get("classId")))).toBe(true);
  });

  it("offers only the chosen class's active streams in the new-register dialog, from cache", async () => {
    mockRequests();
    renderPage(operator);
    await screen.findByText(/Class: Grade 5 \(East\)/);

    fireEvent.click(screen.getByRole("button", { name: /New Attendance Register/ }));
    const dialog = within(await screen.findByRole("dialog"));
    const streamSelect = dialog.getByRole("combobox", { name: "Stream (Optional)" });
    await waitFor(() => expect(optionTexts(streamSelect)).toEqual(["Whole Class", "East"]));
    // class-a's streams were already loaded for the register list: no second request.
    expect(classIdsRequested("/streams").filter((id) => id === "class-a")).toHaveLength(1);

    fireEvent.change(dialog.getByRole("combobox", { name: "Class" }), {
      target: { value: "class-b" },
    });
    await waitFor(() => expect(optionTexts(streamSelect)).toEqual(["Whole Class", "West"]));
    expect(classIdsRequested("/streams").filter((id) => id === "class-b")).toHaveLength(1);
  });

  it("shows loading, error with retry, and empty stream states in the dialog", async () => {
    const control = mockRequests({ failStreamsOnceFor: "class-d", holdStreamsFor: "class-c" });
    renderPage(operator);
    await screen.findByText(/Class: Grade 5 \(East\)/);
    fireEvent.click(screen.getByRole("button", { name: /New Attendance Register/ }));
    const dialog = within(await screen.findByRole("dialog"));

    fireEvent.change(dialog.getByRole("combobox", { name: "Class" }), {
      target: { value: "class-d" },
    });
    fireEvent.click(await dialog.findByRole("button", { name: "Retry loading streams" }));
    expect(await dialog.findByText("This class has no active streams.")).toBeTruthy();
    expect(classIdsRequested("/streams").filter((id) => id === "class-d")).toHaveLength(2);

    // Switch the page to 2027 to reach class-c, whose streams are held.
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Academic year" }), {
      target: { value: "y2027" },
    });
    await waitFor(() =>
      expect(optionTexts(screen.getByRole("combobox", { name: "Class Filter" }))).toContain(
        "Grade 7",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: /New Attendance Register/ }));
    const nextDialog = within(await screen.findByRole("dialog"));
    expect(await nextDialog.findByText("Loading streams...")).toBeTruthy();
    control.release();
    expect(await nextDialog.findByText("This class has no active streams.")).toBeTruthy();
  });

  it("never shows the previous year's streams after the year changes", async () => {
    mockRequests();
    renderPage(reader);
    await screen.findByText(/Class: Grade 5 \(East\)/);
    const before = requests("/streams").length;

    fireEvent.change(screen.getByRole("combobox", { name: "Academic year" }), {
      target: { value: "y2027" },
    });
    // The registers still list 2026 classes, which are not in the selected year: no stream names.
    await waitFor(() => expect(screen.queryByText(/\(East\)/)).toBeNull());
    expect(screen.queryByText(/\(West\)/)).toBeNull();
    expect(screen.getAllByText(/stream name unavailable/).length).toBeGreaterThan(0);
    expect(
      requests("/streams")
        .slice(before)
        .map((url) => url.searchParams.get("classId")),
    ).not.toContain("class-a");
  });

  it("labels lessons with their own class's subject and stream", async () => {
    mockRequests();
    renderPage(reader);
    fireEvent.click(await screen.findByRole("button", { name: /Timetable Lesson Attendance/ }));

    expect(await screen.findByText("Mathematics")).toBeTruthy();
    expect(await screen.findByText("English")).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Grade 5 \(East\)/)).toBeTruthy());
    expect(screen.getByText(/Grade 6 \(West\)/)).toBeTruthy();
    expect(classIdsRequested("/class-subjects").sort()).toEqual(["class-a", "class-b"]);
  });
});
