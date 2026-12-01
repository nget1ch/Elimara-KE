import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformSchool } from "@/lib/api/platform-types";
import {
  fetchAllSchools,
  IncompleteSchoolListError,
  limitGrowthRange,
  monthlySchoolGrowth,
} from "@/lib/platform-growth";
import { jsonResponse } from "@/test-utils/mock-response";
import { PlatformPerformanceChart } from "./platform-performance-chart";

const now = new Date("2026-11-15T12:00:00.000Z");

function school(index: number, createdAt: string): PlatformSchool {
  return {
    id: `school-${index}`,
    name: `School ${index}`,
    contactEmail: null,
    contactPhone: null,
    status: "ACTIVE",
    createdAt,
    updatedAt: createdAt,
  };
}

const fetchMock = vi.fn<typeof fetch>();
let schools: PlatformSchool[] = [];
let totalOverride: ((offset: number) => number) | null = null;

function serve(input: RequestInfo | URL) {
  const url = new URL(String(input), "http://local");
  if (url.pathname !== "/api/v1/platform/schools") {
    return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Unexpected" } });
  }
  const limit = Number(url.searchParams.get("limit"));
  const offset = Number(url.searchParams.get("offset"));
  return jsonResponse(200, {
    data: schools.slice(offset, offset + limit),
    meta: { limit, offset, total: totalOverride ? totalOverride(offset) : schools.length },
  });
}

