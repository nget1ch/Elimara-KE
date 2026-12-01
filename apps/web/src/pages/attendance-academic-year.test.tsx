import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { AttendancePage } from "./attendance-page";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

// The planned Headteacher keys that reach the Attendance page (read-only).
const headteacher = [
  "attendance.register.read",
  "academics.configuration.read",
  "students.profile.read",
  "staff.profile.read",
  "timetable.read",
];
const operator = [...headteacher, "attendance.register.manage", "attendance.register.correct"];

// Returned in the API's default order (earliest start first), so `years[0]` is the oldest.
const years = [
  { id: "y2025", name: "2025", startsOn: "2025-01-06", endsOn: "2025-11-28", status: "ACTIVE" },
  { id: "y2026", name: "2026", startsOn: "2026-01-05", endsOn: "2026-11-27", status: "ACTIVE" },
  { id: "y2027", name: "2027", startsOn: "2027-01-04", endsOn: "2027-11-26", status: "ACTIVE" },
];

type Options = {
  yearList?: typeof years;
  failYearsOnce?: boolean;
  /** Holds the class list for this year until `release()` is called. */
  holdClassesFor?: string;
};

function mockRequests(options: Options = {}) {
  let failYears = options.failYearsOnce ?? false;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const posts: Array<Record<string, unknown>> = [];

  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), window.location.origin);
    const path = url.pathname;
    const method = (init?.method ?? "GET").toUpperCase();

    if (method === "POST" && path.endsWith("/attendance/registers")) {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      posts.push(body);
      return jsonResponse(201, {
        data: { id: "register-new", status: "OPEN", ...body },
      });
    }
    if (method !== "GET") return jsonResponse(405, { error: { message: "Unexpected write." } });

    if (path.endsWith("/academic-years")) {
      if (failYears) {
        failYears = false;
        return jsonResponse(503, { error: { message: "Academic years unavailable." } });
      }
      const list = options.yearList ?? years;
      return jsonResponse(200, { data: list, meta: { limit: 100, offset: 0, total: list.length } });
    }
    if (path.endsWith("/classes")) {
      const yearId = url.searchParams.get("academicYearId") ?? "";
      if (yearId === options.holdClassesFor) await held;
      const suffix = yearId.slice(1);
      return jsonResponse(200, {
        data: [
          {
            id: `class-${suffix}`,
            academicYearId: yearId,
            name: `Grade 5 (${suffix})`,
            status: "ACTIVE",
          },
        ],
        meta: { limit: 100, offset: 0, total: 1 },
      });
    }
    const timetables = path.match(/\/academic-years\/([^/]+)\/timetables$/);
    if (timetables) {
      return jsonResponse(200, {
        data: [
          { id: `tt-${timetables[1]}`, name: `${timetables[1]} timetable`, status: "PUBLISHED" },
        ],
      });
    }
    if (/\/timetables\/[^/]+\/lessons$/.test(path)) return jsonResponse(200, { data: [] });
    if (path.endsWith("/attendance/registers")) {
      return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
    }
    if (
      (path.endsWith("/streams") || path.endsWith("/class-subjects")) &&
      !url.searchParams.get("classId")
    ) {
      // The API requires a classId for these lists (school-configuration-router.ts).
      return jsonResponse(400, {
        error: { code: "VALIDATION_FAILED", message: "classId is required." },
      });
    }
    if (path.endsWith("/attendance/reasons") || path.endsWith("/timetable-periods")) {
      return jsonResponse(200, { data: [] });
    }
    return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
  });

  return { posts, release: () => release() };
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

const urls = () =>
  fetchMock.mock.calls.map(([input]) => new URL(String(input), window.location.origin));
const requestsTo = (pathEnd: string) => urls().filter((url) => url.pathname.endsWith(pathEnd));
const yearSelect = () =>
  screen.getByRole("combobox", { name: "Academic year" }) as HTMLSelectElement;
