import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import {
  PlatformSubscriptionPolicy,
  subscriptionReminderDeliveryMessage,
  validateSubscriptionPolicy,
} from "./platform-subscription-policy";

const fetchMock = vi.fn<typeof fetch>();
const savedPolicy = {
  gracePeriodDays: 14,
  reminderDaysBeforeExpiry: [30, 7],
  remindOnExpiryDay: true,
  graceReminderIntervalDays: 5,
  reminderDaysBeforeGraceEnd: [3],
  updatedAt: "2026-11-12T10:00:00.000Z",
  updatedByUserId: "admin-1",
};

function renderPolicy(canEdit: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformSubscriptionPolicy canEdit={canEdit} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function putCalls() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_input, init) =>
    init?.method === "PUT"
      ? jsonResponse(200, {
          data: { ...JSON.parse(String(init.body)), updatedAt: "2026-11-13T00:00:00.000Z" },
        })
      : jsonResponse(200, { data: savedPolicy }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("validateSubscriptionPolicy", () => {
  const base = {
    gracePeriodDays: "14",
    reminderDaysBeforeExpiry: "7, 30",
    remindOnExpiryDay: false,
    graceReminderIntervalDays: "",
    reminderDaysBeforeGraceEnd: "3",
  };

  it("normalizes valid input", () => {
    expect(validateSubscriptionPolicy(base)).toEqual({
      gracePeriodDays: 14,
      reminderDaysBeforeExpiry: [30, 7],
      remindOnExpiryDay: false,
      graceReminderIntervalDays: null,
      reminderDaysBeforeGraceEnd: [3],
    });
  });

  it("rejects the same mistakes the server rejects", () => {
    expect(validateSubscriptionPolicy({ ...base, gracePeriodDays: "91" })).toMatch(/0 to 90/);
    expect(validateSubscriptionPolicy({ ...base, reminderDaysBeforeExpiry: "7, 7" })).toMatch(
      /repeated/,
    );
    expect(validateSubscriptionPolicy({ ...base, reminderDaysBeforeExpiry: "x" })).toMatch(
      /whole numbers/,
    );
    expect(validateSubscriptionPolicy({ ...base, gracePeriodDays: "0" })).toMatch(
      /need a grace period/,
    );
    expect(validateSubscriptionPolicy({ ...base, reminderDaysBeforeGraceEnd: "14" })).toMatch(
      /within the grace period/,
    );
  });
});

describe("PlatformSubscriptionPolicy", () => {
  it("shows Owners the saved policy read-only, with honest delivery wording", async () => {
    renderPolicy(false);
    const section = await screen.findByRole("region", { name: "Subscription policy" });
    expect(await within(section).findByText("14 days")).toBeTruthy();
    expect(within(section).getByText("30, 7")).toBeTruthy();
    expect(within(section).getByText("Every 5 days")).toBeTruthy();
    expect(within(section).getByText("Read only")).toBeTruthy();
    expect(within(section).queryAllByRole("textbox")).toHaveLength(0);
    expect(within(section).queryByRole("button")).toBeNull();
    expect(section.textContent).toContain(subscriptionReminderDeliveryMessage);
    expect(section.textContent).toContain("never changes a school's status");
  });

  it("validates, confirms and saves, then shows the server's saved values", async () => {
    renderPolicy(true);
    const grace = await screen.findByLabelText("Grace period (days)");
    expect((grace as HTMLInputElement).value).toBe("14");

    fireEvent.change(grace, { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: "Review policy changes" }));
    expect(screen.getByRole("alert").textContent).toContain("0 to 90");
    expect(putCalls()).toHaveLength(0);

    fireEvent.change(grace, { target: { value: "21" } });
    fireEvent.click(screen.getByRole("button", { name: "Review policy changes" }));
    const dialog = screen.getByRole("dialog", { name: "Save subscription policy?" });
    expect(within(dialog).getByText("21 days")).toBeTruthy();
    expect(putCalls()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save policy" }));

    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      expect.stringContaining("Subscription policy saved"),
    );
    expect(JSON.parse(String(putCalls()[0]?.[1]?.body))).toEqual({
      gracePeriodDays: 21,
      reminderDaysBeforeExpiry: [30, 7],
      remindOnExpiryDay: true,
      graceReminderIntervalDays: 5,
      reminderDaysBeforeGraceEnd: [3],
    });
  });

  it("keeps the dialog open and reports a refused save", async () => {
    fetchMock.mockImplementation(async (_input, init) =>
      init?.method === "PUT"
        ? jsonResponse(403, { error: { code: "FORBIDDEN", message: "Not allowed" } })
        : jsonResponse(200, { data: savedPolicy }),
    );
    renderPolicy(true);
    await screen.findByLabelText("Grace period (days)");
    fireEvent.click(screen.getByRole("button", { name: "Review policy changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Save policy" }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/Subscription policy saved/)).toBeNull();
  });

  it("shows a retryable error instead of default values when the policy cannot load", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { error: { code: "X", message: "Down" } }));
    renderPolicy(false);
    expect(await screen.findByRole("button", { name: /retry/i })).toBeTruthy();
    expect(screen.queryByText("14 days")).toBeNull();
    expect(screen.queryByText(/defaults apply/)).toBeNull();
  });
});
