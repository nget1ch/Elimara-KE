import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { isParentOnlyAccess } from "@/lib/api/parent-portal";
import { jsonResponse } from "@/test-utils/mock-response";
import { ParentPortalPage, parentPortalUnavailableCapabilities } from "./parent-portal-page";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: { id: "school-1", name: "Authorized School", permissions: ["portal.children.read"] },
  })),
}));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const base = "/api/v1/schools/school-1/me/children";
const amani = {
  id: "child-a",
  admissionNumber: "2026/001",
  givenName: "Amani",
  middleName: null,
  familyName: "Otieno",
  status: "ACTIVE",
};
const baraka = { ...amani, id: "child-b", admissionNumber: "2026/002", givenName: "Baraka" };
const notFound = (code: string) => jsonResponse(404, { error: { code, message: "Not found" } });

let linked = [amani, baraka];
let attendanceTotal = 2;
const fetchMock = vi.fn<typeof fetch>();

function attendance(url: URL, childId: string) {
  const limit = Number(url.searchParams.get("limit"));
  const offset = Number(url.searchParams.get("offset"));
  const all = Array.from({ length: attendanceTotal }, (_, index) => ({
    date: `2026-03-${String(index + 1).padStart(2, "0")}`,
    type: "STUDENT_DAILY",
    status: childId === "child-a" ? "PRESENT" : "ABSENT",
    reasonName: null,
  }));
  return jsonResponse(200, {
    data: all.slice(offset, offset + limit),
    meta: { limit, offset, total: attendanceTotal },
  });
}

function server(input: RequestInfo | URL) {
  const url = new URL(String(input), "http://local");
  if (url.pathname === base) return jsonResponse(200, { data: linked });
  const match = url.pathname.match(/^\/api\/v1\/schools\/school-1\/me\/children\/([^/]+)(\/.*)?$/);
  const childId = match?.[1];
  if (!childId || !linked.some((child) => child.id === childId))
    return notFound("RECORD_NOT_FOUND");
  if (match?.[2] === "/attendance") return attendance(url, childId);
  if (match?.[2] === "/fee-balance") {
    return jsonResponse(200, {
      data: {
        totalCharges: childId === "child-a" ? "15000.00" : "9000.00",
        totalPayments: "10000.00",
        outstandingCharges: childId === "child-a" ? "5000.00" : "0.00",
        unappliedCredit: "0.00",
      },
    });
  }
  return notFound("NOT_FOUND");
}

function withPermissions(permissions: string[]) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ParentPortalPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const urls = () => fetchMock.mock.calls.map(([input]) => String(input));