const classOptions = () =>
  within(screen.getByRole("combobox", { name: "Class Filter" }))
    .getAllByRole("option")
    .map((option) => option.textContent);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  // Only Date is faked, so request timing and waitFor keep using real timers.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 5, 10, 12, 0));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Attendance academic year selection", () => {
  it("selects the current academic year by default, not the first returned year", async () => {
    mockRequests();
    renderPage(headteacher);

    await waitFor(() => expect(yearSelect().value).toBe("y2026"));
    await waitFor(() => expect(classOptions()).toContain("Grade 5 (2026)"));
    expect(
      requestsTo("/classes").every((url) => url.searchParams.get("academicYearId") === "y2026"),
    ).toBe(true);
    expect(requestsTo("/terms")).toHaveLength(0);
  });

  it.each([
    ["the nearest upcoming year between years", new Date(2026, 11, 15, 12), "y2027"],
    ["the latest year when none is current or upcoming", new Date(2028, 2, 1, 12), "y2027"],
  ])("falls back to %s", async (_label, now, expected) => {
    vi.setSystemTime(now);
    mockRequests();
    renderPage(headteacher);

    await waitFor(() => expect(yearSelect().value).toBe(expected));
  });

  it("switches year and uses it for classes, timetables, and lessons", async () => {
    mockRequests();
    renderPage(headteacher);
    await waitFor(() => expect(classOptions()).toContain("Grade 5 (2026)"));

    fireEvent.change(yearSelect(), { target: { value: "y2027" } });
    await waitFor(() => expect(classOptions()).toContain("Grade 5 (2027)"));
    expect(classOptions()).not.toContain("Grade 5 (2026)");
    expect(requestsTo("/classes").at(-1)?.searchParams.get("academicYearId")).toBe("y2027");

    fireEvent.click(screen.getByRole("button", { name: /Timetable Lesson Attendance/ }));
    await waitFor(() => expect(requestsTo("/academic-years/y2027/timetables")).toHaveLength(1));
    await waitFor(() => expect(requestsTo("/timetables/tt-y2027/lessons")).toHaveLength(1));
    expect(requestsTo("/academic-years/y2026/timetables")).toHaveLength(0);
    expect(requestsTo("/academic-years/y2025/timetables")).toHaveLength(0);
  });

  it("never shows the previous year's classes while the new year loads", async () => {
    const requests = mockRequests({ holdClassesFor: "y2027" });
    renderPage(headteacher);
    await waitFor(() => expect(classOptions()).toContain("Grade 5 (2026)"));

    fireEvent.change(yearSelect(), { target: { value: "y2027" } });
    await waitFor(() => expect(yearSelect().value).toBe("y2027"));
    expect(classOptions()).toEqual(["All Classes"]);

    requests.release();
    await waitFor(() => expect(classOptions()).toEqual(["All Classes", "Grade 5 (2027)"]));
  });

  it("clears a class filter from the previous year when the year changes", async () => {
    mockRequests();
    renderPage(headteacher);
    await waitFor(() => expect(classOptions()).toContain("Grade 5 (2026)"));

    fireEvent.change(screen.getByRole("combobox", { name: "Class Filter" }), {
      target: { value: "class-2026" },
    });
    await waitFor(() =>
      expect(requestsTo("/attendance/registers").at(-1)?.searchParams.get("classId")).toBe(
        "class-2026",
      ),
    );

    fireEvent.change(yearSelect(), { target: { value: "y2027" } });
    expect(
      (screen.getByRole("combobox", { name: "Class Filter" }) as HTMLSelectElement).value,
    ).toBe("ALL");
    await waitFor(() =>
      expect(requestsTo("/attendance/registers").at(-1)?.searchParams.has("classId")).toBe(false),
    );
  });

  it("recovers from an academic-year loading failure with retry", async () => {
    mockRequests({ failYearsOnce: true });
    renderPage(headteacher);

    fireEvent.click(await screen.findByRole("button", { name: "Retry academic years" }));
    await waitFor(() => expect(yearSelect().value).toBe("y2026"));
    expect(requestsTo("/academic-years")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Retry academic years" })).toBeNull();
  });

  it("explains an empty academic-year list and requests no classes", async () => {
    mockRequests({ yearList: [] });
    renderPage(headteacher);

    expect(await screen.findByText(/No active academic year is configured/)).toBeTruthy();
    expect(yearSelect().disabled).toBe(true);
    expect(requestsTo("/classes")).toHaveLength(0);
  });

  it("keeps the Headteacher read-only", async () => {
    mockRequests();
    renderPage(headteacher);
    await waitFor(() => expect(yearSelect().value).toBe("y2026"));
    fireEvent.change(yearSelect(), { target: { value: "y2027" } });
    await waitFor(() => expect(classOptions()).toContain("Grade 5 (2027)"));

    expect(screen.queryByRole("button", { name: /New Attendance Register/ })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([, init]) => (init?.method ?? "GET").toUpperCase() !== "GET"),
    ).toBe(false);
  });

  it("creates registers for the selected year and keeps the choice after data refreshes", async () => {
    const requests = mockRequests();
    renderPage(operator);
    await waitFor(() => expect(classOptions()).toContain("Grade 5 (2026)"));

    fireEvent.change(yearSelect(), { target: { value: "y2027" } });
    await waitFor(() => expect(classOptions()).toContain("Grade 5 (2027)"));
    fireEvent.click(screen.getByRole("button", { name: /New Attendance Register/ }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(within(dialog).getByRole("combobox", { name: "Class" }))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toContain("Grade 5 (2027)");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create Register" }));

    await waitFor(() => expect(requests.posts).toHaveLength(1));
    expect(requests.posts[0]).toMatchObject({ academicYearId: "y2027", classId: "class-2027" });

    // A successful create refreshes every school query, including the year list.
    await waitFor(() => expect(requestsTo("/academic-years").length).toBeGreaterThan(1));
    expect(yearSelect().value).toBe("y2027");
  });

  it("makes no academic-year or class requests without academic configuration access", async () => {
    mockRequests();
    renderPage(["attendance.register.read"]);

    await waitFor(() => expect(requestsTo("/attendance/registers").length).toBeGreaterThan(0));
    expect(screen.queryByRole("combobox", { name: "Academic year" })).toBeNull();
    expect(requestsTo("/academic-years")).toHaveLength(0);
    expect(requestsTo("/classes")).toHaveLength(0);
    expect(urls().every((url) => url.pathname.startsWith("/api/v1/schools/school-1/"))).toBe(true);
  });

  it("makes no requests at all without attendance read access", () => {
    mockRequests();
    renderPage(["academics.configuration.read"]);

    expect(screen.getByText("Attendance access unavailable")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
