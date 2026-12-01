import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { LibraryPolicyPanel } from "./library-policy-panel";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({ school: { id: "school-1", name: "Authorized School" } })),
}));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
const policyUrl = "/api/v1/schools/school-1/library/policy";
const existingPolicy = {
  loanPeriodDays: 14,
  maxActiveLoans: 3,
  maxRenewals: 1,
  reservationHoldDays: 2,
  updatedAt: "2026-10-20T10:00:00.000Z",
};

/** Server state for GET; a successful PUT replaces it, as the real endpoint does. */
let storedPolicy: typeof existingPolicy | null;
let putResponses: Response[];

function renderPanel() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LibraryPolicyPanel />
    </QueryClientProvider>,
  );
}

function calls(method: string) {
  return fetchMock.mock.calls.filter(
    ([input, init]) => String(input) === policyUrl && (init?.method ?? "GET") === method,
  );
}

function fill(form: HTMLElement, values: Partial<Record<string, string>>) {
  const labels: Record<string, string> = {
    loanPeriodDays: "Loan period (days)",
    maxActiveLoans: "Maximum active loans (books)",
    maxRenewals: "Maximum renewals (renewals)",
    reservationHoldDays: "Reservation hold (days)",
  };
  for (const [key, value] of Object.entries(values)) {
    fireEvent.change(within(form).getByLabelText(labels[key] ?? key), { target: { value } });
  }
}

