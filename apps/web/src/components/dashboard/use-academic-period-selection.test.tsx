import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import {
  type AcademicPeriodOption,
  chooseDefaultPeriod,
  deviceToday,
  useAcademicPeriodSelection,
} from "./use-academic-period-selection";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const urls = () => fetchMock.mock.calls.map(([input]) => new URL(String(input), "http://local"));

beforeEach(() => {
  useAuthMock.mockReturnValue({ school: { id: "school-1", name: "School", permissions: [] } });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input), "http://local");
    if (url.pathname.endsWith("/academic-years")) {
      return jsonResponse(200, {
        data: [
          { id: "year-1", name: "2026", status: "ACTIVE" },
          { id: "year-2", name: "2027", status: "ACTIVE" },
        ],
        meta: { total: 2, limit: 100, offset: 0 },
      });
    }
    const year = url.searchParams.get("academicYearId");
    return jsonResponse(200, {
      data: [
        { id: `${year}-term-1`, name: "Term 1", status: "ACTIVE" },
        { id: `${year}-term-2`, name: "Term 2", status: "ACTIVE" },
      ],
      meta: { total: 2, limit: 100, offset: 0 },
    });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useAcademicPeriodSelection", () => {
  it("uses the existing requests and selects the first returned year and term", async () => {
    const { result } = renderHook(() => useAcademicPeriodSelection(true), { wrapper });

    await waitFor(() => expect(result.current.selectedTermId).toBe("year-1-term-1"));
    expect(result.current.selectedYearId).toBe("year-1");
    expect(result.current.selectedYear?.name).toBe("2026");
    expect(result.current.selectedTerm?.name).toBe("Term 1");

    const [years, terms] = urls();
    expect(years?.pathname).toBe("/api/v1/schools/school-1/academic-years");
    expect(Object.fromEntries(years?.searchParams ?? [])).toEqual({
      limit: "100",
      offset: "0",
      status: "ACTIVE",
    });
    expect(terms?.pathname).toBe("/api/v1/schools/school-1/terms");
    expect(Object.fromEntries(terms?.searchParams ?? [])).toEqual({
      academicYearId: "year-1",
      limit: "100",
      status: "ACTIVE",
    });
  });

  it("resets the term to the new year's first term when the year changes", async () => {
    const { result } = renderHook(() => useAcademicPeriodSelection(true), { wrapper });
    await waitFor(() => expect(result.current.selectedTermId).toBe("year-1-term-1"));

    act(() => result.current.selectTerm("year-1-term-2"));
    expect(result.current.selectedTermId).toBe("year-1-term-2");

    act(() => result.current.selectYear("year-2"));
    await waitFor(() => expect(result.current.selectedTermId).toBe("year-2-term-1"));
    expect(result.current.selectedYearId).toBe("year-2");
  });

  it("retries a failed academic-year list on its own", async () => {
    const succeed = fetchMock.getMockImplementation();
    let yearCalls = 0;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).includes("/academic-years")) {
        yearCalls += 1;
        if (yearCalls === 1) {
          return jsonResponse(503, { error: { message: "Years unavailable" } });
        }
      }
      return succeed?.(input, init) ?? jsonResponse(500, {});
    });
    const { result } = renderHook(() => useAcademicPeriodSelection(true), { wrapper });

    await waitFor(() => expect(result.current.yearsQuery.isError).toBe(true));
    expect(result.current.selectedYearId).toBe("");
    expect(urls().filter((url) => url.pathname.endsWith("/terms"))).toHaveLength(0);

    act(() => result.current.retryYears());
    await waitFor(() => expect(result.current.selectedTermId).toBe("year-1-term-1"));
    expect(yearCalls).toBe(2);
    expect(result.current.yearsQuery.isError).toBe(false);
  });

  it("retries a failed term list on its own and keeps the selected year", async () => {
    const succeed = fetchMock.getMockImplementation();
    let year2TermCalls = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/terms") && url.searchParams.get("academicYearId") === "year-2") {
        year2TermCalls += 1;
        if (year2TermCalls === 1) {
          return jsonResponse(503, { error: { message: "Terms unavailable" } });
        }
      }
      return succeed?.(input, init) ?? jsonResponse(500, {});
    });
    const { result } = renderHook(() => useAcademicPeriodSelection(true), { wrapper });
    await waitFor(() => expect(result.current.selectedTermId).toBe("year-1-term-1"));

    act(() => result.current.selectYear("year-2"));
    await waitFor(() => expect(result.current.termsQuery.isError).toBe(true));
    expect(result.current.selectedYearId).toBe("year-2");
    expect(result.current.selectedTermId).toBe("");

    act(() => result.current.retryTerms());
    await waitFor(() => expect(result.current.selectedTermId).toBe("year-2-term-1"));
    expect(result.current.selectedYearId).toBe("year-2");
    expect(year2TermCalls).toBe(2);
    expect(urls().filter((url) => url.pathname.endsWith("/academic-years"))).toHaveLength(1);
  });

  it("makes no request when disabled", async () => {
    const { result } = renderHook(() => useAcademicPeriodSelection(false), { wrapper });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.selectedYearId).toBe("");
    expect(result.current.selectedTermId).toBe("");
  });
});

