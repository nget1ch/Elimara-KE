import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isFinanceOnlyAccess } from "@/app/router";
import { FinancePage } from "@/pages/finance-page";
import { jsonResponse } from "@/test-utils/mock-response";
import { FeeStructureDeactivateButton } from "./fee-structure-deactivate";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: {
      id: "school-1",
      name: "Authorized School",
      permissions: ["finance.fees.read", "finance.fees.manage"],
    },
  })),
}));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const deactivateUrl = "/api/v1/schools/school-1/finance/fee-structures/structure-1/deactivate";
const editUrl = "/api/v1/schools/school-1/finance/fee-structures/structure-1";
const structure = { id: "structure-1", name: "Term 1 Grade 4" };
const fetchMock = vi.fn<typeof fetch>();

function structureRow(id: string, name: string, status: "ACTIVE" | "INACTIVE") {
  return {
    id,
    name,
    academicYearId: "year-1",
    termId: "term-1",
    classId: "class-1",
    status,
    editable: status === "ACTIVE",
    postedChargeCount: 0,
    items: [{ id: `${id}-item`, name: "Tuition", amount: "10000.00" }],
  };
}

function withPermissions(permissions: string[]) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
}

const posts = () =>
  fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? "GET") === "POST")
    .map(([input]) => String(input));

beforeEach(() => {
  withPermissions(["finance.fees.read", "finance.fees.manage"]);
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FeeStructureDeactivateButton", () => {
  it("deactivates only after confirmation", async () => {
    const onDeactivated = vi.fn();
    render(<FeeStructureDeactivateButton onDeactivated={onDeactivated} structure={structure} />);
    fireEvent.click(screen.getByRole("button", { name: "Deactivate Term 1 Grade 4" }));
    expect(screen.getByText("Deactivate fee structure?")).toBeTruthy();
    expect(posts()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Deactivate fee structure" }));
    await waitFor(() => expect(onDeactivated).toHaveBeenCalledWith("Term 1 Grade 4"));
    expect(posts()).toEqual([deactivateUrl]);
    expect(screen.queryByText("Deactivate fee structure?")).toBeNull();
  });

  it("sends nothing when the user keeps the structure active", () => {
    render(<FeeStructureDeactivateButton onDeactivated={vi.fn()} structure={structure} />);
    fireEvent.click(screen.getByRole("button", { name: "Deactivate Term 1 Grade 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep active" }));
    expect(screen.queryByText("Deactivate fee structure?")).toBeNull();
    expect(posts()).toEqual([]);
  });

  it.each([
    [403, "FORBIDDEN", "Denied", "The server denied deactivating this fee structure."],
    [
      404,
      "RECORD_NOT_FOUND",
      "Missing",
      "This fee structure was not found. It may already be inactive.",
    ],
    [
      409,
      "CONFLICT",
      "Charges are still being posted for this structure.",
      "Charges are still being posted for this structure.",
    ],
    [500, "INTERNAL", "Boom", "The fee structure could not be deactivated. Try again."],
  ])("keeps the dialog open with a %s refusal", async (status, code, message, shown) => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(status, { error: { code, message } })),
    );
    const onDeactivated = vi.fn();
    render(<FeeStructureDeactivateButton onDeactivated={onDeactivated} structure={structure} />);
    fireEvent.click(screen.getByRole("button", { name: "Deactivate Term 1 Grade 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Deactivate fee structure" }));
    expect((await screen.findByRole("alert")).textContent).toBe(shown);
    expect(onDeactivated).not.toHaveBeenCalled();
    expect(screen.getByText("Deactivate fee structure?")).toBeTruthy();
  });
});

