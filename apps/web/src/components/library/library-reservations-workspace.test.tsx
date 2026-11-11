import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { LibraryReservationsWorkspace } from "./library-reservations-workspace";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({ school: { id: "school-1", name: "Authorized School" } })),
}));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
type Handler = (url: string, init?: RequestInit) => Response | undefined;
let overrides: Handler[] = [];

const borrower = "5b12449b-3d66-4fe8-b18a-a4f634bdebd0";
const itemUuid = "0af2b9c8-3f62-4c9e-90c4-dc93b155e10e";

function reservation(
  id: string,
  fields: Partial<{
    itemId: string;
    status: string;
    effectiveStatus: string;
    expired: boolean;
    copyId: string | null;
    expiresAt: string | null;
    studentId: string | null;
    staffId: string | null;
  }> = {},
) {
  const status = fields.status ?? "QUEUED";
  return {
    id,
    itemId: fields.itemId ?? "item-1",
    copyId: fields.copyId ?? null,
    studentId: fields.studentId === undefined ? "student-1" : fields.studentId,
    staffId: fields.staffId ?? null,
    status,
    readyAt: null,
    expiresAt: fields.expiresAt ?? null,
    completedAt: null,
    createdAt: "2026-10-20T10:00:00.000Z",
    expired: fields.expired ?? false,
    effectiveStatus: fields.effectiveStatus ?? status,
  };
}

function defaultResponse(url: string): Response {
  if (url.includes("/library/reservations?") && url.includes("status=QUEUED")) {
    // The full queue for item-1, oldest first, as the API orders it.
    return jsonResponse(200, {
      data: [reservation("res-earlier"), reservation("res-queued")],
      meta: { limit: 100, offset: 0, total: 2 },
    });
  }
  if (url.includes("/library/reservations?")) {
    return jsonResponse(200, {
      data: [
        reservation("res-queued", { staffId: "staff-9", studentId: null }),
        reservation("res-ready", {
          status: "READY",
          copyId: "copy-held",
          expiresAt: "2099-01-02T10:00:00.000Z",
        }),
        reservation("res-expired", {
          status: "READY",
          effectiveStatus: "EXPIRED",
          expired: true,
          copyId: "copy-lapsed",
          expiresAt: "2026-10-21T10:00:00.000Z",
        }),
        reservation("res-done", { status: "FULFILLED" }),
      ],
      meta: { limit: 25, offset: 0, total: 4 },
    });
  }
  if (url.endsWith("/library/catalog/items/item-1")) {
    return jsonResponse(200, { data: { id: "item-1", title: "Reference book", archivedAt: null } });
  }
  if (url.includes("/library/catalog/items?")) {
    return jsonResponse(200, {
      data: [
        { id: itemUuid, title: "Reference book", archivedAt: null },
        { id: "item-archived", title: "Retired atlas", archivedAt: "2026-10-01T00:00:00.000Z" },
      ],
      meta: { limit: 100, offset: 0, total: 2 },
    });
  }
  return jsonResponse(404, { error: { code: "UNEXPECTED", message: `Unexpected ${url}` } });
}

function renderWorkspace(
  props = { canReadReservations: true, canManageReservations: true, canReadCatalog: true },
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LibraryReservationsWorkspace {...props} />
    </QueryClientProvider>,
  );
}

function requests(method: string, fragment: string) {
  return fetchMock.mock.calls.filter(
    ([input, init]) => (init?.method ?? "GET") === method && String(input).includes(fragment),
  );
}

function rowFor(text: string) {
  const row = screen.getByText(text).closest("tr");
  if (!row) throw new Error(`No row for ${text}`);
  return within(row);
}