const period = (id: string, startsOn: string, endsOn: string): AcademicPeriodOption => ({
  id,
  name: id,
  status: "ACTIVE",
  startsOn,
  endsOn,
});
const years = [
  period("y2025", "2025-01-06", "2025-11-28"),
  period("y2026", "2026-01-05", "2026-11-27"),
  period("y2027", "2027-01-04", "2027-11-26"),
];
const terms2026 = [
  period("t1", "2026-01-05", "2026-04-02"),
  period("t2", "2026-04-27", "2026-08-07"),
  period("t3", "2026-08-31", "2026-10-30"),
];

describe("chooseDefaultPeriod", () => {
  it("chooses the year and term containing today", () => {
    expect(chooseDefaultPeriod(years, "2026-06-10")?.id).toBe("y2026");
    expect(chooseDefaultPeriod(terms2026, "2026-06-10")?.id).toBe("t2");
    expect(chooseDefaultPeriod(terms2026, "2026-01-05")?.id).toBe("t1");
    expect(chooseDefaultPeriod(terms2026, "2026-10-30")?.id).toBe("t3");
  });

  it("chooses the nearest upcoming term when no term contains today", () => {
    expect(chooseDefaultPeriod(terms2026, "2026-04-15")?.id).toBe("t2");
    expect(chooseDefaultPeriod(terms2026, "2026-08-20")?.id).toBe("t3");
  });

  it("chooses the latest term when no term is current or upcoming", () => {
    expect(chooseDefaultPeriod(terms2026, "2026-11-15")?.id).toBe("t3");
  });

  it("chooses the nearest upcoming year when no year contains today", () => {
    expect(chooseDefaultPeriod(years, "2026-12-15")?.id).toBe("y2027");
    expect(chooseDefaultPeriod(years, "2024-06-01")?.id).toBe("y2025");
  });

  it("chooses the latest year when no year is current or upcoming", () => {
    expect(chooseDefaultPeriod(years, "2028-03-01")?.id).toBe("y2027");
  });

  it("does not depend on the order the API returns", () => {
    expect(chooseDefaultPeriod([...terms2026].reverse(), "2026-04-15")?.id).toBe("t2");
    expect(chooseDefaultPeriod([...years].reverse(), "2028-03-01")?.id).toBe("y2027");
  });

  it("returns nothing for an empty list and keeps the first period when dates are missing", () => {
    expect(chooseDefaultPeriod([], "2026-06-10")).toBeUndefined();
    const undated = [
      { id: "a", name: "A", status: "ACTIVE" as const },
      { id: "b", name: "B", status: "ACTIVE" as const },
    ];
    expect(chooseDefaultPeriod(undated, "2026-06-10")?.id).toBe("a");
  });

  it("formats the device calendar date without timezone conversion", () => {
    expect(deviceToday(new Date(2026, 5, 9, 23, 59))).toBe("2026-06-09");
    expect(deviceToday(new Date(2026, 0, 1, 0, 0))).toBe("2026-01-01");
  });
});

