import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { AcademicPortal } from "./academic-portal";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: {
      id: "school-1",
      name: "Elimara Development Academy",
      permissions: [
        "academics.configuration.read",
        "assessments.read",
        "attendance.register.read",
        "timetable.read",
        "reports.academics.read",
      ],
    },
  })),
}));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

function renderAcademicPortal() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AcademicPortal />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/academic-years")) {
      return jsonResponse(200, {
        data: [{ id: "year-1", name: "2026/2027", status: "ACTIVE" }],
        meta: { limit: 20, offset: 0, total: 1 },
      });
    }
    if (url.includes("/terms")) {
      return jsonResponse(200, {
        data: [{ id: "term-1", academicYearId: "year-1", name: "Term 1", status: "ACTIVE" }],
        meta: { limit: 20, offset: 0, total: 1 },
      });
    }
    if (url.includes("/classes")) {
      return jsonResponse(200, {
        data: [
          { id: "class-1", name: "Form 1", status: "ACTIVE" },
          { id: "class-2", name: "Form 2", status: "ACTIVE" },
        ],
        meta: { limit: 50, offset: 0, total: 2 },
      });
    }
    if (url.includes("/streams")) {
      return jsonResponse(200, {
        data: [{ id: "stream-1", classId: "class-1", name: "East", status: "ACTIVE" }],
        meta: { limit: 100, offset: 0, total: 1 },
      });
    }
    if (url.includes("/subjects")) {
      return jsonResponse(200, {
        data: [
          { id: "sub-1", name: "Mathematics", status: "ACTIVE" },
          { id: "sub-2", name: "English", status: "ACTIVE" },
        ],
        meta: { limit: 50, offset: 0, total: 2 },
      });
    }
    if (url.includes("/assessments")) {
      return jsonResponse(200, {
        data: [
          {
            id: "asm-1",
            title: "Mid-Term Math",
            classId: "class-1",
            subjectId: "sub-1",
            status: "OPEN",
            rosterCount: 40,
            enteredCount: 36,
            missingCount: 4,
            maxMarks: "100.00",
            startsOn: "2026-02-01",
            endsOn: "2026-02-10",
          },
        ],
        meta: { limit: 100, offset: 0, total: 1 },
      });
    }
    if (url.includes("/reports/academics")) {
      return jsonResponse(200, {
        assessmentCount: 1,
        eligibleCount: 40,
        enteredCount: 36,
        missingCount: 4,
        publishedCount: 0,
      });
    }
    if (url.includes("/reports/attendance")) {
      return jsonResponse(200, {
        data: [{ date: "2026-02-01", status: "PRESENT", total: 40 }],
      });
    }
    return jsonResponse(200, { data: [], meta: { total: 0 } });
  });
});

