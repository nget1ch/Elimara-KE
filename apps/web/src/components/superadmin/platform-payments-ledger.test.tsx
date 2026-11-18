import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformPayment } from "@/lib/api/platform-types";
import { jsonResponse } from "@/test-utils/mock-response";
import { PlatformPaymentsLedger, toMinorUnits } from "./platform-payments-ledger";

const fetchMock = vi.fn<typeof fetch>();
let payments: PlatformPayment[];

function payment(overrides: Partial<PlatformPayment> = {}): PlatformPayment {
  return {
    id: "pay-1",
    schoolId: "school-1",
    schoolName: "North School",
    subscriptionId: null,
    amountMinor: 1_500_000,
    currency: "KES",
    receivedOn: "2026-11-02",
    reference: "MPESA-QX12",
    recordedByUserId: "admin-1",
    recordedAt: "2026-11-02T10:00:00.000Z",
    voidedAt: null,
    voidedByUserId: null,
    voidReason: null,
    ...overrides,
  };
}

function renderLedger(canRecord: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformPaymentsLedger canRecord={canRecord} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function writes() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
}

function directorySchool(id: string, name: string) {
  return {
    id,
    name,
    contactEmail: null,
    contactPhone: null,
    status: "ACTIVE",
    createdAt: "2026-10-20T00:00:00.000Z",
    updatedAt: "2026-10-20T00:00:00.000Z",
  };
}

/** Schools served by the mocked GET /platform/schools, filtered and paged like the server. */
let schoolDirectory: ReturnType<typeof directorySchool>[];
/** Optional per-request override for the schools endpoint (failures, delayed responses). */
let schoolOverride: ((url: URL) => Promise<Response | undefined> | undefined) | undefined;

function schoolPage(url: URL) {
  const search = url.searchParams.get("search")?.toLowerCase();
  const limit = Number(url.searchParams.get("limit"));
  const offset = Number(url.searchParams.get("offset"));
  const matches = schoolDirectory.filter(
    (school) => !search || school.name.toLowerCase().includes(search),
  );
  return jsonResponse(200, {
    data: matches.slice(offset, offset + limit),
    meta: { limit, offset, total: matches.length },
  });
}

function schoolRequests() {
  return fetchMock.mock.calls
    .map(([input]) => new URL(String(input), "http://local"))
    .filter((url) => url.pathname.endsWith("/platform/schools"));
}