beforeEach(() => {
  withPermissions(["portal.children.read"]);
  linked = [amani, baraka];
  attendanceTotal = 2;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input) => Promise.resolve(server(input)));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Parent portal", () => {
  it("shows the first linked child's profile, fee balance and attendance", async () => {
    renderPage();
    expect(screen.getByText("Loading your linked children...")).toBeTruthy();
    const profile = await screen.findByRole("region", { name: "Profile" });
    expect(within(profile).getByText("Amani Otieno")).toBeTruthy();
    expect(within(profile).getByText("2026/001")).toBeTruthy();
    expect(await screen.findByText("5000.00")).toBeTruthy();
    expect(await screen.findByText("Showing 1–2 of 2")).toBeTruthy();
  });

  it("switches between linked children and requests only server-listed children", async () => {
    renderPage();
    await screen.findByText("5000.00");
    fireEvent.click(screen.getByRole("button", { name: "Baraka Otieno" }));
    expect(await screen.findByText("No balance due")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Baraka Otieno" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    for (const url of urls()) {
      expect(url.startsWith(base)).toBe(true);
      const childId = url.slice(base.length).split(/[/?]/)[1];
      if (childId) expect(["child-a", "child-b"]).toContain(childId);
      expect(url).not.toMatch(/\/students\/|\/guardians|\/finance\//);
    }
  });

  it("requests nothing without parent portal access", async () => {
    withPermissions(["portal.self.read"]);
    renderPage();
    expect(screen.getByText("Parent portal unavailable")).toBeTruthy();
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled());
  });

  it("explains an account with no linked children", async () => {
    linked = [];
    renderPage();
    expect(await screen.findByText("No linked children")).toBeTruthy();
    expect(urls()).toEqual([base]);
  });

  it("does not mistake a server without the portal for an empty family", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(notFound("NOT_FOUND")));
    renderPage();
    expect(await screen.findByText("Parent portal not available yet")).toBeTruthy();
  });

  it("shows access denied when the server refuses", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(403, { error: { code: "FORBIDDEN", message: "Denied" } })),
    );
    renderPage();
    expect(await screen.findByText("Parent portal unavailable")).toBeTruthy();
  });

  it("offers a retry when the children fail to load", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(jsonResponse(500, { error: { code: "INTERNAL", message: "Boom" } })),
    );
    renderPage();
    expect(await screen.findByText("Your linked children could not be loaded.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByRole("region", { name: "Profile" })).toBeTruthy();
  });

  it("stops showing a child whose link was removed and refreshes the list", async () => {
    renderPage();
    await screen.findByText("5000.00");
    linked = [baraka];
    fireEvent.click(screen.getByRole("button", { name: "Baraka Otieno" }));
    await screen.findByText("No balance due");
    linked = [];
    fireEvent.click(screen.getByRole("button", { name: "Amani Otieno" }));
    expect(await screen.findByText("Child not available")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Refresh children" })[0] as HTMLElement);
    expect(await screen.findByText("No linked children")).toBeTruthy();
  });

  it("explains a child with no fee account", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/fee-balance")) return Promise.resolve(notFound("RECORD_NOT_FOUND"));
      return Promise.resolve(server(input));
    });
    renderPage();
    expect(await screen.findByText("No fee account has been opened for Amani.")).toBeTruthy();
  });

  it("filters attendance by date and pages through long histories", async () => {
    attendanceTotal = 30;
    renderPage();
    expect(await screen.findByText("Showing 1–25 of 30")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Showing 26–30 of 30")).toBeTruthy();

    const form = screen.getByRole("form", { name: "Attendance date range" });
    fireEvent.change(within(form).getByLabelText("From"), { target: { value: "2026-03-20" } });
    fireEvent.change(within(form).getByLabelText("To"), { target: { value: "2026-03-01" } });
    fireEvent.click(within(form).getByRole("button", { name: "Apply dates" }));
    expect(screen.getByRole("alert").textContent).toContain("start date must be on or before");
    fireEvent.change(within(form).getByLabelText("To"), { target: { value: "2026-03-31" } });
    fireEvent.click(within(form).getByRole("button", { name: "Apply dates" }));
    await waitFor(() =>
      expect(
        urls().some((url) => url.includes("from=2026-03-20") && url.includes("offset=0")),
      ).toBe(true),
    );
  });

  it("lists the capabilities the backend does not yet provide to parents", async () => {
    renderPage();
    await screen.findByRole("region", { name: "Profile" });
    for (const capability of parentPortalUnavailableCapabilities) {
      expect(screen.getByText(capability)).toBeTruthy();
    }
  });
});

describe("Parent portal navigation", () => {
  it("shows a parent only the dashboard and their children", () => {
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["portal.children.read"] }).map(
        (item) => item.href,
      ),
    ).toEqual(["/dashboard", "/parent"]);
  });

  it("identifies parent-only accounts for the landing redirect", () => {
    expect(isParentOnlyAccess(["portal.children.read"])).toBe(true);
    expect(isParentOnlyAccess(["portal.children.read", "library.catalog.read"])).toBe(false);
    expect(isParentOnlyAccess(["portal.self.read"])).toBe(false);
    expect(isParentOnlyAccess([])).toBe(false);
  });
});
