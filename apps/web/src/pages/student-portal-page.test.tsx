import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { isStudentOnlyAccess } from "@/lib/api/student-portal";
import { jsonResponse } from "@/test-utils/mock-response";
import { StudentPortalPage, studentPortalUnavailableCapabilities } from "./student-portal-page";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: { id: "school-1", name: "Authorized School", permissions: ["portal.self.read"] },
  })),
}));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const base = "/api/v1/schools/school-1/me/student";
const self = {
  id: "student-record-id",
  admissionNumber: "2026/014",
  givenName: "Amani",
  middleName: null,
  familyName: "Otieno",
  status: "ACTIVE",
};
const fetchMock = vi.fn<typeof fetch>();
let attendanceTotal = 2;

function attendancePage(url: URL) {
  const limit = Number(url.searchParams.get("limit"));
  const offset = Number(url.searchParams.get("offset"));
  const all = Array.from({ length: attendanceTotal }, (_, index) => ({
    date: `2026-03-${String(index + 1).padStart(2, "0")}`,
    type: "STUDENT_DAILY",
    status: index % 2 ? "ABSENT" : "PRESENT",
    reasonName: null,
  }));
  return jsonResponse(200, {
    data: all.slice(offset, offset + limit),
    meta: { limit, offset, total: attendanceTotal },
  });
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
        <StudentPortalPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function requestedUrls() {
  return fetchMock.mock.calls.map(([input]) => String(input));
}

beforeEach(() => {
  withPermissions(["portal.self.read"]);
  attendanceTotal = 2;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input) => {
    const url = new URL(String(input), "http://local");
    if (url.pathname === base) return Promise.resolve(jsonResponse(200, { data: self }));
    if (url.pathname === `${base}/attendance`) return Promise.resolve(attendancePage(url));
    return Promise.resolve(
      jsonResponse(404, { error: { code: "NOT_FOUND", message: "Unexpected" } }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Student portal", () => {
  it("shows the signed-in student's own record and attendance", async () => {
    renderPage();
    expect(screen.getByText("Loading your student record...")).toBeTruthy();
    expect(await screen.findByText("Welcome, Amani")).toBeTruthy();
    const details = screen.getByRole("region", { name: "Profile and academic details" });
    expect(within(details).getByText("2026/014")).toBeTruthy();
    expect(within(details).getByText("Amani Otieno")).toBeTruthy();
    expect(await screen.findByText("2026-03-02")).toBeTruthy();
    expect(screen.getByText("Showing 1–2 of 2")).toBeTruthy();
  });

  it("uses only session-derived /me paths and never sends a student ID", async () => {
    renderPage();
    await screen.findByText("2026-03-01");
    const urls = requestedUrls();
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url.startsWith(base)).toBe(true);
      expect(url).not.toContain(self.id);
      expect(url).not.toMatch(/studentId|\/students\//);
    }
  });

  it("does not request anything without student portal access", async () => {
    withPermissions(["students.profile.read"]);
    renderPage();
    expect(screen.getByText("Student portal unavailable")).toBeTruthy();
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled());
  });

  it("explains an account with no linked student record", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        jsonResponse(404, { error: { code: "RECORD_NOT_FOUND", message: "Not found" } }),
      ),
    );
    renderPage();
    expect(await screen.findByText("No student record linked")).toBeTruthy();
  });

  it("does not mistake a server without the portal for an unlinked account", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } })),
    );
    renderPage();
    expect(await screen.findByText("Student portal not available yet")).toBeTruthy();
    expect(screen.queryByText("No student record linked")).toBeNull();
  });

  it("shows access denied when the server refuses", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(403, { error: { code: "FORBIDDEN", message: "Denied" } })),
    );
    renderPage();
    expect(await screen.findByText("Student portal unavailable")).toBeTruthy();
  });

  it("offers a retry when the record fails to load", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(jsonResponse(500, { error: { code: "INTERNAL", message: "Boom" } })),
    );
    renderPage();
    expect(await screen.findByText("Your student record could not be loaded.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Welcome, Amani")).toBeTruthy();
  });

  it("shows an empty attendance history", async () => {
    attendanceTotal = 0;
    renderPage();
    expect(await screen.findByText("No attendance recorded yet.")).toBeTruthy();
    expect(
      screen.getByText("The authorized student attendance query returned no records."),
    ).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Attendance pages" })).toBeNull();
  });

  it("filters attendance by date and rejects an inverted range", async () => {
    renderPage();
    await screen.findByText("2026-03-01");
    const form = screen.getByRole("form", { name: "Attendance date range" });
    fireEvent.change(within(form).getByLabelText("From"), { target: { value: "2026-03-10" } });
    fireEvent.change(within(form).getByLabelText("To"), { target: { value: "2026-03-01" } });
    fireEvent.click(within(form).getByRole("button", { name: "Apply dates" }));
    expect(screen.getByRole("alert").textContent).toContain("start date must be on or before");

    fireEvent.change(within(form).getByLabelText("To"), { target: { value: "2026-03-31" } });
    fireEvent.click(within(form).getByRole("button", { name: "Apply dates" }));
    await waitFor(() =>
      expect(
        requestedUrls().some(
          (url) => url.includes("from=2026-03-10") && url.includes("to=2026-03-31"),
        ),
      ).toBe(true),
    );
  });

  it("pages through a long attendance history", async () => {
    attendanceTotal = 30;
    renderPage();
    expect(await screen.findByText("Showing 1–25 of 30")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Previous" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Showing 26–30 of 30")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next" }).hasAttribute("disabled")).toBe(true);
  });

  it("shows an attendance error with retry without hiding the record", async () => {
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname === base) return Promise.resolve(jsonResponse(200, { data: self }));
      return Promise.resolve(jsonResponse(500, { error: { code: "INTERNAL", message: "Boom" } }));
    });
    renderPage();
    expect(await screen.findByText("Your attendance could not be loaded.")).toBeTruthy();
    expect(screen.getByText("Welcome, Amani")).toBeTruthy();
  });

  it("lists the capabilities the backend does not yet provide to students", async () => {
    renderPage();
    await screen.findByText("Welcome, Amani");
    for (const capability of studentPortalUnavailableCapabilities) {
      expect(screen.getByText(capability)).toBeTruthy();
    }
  });
});

describe("Student portal navigation and landing", () => {
  it("shows a student only the dashboard and their own portal", () => {
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["portal.self.read"] }).map(
        (item) => item.href,
      ),
    ).toEqual(["/dashboard", "/student"]);
  });

  it("does not show the portal link to staff", () => {
    const hrefs = getVisibleSchoolNavigationItems({
      permissions: ["students.profile.read", "staff.profile.read"],
    }).map((item) => item.href);
    expect(hrefs).not.toContain("/student");
  });

  it("redirects only student-only accounts away from the school dashboard", () => {
    expect(isStudentOnlyAccess(["portal.self.read"])).toBe(true);
    expect(isStudentOnlyAccess(["portal.self.read", "library.catalog.read"])).toBe(false);
    expect(isStudentOnlyAccess(["portal.children.read"])).toBe(false);
    expect(isStudentOnlyAccess([])).toBe(false);
  });
});
