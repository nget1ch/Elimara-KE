import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { TimetablePage } from "./timetable-page";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

const reader = ["timetable.read", "academics.configuration.read", "staff.profile.read"];
const manager = [...reader, "timetable.manage", "timetable.publish"];

// Returned oldest first, so a "first returned year" default would pick 2025, not the current year.
const years = [
  { id: "y2025", name: "2025", startsOn: "2025-01-06", endsOn: "2025-11-28", status: "ACTIVE" },
  { id: "y2026", name: "2026", startsOn: "2026-01-05", endsOn: "2026-11-27", status: "ACTIVE" },
  { id: "y2027", name: "2027", startsOn: "2027-01-04", endsOn: "2027-11-26", status: "ACTIVE" },
];

function mockRequests({ holdYears = false } = {}) {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  fetchMock.mockImplementation(async (input, init) => {
    if ((init?.method ?? "GET").toUpperCase() !== "GET") {
      return jsonResponse(405, { error: { message: "Unexpected write." } });
    }
    const url = new URL(String(input), window.location.origin);
    const path = url.pathname;
    if (path.endsWith("/academic-years")) {
      if (holdYears) await held;
      return jsonResponse(200, { data: years, meta: { limit: 100, offset: 0, total: 3 } });
    }
    if (path.endsWith("/classes")) {
      if (!url.searchParams.get("academicYearId")) {
        return jsonResponse(400, { error: { message: "academicYearId is required." } });
      }
      return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
    }
    const timetables = path.match(/\/academic-years\/([^/]+)\/timetables$/);
    if (timetables) {
      const yearId = timetables[1];
      return jsonResponse(200, {
        data: [
          {
            id: `tt-${yearId}`,
            academicYearId: yearId,
            name: `Timetable for ${yearId}`,
            status: "DRAFT",
            publishedAt: null,
            createdAt: "2026-06-01T08:00:00.000Z",
            updatedAt: "2026-06-01T08:00:00.000Z",
          },
        ],
      });
    }
    return jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } });
  });
  return { release: () => release() };
}

function renderPage(permissions: string[]) {
  useAuthMock.mockReturnValue({ school: { id: "school-1", permissions } });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <TimetablePage />
    </QueryClientProvider>,
  );
  return queryClient;
}
const yearListRequests = () =>
  fetchMock.mock.calls.filter(([input]) =>
    new URL(String(input), window.location.origin).pathname.endsWith("/academic-years"),
  ).length;

const yearScopedPaths = () =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input), window.location.origin))
    .filter(
      (url) =>
        /\/academic-years\/[^/]+\/timetables$/.test(url.pathname) ||
        url.pathname.endsWith("/classes"),
    );
const timetableYearsRequested = () =>
  yearScopedPaths()
    .map((url) => url.pathname.match(/\/academic-years\/([^/]+)\/timetables$/)?.[1])
    .filter(Boolean);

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

describe("Timetable academic year selection", () => {
  it("defaults to the year containing today, not the first returned year", async () => {
    mockRequests();
    renderPage(reader);

    expect(await screen.findByText("Timetable for y2026 (draft)")).toBeTruthy();
    expect((screen.getByLabelText("Academic Year") as HTMLSelectElement).value).toBe("y2026");
    expect(timetableYearsRequested()).toEqual(["y2026"]);
    expect(
      yearScopedPaths()
        .filter((url) => url.pathname.endsWith("/classes"))
        .map((url) => url.searchParams.get("academicYearId")),
    ).toEqual(["y2026"]);
  });

  it("makes no year-scoped request before the academic year is known", async () => {
    const control = mockRequests({ holdYears: true });
    renderPage(reader);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(yearScopedPaths()).toHaveLength(0);

    control.release();
    expect(await screen.findByText("Timetable for y2026 (draft)")).toBeTruthy();
    expect(timetableYearsRequested()).toEqual(["y2026"]);
  });

  it("refreshes the timetables for a switched year and shows none of the previous year", async () => {
    mockRequests();
    renderPage(reader);
    await screen.findByText("Timetable for y2026 (draft)");

    fireEvent.change(screen.getByLabelText("Academic Year"), { target: { value: "y2027" } });

    expect(await screen.findByText("Timetable for y2027 (draft)")).toBeTruthy();
    expect(screen.queryByText("Timetable for y2026 (draft)")).toBeNull();
    expect((screen.getByLabelText("Academic Year") as HTMLSelectElement).value).toBe("y2027");
    expect(timetableYearsRequested()).toContain("y2027");
  });

  it("keeps the user's chosen year after the year list refreshes", async () => {
    mockRequests();
    const queryClient = renderPage(reader);
    await screen.findByText("Timetable for y2026 (draft)");

    fireEvent.change(screen.getByLabelText("Academic Year"), { target: { value: "y2025" } });
    expect(await screen.findByText("Timetable for y2025 (draft)")).toBeTruthy();

    // Refetching the year list must not reset the manual choice to the current-year default.
    const before = yearListRequests();
    await queryClient.invalidateQueries();
    await waitFor(() => expect(yearListRequests()).toBeGreaterThan(before));
    expect((screen.getByLabelText("Academic Year") as HTMLSelectElement).value).toBe("y2025");
    expect(screen.getByText("Timetable for y2025 (draft)")).toBeTruthy();
    expect(screen.queryByText("Timetable for y2026 (draft)")).toBeNull();
  });
});

describe("Timetable header wording", () => {
  it("describes the timetable as view-only for read-only viewers", async () => {
    mockRequests();
    renderPage(reader);

    expect(
      await screen.findByText(
        "View school periods, rooms, teacher availability windows, and weekly timetables.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/^Configure school periods/)).toBeNull();
  });

  it("keeps the configuration wording for timetable managers", async () => {
    mockRequests();
    renderPage(manager);

    expect(
      await screen.findByText(
        "Configure school periods, rooms, teacher availability windows, and interactive weekly timetables.",
      ),
    ).toBeTruthy();
  });
});
