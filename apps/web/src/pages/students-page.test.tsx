import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { StudentsPage } from "./students-page";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: { id: "school-1", permissions: ["students.profile.read"] },
  })),
}));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
const student = {
  id: "student-1",
  admissionNumber: "ADM-001",
  admissionYearId: "year-1",
  admissionApplicationId: "application-1",
  givenName: "Amina",
  middleName: null,
  familyName: "Njeri",
  dateOfBirth: null,
  status: "ACTIVE",
  createdAt: "2026-09-01T10:00:00.000Z",
  updatedAt: "2026-09-01T10:00:00.000Z",
};
const studentSibling = {
  ...student,
  id: "student-2",
  admissionNumber: "ADM-002",
  givenName: "Leah",
};

function renderStudentsPage(initialEntry = "/students") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryClientProvider client={queryClient}>
        <StudentsPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("StudentsPage pagination", () => {
  beforeEach(() => {
    useAuthMock.mockReturnValue({
      school: { id: "school-1", permissions: ["students.profile.read"] },
    });
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      const offset = new URL(url, window.location.origin).searchParams.get("offset");
      const isStudents = url.includes("/students?");
      if (url.includes("/guardian-management-access")) {
        const school = useAuthMock.mock.results.at(-1)?.value.school;
        const canManage = school?.permissions.includes("students.guardian.manage") ?? false;
        return jsonResponse(200, { data: { canManage } });
      }

      return jsonResponse(200, {
        data: isStudents ? [student] : [],
        meta: {
          total: isStudents ? 30 : 0,
          limit: 25,
          offset: Number(offset ?? 0),
        },
      });
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("loads subsequent student pages and resets pagination when search changes", async () => {
    renderStudentsPage();
    expect(
      // Read-only viewers see plain "Students" wording rather than the registrar title.
      await screen.findByRole("heading", { name: "Students" }),
    ).toBeTruthy();
    expect(await screen.findByText("Showing 1–1 of 30 students.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Showing 26–26 of 30 students.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/students?limit=25&offset=25"),
      expect.any(Object),
    );

    fireEvent.change(
      screen.getByRole("searchbox", {
        name: "Search by student name or admission number",
      }),
      { target: { value: "Amina" } },
    );

    expect(await screen.findByText("Showing 1–1 of 30 students.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/students?limit=25&offset=0&q=Amina"),
      expect.any(Object),
    );
  });

  it("describes the student list as view-only for read-only viewers", async () => {
    renderStudentsPage();

    expect(await screen.findByRole("heading", { name: "Students" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Registrar / Student Records" })).toBeNull();
    expect(screen.getByText("View enrolled students and their academic placements.")).toBeTruthy();
    expect(screen.queryByText(/^Manage enrolled students/)).toBeNull();
  });

  it("keeps the registrar title and wording for viewers who can change student records", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: ["students.profile.read", "students.profile.update"],
      },
    });
    renderStudentsPage();

    expect(
      await screen.findByRole("heading", { name: "Registrar / Student Records" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Manage enrolled students, academic placements, and guardian directory relationships.",
      ),
    ).toBeTruthy();
  });

  it("uses the search term passed from the Registrar dashboard shortcut", async () => {
    renderStudentsPage("/students?q=ADM-001");

    const searchbox = await screen.findByRole("searchbox", {
      name: "Search by student name or admission number",
    });

    expect((searchbox as HTMLInputElement).value).toBe("ADM-001");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/students?limit=25&offset=0&q=ADM-001"),
      expect.any(Object),
    );
  });

  it("opens the Guardians Directory when selected by the Registrar dashboard shortcut", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: ["students.profile.read", "guardians.profile.read"],
      },
    });

    renderStudentsPage("/students?tab=guardians");

    expect(
      (await screen.findByRole("button", { name: /guardians directory/i })).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
  });

  it("uses the student list response limit and offset for pagination", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      const offset = Number(new URL(url, window.location.origin).searchParams.get("offset") ?? 0);

      return Promise.resolve(
        jsonResponse(200, {
          data: [student],
          meta: { total: 30, limit: 10, offset },
        }),
      );
    });

    renderStudentsPage();

    expect(await screen.findByText("Showing 1–1 of 30 students.")).toBeTruthy();
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Showing 11–11 of 30 students.")).toBeTruthy();
    expect(screen.getByText("Page 2 of 3")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/students?limit=10&offset=10"),
      expect.any(Object),
    );
  });

  it("uses the guardian list response limit for subsequent pages", async () => {
    useAuthMock.mockReturnValue({
      school: { id: "school-1", permissions: ["guardians.profile.read"] },
    });

    fetchMock.mockImplementation((input) => {
      const url = String(input);
      const offset = Number(new URL(url, window.location.origin).searchParams.get("offset") ?? 0);

      return Promise.resolve(
        jsonResponse(200, {
          data: [
            {
              id: "guardian-1",
              givenName: "Grace",
              middleName: null,
              familyName: "Njeri",
              email: null,
              phone: null,
              createdAt: "2026-09-01T10:00:00.000Z",
              updatedAt: "2026-09-01T10:00:00.000Z",
            },
          ],
          meta: { total: 30, limit: 10, offset },
        }),
      );
    });

    renderStudentsPage();

    expect(await screen.findByText("Showing 1–1 of 30 guardians.")).toBeTruthy();
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Showing 11–11 of 30 guardians.")).toBeTruthy();
    expect(screen.getByText("Page 2 of 3")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/guardians?limit=10&offset=10"),
      expect.any(Object),
    );
  });

  it("retries a failed student-list request and displays recovered records", async () => {
    let requestCount = 0;
    fetchMock.mockImplementation((input) => {
      if (!String(input).includes("/students?")) {
        return Promise.resolve(
          jsonResponse(200, { data: [], meta: { total: 0, limit: 25, offset: 0 } }),
        );
      }

      requestCount += 1;
      if (requestCount === 1) {
        return Promise.resolve(
          jsonResponse(503, {
            error: { message: "Student records are temporarily unavailable." },
          }),
        );
      }

      return Promise.resolve(
        jsonResponse(200, {
          data: [student],
          meta: { total: 1, limit: 25, offset: 0 },
        }),
      );
    });

    renderStudentsPage();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Student records are temporarily unavailable.",
    );
    const studentsTab = screen.getByRole("button", { name: /^Students Directory/ });
    expect(within(studentsTab).getByText("Unavailable")).toBeTruthy();
    expect(within(studentsTab).queryByText("0")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry loading students" }));

    expect(await screen.findByRole("button", { name: "Manage" })).toBeTruthy();
    expect(requestCount).toBe(2);
  });

  it("retries a failed guardian-list request and displays recovered records", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: ["students.profile.read", "guardians.profile.read"],
      },
    });
    const guardian = {
      id: "guardian-1",
      givenName: "Grace",
      middleName: null,
      familyName: "Njeri",
      email: "grace@example.test",
      phone: null,
      createdAt: "2026-09-01T10:00:00.000Z",
      updatedAt: "2026-09-01T10:00:00.000Z",
    };
    let requestCount = 0;
    fetchMock.mockImplementation((input) => {
      if (!String(input).includes("/guardians?")) {
        return Promise.resolve(
          jsonResponse(200, { data: [], meta: { total: 0, limit: 25, offset: 0 } }),
        );
      }

      requestCount += 1;
      if (requestCount === 1) {
        return Promise.resolve(
          jsonResponse(503, {
            error: { message: "Guardian records are temporarily unavailable." },
          }),
        );
      }

      return Promise.resolve(
        jsonResponse(200, {
          data: [guardian],
          meta: { total: 1, limit: 25, offset: 0 },
        }),
      );
    });

    renderStudentsPage();

    fireEvent.click(screen.getByRole("button", { name: /^Guardians Directory/ }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Guardian records are temporarily unavailable.",
    );
    const guardiansTab = screen.getByRole("button", { name: /^Guardians Directory/ });
    expect(within(guardiansTab).getByText("Unavailable")).toBeTruthy();
    expect(within(guardiansTab).queryByText("0")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry loading guardians" }));

    expect(await screen.findByRole("button", { name: "Grace Njeri" })).toBeTruthy();
    expect(requestCount).toBe(2);
  });

  it("announces guardian creation failures and preserves the entered values for retry", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: [
          "students.profile.read",
          "guardians.profile.read",
          "guardians.profile.manage",
        ],
      },
    });
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method === "POST") {
        return Promise.resolve(
          jsonResponse(503, {
            error: { message: "Guardian records are temporarily unavailable." },
          }),
        );
      }

      return Promise.resolve(
        jsonResponse(200, {
          data: [],
          meta: { total: 0, limit: 25, offset: 0 },
        }),
      );
    });

    renderStudentsPage();
    fireEvent.click(screen.getByRole("button", { name: /^Guardians Directory/ }));
    fireEvent.click(await screen.findByRole("button", { name: "New Guardian" }));

    const givenName = screen.getByRole("textbox", { name: /Given name/ });
    const familyName = screen.getByRole("textbox", { name: /Family name/ });
    const phone = screen.getByRole("textbox", { name: /Phone number/ });
    fireEvent.change(givenName, { target: { value: "Grace" } });
    fireEvent.change(familyName, { target: { value: "Njeri" } });
    fireEvent.change(phone, { target: { value: "+254700000000" } });
    const createButton = screen.getByRole("button", { name: "Create Guardian" });
    await waitFor(() => expect((createButton as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(createButton);

    const error = await screen.findByRole("alert");
    expect(error.textContent).toContain("Guardian records are temporarily unavailable.");
    expect(error.getAttribute("aria-live")).toBe("assertive");
    expect((givenName as HTMLInputElement).value).toBe("Grace");
    expect((familyName as HTMLInputElement).value).toBe("Njeri");
    expect((phone as HTMLInputElement).value).toBe("+254700000000");
    expect(
      (screen.getByRole("button", { name: "Create Guardian" }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("retries failed guardian profile history and reports when there are no revisions", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: ["students.profile.read", "guardians.profile.read"],
      },
    });

    const guardian = {
      id: "guardian-1",
      givenName: "Grace",
      middleName: null,
      familyName: "Njeri",
      email: "grace@example.test",
      phone: null,
      createdAt: "2026-09-01T10:00:00.000Z",
      updatedAt: "2026-09-01T10:00:00.000Z",
    };
    let historyRequestCount = 0;
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/guardians?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [guardian],
            meta: { total: 1, limit: 25, offset: 0 },
          }),
        );
      }

      if (url.includes("/guardians/guardian-1/profile-history")) {
        historyRequestCount += 1;
        if (historyRequestCount === 1) {
          return Promise.resolve(
            jsonResponse(503, {
              error: { message: "Guardian profile history is temporarily unavailable." },
            }),
          );
        }
        return Promise.resolve(jsonResponse(200, { data: [] }));
      }
      if (url.includes("/guardian-management-access")) {
        return Promise.resolve(jsonResponse(200, { data: { canManage: false } }));
      }

      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 25, offset: 0 } }),
      );
    });

    renderStudentsPage();
    fireEvent.click(screen.getByRole("button", { name: /^Guardians Directory/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Grace Njeri" }));

    expect(
      await screen.findByText("Guardian profile history is temporarily unavailable."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry loading guardian history" }));

    expect(
      await screen.findByText("No profile revisions recorded for this guardian."),
    ).toBeTruthy();
    expect(historyRequestCount).toBe(2);
  });

  it("does not request or expose student and guardian records without read permissions", () => {
    useAuthMock.mockReturnValue({ school: { id: "school-1", permissions: [] } });

    renderStudentsPage();

    expect(screen.getByRole("alert").textContent).toContain(
      "Your school access does not include permission to read student or guardian records.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps student detail actions read-only without the corresponding permissions", async () => {
    renderStudentsPage();

    fireEvent.click(await screen.findByRole("button", { name: "Manage" }));
    expect(await screen.findByText("Personal Information")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit Profile" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Change Status" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Link Guardian" })).toBeNull();
    expect(
      screen.getByText("Guardian details require guardian-profile read permission."),
    ).toBeTruthy();
  });

  it("creates an independent guardian, links multiple students, and manages each relationship", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: [
          "students.profile.read",
          "guardians.profile.read",
          "guardians.profile.manage",
          "students.guardian.manage",
        ],
      },
    });

    const students = [student, studentSibling];
    const guardians: Array<Record<string, unknown>> = [];
    const links: Array<{
      id: string;
      studentId: string;
      guardianId: string;
      relationship: string;
      authorizedAccess: boolean;
      canManage: boolean;
      student: typeof student;
    }> = [];
    let guardianId = "";
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), window.location.origin);
      const method = init?.method ?? "GET";

      if (
        url.pathname.endsWith("/guardians") &&
        !url.pathname.includes("/students/") &&
        method === "POST"
      ) {
        const body = JSON.parse(String(init?.body)) as {
          givenName: string;
          familyName: string;
          phone: string;
        };
        guardianId = "guardian-created";
        const record = {
          id: guardianId,
          givenName: body.givenName,
          middleName: null,
          familyName: body.familyName,
          email: null,
          phone: body.phone,
          createdAt: "2026-09-01T10:00:00.000Z",
          updatedAt: "2026-09-01T10:00:00.000Z",
        };
        guardians.push(record);
        return jsonResponse(201, { data: record });
      }

      if (url.pathname.includes("/students/") && url.pathname.includes("/guardians")) {
        const pathParts = url.pathname.split("/");
        const studentId = pathParts[pathParts.indexOf("students") + 1] ?? "";
        if (method === "POST") {
          const body = JSON.parse(String(init?.body)) as {
            relationship: string;
            authorizedAccess: boolean;
          };
          const record = {
            id: `link-${links.length + 1}`,
            studentId,
            guardianId,
            relationship: body.relationship,
            authorizedAccess: body.authorizedAccess,
            canManage: true,
            student: students.find((item) => item.id === studentId) ?? student,
          };
          links.push(record);
          return jsonResponse(201, { data: record });
        }
        if (method === "PATCH") {
          const record = links.find((link) => link.studentId === studentId);
          if (record) {
            Object.assign(record, JSON.parse(String(init?.body)));
          }
          return jsonResponse(200, { data: record });
        }
        if (method === "DELETE") {
          const index = links.findIndex((link) => link.studentId === studentId);
          if (index >= 0) links.splice(index, 1);
          return new Response(null, { status: 204 });
        }
      }

      if (url.pathname.includes("/guardians/") && url.pathname.endsWith("/students")) {
        return jsonResponse(200, { data: [...links] });
      }
      if (url.pathname.includes("/profile-history")) {
        return jsonResponse(200, { data: [] });
      }
      if (url.pathname.endsWith("/guardian-management-access")) {
        return jsonResponse(200, { data: { canManage: true } });
      }
      if (guardianId && url.pathname.endsWith(`/guardians/${guardianId}`)) {
        return jsonResponse(200, { data: guardians[0] });
      }
      if (url.pathname.endsWith("/guardians") && method === "GET") {
        return jsonResponse(200, {
          data: [...guardians],
          meta: { total: guardians.length, limit: 25, offset: 0 },
        });
      }
      if (url.pathname.endsWith("/students") && method === "GET") {
        return jsonResponse(200, {
          data: students,
          meta: { total: students.length, limit: 25, offset: 0 },
        });
      }
      return jsonResponse(404, { error: { message: "Not found." } });
    });

    renderStudentsPage();
    fireEvent.click(screen.getByRole("button", { name: /^Guardians Directory/ }));
    fireEvent.click(await screen.findByRole("button", { name: "New Guardian" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Given name/ }), {
      target: { value: "Grace" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /Family name/ }), {
      target: { value: "Njeri" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /Phone number/ }), {
      target: { value: "+254700000000" },
    });
    const createButton = screen.getByRole("button", { name: "Create Guardian" });
    await waitFor(() => expect((createButton as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(createButton);

    fireEvent.click(await screen.findByRole("button", { name: "Link student" }));
    const firstLinkDialogTitle = screen.getByRole("heading", {
      name: "Link student to guardian",
    });
    const firstLinkDialog = firstLinkDialogTitle.closest('[role="dialog"]');
    if (!(firstLinkDialog instanceof HTMLElement)) {
      throw new Error("Student-link dialog was not rendered.");
    }
    fireEvent.change(within(firstLinkDialog).getByLabelText("Student *"), {
      target: { value: student.id },
    });
    fireEvent.click(await within(firstLinkDialog).findByRole("button", { name: "Link student" }));
    expect(await screen.findByText("ADM-001 · Parent")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Link student" }));
    const secondLinkDialogTitle = screen.getByRole("heading", {
      name: "Link student to guardian",
    });
    const secondLinkDialog = secondLinkDialogTitle.closest('[role="dialog"]');
    if (!(secondLinkDialog instanceof HTMLElement)) {
      throw new Error("Student-link dialog was not rendered.");
    }
    fireEvent.change(within(secondLinkDialog).getByLabelText("Student *"), {
      target: { value: studentSibling.id },
    });
    fireEvent.change(within(secondLinkDialog).getByLabelText("Relationship *"), {
      target: { value: "Sibling" },
    });
    fireEvent.click(await within(secondLinkDialog).findByRole("button", { name: "Link student" }));
    expect(await screen.findByText("ADM-002 · Sibling")).toBeTruthy();

    const firstStudentRow = screen.getByText("ADM-001 · Parent").closest("li");
    if (!(firstStudentRow instanceof HTMLElement)) {
      throw new Error("Linked student row was not rendered.");
    }
    fireEvent.click(within(firstStudentRow).getByRole("button", { name: "Edit" }));
    const editDialogTitle = await screen.findByRole("heading", { name: "Edit Relationship" });
    const editDialog = editDialogTitle.closest('[role="dialog"]');
    if (!(editDialog instanceof HTMLElement)) {
      throw new Error("Relationship editor dialog was not rendered.");
    }
    fireEvent.change(within(editDialog).getByLabelText("Relationship"), {
      target: { value: "Mother" },
    });
    fireEvent.click(within(editDialog).getByRole("button", { name: "Save Changes" }));
    expect(await screen.findByText("ADM-001 · Mother")).toBeTruthy();

    const updatedStudentRow = screen.getByText("ADM-001 · Mother").closest("li");
    if (!(updatedStudentRow instanceof HTMLElement)) {
      throw new Error("Updated student row was not rendered.");
    }
    fireEvent.click(within(updatedStudentRow).getByRole("button", { name: "Remove" }));
    const removeDialogTitle = await screen.findByRole("heading", {
      name: "Remove guardian relationship?",
    });
    const removeDialog = removeDialogTitle.closest('[role="dialog"]');
    if (!(removeDialog instanceof HTMLElement)) {
      throw new Error("Relationship removal dialog was not rendered.");
    }
    fireEvent.click(within(removeDialog).getByRole("button", { name: "Remove relationship" }));

    expect(await screen.findByText("Guardian-student relationship removed.")).toBeTruthy();
    expect(screen.getByText("ADM-002 · Sibling")).toBeTruthy();
    expect(screen.queryByText("ADM-001 · Mother")).toBeNull();
    expect(guardians).toHaveLength(1);
    expect(links).toHaveLength(1);
  });

  it("does not fetch linked students or offer link actions without student read permission", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: ["guardians.profile.read", "guardians.profile.manage"],
      },
    });
    const guardian = {
      id: "guardian-1",
      givenName: "Grace",
      middleName: null,
      familyName: "Njeri",
      email: null,
      phone: "+254700000000",
      createdAt: "2026-09-01T10:00:00.000Z",
      updatedAt: "2026-09-01T10:00:00.000Z",
    };
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/guardians?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [guardian],
            meta: { total: 1, limit: 25, offset: 0 },
          }),
        );
      }
      return Promise.resolve(jsonResponse(200, { data: [] }));
    });

    renderStudentsPage();
    fireEvent.click(await screen.findByRole("button", { name: "Grace Njeri" }));

    expect(
      await screen.findByText("Linked student details require student-profile read permission."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Link student" })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/guardians/guardian-1/students"),
      ),
    ).toBe(false);
  });

  it("warns about a possible duplicate guardian and opens the existing profile", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: [
          "students.profile.read",
          "guardians.profile.read",
          "guardians.profile.manage",
          "students.guardian.manage",
        ],
      },
    });
    const existingGuardian = {
      id: "guardian-1",
      givenName: "Grace",
      middleName: null,
      familyName: "Njeri",
      email: "grace@example.test",
      phone: "+254700000000",
      createdAt: "2026-09-01T10:00:00.000Z",
      updatedAt: "2026-09-01T10:00:00.000Z",
    };
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), window.location.origin);
      if (url.pathname.includes("/guardians/guardian-1/students")) {
        return Promise.resolve(jsonResponse(200, { data: [] }));
      }
      if (url.pathname.endsWith("/students")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [student],
            meta: { total: 1, limit: 25, offset: 0 },
          }),
        );
      }
      if (url.pathname.endsWith("/guardians")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [existingGuardian],
            meta: { total: 1, limit: 25, offset: 0 },
          }),
        );
      }
      if (url.pathname.includes("/profile-history")) {
        return Promise.resolve(jsonResponse(200, { data: [] }));
      }
      if (url.pathname.endsWith("/guardians/guardian-1")) {
        return Promise.resolve(jsonResponse(200, { data: existingGuardian }));
      }
      return Promise.resolve(jsonResponse(200, { data: [] }));
    });

    renderStudentsPage();
    fireEvent.click(screen.getByRole("button", { name: /^Guardians Directory/ }));
    fireEvent.click(await screen.findByRole("button", { name: "New Guardian" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Given name/ }), {
      target: { value: "Grace" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /Family name/ }), {
      target: { value: "Njeri" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /Email address/ }), {
      target: { value: "grace@example.test" },
    });

    expect(await screen.findByText(/Possible existing guardian records match/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Create Guardian" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Open existing" }));

    expect(await screen.findByText("Linked students")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("shows student mutation actions only with their matching permissions", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: [
          "students.profile.read",
          "students.profile.update",
          "students.profile.status",
          "students.guardian.manage",
          "guardians.profile.read",
        ],
      },
    });

    renderStudentsPage();

    fireEvent.click(await screen.findByRole("button", { name: "Manage" }));
    expect(await screen.findByRole("button", { name: "Edit Profile" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change Status" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Link Guardian" })).toBeTruthy();
  });

  it("retries failed profile sections and shows their empty states after recovery", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: ["students.profile.read", "guardians.profile.read"],
      },
    });

    const requestCounts = new Map<string, number>();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/students?")) {
        return jsonResponse(200, {
          data: [student],
          meta: { total: 1, limit: 25, offset: 0 },
        });
      }

      if (url.includes("/guardians?")) {
        return jsonResponse(200, {
          data: [],
          meta: { total: 0, limit: 25, offset: 0 },
        });
      }

      if (url.includes("/guardian-management-access")) {
        return jsonResponse(200, { data: { canManage: false } });
      }

      const section = url.includes("/placements")
        ? "placements"
        : url.includes("/students/student-1/guardians")
          ? "guardians"
          : "profile-history";
      const attempts = (requestCounts.get(section) ?? 0) + 1;
      requestCounts.set(section, attempts);

      if (attempts === 1) {
        return jsonResponse(503, {
          error: {
            message:
              section === "profile-history"
                ? "Profile history is temporarily unavailable."
                : `${section === "guardians" ? "Linked guardians" : "Academic placements"} are temporarily unavailable.`,
          },
        });
      }

      return jsonResponse(200, { data: [] });
    });

    renderStudentsPage();
    fireEvent.click(await screen.findByRole("button", { name: "Manage" }));

    expect(
      await screen.findByText("Academic placements are temporarily unavailable."),
    ).toBeTruthy();
    expect(await screen.findByText("Linked guardians are temporarily unavailable.")).toBeTruthy();
    expect(await screen.findByText("Profile history is temporarily unavailable.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Retry loading academic placements" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry loading linked guardians" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry loading profile history" }));

    expect(await screen.findByText("No class placements recorded for this student.")).toBeTruthy();
    expect(await screen.findByText("No guardians linked to this student yet.")).toBeTruthy();
    expect(await screen.findByText("No profile revisions recorded for this student.")).toBeTruthy();
    expect(requestCounts).toEqual(
      new Map([
        ["placements", 2],
        ["guardians", 2],
        ["profile-history", 2],
      ]),
    );
  });

  it("presents student placement dates and status without exposing an opaque placement ID", async () => {
    const placement = {
      id: "placement-id-not-for-display",
      studentId: student.id,
      academicYearId: "year-id",
      classId: "class-id",
      streamId: null,
      branchId: null,
      startedAt: "2026-09-01T10:00:00.000Z",
      endedAt: null,
    };

    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/students?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [student],
            meta: { total: 1, limit: 25, offset: 0 },
          }),
        );
      }

      if (url.includes("/placements")) {
        return Promise.resolve(jsonResponse(200, { data: [placement] }));
      }

      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 25, offset: 0 } }),
      );
    });

    renderStudentsPage();
    fireEvent.click(await screen.findByRole("button", { name: "Manage" }));

    expect(await screen.findByText("Current placement")).toBeTruthy();
    const placementRegion = screen.getByRole("region", { name: "Current placement" });
    expect(within(placementRegion).getByText("Active")).toBeTruthy();
    expect(screen.getByText("Started")).toBeTruthy();
    expect(screen.getByText("Ended")).toBeTruthy();
    expect(screen.getByText("Not ended")).toBeTruthy();
    expect(
      screen.getByText(
        "Academic year, class, and stream names require academic configuration read permission.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("placement-id-not-for-display")).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        /\/(academic-years|classes|streams)\//.test(String(input)),
      ),
    ).toBe(false);
  });

  it("shows official admission and placement names only with academic configuration read access", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: ["students.profile.read", "academics.configuration.read"],
      },
    });

    const placement = {
      id: "placement-id-not-for-display",
      studentId: student.id,
      academicYearId: "placement-year",
      classId: "class-id",
      streamId: "stream-id",
      branchId: "branch-id-not-for-display",
      startedAt: "2026-09-01T10:00:00.000Z",
      endedAt: null,
    };

    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), window.location.origin);
      if (url.pathname.endsWith("/students")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [student],
            meta: { total: 1, limit: 25, offset: 0 },
          }),
        );
      }

      if (url.pathname.endsWith("/placements")) {
        return Promise.resolve(jsonResponse(200, { data: [placement] }));
      }

      const academicRecordNames: Record<string, string> = {
        "/academic-years/year-1": "Admission year 2025",
        "/academic-years/placement-year": "Academic year 2026",
        "/classes/class-id": "Year 2",
        "/streams/stream-id": "Blue",
      };
      const name = academicRecordNames[url.pathname.replace("/api/v1/schools/school-1", "")];
      if (name) {
        return Promise.resolve(jsonResponse(200, { data: { id: url.pathname, name } }));
      }

      return Promise.resolve(jsonResponse(200, { data: [] }));
    });

    renderStudentsPage();
    fireEvent.click(await screen.findByRole("button", { name: "Manage" }));

    expect(await screen.findByText("Admission year 2025")).toBeTruthy();
    expect(await screen.findByText("Academic year 2026")).toBeTruthy();
    expect(await screen.findByText("Year 2")).toBeTruthy();
    expect(await screen.findByText("Blue")).toBeTruthy();
    expect(screen.getByText("Assigned (branch name is not included in the placement record)"));
    expect(screen.queryByText("placement-id-not-for-display")).toBeNull();
    expect(screen.queryByText("branch-id-not-for-display")).toBeNull();
  });
});