describe("useAcademicPeriodSelection default selection", () => {
  function respondWith(yearList: AcademicPeriodOption[], termsByYear: Record<string, unknown[]>) {
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/academic-years")) {
        return jsonResponse(200, {
          data: yearList,
          meta: { total: yearList.length, limit: 100, offset: 0 },
        });
      }
      const termList = termsByYear[url.searchParams.get("academicYearId") ?? ""] ?? [];
      return jsonResponse(200, {
        data: termList,
        meta: { total: termList.length, limit: 100, offset: 0 },
      });
    });
  }

  it("selects the current year and current term", async () => {
    respondWith(years, { y2026: terms2026 });
    const { result } = renderHook(() => useAcademicPeriodSelection(true, { today: "2026-06-10" }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.selectedTermId).toBe("t2"));
    expect(result.current.selectedYearId).toBe("y2026");
  });

  it("selects a year only, with no term request, when terms are not needed", async () => {
    respondWith(years, { y2026: terms2026 });
    const { result } = renderHook(
      () => useAcademicPeriodSelection(true, { today: "2026-06-10", terms: false }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.selectedYearId).toBe("y2026"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(urls().filter((url) => url.pathname.endsWith("/terms"))).toHaveLength(0);
    expect(result.current.selectedTermId).toBe("");
  });

  it("selects the upcoming term of the current year between terms", async () => {
    respondWith(years, { y2026: terms2026 });
    const { result } = renderHook(() => useAcademicPeriodSelection(true, { today: "2026-04-15" }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.selectedTermId).toBe("t2"));
    expect(result.current.selectedYearId).toBe("y2026");
  });

  it("keeps the existing empty state when no periods exist", async () => {
    respondWith([], {});
    const { result } = renderHook(() => useAcademicPeriodSelection(true, { today: "2026-06-10" }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.yearsQuery.isPending).toBe(false));
    expect(result.current.selectedYearId).toBe("");
    expect(result.current.selectedTermId).toBe("");
    expect(urls().filter((url) => url.pathname.endsWith("/terms"))).toHaveLength(0);
  });

  it("keeps a manual year and term through refetches and retries", async () => {
    respondWith(years, {
      y2026: terms2026,
      y2027: [period("u1", "2027-01-04", "2027-04-01"), period("u2", "2027-04-26", "2027-08-06")],
    });
    const { result } = renderHook(() => useAcademicPeriodSelection(true, { today: "2026-06-10" }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.selectedTermId).toBe("t2"));

    act(() => result.current.selectYear("y2027"));
    await waitFor(() => expect(result.current.selectedTermId).toBe("u1"));
    act(() => result.current.selectTerm("u2"));

    act(() => result.current.retryYears());
    act(() => result.current.retryTerms());
    await waitFor(() => expect(result.current.yearsQuery.isFetching).toBe(false));
    await waitFor(() => expect(result.current.termsQuery.isFetching).toBe(false));

    expect(urls().filter((url) => url.pathname.endsWith("/academic-years"))).toHaveLength(2);
    expect(result.current.selectedYearId).toBe("y2027");
    expect(result.current.selectedTermId).toBe("u2");
  });

  it("falls back to the default when the chosen period is no longer returned", async () => {
    let yearList = years;
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/academic-years")) {
        return jsonResponse(200, { data: yearList, meta: { total: yearList.length } });
      }
      return jsonResponse(200, { data: [], meta: { total: 0 } });
    });
    const { result } = renderHook(() => useAcademicPeriodSelection(true, { today: "2026-06-10" }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.selectedYearId).toBe("y2026"));
    act(() => result.current.selectYear("y2027"));
    expect(result.current.selectedYearId).toBe("y2027");

    yearList = years.filter((year) => year.id !== "y2027");
    act(() => result.current.retryYears());

    await waitFor(() => expect(result.current.selectedYearId).toBe("y2026"));
  });
});