function renderChart(canReadSchools = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformPerformanceChart canReadRevenue={false} canReadSchools={canReadSchools} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  schools = [];
  totalOverride = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input) => Promise.resolve(serve(input)));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("monthlySchoolGrowth", () => {
  it("counts cumulative registrations at the end of each month, including empty months", () => {
    const points = monthlySchoolGrowth(
      ["2026-08-03T10:00:00Z", "2026-08-29T10:00:00Z", "2026-10-31T23:59:59Z", "bad-date"],
      now,
    );
    expect(points.map((point) => [point.month, point.added, point.total])).toEqual([
      ["2026-08", 2, 2],
      ["2026-09", 0, 2],
      ["2026-10", 1, 3],
      ["2026-11", 0, 3],
    ]);
  });

  it("returns nothing when there are no schools", () => {
    expect(monthlySchoolGrowth([], now)).toEqual([]);
  });

  it("limits the range to the most recent months", () => {
    const points = monthlySchoolGrowth(["2025-01-10T00:00:00Z"], now);
    expect(points).toHaveLength(23);
    expect(limitGrowthRange(points, "6").map((point) => point.month)).toEqual([
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(limitGrowthRange(points, "all")).toHaveLength(23);
  });

  it("covers the full 6- and 12-month window when history is shorter, without inventing schools", () => {
    const points = monthlySchoolGrowth(
      ["2026-10-05T00:00:00Z", "2026-10-20T00:00:00Z", "2026-11-02T00:00:00Z"],
      now,
    );
    expect(points.map((point) => point.month)).toEqual(["2026-10", "2026-11"]);
    const year = limitGrowthRange(points, "12");
    expect(year.map((point) => point.month)).toEqual([
      "2025-12",
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(year.map((point) => point.total)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3]);
    expect(year.reduce((sum, point) => sum + point.added, 0)).toBe(3);
    expect(limitGrowthRange(points, "6").map((point) => point.total)).toEqual([0, 0, 0, 0, 2, 3]);
    expect(limitGrowthRange(points, "all")).toHaveLength(2);
    expect(limitGrowthRange([], "12")).toEqual([]);
  });

  it("pads across a year boundary", () => {
    const points = monthlySchoolGrowth(["2026-01-10T00:00:00Z"], new Date("2026-02-01T00:00:00Z"));
    expect(limitGrowthRange(points, "6").map((point) => point.month)).toEqual([
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
  });

  it("keeps schools created after the browser's clock", () => {
    const points = monthlySchoolGrowth(
      ["2026-11-02T00:00:00Z", "2026-12-01T00:00:30Z"],
      new Date("2026-11-30T23:59:00Z"),
    );
    expect(points.map((point) => [point.month, point.total])).toEqual([
      ["2026-11", 1],
      ["2026-12", 2],
    ]);
  });
});

describe("fetchAllSchools", () => {
  it("reads every page and verifies the total", async () => {
    schools = Array.from({ length: 150 }, (_, index) => school(index, "2026-01-01T00:00:00Z"));
    const result = await fetchAllSchools(new AbortController().signal);
    expect(result).toHaveLength(150);
    expect(
      fetchMock.mock.calls.map(([input]) =>
        new URL(String(input), "http://l").searchParams.get("offset"),
      ),
    ).toEqual(["0", "100"]);
  });

  it("refuses a list that changed while it was read", async () => {
    schools = Array.from({ length: 150 }, (_, index) => school(index, "2026-01-01T00:00:00Z"));
    totalOverride = (offset) => (offset === 0 ? 150 : 151);
    await expect(fetchAllSchools(new AbortController().signal)).rejects.toBeInstanceOf(
      IncompleteSchoolListError,
    );
  });

  it("refuses to read more schools than it can chart completely", async () => {
    schools = [school(1, "2026-01-01T00:00:00Z")];
    totalOverride = () => 5001;
    await expect(fetchAllSchools(new AbortController().signal)).rejects.toMatchObject({
      reason: "too-many",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("PlatformPerformanceChart", () => {
  it("charts real registrations with a legend, data table and unavailable revenue", async () => {
    schools = [
      school(1, "2026-09-02T00:00:00Z"),
      school(2, "2026-10-12T00:00:00Z"),
      school(3, "2026-10-20T00:00:00Z"),
    ];
    renderChart();
    const table = await screen.findByRole("table", { name: "Schools registered by month" });
    const allRows = within(table).getAllByRole("row").slice(1);
    const values = allRows.map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    );
    // The default 12-month window: nine months before the first registration, then real data.
    expect(values).toHaveLength(12);
    expect(values.slice(0, 9).every(([total, added]) => total === "0" && added === "0")).toBe(true);
    expect(within(allRows[0] as HTMLElement).getByRole("rowheader").textContent).toBe("Dec 2025");
    const rows = allRows.slice(-3);
    expect(values.slice(-3)).toEqual([
      ["1", "1"],
      ["3", "2"],
      ["3", "0"],
    ]);
    expect(rows.map((row) => within(row).getByRole("rowheader").textContent)).toEqual([
      expect.stringMatching(/^Sept? 2026$/),
      "Oct 2026",
      "Nov 2026",
    ]);
    const legend = screen.getByRole("list", { name: "Chart legend" });
    expect(within(legend).getByText("Schools registered (cumulative)")).toBeTruthy();
    expect(within(legend).getByText("Revenue: recorded payments, below")).toBeTruthy();
    expect(screen.getByText("Revenue unavailable for your role")).toBeTruthy();
  });

  it("shows a tooltip for a focused month", async () => {
    schools = [school(1, "2026-10-12T00:00:00Z"), school(2, "2026-10-20T00:00:00Z")];
    renderChart();
    const point = await screen.findByRole("button", {
      name: /2 schools registered in total, 2 new/,
    });
    fireEvent.focus(point);
    const tooltip = screen
      .getAllByRole("status")
      .find((element) => element.textContent?.includes("schools registered")) as HTMLElement;
    expect(tooltip.textContent).toContain("2 schools registered");
    expect(tooltip.textContent).toContain("2 new this month");
    fireEvent.blur(point);
    expect(
      screen
        .queryAllByRole("status")
        .some((element) => element.textContent?.includes("schools registered")),
    ).toBe(false);
  });

  it("changes the time range", async () => {
    schools = [school(1, "2024-01-15T00:00:00Z")];
    renderChart();
    const table = await screen.findByRole("table", { name: "Schools registered by month" });
    expect(within(table).getAllByRole("row")).toHaveLength(13);
    fireEvent.click(screen.getByRole("button", { name: "6 months" }));
    expect(within(table).getAllByRole("row")).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "All time" }));
    expect(within(table).getAllByRole("row")).toHaveLength(36);
    expect(screen.getByRole("button", { name: "All time" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("requests nothing for a role without Schools access", () => {
    renderChart(false);
    expect(screen.getByText("School growth unavailable")).toBeTruthy();
    expect(screen.getByText("Revenue unavailable for your role")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows an empty history when no schools exist", async () => {
    renderChart();
    expect(await screen.findByText("No registration history")).toBeTruthy();
  });

  it("draws every month of the selected range for a short history", async () => {
    schools = [school(1, "2026-10-12T00:00:00Z"), school(2, "2026-11-03T00:00:00Z")];
    renderChart();
    const table = await screen.findByRole("table", { name: "Schools registered by month" });
    expect(within(table).getAllByRole("row")).toHaveLength(13);
    expect(screen.getAllByRole("button", { name: /schools registered in total/ })).toHaveLength(12);
    fireEvent.click(screen.getByRole("button", { name: "6 months" }));
    expect(within(table).getAllByRole("row")).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "All time" }));
    expect(within(table).getAllByRole("row")).toHaveLength(3);
  });

  it("shows a retryable error, not zero registrations or zero revenue, when loading fails", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(500, { error: { code: "INTERNAL", message: "Unavailable" } }),
    );
    renderChart();
    expect(await screen.findByRole("button", { name: /retry/i })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("img", { name: "Schools registered over time" })).toBeNull();
    expect(screen.queryByText("No registration history")).toBeNull();
    expect(screen.getByText("Revenue unavailable for your role")).toBeTruthy();
    expect(screen.queryByText(/revenue[^.]*\b0\b/i)).toBeNull();

    fetchMock.mockImplementation((input) => Promise.resolve(serve(input)));
    schools = [school(1, "2026-10-12T00:00:00Z")];
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByRole("table", { name: "Schools registered by month" })).toBeTruthy();
  });

  it("does not chart a list that changed while loading", async () => {
    schools = Array.from({ length: 150 }, (_, index) => school(index, "2026-01-01T00:00:00Z"));
    totalOverride = (offset) => (offset === 0 ? 150 : 149);
    renderChart();
    expect(await screen.findByRole("button", { name: /retry/i })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
