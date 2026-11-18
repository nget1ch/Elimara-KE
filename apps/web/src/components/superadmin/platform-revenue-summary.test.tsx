import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import {
  formatMinorAmount,
  PlatformRevenueSummary,
  revenueSourceMessage,
} from "./platform-revenue-summary";

const fetchMock = vi.fn<typeof fetch>();

function renderSummary(canReadRevenue = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformRevenueSummary canReadRevenue={canReadRevenue} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PlatformRevenueSummary", () => {
  it("formats minor units with each currency's own decimals", () => {
    const plain = (value: string) => value.replace(/ /g, " ");
    expect(plain(formatMinorAmount(1_500_000, "KES"))).toBe("KES 15,000.00");
    expect(plain(formatMinorAmount(10_000, "USD"))).toBe("US$100.00");
    expect(plain(formatMinorAmount(500, "JPY"))).toBe("JP¥500");
  });

  it("shows recorded revenue per currency without adding currencies together", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        data: {
          fromMonth: "2025-12-01",
          months: [
            { month: "2026-10", currency: "KES", amountMinor: 1_000_000, payments: 2 },
            { month: "2026-11", currency: "KES", amountMinor: 500_000, payments: 1 },
            { month: "2026-11", currency: "USD", amountMinor: 10_000, payments: 1 },
          ],
        },
      }),
    );
    renderSummary();
    const totals = await screen.findByRole("list", { name: "Revenue totals by currency" });
    const items = within(totals).getAllByRole("listitem");
    expect(items.map((item) => item.textContent?.replace(/ /g, " "))).toEqual([
      "KESKES 15,000.003 payments",
      "USDUS$100.001 payment",
    ]);
    const table = screen.getByRole("table", { name: "Recorded revenue by month and currency" });
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(screen.getByText(revenueSourceMessage)).toBeTruthy();
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/platform/revenue?months=12");
  });

  it("shows an empty state, not zero, when nothing has been recorded", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { data: { fromMonth: "x", months: [] } }));
    renderSummary();
    expect(await screen.findByText("No recorded revenue")).toBeTruthy();
    expect(screen.queryByText(/0\.00/)).toBeNull();
  });

  it("shows a retryable error, not zero, when revenue cannot load", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(500, { error: { code: "X", message: "Down" } }))
      .mockResolvedValueOnce(jsonResponse(200, { data: { fromMonth: "x", months: [] } }));
    renderSummary();
    fireEvent.click(await screen.findByRole("button", { name: /retry/i }));
    expect(await screen.findByText("No recorded revenue")).toBeTruthy();
  });

  it("requests nothing for roles without Payments access", () => {
    renderSummary(false);
    expect(screen.getByText("Revenue unavailable for your role")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
