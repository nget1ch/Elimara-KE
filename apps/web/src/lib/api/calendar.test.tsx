import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import {
  availableCalendarScopes,
  branchDiscoveryPath,
  type CalendarEventFields,
  calendarControls,
  calendarKey,
  calendarPath,
  eventFieldsProblem,
  eventListPath,
  schoolScope,
  useCalendarEvents,
  useCalendarTransition,
  useCreateCalendarEvent,
} from "./calendar";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
const north = { kind: "branch", branchId: "b-north" } as const;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  useAuthMock.mockReturnValue({ school: { id: "s-1", name: "School", permissions: [] } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("calendar URLs and cache keys", () => {
  it("builds school-scope and exact branch-scope paths", () => {
    expect(calendarPath("s-1", schoolScope, "/events")).toBe("/schools/s-1/calendar/events");
    expect(calendarPath("s-1", north, "/events/e 1/confirm")).toBe(
      "/schools/s-1/branches/b-north/calendar/events/e 1/confirm",
    );
    expect(calendarPath("s/1", { kind: "branch", branchId: "b?x" }, "")).toBe(
      "/schools/s%2F1/branches/b%3Fx/calendar",
    );
    expect(branchDiscoveryPath("s-1")).toBe("/schools/s-1/calendar/branches");
  });

  it("sends only the query parameters that are set", () => {
    expect(eventListPath("s-1", schoolScope, {})).toBe(
      "/schools/s-1/calendar/events?limit=100&offset=0",
    );
    expect(
      eventListPath("s-1", north, {
        from: "2026-12-01",
        to: "",
        category: "SPORTS",
        status: undefined,
        offset: 100,
      }),
    ).toBe(
      "/schools/s-1/branches/b-north/calendar/events?limit=100&offset=100&from=2026-12-01&category=SPORTS",
    );
  });

  it("keys caches by school and by exact scope", () => {
    expect(calendarKey("s-1")).toEqual(["school-data", "s-1", "calendar"]);
    expect(calendarKey("s-1", schoolScope, "events")).toEqual([
      "school-data",
      "s-1",
      "calendar",
      "school",
      "events",
    ]);
    expect(calendarKey("s-1", north)).toEqual(["school-data", "s-1", "calendar", "branch:b-north"]);
    expect(calendarKey("s-2", schoolScope)).not.toEqual(calendarKey("s-1", schoolScope));
  });
});

describe("calendarControls (presentation only)", () => {
  const read = ["calendar.read"];
  const deputy = ["calendar.read", "calendar.manage"];
  const head = ["calendar.read", "calendar.manage", "calendar.confirm"];
  const confirmOnly = ["calendar.read", "calendar.confirm"];

  it.each([
    // permissions, status, edit, returnsToDraft, confirm, cancel, checklist
    [read, "DRAFT", false, false, false, false, false],
    [read, "CONFIRMED", false, false, false, false, false],
    [deputy, "DRAFT", true, false, false, false, true],
    [deputy, "CONFIRMED", true, true, false, false, true],
    [deputy, "CANCELLED", false, false, false, false, false],
    [head, "DRAFT", true, false, true, true, true],
    [head, "CONFIRMED", true, false, false, true, true],
    [head, "CANCELLED", false, false, false, false, false],
    [confirmOnly, "CONFIRMED", true, false, false, true, false],
    [confirmOnly, "DRAFT", true, false, true, true, false],
  ] as const)("%j on %s", (permissions, status, edit, toDraft, confirm, cancel, checklist) => {
    expect(calendarControls(status, permissions)).toMatchObject({
      canEdit: edit,
      editReturnsToDraft: toDraft,
      canConfirm: confirm,
      canCancel: cancel,
      canManageChecklist: checklist,
    });
  });

  it("decides scope-level view and create from the scope's own permissions", () => {
    expect(calendarControls(null, deputy)).toMatchObject({ canView: true, canCreate: true });
    expect(calendarControls(null, confirmOnly)).toMatchObject({ canView: true, canCreate: false });
    expect(calendarControls(null, [])).toMatchObject({ canView: false, canCreate: false });
  });
});

describe("availableCalendarScopes", () => {
  const branch = (id: string, permissions: string[]) => ({ id, name: id, permissions });

  it("offers the school scope only with school-wide calendar.read", () => {
    expect(availableCalendarScopes(["timetable.read"], [])).toEqual([]);
    expect(availableCalendarScopes(["calendar.read", "timetable.read"], [])).toEqual([
      { scope: schoolScope, label: "Whole school", permissions: ["calendar.read"] },
    ]);
  });

  it("offers branches only as discovered, with their own permissions", () => {
    const scopes = availableCalendarScopes(
      ["calendar.read", "calendar.confirm"],
      [branch("North", ["calendar.read", "calendar.manage"]), branch("South", ["calendar.manage"])],
    );
    expect(scopes.map((option) => option.label)).toEqual(["Whole school", "Branch: North"]);
    // School-wide calendar.confirm is not applied to the branch.
    expect(scopes[1]?.permissions).toEqual(["calendar.read", "calendar.manage"]);
    // Branch grants never open the school scope.
    expect(availableCalendarScopes([], [branch("North", ["calendar.read"])])).toHaveLength(1);
  });
});

describe("eventFieldsProblem mirrors the server rules", () => {
  const fields = (overrides: Partial<CalendarEventFields> = {}): CalendarEventFields => ({
    category: "SPORTS",
    title: "Sports day",
    startsOn: "2026-12-01",
    endsOn: "2026-12-01",
    startsAt: null,
    endsAt: null,
    location: null,
    ...overrides,
  });

  it("accepts valid events and refuses each invalid case", () => {
    expect(eventFieldsProblem(fields())).toBeNull();
    expect(
      eventFieldsProblem(fields({ endsOn: "2026-12-02", startsAt: "15:00", endsAt: "09:00" })),
    ).toBeNull();
    expect(eventFieldsProblem(fields({ title: "  " }))).toMatch(/title/);
    expect(eventFieldsProblem(fields({ title: "x".repeat(121) }))).toMatch(/title/);
    expect(eventFieldsProblem(fields({ endsOn: "2026-11-30" }))).toMatch(/end date/);
    expect(eventFieldsProblem(fields({ startsAt: "24:00" }))).toMatch(/HH:mm/);
    expect(eventFieldsProblem(fields({ endsAt: "10:00" }))).toMatch(/needs a start time/);
    expect(eventFieldsProblem(fields({ startsAt: "10:00", endsAt: "10:00" }))).toMatch(/after/);
  });
});

describe("calendar hooks", () => {
  function wrapper() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return { client, Wrapper };
  }
  const event = { id: "e-1", status: "CONFIRMED" };

  it("posts to the scope and refetches only that scope's events", async () => {
    fetchMock.mockImplementation(async (_input, init) =>
      init?.method === "POST"
        ? jsonResponse(201, { data: event })
        : jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } }),
    );
    const { Wrapper } = wrapper();
    const { result } = renderHook(
      () => ({
        school: useCalendarEvents(schoolScope, {}),
        branch: useCalendarEvents(north, {}),
        create: useCreateCalendarEvent(north),
      }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.branch.isSuccess).toBe(true));
    await waitFor(() => expect(result.current.school.isSuccess).toBe(true));
    fetchMock.mockClear();

    await act(() =>
      result.current.create.mutateAsync({
        category: "SPORTS",
        title: "Sports day",
        startsOn: "2026-12-01",
        endsOn: "2026-12-01",
        startsAt: null,
        endsAt: null,
        location: null,
      }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const calls = fetchMock.mock.calls.map(([input, init]) => [
      init?.method,
      new URL(String(input), "http://local").pathname,
    ]);
    expect(calls).toEqual([
      ["POST", "/api/v1/schools/s-1/branches/b-north/calendar/events"],
      ["GET", "/api/v1/schools/s-1/branches/b-north/calendar/events"],
    ]);
  });

  it("refetches after a refused transition too, so a 409 shows the current status", async () => {
    fetchMock.mockImplementation(async (_input, init) =>
      init?.method === "POST"
        ? jsonResponse(409, { error: { code: "INVALID_STATE", message: "Already cancelled." } })
        : jsonResponse(200, { data: [], meta: { limit: 100, offset: 0, total: 0 } }),
    );
    const { Wrapper } = wrapper();
    const { result } = renderHook(
      () => ({
        list: useCalendarEvents(schoolScope, {}),
        confirm: useCalendarTransition(schoolScope, "confirm"),
      }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    fetchMock.mockClear();
    await act(async () => {
      await result.current.confirm.mutateAsync({ eventId: "e-1" }).catch(() => undefined);
    });
    await waitFor(() => expect(result.current.confirm.error).toMatchObject({ status: 409 }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(new URL(String(fetchMock.mock.calls[0]?.[0]), "http://local").pathname).toBe(
      "/api/v1/schools/s-1/calendar/events/e-1/confirm",
    );
  });
});