describe("Finance fee structure list", () => {
  let structures = [
    structureRow("structure-1", "Term 1 Grade 4", "ACTIVE"),
    structureRow("structure-2", "Old Term", "INACTIVE"),
  ];

  async function renderFinance() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <FinancePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  // Wait for the Fee structures tab to appear before clicking
  const feeTab = await screen.findByRole("button", { name: "Fee structures" });
  fireEvent.click(feeTab);
}

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <FinancePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Fee structures" }));
  }

  beforeEach(() => {
    structures = [
      structureRow("structure-1", "Term 1 Grade 4", "ACTIVE"),
      structureRow("structure-2", "Old Term", "INACTIVE"),
    ];
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url === editUrl && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        structures = structures.map((row) =>
          row.id === "structure-1"
            ? { ...row, name: body.name, items: body.items.map((item: { name: string; amount: string }, index: number) => ({
                id: `structure-1-item-${index}`,
                name: item.name,
                amount: item.amount,
              })) }
            : row,
        );
        return Promise.resolve(jsonResponse(200, { data: structures[0] }));
      }
      if (url === deactivateUrl && init?.method === "POST") {
        structures = structures.map((row) =>
          row.id === "structure-1" ? { ...row, status: "INACTIVE" as const } : row,
        );
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.includes("/finance/fee-structures?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: structures,
            meta: { limit: 25, offset: 0, total: structures.length },
          }),
        );
      }
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } }),
      );
    });
  });

  it("offers deactivation only for active structures and refreshes the list", async () => {
    renderFinance();
    const table = await screen.findByRole("table", { name: "School fee structures" });
    expect(within(table).getByRole("button", { name: "Deactivate Term 1 Grade 4" })).toBeTruthy();
    expect(within(table).queryByRole("button", { name: "Deactivate Old Term" })).toBeNull();

    fireEvent.click(within(table).getByRole("button", { name: "Deactivate Term 1 Grade 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Deactivate fee structure" }));
    expect(await screen.findByText('"Term 1 Grade 4" was deactivated.')).toBeTruthy();
    await waitFor(() =>
      expect(within(table).queryByRole("button", { name: "Deactivate Term 1 Grade 4" })).toBeNull(),
    );
  });

  it("edits an active structure with no posted charges", async () => {
    withPermissions(["finance.fees.read", "finance.fees.manage", "academics.configuration.read"]);
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/academic-years")) {
        return Promise.resolve(jsonResponse(200, { data: [{ id: "year-1", name: "2026", status: "ACTIVE" }], meta: { limit: 100, offset: 0, total: 1 } }));
      }
      if (url.includes("/terms")) {
        return Promise.resolve(jsonResponse(200, { data: [{ id: "term-1", academicYearId: "year-1", name: "Term 1", status: "ACTIVE" }], meta: { limit: 100, offset: 0, total: 1 } }));
      }
      if (url.includes("/classes")) {
        return Promise.resolve(jsonResponse(200, { data: [{ id: "class-1", academicYearId: "year-1", name: "Grade 4" }], meta: { limit: 100, offset: 0, total: 1 } }));
      }
      if (url === editUrl && init?.method === "PATCH") {
        return Promise.resolve(jsonResponse(200, { data: structureRow("structure-1", "Updated Term 1", "ACTIVE") }));
      }
      if (url.includes("/finance/fee-structures?")) {
        return Promise.resolve(jsonResponse(200, { data: structures, meta: { limit: 25, offset: 0, total: structures.length } }));
      }
      return Promise.resolve(jsonResponse(404, { error: { message: "Unexpected request" } }));
    });
    renderFinance();
    const table = await screen.findByRole("table", { name: "School fee structures" });
    fireEvent.click(within(table).getByRole("button", { name: "Edit" }));
    fireEvent.change(await screen.findByLabelText("Fee structure name"), {
      target: { value: "Updated Term 1" },
    });
    fireEvent.change(screen.getByLabelText("Item 1 name"), { target: { value: "Tuition revised" } });
    fireEvent.change(screen.getByLabelText("Amount (KES)"), { target: { value: "11000.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save fee structure" }));

    expect(await screen.findByText('"Term 1 Grade 4" was updated.')).toBeTruthy();
  });

  it("does not offer editing after charges have been posted", async () => {
    structures = [
      { ...structureRow("structure-1", "Term 1 Grade 4", "ACTIVE"), postedChargeCount: 1, editable: false },
    ];
    renderFinance();
    const table = await screen.findByRole("table", { name: "School fee structures" });
    expect(within(table).queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("shows no edit or deactivation without finance.fees.manage", async () => {
    withPermissions(["finance.fees.read"]);
    renderFinance();
    const table = await screen.findByRole("table", { name: "School fee structures" });
    expect(within(table).queryByRole("button", { name: /Deactivate/ })).toBeNull();
    expect(within(table).queryByText("Actions")).toBeNull();
  });

  it("proves the corrected Finance Officer baseline provides academic configuration read access for fee structure creation", async () => {
    withPermissions([
      "finance.fees.read",
      "finance.fees.manage",
      "finance.accounts.read",
      "finance.charges.post",
      "finance.payments.read",
      "finance.payments.record",
      "finance.payments.reconcile",
      "finance.receipts.read",
      "finance.reports.read",
      "reports.finance.read",
      "academics.configuration.read",
    ]);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/academic-years")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [{ id: "year-1", name: "2026", status: "ACTIVE" }],
            meta: { limit: 100, offset: 0, total: 1 },
          }),
        );
      }
      if (url.includes("/terms")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [{ id: "term-1", academicYearId: "year-1", name: "Term 1", status: "ACTIVE" }],
            meta: { limit: 100, offset: 0, total: 1 },
          }),
        );
      }
      if (url.includes("/classes")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [{ id: "class-1", academicYearId: "year-1", name: "Grade 4" }],
            meta: { limit: 100, offset: 0, total: 1 },
          }),
        );
      }
      if (url.includes("/finance/fee-structures?")) {
        return Promise.resolve(
          jsonResponse(200, { data: structures, meta: { limit: 25, offset: 0, total: structures.length } }),
        );
      }
      return Promise.resolve(jsonResponse(404, { error: { message: "Unexpected request" } }));
    });
    renderFinance();
    fireEvent.click(screen.getByRole("button", { name: "Create fee structure" }));
    expect(screen.queryByText("Academic options access unavailable")).toBeNull();
    expect(await screen.findByLabelText("Academic year")).toBeTruthy();
    expect(await screen.findByLabelText("Term")).toBeTruthy();
    expect(await screen.findByLabelText("Class")).toBeTruthy();
  });

  it("shows unauthorized academic options when academics.configuration.read is absent from Finance permissions", async () => {
    withPermissions([
      "finance.fees.read",
      "finance.fees.manage",
      "finance.accounts.read",
      "finance.charges.post",
      "finance.payments.read",
      "finance.payments.record",
      "finance.payments.reconcile",
      "finance.receipts.read",
      "finance.reports.read",
      "reports.finance.read",
    ]);
    renderFinance();
    fireEvent.click(screen.getByRole("button", { name: "Create fee structure" }));
    expect(screen.getByText("Academic options access unavailable")).toBeTruthy();
    expect(
      screen.getByText(
        "Creating a fee structure requires academic configuration read access to select an active year, term, and class.",
      ),
    ).toBeTruthy();
  });
});

describe("Finance landing", () => {
  it("identifies Finance-only accounts, including the Finance Officer baseline", () => {
    expect(
      isFinanceOnlyAccess([
        "finance.fees.read",
        "finance.accounts.read",
        "finance.reports.read",
        "reports.finance.read",
      ]),
    ).toBe(true);
    expect(
      isFinanceOnlyAccess([
        "finance.fees.read",
        "finance.fees.manage",
        "finance.accounts.read",
        "finance.charges.post",
        "finance.payments.read",
        "finance.payments.record",
        "finance.payments.reconcile",
        "finance.receipts.read",
        "finance.reports.read",
        "reports.finance.read",
        "academics.configuration.read",
      ]),
    ).toBe(true);
    expect(isFinanceOnlyAccess(["reports.finance.read"])).toBe(false);
    expect(isFinanceOnlyAccess(["academics.configuration.read"])).toBe(false);
    expect(isFinanceOnlyAccess(["finance.reports.read", "students.profile.read"])).toBe(false);
    expect(isFinanceOnlyAccess([])).toBe(false);
  });
});