beforeEach(() => {
  storedPolicy = existingPolicy;
  putResponses = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    if (String(input) !== policyUrl) {
      return Promise.resolve(jsonResponse(404, { error: { message: "Unexpected request" } }));
    }
    if (init?.method === "PUT") {
      const queued = putResponses.shift();
      if (queued) return Promise.resolve(queued);
      const body = JSON.parse(String(init.body));
      storedPolicy = { ...body, updatedAt: "2026-11-07T09:30:00.000Z" };
      return Promise.resolve(jsonResponse(200, { data: storedPolicy }));
    }
    return Promise.resolve(jsonResponse(200, { data: storedPolicy }));
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LibraryPolicyPanel", () => {
  it("shows a loading state, then the configured policy values", async () => {
    let resolve!: (response: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((done) => (resolve = done)));
    renderPanel();
    expect(screen.getByText("Loading circulation policy...")).toBeTruthy();
    resolve(jsonResponse(200, { data: existingPolicy }));

    const values = await screen.findByText("Loan period");
    const list = values.closest("dl") as HTMLElement;
    expect(within(list).getByText("14")).toBeTruthy();
    expect(within(list).getByText("3")).toBeTruthy();
    expect(within(list).getByText("1")).toBeTruthy();
    expect(within(list).getByText("2")).toBeTruthy();
    expect(screen.getByText(/Last updated/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit policy" })).toBeTruthy();
    expect(calls("PUT")).toHaveLength(0);
  });

  it("explains an unconfigured policy and saves a first policy", async () => {
    storedPolicy = null;
    renderPanel();
    expect(await screen.findByText("Not configured")).toBeTruthy();
    expect(screen.getByText(/refused by the server until a policy is configured/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Configure policy" }));
    const form = screen.getByRole("form", { name: "Circulation policy" });
    expect((within(form).getByLabelText("Loan period (days)") as HTMLInputElement).value).toBe("");
    fill(form, {
      loanPeriodDays: "21",
      maxActiveLoans: "4",
      maxRenewals: "0",
      reservationHoldDays: "3",
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save policy" }));

    expect(await screen.findByText(/Circulation policy saved/)).toBeTruthy();
    const [put] = calls("PUT");
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({
      loanPeriodDays: 21,
      maxActiveLoans: 4,
      maxRenewals: 0,
      reservationHoldDays: 3,
    });
    await waitFor(() => expect(calls("GET").length).toBeGreaterThan(1));
    const list = (await screen.findByText("Loan period")).closest("dl") as HTMLElement;
    expect(within(list).getByText("21")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Circulation policy" })).toBeNull();
  });

  it("edits an existing policy starting from the saved values", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Edit policy" }));
    const form = screen.getByRole("form", { name: "Circulation policy" });
    expect((within(form).getByLabelText("Loan period (days)") as HTMLInputElement).value).toBe(
      "14",
    );
    fill(form, { maxActiveLoans: "5" });
    fireEvent.click(within(form).getByRole("button", { name: "Save policy" }));

    expect(await screen.findByText(/Circulation policy saved/)).toBeTruthy();
    expect(JSON.parse(String(calls("PUT")[0]?.[1]?.body))).toEqual({
      loanPeriodDays: 14,
      maxActiveLoans: 5,
      maxRenewals: 1,
      reservationHoldDays: 2,
    });
    const list = (await screen.findByText("Maximum active loans")).closest("dl") as HTMLElement;
    expect(within(list).getByText("5")).toBeTruthy();
  });

  it("cancels editing without saving", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Edit policy" }));
    fill(screen.getByRole("form", { name: "Circulation policy" }), { loanPeriodDays: "99" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form", { name: "Circulation policy" })).toBeNull();
    expect(calls("PUT")).toHaveLength(0);
    expect(screen.getByText("14")).toBeTruthy();
  });

  it("validates the API's integer rules before sending a request", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Edit policy" }));
    const form = screen.getByRole("form", { name: "Circulation policy" });
    fill(form, {
      loanPeriodDays: "0",
      maxActiveLoans: "",
      maxRenewals: "-1",
      reservationHoldDays: "1.5",
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save policy" }));

    expect(within(form).getByText("Must be at least 1.")).toBeTruthy();
    expect(within(form).getByText("Enter a whole number of books.")).toBeTruthy();
    expect(within(form).getByText("Enter a whole number of renewals.")).toBeTruthy();
    expect(within(form).getByText("Enter a whole number of days.")).toBeTruthy();
    expect(within(form).getByLabelText("Loan period (days)").getAttribute("aria-invalid")).toBe(
      "true",
    );

    fill(form, {
      loanPeriodDays: "2147483648",
      maxActiveLoans: "1",
      maxRenewals: "0",
      reservationHoldDays: "1",
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save policy" }));
    expect(within(form).getByText("Must be 2,147,483,647 or less.")).toBeTruthy();
    expect(calls("PUT")).toHaveLength(0);
  });

  it("maps server validation issues to fields and allows saving again", async () => {
    putResponses.push(
      jsonResponse(400, {
        error: {
          code: "VALIDATION_FAILED",
          message: "Invalid request",
          issues: [
            { path: "reservationHoldDays", message: "Too small: expected number to be >=1" },
          ],
        },
      }),
    );
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Edit policy" }));
    const form = screen.getByRole("form", { name: "Circulation policy" });
    fireEvent.click(within(form).getByRole("button", { name: "Save policy" }));

    expect(
      await within(form).findByText(
        "The server rejected one or more values. Check the highlighted fields. You can correct the values and save again.",
      ),
    ).toBeTruthy();
    expect(within(form).getByText("Too small: expected number to be >=1")).toBeTruthy();

    fireEvent.click(within(form).getByRole("button", { name: "Save policy" }));
    expect(await screen.findByText(/Circulation policy saved/)).toBeTruthy();
    expect(calls("PUT")).toHaveLength(2);
  });

  it("explains a day duration outside the supported date range", async () => {
    putResponses.push(
      jsonResponse(400, {
        error: { code: "INVALID_POLICY_VALUE", message: "outside the supported date range" },
      }),
    );
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Edit policy" }));
    const form = screen.getByRole("form", { name: "Circulation policy" });
    fill(form, { loanPeriodDays: "2000000000" });
    fireEvent.click(within(form).getByRole("button", { name: "Save policy" }));
    expect(
      await within(form).findByText(/A day duration is too large to produce a valid date/),
    ).toBeTruthy();
  });

  it("keeps the form after a save failure and retries successfully", async () => {
    putResponses.push(jsonResponse(500, { error: { code: "INTERNAL", message: "Server error" } }));
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Edit policy" }));
    const form = screen.getByRole("form", { name: "Circulation policy" });
    fill(form, { maxRenewals: "2" });
    fireEvent.click(within(form).getByRole("button", { name: "Save policy" }));
    expect(await within(form).findByRole("alert")).toBeTruthy();
    expect(
      (within(form).getByLabelText("Maximum renewals (renewals)") as HTMLInputElement).value,
    ).toBe("2");

    fireEvent.click(within(form).getByRole("button", { name: "Save policy" }));
    expect(await screen.findByText(/Circulation policy saved/)).toBeTruthy();
    expect(JSON.parse(String(calls("PUT")[1]?.[1]?.body)).maxRenewals).toBe(2);
  });

  it("explains a denied save", async () => {
    putResponses.push(jsonResponse(403, { error: { code: "FORBIDDEN", message: "denied" } }));
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Edit policy" }));
    fireEvent.click(screen.getByRole("button", { name: "Save policy" }));
    expect(await screen.findByText(/The server denied saving the circulation policy/)).toBeTruthy();
  });

  it("offers retry after the policy fails to load", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(jsonResponse(500, { error: { code: "INTERNAL", message: "boom" } })),
    );
    renderPanel();
    expect(await screen.findByText("The circulation policy could not be loaded.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit policy" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByRole("button", { name: "Edit policy" })).toBeTruthy();
  });

  it("shows access unavailable and no controls when the server denies the read", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(403, { error: { code: "FORBIDDEN", message: "denied" } })),
    );
    renderPanel();
    expect(await screen.findByText("Policy access unavailable")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /policy/i })).toBeNull();
  });
});
