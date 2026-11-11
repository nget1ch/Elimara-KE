import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isLibraryOnlyAccess } from "@/app/router";
import { jsonResponse } from "@/test-utils/mock-response";
import { LibraryOverdueLoans } from "./library-overdue-loans";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: { id: "school-1", name: "Authorized School", permissions: ["library.loans.read"] },
  })),
}));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const loansUrl = "/api/v1/schools/school-1/library/loans";
const studentA = "11111111-1111-4111-8111-111111111111";
const staffB = "22222222-2222-4222-8222-222222222222";
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

type Loan = {
  id: string;
  itemId: string;
  copyId: string;
  studentId: string | null;
  staffId: string | null;
  checkedOutAt: string;
  dueOn: string;
  returnedAt: string | null;
  renewalCount: number;
};

function loan(
  index: number,
  dueOn: string,
  borrower: { studentId?: string; staffId?: string } = {},
): Loan {
  return {
    id: `loan-${String(index).padStart(4, "0")}`,
    itemId: `item-${index}`,
    copyId: `copy-${index}`,
    studentId: borrower.studentId ?? (borrower.staffId ? null : studentA),
    staffId: borrower.staffId ?? null,
    checkedOutAt: `${daysAgo(30)}T09:00:00.000Z`,
    dueOn,
    returnedAt: null,
    renewalCount: 0,
  };
}

let active: Loan[] = [];
let history: Loan[] = [];
let totalOverride: ((offset: number) => number) | null = null;
const fetchMock = vi.fn<typeof fetch>();

function server(input: RequestInfo | URL) {
  const url = new URL(String(input), "http://local");
  if (url.pathname !== loansUrl) {
    return jsonResponse(403, { error: { code: "FORBIDDEN", message: "Catalog not permitted" } });
  }
  const limit = Number(url.searchParams.get("limit"));
  const offset = Number(url.searchParams.get("offset"));
  const source = url.searchParams.get("status") === "ACTIVE" ? active : history;
  const total = totalOverride ? totalOverride(offset) : source.length;
  return jsonResponse(200, {
    data: source.slice(offset, offset + limit),
    meta: { limit, offset, total },
  });
}

function renderOverdue({ open = true }: { open?: boolean } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <LibraryOverdueLoans canReadCatalog={false} />
    </QueryClientProvider>,
  );
  if (open) fireEvent.click(screen.getByRole("button", { name: "Check overdue loans" }));
  return view;
}

const requested = () =>
  fetchMock.mock.calls.map(([input]) => new URL(String(input), "http://local"));

beforeEach(() => {
  active = [];
  history = [];
  totalOverride = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input) => Promise.resolve(server(input)));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LibraryOverdueLoans", () => {
  it("reads nothing until the librarian asks for the overdue check", async () => {
    active = [loan(1, daysAgo(4))];
    renderOverdue({ open: false });
    expect(screen.getByRole("button", { name: "Check overdue loans" })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads every active loan across pages and lists only overdue ones, oldest first", async () => {
    active = Array.from({ length: 150 }, (_, index) =>
      loan(index, index === 120 ? daysAgo(10) : index === 7 ? daysAgo(2) : daysAgo(-5)),
    );
    renderOverdue();
    expect(screen.getByText("Loading active loans...")).toBeTruthy();
    expect(await screen.findByText("2 of 150 active loans overdue")).toBeTruthy();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell")[3]?.textContent)).toEqual([
      "10 days",
      "2 days",
    ]);
    const pages = requested().filter((url) => url.searchParams.get("status") === "ACTIVE");
    expect(pages.map((url) => url.searchParams.get("offset"))).toEqual(["0", "100"]);
    expect(pages.every((url) => url.searchParams.get("limit") === "100")).toBe(true);
  });

  it("does not count a loan due today as overdue", async () => {
    active = [loan(1, today), loan(2, daysAgo(-1))];
    renderOverdue();
    expect(await screen.findByText("No overdue loans")).toBeTruthy();
    expect(screen.getByText("None of the 2 active loans is past its due date.")).toBeTruthy();
  });

  it("refuses to show a partial list when loans change while loading", async () => {
    active = Array.from({ length: 150 }, (_, index) => loan(index, daysAgo(3)));
    totalOverride = (offset) => (offset === 0 ? 150 : 149);
    renderOverdue();
    expect(await screen.findByText(/Loans changed while the list was loading/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("refuses to list more active loans than it can read completely", async () => {
    active = [loan(1, daysAgo(3))];
    totalOverride = () => 2001;
    renderOverdue();
    expect(await screen.findByText("Too many active loans to list")).toBeTruthy();
    expect(requested()).toHaveLength(1);
  });

  it("offers a retry when loans fail to load", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(jsonResponse(500, { error: { code: "INTERNAL", message: "Boom" } })),
    );
    active = [loan(1, daysAgo(4))];
    renderOverdue();
    expect(await screen.findByText("Overdue loans could not be loaded.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("1 of 1 active loans overdue")).toBeTruthy();
  });

  it("opens a student's complete borrowing history filtered by that borrower", async () => {
    active = [loan(1, daysAgo(4))];
    history = [
      { ...loan(1, daysAgo(4)) },
      { ...loan(2, daysAgo(40)), returnedAt: `${daysAgo(39)}T10:00:00.000Z` },
    ];
    renderOverdue();
    fireEvent.click(
      await screen.findByRole("button", { name: `Borrowing history for student ${studentA}` }),
    );
    const panel = await screen.findByRole("region", { name: "Borrowing history" });
    expect(await within(panel).findByText("Showing 1–2 of 2")).toBeTruthy();
    expect(within(panel).getByText("Overdue")).toBeTruthy();
    expect(within(panel).getByText(/^Returned /)).toBeTruthy();
    const historyRequest = requested().find((url) => url.searchParams.get("status") === "ALL");
    expect(historyRequest?.searchParams.get("studentId")).toBe(studentA);
    expect(historyRequest?.searchParams.has("staffId")).toBe(false);
    fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Borrowing history" })).toBeNull();
  });

  it("filters a staff borrower's history by staff ID", async () => {
    active = [loan(1, daysAgo(4), { staffId: staffB })];
    history = [];
    renderOverdue();
    fireEvent.click(
      await screen.findByRole("button", { name: `Borrowing history for staff ${staffB}` }),
    );
    expect(await screen.findByText("No borrowing history")).toBeTruthy();
    const historyRequest = requested().find((url) => url.searchParams.get("status") === "ALL");
    expect(historyRequest?.searchParams.get("staffId")).toBe(staffB);
    expect(historyRequest?.searchParams.has("studentId")).toBe(false);
  });

  it("requests only this school's library loans", async () => {
    active = [loan(1, daysAgo(4))];
    renderOverdue();
    await screen.findByText("1 of 1 active loans overdue");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    for (const url of requested())
      expect(url.pathname.startsWith("/api/v1/schools/school-1/library/")).toBe(true);
  });
});

describe("Librarian landing", () => {
  it("identifies Library-only accounts", () => {
    expect(isLibraryOnlyAccess(["library.catalog.read", "library.loans.manage"])).toBe(true);
    expect(isLibraryOnlyAccess(["library.catalog.read", "students.profile.read"])).toBe(false);
    expect(isLibraryOnlyAccess([])).toBe(false);
  });
});