beforeEach(() => {
  payments = [payment()];
  schoolDirectory = [directorySchool("school-1", "North School")];
  schoolOverride = undefined;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes("/platform/schools?")) {
      const parsed = new URL(url, "http://local");
      return (await schoolOverride?.(parsed)) ?? schoolPage(parsed);
    }
    if (url.includes("/platform/payments?")) {
      return jsonResponse(200, {
        data: payments,
        meta: { limit: 25, offset: 0, total: payments.length },
      });
    }
    if (url.endsWith("/platform/payments") && init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      const created = payment({ ...body, id: "pay-2", schoolName: "North School" });
      payments = [created, ...payments];
      return jsonResponse(201, { data: created });
    }
    if (url.endsWith("/platform/payments/pay-1/void") && init?.method === "POST") {
      const reason = JSON.parse(String(init.body)).reason;
      const voided = payment({ voidedAt: "2026-11-13T00:00:00Z", voidReason: reason });
      payments = [];
      return jsonResponse(200, { data: voided });
    }
    throw new Error(`Unexpected endpoint: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("toMinorUnits", () => {
  it("converts exactly using the currency's decimals", () => {
    expect(toMinorUnits("15000", "KES")).toBe(1_500_000);
    expect(toMinorUnits("1,234.5", "KES")).toBe(123_450);
    expect(toMinorUnits("0.29", "USD")).toBe(29);
    expect(toMinorUnits("500", "JPY")).toBe(500);
  });

  it("rejects malformed, zero and over-precise amounts", () => {
    expect(toMinorUnits("12.345", "KES")).toMatch(/2 decimal places/);
    expect(toMinorUnits("5.5", "JPY")).toMatch(/whole amount/);
    expect(toMinorUnits("0", "KES")).toMatch(/greater than zero/);
    expect(toMinorUnits("abc", "KES")).toMatch(/decimal places/);
  });
});

describe("PlatformPaymentsLedger", () => {
  it("validates, confirms and records a payment", async () => {
    renderLedger(true);
    await screen.findByRole("option", { name: "North School" });
    fireEvent.click(screen.getByRole("button", { name: "Review payment" }));
    expect(screen.getByRole("alert").textContent).toContain("Choose the school");

    fireEvent.change(screen.getByLabelText("Paying school"), { target: { value: "school-1" } });
    fireEvent.change(screen.getByLabelText("Amount received"), { target: { value: "2500.50" } });
    fireEvent.change(screen.getByLabelText("Date received"), { target: { value: "2026-11-10" } });
    fireEvent.change(screen.getByLabelText("Reference"), { target: { value: "BANK-9" } });
    fireEvent.click(screen.getByRole("button", { name: "Review payment" }));
    const dialog = screen.getByRole("dialog", { name: "Record this payment?" });
    expect(writes()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }));

    expect(await screen.findByText(/Recorded .*2,500\.50 from North School\./)).toBeTruthy();
    expect(JSON.parse(String(writes()[0]?.[1]?.body))).toEqual({
      schoolId: "school-1",
      amountMinor: 250_050,
      currency: "KES",
      receivedOn: "2026-11-10",
      reference: "BANK-9",
    });
  });

  it("voids a payment only with a reason", async () => {
    renderLedger(true);
    fireEvent.click(await screen.findByRole("button", { name: "Void payment MPESA-QX12" }));
    const dialog = screen.getByRole("dialog", { name: "Void payment MPESA-QX12?" });
    const confirm = within(dialog).getByRole("button", { name: "Void payment" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Reason"), {
      target: { value: "Duplicate" },
    });
    fireEvent.click(confirm);
    expect(await screen.findByText(/no longer counts as revenue/)).toBeTruthy();
    expect(JSON.parse(String(writes()[0]?.[1]?.body))).toEqual({ reason: "Duplicate" });
  });

  it("is read only for Owners and requests no school list", async () => {
    renderLedger(false);
    expect(await screen.findByText("MPESA-QX12")).toBeTruthy();
    expect(screen.getByText("Read only")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Void|Review payment/ })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) => String(input).includes("/platform/schools")),
    ).toBe(false);
  });
});

describe("PlatformPaymentsLedger school picker", () => {
  function manySchools(count: number) {
    return Array.from({ length: count }, (_, index) => {
      const number = String(index + 1).padStart(3, "0");
      return directorySchool(`school-${number}`, `School ${number}`);
    });
  }

  function schoolOptionNames() {
    return within(screen.getByLabelText("Paying school"))
      .getAllByRole("option")
      .map((option) => option.textContent);
  }

  it("loads the first page of schools with its position in the full list", async () => {
    schoolDirectory = manySchools(130);
    renderLedger(true);
    expect(await screen.findByText("Schools 1–25 of 130")).toBeTruthy();
    const names = schoolOptionNames();
    expect(names).toHaveLength(26);
    expect(names.slice(1, 3)).toEqual(["School 001", "School 002"]);
    expect(schoolRequests()[0]?.search).toBe("?limit=25&offset=0");
  });

  it("pages through schools with the server's offset", async () => {
    schoolDirectory = manySchools(130);
    renderLedger(true);
    await screen.findByText("Schools 1–25 of 130");
    expect(
      (screen.getByRole("button", { name: "Previous schools" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next schools" }));
    expect(await screen.findByText("Schools 26–50 of 130")).toBeTruthy();
    expect(schoolOptionNames()[1]).toBe("School 026");
    expect(schoolRequests().some((url) => url.searchParams.get("offset") === "25")).toBe(true);
  });

  it("stays on the next school page after the unchanged search's debounce elapses", async () => {
    schoolDirectory = manySchools(130);
    renderLedger(true);
    await screen.findByText("Schools 1–25 of 130");
    fireEvent.click(screen.getByRole("button", { name: "Next schools" }));
    expect(await screen.findByText("Schools 26–50 of 130")).toBeTruthy();

    // Outlast the 300 ms search debounce scheduled on mount. With no change to the search it
    // must not return the list to the first page.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.getByText("Schools 26–50 of 130")).toBeTruthy();
    expect(schoolOptionNames()[1]).toBe("School 026");
    expect(schoolRequests().filter((url) => url.searchParams.get("offset") === "0").length).toBe(1);
  });

  it("finds a school beyond the first 100 by server search and records a payment for it", async () => {
    schoolDirectory = manySchools(130);
    renderLedger(true);
    await screen.findByText("Schools 1–25 of 130");
    fireEvent.change(screen.getByLabelText("Find a school"), {
      target: { value: "  school 127 " },
    });
    expect(await screen.findByText("Schools 1–1 of 1")).toBeTruthy();
    const searched = schoolRequests().at(-1);
    expect(searched?.searchParams.get("search")).toBe("school 127");
    expect(searched?.searchParams.get("offset")).toBe("0");

    fireEvent.change(screen.getByLabelText("Paying school"), { target: { value: "school-127" } });
    fireEvent.change(screen.getByLabelText("Amount received"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Reference"), { target: { value: "REF-127" } });
    fireEvent.click(screen.getByRole("button", { name: "Review payment" }));
    const dialog = screen.getByRole("dialog", { name: "Record this payment?" });
    expect(within(dialog).getByText("School 127")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }));
    await screen.findByText(/^Recorded /);
    const posted = fetchMock.mock.calls.find(
      ([input, init]) => String(input).endsWith("/platform/payments") && init?.method === "POST",
    );
    expect(JSON.parse(String(posted?.[1]?.body)).schoolId).toBe("school-127");
  });

  it("keeps the selected school selected when the search results change", async () => {
    schoolDirectory = manySchools(130);
    renderLedger(true);
    await screen.findByText("Schools 1–25 of 130");
    fireEvent.change(screen.getByLabelText("Find a school"), { target: { value: "School 127" } });
    await screen.findByText("Schools 1–1 of 1");
    fireEvent.change(screen.getByLabelText("Paying school"), { target: { value: "school-127" } });

    fireEvent.change(screen.getByLabelText("Find a school"), { target: { value: "School 00" } });
    expect(await screen.findByText("Schools 1–9 of 9")).toBeTruthy();
    const select = screen.getByLabelText("Paying school") as HTMLSelectElement;
    expect(select.value).toBe("school-127");
    expect(schoolOptionNames()).toContain("School 127");
    expect(schoolOptionNames()).toContain("School 001");
  });

  it("shows an honest empty result for a search with no matches", async () => {
    schoolDirectory = manySchools(130);
    renderLedger(true);
    await screen.findByText("Schools 1–25 of 130");
    fireEvent.change(screen.getByLabelText("Find a school"), { target: { value: "zzz" } });
    expect(await screen.findByText("No schools match “zzz”.")).toBeTruthy();
    expect(schoolOptionNames()).toEqual(["Choose"]);
    expect(screen.queryByRole("button", { name: "Next schools" })).toBeNull();
  });

  it("shows loading, then a retryable error that recovers", async () => {
    let failures = 1;
    schoolOverride = async () => {
      if (failures === 0) return undefined;
      failures -= 1;
      return jsonResponse(500, { error: { code: "INTERNAL", message: "Unavailable" } });
    };
    renderLedger(true);
    expect(screen.getByRole("option", { name: "Loading schools..." })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("option", { name: "North School" })).toBeTruthy();
    expect(screen.getByLabelText("Find a school")).toBeTruthy();
  });

  it("never lets a slower, older search replace newer results", async () => {
    schoolDirectory = manySchools(130);
    let releaseSlow: (() => void) | undefined;
    schoolOverride = (url) => {
      if (url.searchParams.get("search") !== "school 01") return undefined;
      return new Promise((resolve) => {
        releaseSlow = () => resolve(schoolPage(url));
      });
    };
    renderLedger(true);
    await screen.findByText("Schools 1–25 of 130");
    fireEvent.change(screen.getByLabelText("Find a school"), { target: { value: "school 01" } });
    await vi.waitFor(() => expect(releaseSlow).toBeDefined());
    fireEvent.change(screen.getByLabelText("Find a school"), { target: { value: "school 120" } });
    expect(await screen.findByText("Schools 1–1 of 1")).toBeTruthy();

    releaseSlow?.();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText("Schools 1–1 of 1")).toBeTruthy();
    expect(schoolOptionNames()).toEqual(["Choose", "School 120"]);
  });

  it("debounces typing into a single search request", async () => {
    schoolDirectory = manySchools(130);
    renderLedger(true);
    await screen.findByText("Schools 1–25 of 130");
    const before = schoolRequests().length;
    for (const value of ["s", "sc", "sch", "school 1"]) {
      fireEvent.change(screen.getByLabelText("Find a school"), { target: { value } });
    }
    await screen.findByText("Schools 1–25 of 31");
    const searches = schoolRequests()
      .slice(before)
      .map((url) => url.searchParams.get("search"));
    expect(searches).toEqual(["school 1"]);
  });
});
