import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReceiptBrowser } from "./receipt-browser";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: {
      id: "school-1",
      name: "Test School",
      permissions: ["finance.receipts.read"],
    },
  })),
}));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

function renderReceiptBrowser(canReadReceipts = true) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ReceiptBrowser canReadReceipts={canReadReceipts} onSelectReceipt={vi.fn()} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
});

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
});

describe("ReceiptBrowser", () => {
  it("shows unauthorized state when permission is missing", () => {
    renderReceiptBrowser(false);
    expect(screen.getByText("Receipt access unavailable")).toBeTruthy();
  });

  it("renders filter form with date inputs", () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [],
          meta: { limit: 25, offset: 0, total: 0 },
        }),
        { status: 200 },
      ),
    );

    renderReceiptBrowser();

    expect(screen.getByText("Filter receipts")).toBeTruthy();
    expect(screen.getByLabelText("From")).toBeTruthy();
    expect(screen.getByLabelText("To")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
  });

  it("shows loading state", () => {
    fetchMock.mockImplementationOnce(() => new Promise(() => {}));

    renderReceiptBrowser();

    expect(screen.getByText("Loading receipts...")).toBeTruthy();
  });

  it("shows empty state when no receipts found", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [],
          meta: { limit: 25, offset: 0, total: 0 },
        }),
        { status: 200 },
      ),
    );

    renderReceiptBrowser();

    await waitFor(() => {
      expect(screen.getByText("No receipts")).toBeTruthy();
      expect(screen.getByText(/No receipts were found for the selected period/)).toBeTruthy();
    });
  });

  it("displays receipt records in a table", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "receipt-1",
              paymentId: "payment-1",
              admissionNumber: "2026/001",
              studentGivenName: "John",
              studentFamilyName: "Doe",
              amount: "2500.00",
              method: "CASH",
              reference: null,
              receivedAt: "2026-10-20T10:00:00Z",
              issuedAt: "2026-10-20T10:05:00Z",
            },
          ],
          meta: { limit: 25, offset: 0, total: 1 },
        }),
        { status: 200 },
      ),
    );

    renderReceiptBrowser();

    await waitFor(() => {
      expect(screen.getByText("2026/001")).toBeTruthy();
      expect(screen.getByText("John Doe")).toBeTruthy();
      expect(screen.getByText("CASH")).toBeTruthy();
    });
  });

  it("shows pagination controls", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: Array.from({ length: 25 }, (_, i) => ({
            id: `receipt-${i}`,
            paymentId: `payment-${i}`,
            admissionNumber: `ADM-${String(i).padStart(3, "0")}`,
            studentGivenName: `Student${i}`,
            studentFamilyName: "Test",
            amount: "1000.00",
            method: "MPESA",
            reference: null,
            receivedAt: "2026-10-20T10:00:00Z",
            issuedAt: "2026-10-20T10:05:00Z",
          })),
          meta: { limit: 25, offset: 0, total: 50 },
        }),
        { status: 200 },
      ),
    );

    renderReceiptBrowser();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Previous" })?.hasAttribute("disabled")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Next" })?.hasAttribute("disabled")).toBe(false);
    });
  });

  it("calls onSelectReceipt when View button is clicked", async () => {
    const handleSelectReceipt = vi.fn();

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "receipt-1",
              paymentId: "payment-1",
              admissionNumber: "2026/001",
              studentGivenName: "Jane",
              studentFamilyName: "Smith",
              amount: "5000.00",
              method: "BANK_TRANSFER",
              reference: "TRF-123456",
              receivedAt: "2026-10-20T10:00:00Z",
              issuedAt: "2026-10-20T10:05:00Z",
            },
          ],
          meta: { limit: 25, offset: 0, total: 1 },
        }),
        { status: 200 },
      ),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ReceiptBrowser
            canReadReceipts={true}
            onSelectReceipt={handleSelectReceipt}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "View" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "View" }));

    expect(handleSelectReceipt).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "receipt-1",
        admissionNumber: "2026/001",
      }),
    );
  });

  it("shows error state on fetch failure", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "INTERNAL_ERROR", message: "Server error" },
        }),
        { status: 500 },
      ),
    );

    renderReceiptBrowser();

    await waitFor(() => {
      expect(screen.getByText(/Receipts could not be loaded/)).toBeTruthy();
    });
  });
});
