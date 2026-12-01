import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { AttendanceFollowUpSettingCard } from "./attendance-follow-up-setting";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
let saved = {
  absentDaysThreshold: 3,
  windowSchoolDays: 20,
  isDefault: true,
  updatedAt: null as string | null,
};

function renderCard(canUpdate: boolean) {
  useAuthMock.mockReturnValue({ school: { id: "school-1", name: "School", permissions: [] } });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AttendanceFollowUpSettingCard canUpdate={canUpdate} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  saved = { absentDaysThreshold: 3, windowSchoolDays: 20, isDefault: true, updatedAt: null };
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://local");
    if (!url.pathname.endsWith("/schools/school-1/attendance/follow-up-setting")) {
      return jsonResponse(404, { error: { message: "Unknown" } });
    }
    if (init?.method === "PUT") {
      const body = JSON.parse(String(init.body));
      if (body.absentDaysThreshold > body.windowSchoolDays) {
        return jsonResponse(400, {
          error: { code: "VALIDATION_FAILED", message: "The threshold cannot exceed the window." },
        });
      }
      saved = { ...body, isDefault: false, updatedAt: "2026-11-19T10:00:00.000Z" };
    }
    return jsonResponse(200, { data: saved });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Attendance follow-up setting (TD-9 Stage 3a)", () => {
  it("shows the approved default read-only without the update permission", async () => {
    renderCard(false);

    expect((await screen.findByTestId("attendance-follow-up-current")).textContent).toBe(
      "Absent on at least 3 of the last 20 school days (approved default).",
    );
    expect(screen.getByText("You have view-only access to this setting.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Save/ })).toBeNull();
  });

  it("saves a school-specific setting with the update permission", async () => {
    renderCard(true);
    await screen.findByTestId("attendance-follow-up-current");

    fireEvent.change(screen.getByLabelText("Absent school days"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Within the last school days"), {
      target: { value: "15" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save follow-up setting" }));

    await waitFor(() =>
      expect(screen.getByTestId("attendance-follow-up-current").textContent).toBe(
        "Absent on at least 4 of the last 15 school days (set by the school).",
      ),
    );
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({
      absentDaysThreshold: 4,
      windowSchoolDays: 15,
    });
  });

  it("shows the server's refusal of a threshold above the window", async () => {
    renderCard(true);
    await screen.findByTestId("attendance-follow-up-current");

    fireEvent.change(screen.getByLabelText("Absent school days"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Save follow-up setting" }));

    expect(await screen.findByText(/The threshold cannot exceed the window/)).toBeTruthy();
  });
});
