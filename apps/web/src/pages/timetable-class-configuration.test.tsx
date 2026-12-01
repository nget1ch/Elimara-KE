import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { TimetablePage } from "./timetable-page";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

const reader = ["timetable.read", "academics.configuration.read", "staff.profile.read"];
const manager = [...reader, "timetable.manage", "timetable.publish"];

const years = [
  { id: "year-1", name: "2026", status: "ACTIVE" },
  { id: "year-2", name: "2027", status: "ACTIVE" },
];
const classesByYear: Record<string, Array<{ id: string; name: string }>> = {
  "year-1": [
    { id: "class-a", name: "Grade 5" },
    { id: "class-b", name: "Grade 6" },
  ],
  "year-2": [{ id: "class-c", name: "Grade 7" }],
};
const streamsByClass: Record<string, Array<Record<string, string>>> = {
  "class-a": [{ id: "a-east", name: "East", classId: "class-a", status: "ACTIVE" }],
  "class-b": [{ id: "b-west", name: "West", classId: "class-b", status: "ACTIVE" }],
  "class-c": [],
};
const classSubjectsByClass: Record<string, Array<Record<string, string>>> = {
  "class-a": [
    { id: "cs-a-math", classId: "class-a", subjectId: "sub-math", status: "ACTIVE" },
    { id: "cs-a-art", classId: "class-a", subjectId: "sub-art", status: "ACTIVE" },
    { id: "cs-a-old", classId: "class-a", subjectId: "sub-old", status: "INACTIVE" },
  ],
  "class-b": [{ id: "cs-b-eng", classId: "class-b", subjectId: "sub-eng", status: "ACTIVE" }],
  "class-c": [{ id: "cs-c-sci", classId: "class-c", subjectId: "sub-sci", status: "ACTIVE" }],
};
const lesson = (
  id: string,
  timetableId: string,
  classId: string,
  streamId: string | null,
  classSubjectAssignmentId: string,
  weekday: string,
) => ({
  id,
  timetableId,
  academicYearId: timetableId === "tt-1" ? "year-1" : "year-2",
  classId,
  streamId,
  classSubjectAssignmentId,
  staffId: "staff-1",
  roomId: null,
  weekday,
  startPeriodId: "p1",
  endPeriodId: "p1",
  createdAt: "2026-06-01T08:00:00.000Z",
  updatedAt: "2026-06-01T08:00:00.000Z",
});
const lessonsByTimetable: Record<string, unknown[]> = {
  "tt-1": [
    lesson("lesson-a", "tt-1", "class-a", "a-east", "cs-a-math", "MONDAY"),
    lesson("lesson-b", "tt-1", "class-b", "b-west", "cs-b-eng", "TUESDAY"),
  ],
  "tt-2": [lesson("lesson-c", "tt-2", "class-c", null, "cs-c-sci", "MONDAY")],
};

type Options = {
  /** Holds the class list for this academic year until `release()` is called. */
  holdClassesFor?: string;
  /** Points lesson-a at an inactive subject offering. */
  inactiveLessonOffering?: boolean;
  failSubjectsFor?: string;
  failSubjectTimes?: number;
  holdSubjectsFor?: string;
};

