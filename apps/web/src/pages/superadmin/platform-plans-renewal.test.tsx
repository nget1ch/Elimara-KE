import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformAccessProvider } from "@/components/superadmin/superadmin-access-gate";
import type { PlatformRole, PlatformSubscription } from "@/lib/api/platform-types";
import { jsonResponse } from "@/test-utils/mock-response";
import { PlatformPlansPage } from "./platform-plans-page";

const fetchMock = vi.fn<typeof fetch>();
const day = 86_400_000;
const plan = {
  id: "plan-1",
  code: "TERM",
  name: "Termly",
  description: null,
  entitlements: {},
  termLengthDays: 90,
  active: true,
  createdAt: "2026-10-20T00:00:00.000Z",
  updatedAt: "2026-10-20T00:00:00.000Z",
};
let subscriptions: PlatformSubscription[];

function subscription(overrides: Partial<PlatformSubscription>): PlatformSubscription {
  const termEnd = new Date(Date.now() + 30 * day).toISOString();
  return {
    id: "sub-1",
    schoolId: "school-1",
    schoolName: "North School",
    planId: plan.id,
    planCode: plan.code,
    planName: plan.name,
    entitlements: {},
    assignedByUserId: "admin-1",
    assignedAt: new Date(Date.now() - 60 * day).toISOString(),
    endedAt: null,
    termEndsAt: termEnd,
    graceEndsAt: new Date(Date.parse(termEnd) + 14 * day).toISOString(),
    state: "ACTIVE",
    ...overrides,
  };
}

function renewCalls() {
  return fetchMock.mock.calls.filter(
    ([input, init]) => String(input).endsWith("/subscription/renew") && init?.method === "POST",
  );
}

function renderPlans(role: PlatformRole) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformAccessProvider access={{ access: "platform", role }}>
          <PlatformPlansPage />
        </PlatformAccessProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

async function openHistory() {
  await screen.findByRole("option", { name: "North School" });
  fireEvent.change(screen.getByRole("combobox", { name: "School" }), {
    target: { value: "school-1" },
  });
  return screen.findByRole("table", { name: "School plan assignment history" });
}

beforeEach(() => {
  subscriptions = [subscription({})];
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes("/platform/plans?")) {
      return jsonResponse(200, { data: [plan], meta: { limit: 100, offset: 0, total: 1 } });
    }
    if (url.endsWith("/platform/schools?limit=25&offset=0")) {
      return jsonResponse(200, {
        data: [
          {
            id: "school-1",
            name: "North School",
            contactEmail: null,
            contactPhone: null,
            status: "ACTIVE",
            createdAt: "2026-10-20T00:00:00.000Z",
            updatedAt: "2026-10-20T00:00:00.000Z",
          },
        ],
        meta: { limit: 25, offset: 0, total: 1 },
      });
    }
    if (url.includes("/platform/schools/school-1/subscriptions")) {
      return jsonResponse(200, {
        data: subscriptions,
        meta: { limit: 25, offset: 0, total: subscriptions.length },
      });
    }
    if (url.endsWith("/platform/schools/school-1/subscription/renew") && init?.method === "POST") {
      const current = subscriptions[0] as PlatformSubscription;
      const newEnd = new Date(Date.parse(current.termEndsAt as string) + 90 * day).toISOString();
      const renewed = subscription({
        id: "sub-2",
        assignedAt: new Date().toISOString(),
        termEndsAt: newEnd,
        graceEndsAt: new Date(Date.parse(newEnd) + 14 * day).toISOString(),
      });
      subscriptions = [renewed, { ...current, endedAt: new Date().toISOString(), state: "ENDED" }];
      return jsonResponse(200, { data: renewed });
    }
    if (url.endsWith("/platform/subscription-policy")) {
      return jsonResponse(200, {
        data: {
          gracePeriodDays: 14,
          reminderDaysBeforeExpiry: [],
          remindOnExpiryDay: false,
          graceReminderIntervalDays: null,
          reminderDaysBeforeGraceEnd: [],
          updatedAt: null,
          updatedByUserId: null,
        },
      });
    }
    if (url.includes("/platform/payments?")) {
      return jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } });
    }
    // The payment ledger's own school picker is not under test here.
    return jsonResponse(500, { error: { code: "NOT_UNDER_TEST", message: url } });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Plan renewal on the Plans page", () => {
  it("shows the server's term state and dates for each assignment", async () => {
    renderPlans("PLATFORM_ADMINISTRATOR");
    const history = await openHistory();
    const row = within(history).getAllByRole("row")[1] as HTMLElement;
    expect(within(row).getByText("Active term")).toBeTruthy();
    expect(within(row).getByText(/^Ends/)).toBeTruthy();
    expect(within(row).getByText(/^Grace until/)).toBeTruthy();
  });

  it("asks for confirmation, renews through the server and shows the new term", async () => {
    renderPlans("PLATFORM_ADMINISTRATOR");
    await openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Renew term" }));
    const dialog = screen.getByRole("dialog", { name: "Renew subscription term" });
    expect(dialog.textContent).toContain("does not record a payment");
    expect(renewCalls()).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm renewal" }));
    expect(await screen.findByText(/^Subscription renewed\. The new term ends/)).toBeTruthy();
    expect(renewCalls()).toHaveLength(1);
    expect(String(renewCalls()[0]?.[0])).toContain("/platform/schools/school-1/subscription/renew");
    expect(screen.queryByRole("dialog")).toBeNull();
    const history = screen.getByRole("table", { name: "School plan assignment history" });
    expect((await within(history).findAllByText("Ended")).length).toBeGreaterThan(0);
  });

  it("cancels without renewing and keeps the dialog open on a refusal", async () => {
    renderPlans("PLATFORM_ADMINISTRATOR");
    await openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Renew term" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(renewCalls()).toHaveLength(0);

    fetchMock.mockImplementationOnce(async () =>
      jsonResponse(409, {
        error: { code: "CONFLICT", message: "The current plan is no longer active." },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Renew term" }));
    const dialog = screen.getByRole("dialog", { name: "Renew subscription term" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm renewal" }));
    expect(await within(dialog).findByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/^Subscription renewed/)).toBeNull();
  });

  it("offers no renewal for open-ended assignments or to Owners", async () => {
    subscriptions = [subscription({ termEndsAt: null, graceEndsAt: null, state: "OPEN_ENDED" })];
    const view = renderPlans("PLATFORM_ADMINISTRATOR");
    const history = await openHistory();
    expect(within(history).getByText("Open-ended: no end date")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Renew term" })).toBeNull();
    view.unmount();

    subscriptions = [subscription({})];
    renderPlans("PLATFORM_OWNER");
    await openHistory();
    expect(screen.queryByRole("button", { name: "Renew term" })).toBeNull();
  });
});
