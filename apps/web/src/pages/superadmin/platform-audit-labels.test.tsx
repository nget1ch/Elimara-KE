import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformAccessProvider } from "@/components/superadmin/superadmin-access-gate";
import { jsonResponse } from "@/test-utils/mock-response";
import { auditEventLabel, PlatformAuditPage } from "./platform-audit-page";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(
    jsonResponse(200, {
      data: [
        {
          id: "event-1",
          actorUserId: "operator-1",
          eventType: "PLATFORM_SCHOOL_STATUS_CHANGED",
          outcome: "SUCCESS",
          requestId: "request-1",
          occurredAt: "2026-11-12T10:00:00.000Z",
          metadata: { schoolId: "school-1", from: "ACTIVE", to: "SUSPENDED", reason: "secret" },
        },
        {
          id: "event-2",
          actorUserId: null,
          eventType: "PLATFORM_FUTURE_EVENT",
          outcome: "FAILURE",
          requestId: null,
          occurredAt: "2026-11-12T09:00:00.000Z",
          metadata: {},
        },
      ],
      meta: { limit: 25, offset: 0, total: 2 },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderAudit() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformAccessProvider access={{ access: "platform", role: "PLATFORM_OWNER" }}>
          <PlatformAuditPage />
        </PlatformAccessProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("platform audit action labels", () => {
  it("names known events and leaves unknown event types unchanged", () => {
    expect(auditEventLabel("PLATFORM_SUBSCRIPTION_ENDED")).toBe("Plan assignment ended");
    expect(auditEventLabel("PLATFORM_FUTURE_EVENT")).toBe("PLATFORM_FUTURE_EVENT");
  });

  it("shows readable actions with the raw code and searches on the server", async () => {
    renderAudit();
    const row = await screen.findByRole("rowheader", { name: /School status changed/ });
    expect(row.textContent).toContain("PLATFORM_SCHOOL_STATUS_CHANGED");
    expect(screen.getByRole("rowheader", { name: "PLATFORM_FUTURE_EVENT" })).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search audit events" }), {
      target: { value: "status changed" },
    });
    await screen.findByRole("rowheader", { name: /School status changed/ });
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/platform/audit-events?limit=25&offset=0&search=status+changed"),
      ),
    ).toBe(true);
  });

  it("shows the action in details without exposing undocumented metadata values", async () => {
    renderAudit();
    const row = (await screen.findByRole("rowheader", { name: /School status changed/ })).closest(
      "tr",
    ) as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "View details" }));
    const dialog = screen.getByRole("dialog", { name: "Audit event details" });
    expect(within(dialog).getByText("Action").nextElementSibling?.textContent).toBe(
      "School status changed",
    );
    expect(within(dialog).getByText("SUSPENDED")).toBeTruthy();
    expect(dialog.textContent).not.toContain("secret");
  });
});