function mockRequests(options: Options = {}) {
  let failuresLeft = options.failSubjectsFor ? (options.failSubjectTimes ?? 1) : 0;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const posts: Array<Record<string, unknown>> = [];
  const patches: Array<Record<string, unknown>> = [];

  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), window.location.origin);
    const path = url.pathname;
    const params = url.searchParams;
    const method = (init?.method ?? "GET").toUpperCase();

    if (method === "PATCH" && /\/timetables\/[^/]+\/lessons\/[^/]+$/.test(path)) {
      patches.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return jsonResponse(200, { data: { id: path.split("/").pop() } });
    }
    if (method === "POST" && /\/timetables\/[^/]+\/lessons$/.test(path)) {
      posts.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return jsonResponse(201, { data: { id: "lesson-new" } });
    }
    if (method !== "GET") return jsonResponse(405, { error: { message: "Unexpected write." } });

    // The API contract (school-configuration-router.ts): classes need an academicYearId,
    // streams and class subjects need a classId, and list limits are 1-100.
    const required = path.endsWith("/classes")
      ? "academicYearId"
      : path.endsWith("/streams") || path.endsWith("/class-subjects")
        ? "classId"
        : null;
    if ((required && !params.get(required)) || Number(params.get("limit") ?? 25) > 100) {
      return jsonResponse(400, {
        error: { code: "VALIDATION_FAILED", message: "Invalid list query." },
      });
    }

    if (path.endsWith("/academic-years")) {
      return jsonResponse(200, { data: years, meta: { limit: 100, offset: 0, total: 2 } });
    }
    if (path.endsWith("/classes")) {
      const yearId = params.get("academicYearId") ?? "";
      if (yearId === options.holdClassesFor) await held;
      const list = (classesByYear[yearId] ?? []).map((item) => ({
        ...item,
        academicYearId: yearId,
        status: "ACTIVE",
      }));
      return jsonResponse(200, { data: list, meta: { limit: 100, offset: 0, total: list.length } });
    }
    if (path.endsWith("/streams")) {
      const list = streamsByClass[params.get("classId") ?? ""] ?? [];
      return jsonResponse(200, { data: list, meta: { limit: 100, offset: 0, total: list.length } });
    }
    if (path.endsWith("/class-subjects")) {
      const classId = params.get("classId") ?? "";
      if (classId === options.failSubjectsFor && failuresLeft > 0) {
        failuresLeft -= 1;
        return jsonResponse(503, { error: { message: "Subject offerings unavailable." } });
      }
      if (classId === options.holdSubjectsFor) await held;
      const list = classSubjectsByClass[classId] ?? [];
      return jsonResponse(200, { data: list, meta: { limit: 100, offset: 0, total: list.length } });
    }
    if (path.endsWith("/subjects")) {
      return jsonResponse(200, {
        data: [
          { id: "sub-math", name: "Mathematics", status: "ACTIVE" },
          { id: "sub-art", name: "Art", status: "ACTIVE" },
          { id: "sub-eng", name: "English", status: "ACTIVE" },
          { id: "sub-sci", name: "Science", status: "ACTIVE" },
          { id: "sub-old", name: "Geography", status: "ACTIVE" },
        ],
        meta: { limit: 100, offset: 0, total: 5 },
      });
    }
    const timetables = path.match(/\/academic-years\/([^/]+)\/timetables$/);
    if (timetables) {
      const id = timetables[1] === "year-1" ? "tt-1" : "tt-2";
      return jsonResponse(200, {
        data: [
          {
            id,
            academicYearId: timetables[1],
            name: `${timetables[1]} timetable`,
            status: "DRAFT",
            publishedAt: null,
            createdAt: "2026-06-01T08:00:00.000Z",
            updatedAt: "2026-06-01T08:00:00.000Z",
          },
        ],
      });
    }
    const lessons = path.match(/\/timetables\/([^/]+)\/lessons$/);
    if (lessons) {
      const list = (lessonsByTimetable[lessons[1] ?? ""] ?? []) as Array<Record<string, unknown>>;
      return jsonResponse(200, {
        data: list.map((item) =>
          options.inactiveLessonOffering && item.id === "lesson-a"
            ? { ...item, classSubjectAssignmentId: "cs-a-old" }
            : item,
        ),
      });
    }
    if (path.endsWith("/timetable-periods")) {
      return jsonResponse(200, {
        data: [
          {
            id: "p1",
            name: "Period 1",
            position: 1,
            startsAt: "08:00",
            endsAt: "08:40",
            createdAt: "2026-06-01T08:00:00.000Z",
          },
        ],
      });
    }
    if (path.endsWith("/rooms")) return jsonResponse(200, { data: [] });
    if (path.endsWith("/staff")) {
      return jsonResponse(200, {
        data: [
          {
            id: "staff-1",
            staffNumber: "S-1",
            givenName: "Grace",
            middleName: null,
            familyName: "Wanjiru",
            positionTitle: "Teacher",
            status: "ACTIVE",
          },
        ],
        meta: { limit: 100, offset: 0, total: 1 },
      });
    }
    return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
  });

  return { posts, patches, release: () => release() };
}