beforeEach(() => {
  overrides = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const url = String(input);
    for (const handler of overrides) {
      const response = handler(url, init);
      if (response) return Promise.resolve(response);
    }
    return Promise.resolve(defaultResponse(url));
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Library reservations workspace", () => {
  it("lists reservations with statuses, held copies and FIFO queue positions", async () => {
    renderWorkspace();
    expect(await screen.findByText("staff-9")).toBeTruthy();

    const queued = rowFor("staff-9");
    expect(queued.getByText("Queued")).toBeTruthy();
    expect(await queued.findByText("2 of 2")).toBeTruthy();
    expect(queued.getByRole("button", { name: "Cancel reservation res-queued" })).toBeTruthy();

    const table = within(screen.getByRole("table", { name: "Library reservations" }));
    expect(table.getByText("Ready for pickup")).toBeTruthy();
    expect(table.getByText("Held copy: copy-held")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel reservation res-ready" })).toBeTruthy();

    expect(table.getByText("Hold expired")).toBeTruthy();
    expect(table.getByText("Released on the next circulation action.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel reservation res-expired" })).toBeNull();

    expect(table.getByText("Fulfilled")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel reservation res-done" })).toBeNull();

    const queueRequests = requests("GET", "status=QUEUED");
    expect(queueRequests).toHaveLength(1);
    expect(String(queueRequests[0]?.[0])).toContain("itemId=item-1");
    expect(String(queueRequests[0]?.[0])).toContain("limit=100");
    expect(screen.getAllByText("Reference book").length).toBeGreaterThan(0);
  });

  it("applies status, borrower and book filters and validates IDs", async () => {
    renderWorkspace();
    await screen.findByText("staff-9");
    const filters = screen.getByRole("form", { name: "Reservation filters" });
    fireEvent.change(within(filters).getByLabelText("Borrower profile ID"), {
      target: { value: "not-a-uuid" },
    });
    fireEvent.click(within(filters).getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("Enter a valid borrower profile UUID.")).toBeTruthy();

    fireEvent.change(within(filters).getByLabelText("Status"), { target: { value: "READY" } });
    fireEvent.change(within(filters).getByLabelText("Borrower type"), {
      target: { value: "staff" },
    });
    fireEvent.change(within(filters).getByLabelText("Borrower profile ID"), {
      target: { value: borrower },
    });
    fireEvent.change(within(filters).getByLabelText("Catalog item ID"), {
      target: { value: itemUuid },
    });
    fireEvent.click(within(filters).getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([input]) => {
          const url = String(input);
          return (
            url.includes("status=READY") &&
            url.includes(`staffId=${borrower}`) &&
            url.includes(`itemId=${itemUuid}`)
          );
        }),
      ).toBe(true),
    );
  });

  it("shows an empty state and a permission-denied state", async () => {
    overrides.push((url) =>
      url.includes("/library/reservations?")
        ? jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } })
        : undefined,
    );
    renderWorkspace();
    expect(await screen.findByText("No reservations")).toBeTruthy();
    cleanup();

    overrides = [
      (url) =>
        url.includes("/library/reservations?")
          ? jsonResponse(403, { error: { code: "FORBIDDEN", message: "denied" } })
          : undefined,
    ];
    renderWorkspace();
    expect(await screen.findByText("Reservation access unavailable")).toBeTruthy();
  });

  it("offers retry when reservations fail to load", async () => {
    let failures = 1;
    overrides.push((url) => {
      if (url.includes("/library/reservations?") && !url.includes("status=QUEUED") && failures) {
        failures -= 1;
        return jsonResponse(500, { error: { code: "INTERNAL", message: "boom" } });
      }
      return undefined;
    });
    renderWorkspace();
    expect(await screen.findByText("Reservations could not be loaded.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("staff-9")).toBeTruthy();
  });

  it("is read-only without reservations.manage", async () => {
    renderWorkspace({
      canReadReservations: true,
      canManageReservations: false,
      canReadCatalog: true,
    });
    expect(await screen.findByText("staff-9")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reserve a book" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Cancel reservation/ })).toBeNull();
  });

  it("allows placing reservations without listing them when only reservations.manage is granted", async () => {
    renderWorkspace({
      canReadReservations: false,
      canManageReservations: true,
      canReadCatalog: true,
    });
    expect(screen.getByRole("button", { name: "Reserve a book" })).toBeTruthy();
    expect(screen.getByText(/requires the reservation reading permission/)).toBeTruthy();
    await waitFor(() => expect(requests("GET", "/library/reservations")).toHaveLength(0));
  });

  it("places a reservation for a selected book and reports an immediate hold", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/reservations")
        ? jsonResponse(201, {
            data: reservation("res-new", {
              itemId: itemUuid,
              studentId: borrower,
              status: "READY",
              copyId: "copy-7",
              expiresAt: "2099-01-02T10:00:00.000Z",
            }),
          })
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(screen.getByRole("button", { name: "Reserve a book" }));
    const dialog = await screen.findByRole("dialog", { name: "Reserve a book" });
    const titleSelect = await within(dialog).findByLabelText("Book title");
    expect(within(dialog).queryByRole("option", { name: "Retired atlas" })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("Borrower profile UUID"), {
      target: { value: borrower },
    });
    fireEvent.change(titleSelect, { target: { value: itemUuid } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Place reservation" }));

    expect(
      await within(dialog).findByText(
        "Reservation placed. A copy is being held for this borrower.",
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText("copy-7")).toBeTruthy();
    const [call] = requests("POST", "/library/reservations");
    expect(String(call?.[0])).toBe("/api/v1/schools/school-1/library/reservations");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ itemId: itemUuid, studentId: borrower });
  });

  it("reports a queued reservation for a staff borrower", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/reservations")
        ? jsonResponse(201, {
            data: reservation("res-new", { itemId: itemUuid, staffId: borrower, studentId: null }),
          })
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(screen.getByRole("button", { name: "Reserve a book" }));
    const dialog = await screen.findByRole("dialog", { name: "Reserve a book" });
    fireEvent.change(within(dialog).getByLabelText("Borrower profile type"), {
      target: { value: "staff" },
    });
    fireEvent.change(within(dialog).getByLabelText("Borrower profile UUID"), {
      target: { value: borrower },
    });
    fireEvent.change(await within(dialog).findByLabelText("Book title"), {
      target: { value: itemUuid },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Place reservation" }));
    expect(
      await within(dialog).findByText(
        "Reservation placed. The borrower has joined the queue for this book.",
      ),
    ).toBeTruthy();
    expect(JSON.parse(String(requests("POST", "/library/reservations")[0]?.[1]?.body))).toEqual({
      itemId: itemUuid,
      staffId: borrower,
    });
  });

  it("validates inputs and explains server reservation errors", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/reservations")
        ? jsonResponse(409, { error: { code: "DUPLICATE", message: "duplicate" } })
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(screen.getByRole("button", { name: "Reserve a book" }));
    const dialog = await screen.findByRole("dialog", { name: "Reserve a book" });
    await within(dialog).findByLabelText("Book title");
    fireEvent.change(within(dialog).getByLabelText("Borrower profile UUID"), {
      target: { value: borrower },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Place reservation" }));
    expect(await within(dialog).findByText("Select a book to reserve.")).toBeTruthy();
    expect(requests("POST", "/library/reservations")).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText("Book title"), { target: { value: itemUuid } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Place reservation" }));
    expect(
      await within(dialog).findByText(
        "This borrower already has an active reservation for this book.",
      ),
    ).toBeTruthy();
  });

  it("explains a missing circulation policy", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/reservations")
        ? jsonResponse(409, { error: { code: "POLICY_NOT_CONFIGURED", message: "no policy" } })
        : undefined,
    );
    renderWorkspace({
      canReadReservations: true,
      canManageReservations: true,
      canReadCatalog: false,
    });
    fireEvent.click(screen.getByRole("button", { name: "Reserve a book" }));
    const dialog = await screen.findByRole("dialog", { name: "Reserve a book" });
    fireEvent.change(within(dialog).getByLabelText("Borrower profile UUID"), {
      target: { value: borrower },
    });
    fireEvent.change(within(dialog).getByLabelText("Catalog item UUID"), {
      target: { value: itemUuid },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Place reservation" }));
    expect(
      await within(dialog).findByText(
        "The school Library policy must be configured before reservations can be made.",
      ),
    ).toBeTruthy();
  });

  it("cancels a reservation only after confirmation", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/library/reservations/res-ready/cancel")
        ? jsonResponse(200, { data: reservation("res-ready", { status: "CANCELLED" }) })
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel reservation res-ready" }));
    let confirm = await screen.findByRole("dialog", { name: "Cancel reservation" });
    expect(within(confirm).getByText(/The held copy is released/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole("button", { name: "Keep reservation" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Cancel reservation" })).toBeNull(),
    );
    expect(requests("POST", "/cancel")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Cancel reservation res-ready" }));
    confirm = await screen.findByRole("dialog", { name: "Cancel reservation" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancel reservation" }));
    expect(
      await screen.findByText(
        "Reservation cancelled. Any held copy is released to the next borrower in the queue.",
      ),
    ).toBeTruthy();
    expect(requests("POST", "/library/reservations/res-ready/cancel")).toHaveLength(1);
  });

  it("keeps the cancel confirmation open when the reservation is no longer active", async () => {
    overrides.push((url, init) =>
      init?.method === "POST" && url.endsWith("/cancel")
        ? jsonResponse(404, { error: { code: "RECORD_NOT_FOUND", message: "gone" } })
        : undefined,
    );
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel reservation res-queued" }));
    const confirm = await screen.findByRole("dialog", { name: "Cancel reservation" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancel reservation" }));
    expect(
      await within(confirm).findByText(
        "This reservation is no longer active. Refresh the list to see its current state.",
      ),
    ).toBeTruthy();
  });
});