describe("AcademicPortal Component", () => {
  it("renders the portal header and period filters", async () => {
    renderAcademicPortal();

    expect(screen.getByRole("heading", { name: "Academic Portal" })).toBeTruthy();
    expect(screen.getByText(/Welcome back/)).toBeTruthy();
    expect(await screen.findByText("2026/2027")).toBeTruthy();
    expect(await screen.findByText("Term 1")).toBeTruthy();
  });

  it("renders the top KPI cards with live metric counts", async () => {
    renderAcademicPortal();

    expect(await screen.findByText("2 Classes")).toBeTruthy();
    expect(screen.getByText("Attendance Rate")).toBeTruthy();
    expect(screen.getByText("Assessments Cycle")).toBeTruthy();
    expect(screen.getByText("Marks Entry Progress")).toBeTruthy();
  });

  it("displays the assessment moderation pipeline stages", () => {
    renderAcademicPortal();

    expect(screen.getByText("Assessment Moderation Pipeline")).toBeTruthy();
    expect(screen.getByText("1. Drafts")).toBeTruthy();
    expect(screen.getByText("2. Open")).toBeTruthy();
    expect(screen.getByText("3. Moderation")).toBeTruthy();
    expect(screen.getByText("4. Finalized")).toBeTruthy();
    expect(screen.getByText("5. Published")).toBeTruthy();
  });

  it("renders the quick action navigation links", () => {
    renderAcademicPortal();

    expect(screen.getByRole("link", { name: /View Timetable/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Manage Classes/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Record Marks/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Generate Reports/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Manage Exams/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Academic Settings/i })).toBeTruthy();
  });

  it("renders the performance trend, class performance, and events sections", async () => {
    renderAcademicPortal();

    expect(screen.getByText("Performance Trend")).toBeTruthy();
    expect(screen.getByText("Class Performance")).toBeTruthy();
    expect(screen.getByText("Upcoming Academic Events")).toBeTruthy();
    expect(await screen.findByText("Form 1")).toBeTruthy();
    expect(screen.getByText("Term 1 Exams Begin")).toBeTruthy();
  });

  it("tracks missing marks and surfaces academic insights", async () => {
    renderAcademicPortal();

    expect(await screen.findByText("Mid-Term Math")).toBeTruthy();
    expect(screen.getByText(/4 of 40 marks pending entry/)).toBeTruthy();
    expect(screen.getByText("Curriculum Coverage")).toBeTruthy();
    expect(screen.getByText("Academic Dean Governance Overview")).toBeTruthy();
    expect(screen.getByText("Report Card Readiness")).toBeTruthy();
  });

  it("switches to Academic Organisation tab and verifies structure controls and links", async () => {
    renderAcademicPortal();

    const orgTab = screen.getByRole("tab", { name: /Academic Organisation/i });
    fireEvent.click(orgTab);

    expect(await screen.findByRole("heading", { name: "Academic Organisation" })).toBeTruthy();
    expect(screen.getByText("Academic Years & Terms")).toBeTruthy();
    expect(screen.getByText("Classes & Streams")).toBeTruthy();
    expect(screen.getByText("Subjects & Curriculum")).toBeTruthy();
    expect(screen.getByText("Teacher-Subject Allocation")).toBeTruthy();

    const yearsLink = screen.getByRole("link", { name: /Configure Academic Years & Terms/i });
    expect(yearsLink.getAttribute("href")).toBe("/academics/configure");

    const classesLink = screen.getByRole("link", { name: /Manage Classes & Streams/i });
    expect(classesLink.getAttribute("href")).toBe("/academics/configure");

    const subjectsLink = screen.getByRole("link", { name: /View Subject Catalog/i });
    expect(subjectsLink.getAttribute("href")).toBe("/academics/configure");
  });

  it("switches to Teaching & Learning tab and verifies timetable and curriculum coverage", async () => {
    renderAcademicPortal();

    const teachingTab = screen.getByRole("tab", { name: /Teaching & Learning/i });
    fireEvent.click(teachingTab);

    expect(await screen.findByRole("heading", { name: "Teaching & Learning" })).toBeTruthy();
    expect(screen.getByText("School Timetables")).toBeTruthy();
    expect(screen.getByText("Lesson Plans & Schemes of Work")).toBeTruthy();

    const timetableLink = screen.getByRole("link", { name: /Open School Timetable/i });
    expect(timetableLink.getAttribute("href")).toBe("/timetable");

    const attendanceLink = screen.getByRole("link", { name: /View School Attendance Registers/i });
    expect(attendanceLink.getAttribute("href")).toBe("/attendance");
  });

  it("switches to Assessment & Exams tab and verifies lifecycle pipeline and assessments table", async () => {
    renderAcademicPortal();

    const assessmentsTab = screen.getByRole("tab", { name: /Assessment & Exams/i });
    fireEvent.click(assessmentsTab);

    expect(await screen.findByRole("heading", { name: "Assessment & Examinations" })).toBeTruthy();
    expect(screen.getByText("Assessment Approval Lifecycle")).toBeTruthy();
    expect(await screen.findByText(/Current Cycle Assessments/i)).toBeTruthy();

    const examLink = screen.getByRole("link", { name: /Open Full Examination Workspace/i });
    expect(examLink.getAttribute("href")).toBe("/examinations");

    expect(await screen.findByText("Mid-Term Math")).toBeTruthy();
    expect(screen.getByText("4 pending")).toBeTruthy();
  });

  it("switches to Results & Progress tab and verifies gradebooks and report card readiness", async () => {
    renderAcademicPortal();

    const resultsTab = screen.getByRole("tab", { name: /Results & Progress/i });
    fireEvent.click(resultsTab);

    expect(await screen.findByRole("heading", { name: "Results & Progress" })).toBeTruthy();
    expect(screen.getByText("Master Gradebooks")).toBeTruthy();
    expect(screen.getByText("Report Cards")).toBeTruthy();
    expect(screen.getByText("Academic Interventions")).toBeTruthy();
    expect(screen.getByText("Promotion & Progression")).toBeTruthy();

    const gradebooksLink = screen.getByRole("link", { name: /View Class Gradebooks/i });
    expect(gradebooksLink.getAttribute("href")).toBe("/examinations");

    const reportsLink = screen.getByRole("link", { name: /Generate Term Report Cards/i });
    expect(reportsLink.getAttribute("href")).toBe("/reports");
  });

  it("switches to Monitoring & Reports tab and verifies analytics and export shortcuts", async () => {
    renderAcademicPortal();

    const reportsTab = screen.getByRole("tab", { name: /Monitoring & Reports/i });
    fireEvent.click(reportsTab);

    expect(await screen.findByRole("heading", { name: "Monitoring & Reporting" })).toBeTruthy();
    expect(screen.getByText("Academic Analytics")).toBeTruthy();
    expect(screen.getByText("Official Academic Reports")).toBeTruthy();

    const analyticsLink = screen.getByRole("link", { name: /Explore School Analytics/i });
    expect(analyticsLink.getAttribute("href")).toBe("/reports");

    const officialReportsLink = screen.getByRole("link", { name: /Generate Official Reports/i });
    expect(officialReportsLink.getAttribute("href")).toBe("/reports");
  });

  it("switches to Administration & Audit tab and verifies settings and activity history", async () => {
    renderAcademicPortal();

    const adminTab = screen.getByRole("tab", { name: /Administration & Audit/i });
    fireEvent.click(adminTab);

    expect(await screen.findByRole("heading", { name: "Academic Administration & Audit" })).toBeTruthy();
    expect(screen.getByText("Academic Settings")).toBeTruthy();
    expect(screen.getByText("Academic Activity History")).toBeTruthy();

    const settingsLink = screen.getByRole("link", { name: /Configure Academic Settings/i });
    expect(settingsLink.getAttribute("href")).toBe("/settings");

    const auditLink = screen.getByRole("link", { name: /View Activity & Audit Logs/i });
    expect(auditLink.getAttribute("href")).toBe("/examinations");
  });
});