function renderPage(permissions: string[]) {
  useAuthMock.mockReturnValue({ school: { id: "school-1", permissions } });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TimetablePage />
    </QueryClientProvider>,
  );
}

const requests = (pathEnd: string) =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input), window.location.origin))
    .filter((url) => url.pathname.endsWith(pathEnd));
const classIdsRequested = (pathEnd: string) =>
  requests(pathEnd).map((url) => url.searchParams.get("classId"));
// Empty timetable slots offer an icon-only, dashed "add lesson" button (lesson cards have a
// separate icon-only edit button, which is excluded here).
const emptySlotButtons = () =>
  within(screen.getByRole("table"))
    .queryAllByRole("button")
    .filter((button) => button.className.includes("border-dashed"));
const optionTexts = (select: HTMLElement) =>
  within(select)
    .getAllByRole("option")
    .map((option) => option.textContent);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Timetable class-scoped streams and subjects", () => {
  it("labels each lesson with its own class's subject and stream", async () => {
    mockRequests();
    renderPage(reader);

    expect(await screen.findByText("Mathematics")).toBeTruthy();
    expect(await screen.findByText("English")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Grade 5 (East)")).toBeTruthy());
    expect(screen.getByText("Grade 6 (West)")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bundefined\b/);
  });

  it("sends classId, limit 100 and offset 0, once per class, and classes only with a year", async () => {
    mockRequests();
    renderPage(reader);
    await waitFor(() => expect(screen.getByText("Grade 6 (West)")).toBeTruthy());

    const scoped = [...requests("/streams"), ...requests("/class-subjects")];
    expect(scoped.length).toBeGreaterThan(0);
    for (const url of scoped) {
      expect(url.searchParams.get("classId")).toBeTruthy();
      expect(url.searchParams.get("limit")).toBe("100");
      expect(url.searchParams.get("offset")).toBe("0");
    }
    expect(classIdsRequested("/streams").sort()).toEqual(["class-a", "class-b"]);
    expect(classIdsRequested("/class-subjects").sort()).toEqual(["class-a", "class-b"]);
    expect(
      requests("/classes").every((url) => Boolean(url.searchParams.get("academicYearId"))),
    ).toBe(true);
  });

  it("switches to the new year's classes, subjects and streams only", async () => {
    mockRequests();
    renderPage(reader);
    await screen.findByText("Mathematics");

    fireEvent.change(screen.getByLabelText("Academic Year"), { target: { value: "year-2" } });

    expect(await screen.findByText("Science")).toBeTruthy();
    expect(screen.queryByText("Mathematics")).toBeNull();
    expect(screen.queryByText(/Grade 5/)).toBeNull();
    expect(classIdsRequested("/class-subjects")).toContain("class-c");
    expect(classIdsRequested("/class-subjects").filter((id) => id === "class-a")).toHaveLength(1);
  });

  it("shows loading, then the subject, without breaking other lessons", async () => {
    const control = mockRequests({ holdSubjectsFor: "class-a" });
    renderPage(reader);

    expect(await screen.findByText("English")).toBeTruthy();
    expect(screen.getByText("Loading subject")).toBeTruthy();
    control.release();
    expect(await screen.findByText("Mathematics")).toBeTruthy();
    expect(screen.queryByText("Loading subject")).toBeNull();
  });

  it("keeps the timetable working when one class's subjects fail to load", async () => {
    mockRequests({ failSubjectsFor: "class-b" });
    renderPage(reader);

    expect(await screen.findByText("Mathematics")).toBeTruthy();
    expect(await screen.findByText("Subject unavailable")).toBeTruthy();
    expect(screen.getByText("Grade 6 (West)")).toBeTruthy();
  });

  it("creates a lesson with the chosen class's own active subject offering", async () => {
    const requestsMade = mockRequests();
    renderPage(manager);
    await screen.findByText("Mathematics");

    fireEvent.click(emptySlotButtons()[0] as HTMLElement);
    const dialog = within(await screen.findByRole("dialog"));
    const subjectSelect = dialog.getByRole("combobox", { name: "Subject Offering" });
    await waitFor(() => expect(optionTexts(subjectSelect)).toEqual(["Mathematics", "Art"]));

    fireEvent.change(dialog.getByRole("combobox", { name: "Class" }), {
      target: { value: "class-b" },
    });
    await waitFor(() => expect(optionTexts(subjectSelect)).toEqual(["English"]));
    expect(optionTexts(dialog.getByRole("combobox", { name: "Stream (Optional)" }))).toEqual([
      "All streams / Whole class",
      "West",
    ]);
    // class-b's lists were already loaded for the grid: no second request.
    expect(classIdsRequested("/class-subjects").filter((id) => id === "class-b")).toHaveLength(1);

    fireEvent.click(dialog.getByRole("button", { name: "Save Lesson" }));
    await waitFor(() => expect(requestsMade.posts).toHaveLength(1));
    expect(requestsMade.posts[0]).toMatchObject({
      classId: "class-b",
      classSubjectAssignmentId: "cs-b-eng",
    });
  });

  it("explains and retries a subject-offering failure in the lesson dialog", async () => {
    // Fails for the grid and again when the dialog mounts (React Query retries errors on mount).
    mockRequests({ failSubjectsFor: "class-a", failSubjectTimes: 2 });
    renderPage(manager);
    expect(await screen.findByText("Subject unavailable")).toBeTruthy();

    fireEvent.click(emptySlotButtons()[0] as HTMLElement);
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Save Lesson" })).toHaveProperty("disabled", true);
    fireEvent.click(dialog.getByRole("button", { name: "Retry loading subjects" }));
    await waitFor(() =>
      expect(optionTexts(dialog.getByRole("combobox", { name: "Subject Offering" }))).toEqual([
        "Mathematics",
        "Art",
      ]),
    );
    expect(dialog.getByRole("button", { name: "Save Lesson" })).toHaveProperty("disabled", false);
  });

  it("keeps the Headteacher read-only", async () => {
    mockRequests();
    renderPage(reader);
    await waitFor(() => expect(screen.getByText("Grade 5 (East)")).toBeTruthy());

    expect(emptySlotButtons()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Save Lesson" })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([, init]) => (init?.method ?? "GET").toUpperCase() !== "GET"),
    ).toBe(false);
  });

  it("shows lessons as loading, not unavailable, while the year's classes load", async () => {
    const control = mockRequests({ holdClassesFor: "year-1" });
    renderPage(reader);

    await waitFor(() => expect(screen.getAllByText("Loading subject")).toHaveLength(2));
    expect(screen.getAllByText(/loading stream/).length).toBeGreaterThan(0);
    expect(screen.queryByText("Subject unavailable")).toBeNull();
    expect(screen.queryByText(/stream name unavailable/)).toBeNull();
    expect(requests("/class-subjects")).toHaveLength(0);

    control.release();
    expect(await screen.findByText("Mathematics")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Grade 5 (East)")).toBeTruthy());
  });

  it("keeps an edited lesson's own inactive offering instead of switching subject", async () => {
    const control = mockRequests({ inactiveLessonOffering: true });
    renderPage(manager);
    const card = (await screen.findByText("Geography")).closest("div.group");
    if (!(card instanceof HTMLElement)) throw new Error("Lesson card not found.");

    fireEvent.click(within(card).getByRole("button"));
    const dialog = within(await screen.findByRole("dialog"));
    const subjectSelect = dialog.getByRole("combobox", { name: "Subject Offering" });
    await waitFor(() =>
      expect(optionTexts(subjectSelect)).toEqual(["Mathematics", "Art", "Geography (inactive)"]),
    );
    expect((subjectSelect as HTMLSelectElement).value).toBe("cs-a-old");

    fireEvent.click(dialog.getByRole("button", { name: "Update Lesson" }));
    await waitFor(() => expect(control.patches).toHaveLength(1));
    expect(control.patches[0]).toMatchObject({
      classId: "class-a",
      classSubjectAssignmentId: "cs-a-old",
    });
  });
});
