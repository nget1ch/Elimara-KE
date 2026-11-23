import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { StudentTransfersPage } from "./student-transfers-page";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: {
      id: "school-1",
      permissions: ["students.transfer.read"],
    },
  })),
}));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
const transfer = {
  id: "transfer-1",
  type: "INTERNAL",
  status: "PENDING",
  reason: "Family relocation",
  effectiveDate: "2026-11-06",
  sourceSchoolName: "North School",
  student: {
    id: "student-1",
    givenName: "Grace",
    middleName: null,
    familyName: "Wanjiku",
    dateOfBirth: null,
  },
  sourceSchoolId: "school-1",
  sourcePlacementId: "placement-1",
  sourceBranchId: "branch-1",
  destinationBranchId: "branch-2",
  destinationAcademicYearId: null,
  destinationClassId: null,
  destinationStreamId: null,
  destinationAccepted: false,
  approvedAt: null,
  destinationAcceptedAt: null,
  completedAt: null,
  events: [],
};

function response(data: unknown[], url: URL) {
  return jsonResponse(200, {
    data,
    meta: {
      total: url.searchParams.get("limit") === "25" ? 26 : 0,
      limit: Number(url.searchParams.get("limit") ?? 25),
      offset: Number(url.searchParams.get("offset") ?? 0),
    },
  });
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <StudentTransfersPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("StudentTransfersPage", () => {
  beforeEach(() => {
    useAuthMock.mockReturnValue({
      school: { id: "school-1", permissions: ["students.transfer.read"] },
    });
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return jsonResponse(200, {
          data: [{ id: "branch-1", name: "North", permissions: ["students.transfer.read"] }],
        });
      }
      if (url.pathname.endsWith("/student-transfers")) {
        return response([transfer], url);
      }
      return jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } });
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("uses server-side transfer search, resets pagination, and hides unsupported actions", async () => {
    renderPage();

    expect(await screen.findByText("Grace Wanjiku")).toBeTruthy();
    expect(screen.getByText(/1\s*–\s*25 of\s*26/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Complete transfer" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("26–26 of 26")).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search transfer records" }), {
      target: { value: "Grace" },
    });
    expect(await screen.findByText(/1\s*–\s*25 of\s*26/)).toBeTruthy();
    await waitFor(() => {
      const requests = fetchMock.mock.calls.map(
        ([input]) => new URL(String(input), "http://local"),
      );
      expect(
        requests.some(
          (url) =>
            url.pathname.endsWith("/student-transfers") &&
            url.searchParams.get("q") === "Grace" &&
            url.searchParams.get("offset") === "0",
        ),
      ).toBe(true);
    });
  });

  it("shows a retryable list error and a successful empty state", async () => {
    let listRequests = 0;
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return jsonResponse(200, { data: [] });
      }
      if (url.pathname.endsWith("/student-transfers") && url.searchParams.get("limit") === "25") {
        listRequests += 1;
        if (listRequests === 1) {
          return jsonResponse(503, {
            error: { message: "Transfer records are temporarily unavailable." },
          });
        }
        return response([], url);
      }
      return response([], url);
    });

    renderPage();
    expect(await screen.findByText("Transfer records are temporarily unavailable.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No transfers match these filters.")).toBeTruthy();
  });

  it("offers incoming review only when an exact destination-branch grant is present", async () => {
    const incomingTransfer = {
      ...transfer,
      type: "INTER_SCHOOL",
      status: "APPROVED",
      student: {
        givenName: "Amina",
        middleName: null,
        familyName: "Otieno",
        dateOfBirth: null,
      },
      destinationBranchId: null,
      destinationAcceptedAt: null,
    };
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: ["students.transfer.read", "academics.configuration.read"],
      },
    });
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return jsonResponse(200, {
          data: [
            {
              id: "branch-1",
              name: "North",
              permissions: ["students.transfer.read", "students.transfer.incoming.review"],
            },
          ],
        });
      }
      if (url.pathname.endsWith("/student-transfers")) {
        return response([incomingTransfer], url);
      }
      return response([], url);
    });

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Accept and place" }));
    expect(await screen.findByRole("heading", { name: "Accept incoming transfer" })).toBeTruthy();
  });

  it("submits an incoming acceptance with the selected branch placement and reports success", async () => {
    const incomingTransfer = {
      ...transfer,
      type: "INTER_SCHOOL",
      status: "APPROVED",
      student: {
        givenName: "Amina",
        middleName: null,
        familyName: "Otieno",
        dateOfBirth: null,
      },
      destinationBranchId: null,
      destinationAcceptedAt: null,
    };
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: ["students.transfer.read", "academics.configuration.read"],
      },
    });
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return jsonResponse(200, {
          data: [
            {
              id: "branch-2",
              name: "South",
              permissions: ["students.transfer.read", "students.transfer.incoming.review"],
            },
          ],
        });
      }
      if (url.pathname.endsWith("/academic-years")) {
        return jsonResponse(200, {
          data: [{ id: "year-1", name: "2026" }],
          meta: { total: 1, limit: 100, offset: 0 },
        });
      }
      if (url.pathname.endsWith("/classes")) {
        return jsonResponse(200, {
          data: [{ id: "class-1", academicYearId: "year-1", name: "Class 1" }],
          meta: { total: 1, limit: 100, offset: 0 },
        });
      }
      if (url.pathname.endsWith("/incoming-review")) {
        expect(init?.method).toBe("POST");
        return jsonResponse(200, { data: incomingTransfer });
      }
      if (url.pathname.endsWith("/student-transfers")) {
        return response([incomingTransfer], url);
      }
      return response([], url);
    });

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Accept and place" }));
    expect(await screen.findByRole("option", { name: "2026" })).toBeTruthy();
    fireEvent.change(await screen.findByLabelText("Academic year"), {
      target: { value: "year-1" },
    });
    expect(await screen.findByRole("option", { name: "Class 1" })).toBeTruthy();
    fireEvent.change(await screen.findByLabelText("Class"), {
      target: { value: "class-1" },
    });
    const branchSelect = screen.getByLabelText("Receiving branch");
    expect(branchSelect.hasAttribute("required")).toBe(true);
    fireEvent.change(branchSelect, { target: { value: "branch-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Transfer action completed successfully.")).toBeTruthy();
    await waitFor(() => {
      const request = fetchMock.mock.calls.find(([input]) =>
        String(input).includes("/student-transfers/transfer-1/incoming-review"),
      );
      expect(request).toBeTruthy();
      expect(JSON.parse(String(request?.[1]?.body))).toEqual({
        action: "accept",
        destinationBranchId: "branch-2",
        destinationAcademicYearId: "year-1",
        destinationClassId: "class-1",
        destinationStreamId: null,
      });
    });
  });

  it("allows incoming rejection without configuration access but withholds placement acceptance", async () => {
    const incomingTransfer = {
      ...transfer,
      type: "INTER_SCHOOL",
      status: "APPROVED",
      student: {
        givenName: "Amina",
        middleName: null,
        familyName: "Otieno",
        dateOfBirth: null,
      },
      destinationBranchId: null,
      destinationAcceptedAt: null,
    };
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return jsonResponse(200, {
          data: [
            {
              id: "branch-1",
              name: "North",
              permissions: ["students.transfer.read", "students.transfer.incoming.review"],
            },
          ],
        });
      }
      if (url.pathname.endsWith("/student-transfers")) {
        return response([incomingTransfer], url);
      }
      return response([], url);
    });

    renderPage();
    expect(await screen.findByText(/Incoming from North School/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept and place" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
  });

  it("keeps incoming review hidden when only source-side transfer permissions are present", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: [
          "students.transfer.read",
          "students.profile.read",
          "students.transfer.outgoing.initiate",
          "students.transfer.outgoing.review",
          "students.transfer.complete",
          "students.transfer.cancel",
        ],
      },
    });
    const outgoingTransfer = {
      ...transfer,
      type: "INTER_SCHOOL",
      sourceSchoolId: "school-1",
      sourceBranchId: null,
    };
    const incomingTransfer = {
      ...outgoingTransfer,
      id: "transfer-incoming",
      status: "APPROVED",
      sourceSchoolId: "school-2",
      sourceSchoolName: "West School",
      student: {
        givenName: "Amina",
        middleName: null,
        familyName: "Otieno",
        dateOfBirth: null,
      },
      destinationBranchId: "branch-2",
      destinationAcceptedAt: null,
    };
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return jsonResponse(200, {
          data: [{ id: "branch-2", name: "South", permissions: ["students.transfer.read"] }],
        });
      }
      if (url.pathname.endsWith("/student-transfers")) {
        return response([outgoingTransfer, incomingTransfer], url);
      }
      return response([], url);
    });

    renderPage();

    expect(await screen.findByText("Grace Wanjiku")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    const incomingRecord = screen.getByText(/Incoming from West School/).closest("article");
    if (!incomingRecord) throw new Error("The incoming transfer record was not rendered.");
    expect(within(incomingRecord).queryByRole("button")).toBeNull();
  });

  // TD-9 Stage 2: the server refuses self-approval; the page does not offer it either.
  it("does not offer approval of an outgoing transfer to the person who initiated it", async () => {
    const reviewer = [
      "students.transfer.read",
      "students.profile.read",
      "students.transfer.outgoing.initiate",
      "students.transfer.outgoing.review",
    ];
    useAuthMock.mockReturnValue({
      school: { id: "school-1", permissions: reviewer },
      user: { id: "user-initiator" },
    } as never);
    const initiated = (id: string, actorUserId: string, familyName: string) => ({
      ...transfer,
      id,
      type: "INTER_SCHOOL",
      sourceBranchId: null,
      student: { ...transfer.student, familyName },
      events: [
        {
          id: `event-${id}`,
          side: "source",
          actorUserId,
          fromStatus: null,
          toStatus: "PENDING",
          action: "INITIATED",
          reason: "Family relocation",
          occurredAt: "2026-11-18T08:00:00.000Z",
        },
      ],
    });
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers")) {
        return response(
          [
            initiated("transfer-mine", "user-initiator", "Mine"),
            initiated("transfer-other", "user-colleague", "Other"),
          ],
          url,
        );
      }
      return response([], url);
    });

    renderPage();

    const mine = (await screen.findByText("Grace Mine")).closest("article");
    const other = screen.getByText("Grace Other").closest("article");
    if (!mine || !other) throw new Error("The transfer records were not rendered.");
    expect(within(mine).queryByRole("button", { name: "Approve" })).toBeNull();
    expect(
      within(mine).getByText("You initiated this transfer, so another reviewer must approve it."),
    ).toBeTruthy();
    expect(within(mine).getByRole("button", { name: "Reject" })).toBeTruthy();
    expect(within(other).getByRole("button", { name: "Approve" })).toBeTruthy();
  });

  it("creates an outgoing request through the API using an active server-searched student", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        permissions: [
          "students.transfer.read",
          "students.profile.read",
          "students.transfer.outgoing.initiate",
        ],
      },
    });
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return jsonResponse(200, { data: [] });
      }
      if (url.pathname.endsWith("/students")) {
        expect(url.searchParams.get("status")).toBe("ACTIVE");
        return jsonResponse(200, {
          data: [
            {
              id: "student-1",
              admissionNumber: "2026/001",
              givenName: "Amina",
              familyName: "Otieno",
            },
          ],
          meta: { total: 1, limit: 25, offset: 0 },
        });
      }
      if (url.pathname.endsWith("/outgoing")) {
        expect(init?.method).toBe("POST");
        return jsonResponse(201, { data: transfer });
      }
      if (url.pathname.endsWith("/student-transfers")) return response([], url);
      return response([], url);
    });

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Initiate outgoing transfer" }));
    expect(await screen.findByRole("heading", { name: "Initiate outgoing transfer" })).toBeTruthy();
    const destinationInput = screen
      .getByText("Destination school UUID")
      .closest("label")
      ?.querySelector("input");
    if (!destinationInput) throw new Error("The destination school input was not rendered.");
    fireEvent.change(destinationInput, {
      target: { value: "11111111-1111-4111-8111-111111111111" },
    });
    fireEvent.change(screen.getByLabelText("Reason"), {
      target: { value: "Family relocation" },
    });
    fireEvent.change(await screen.findByRole("searchbox", { name: "Search student" }), {
      target: { value: "Amina" },
    });
    expect(await screen.findByRole("option", { name: /2026\/001/ })).toBeTruthy();
    fireEvent.change(await screen.findByLabelText("Student record"), {
      target: { value: "student-1" },
    });
    expect(await screen.findByRole("heading", { name: "Initiate outgoing transfer" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Submit transfer request" }));

    expect(await screen.findByText("Transfer action completed successfully.")).toBeTruthy();
    await waitFor(() => {
      const request = fetchMock.mock.calls.find(([input]) =>
        String(input).endsWith("/student-transfers/outgoing"),
      );
      expect(request).toBeTruthy();
      expect(JSON.parse(String(request?.[1]?.body))).toEqual({
        studentId: "student-1",
        destinationSchoolId: "11111111-1111-4111-8111-111111111111",
        reason: "Family relocation",
        effectiveDate: expect.any(String),
      });
    });
  });

  it("shows a loading state while the authorized branch list is pending", () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));

    renderPage();
    expect(screen.getByText("Loading records...")).toBeTruthy();
  });

  it("does not show transfer records without transfer read permission", async () => {
    useAuthMock.mockReturnValue({
      school: { id: "school-1", permissions: [] },
    });
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      return url.pathname.endsWith("/student-transfers/branches")
        ? jsonResponse(200, { data: [] })
        : response([], url);
    });

    renderPage();
    expect(await screen.findByText("Transfer access unavailable")).toBeTruthy();
    expect(screen.queryByText("No transfers match these filters.")).toBeNull();
  });

  it("uses the authorized branch list when transfer read is granted only at branch scope", async () => {
    useAuthMock.mockReturnValue({
      school: { id: "school-1", permissions: [] },
    });
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return jsonResponse(200, {
          data: [
            {
              id: "branch-1",
              name: "North",
              permissions: ["students.transfer.read"],
            },
          ],
        });
      }
      if (url.pathname.endsWith("/branches/branch-1/student-transfers")) {
        return response([transfer], url);
      }
      return response([], url);
    });

    renderPage();

    expect(await screen.findByText("Grace Wanjiku")).toBeTruthy();
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input]) =>
          String(input).includes("/branches/branch-1/student-transfers"),
        ),
      ).toBe(true);
    });
  });

  it("does not use a school-wide student list for branch-only outgoing initiation", async () => {
    useAuthMock.mockReturnValue({
      school: { id: "school-1", permissions: [] },
    });
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return jsonResponse(200, {
          data: [
            {
              id: "branch-1",
              name: "North",
              permissions: ["students.transfer.read", "students.transfer.outgoing.initiate"],
            },
          ],
        });
      }
      if (url.pathname.endsWith("/branches/branch-1/student-transfers")) {
        return response([transfer], url);
      }
      return response([], url);
    });

    renderPage();

    expect(await screen.findByText("Grace Wanjiku")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Initiate outgoing transfer" })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        new URL(String(input), "http://local").pathname.endsWith("/students"),
      ),
    ).toBe(false);
    expect(
      fetchMock.mock.calls.some(([input]) =>
        new URL(String(input), "http://local").pathname.endsWith(
          "/schools/school-1/student-transfers",
        ),
      ),
    ).toBe(false);
  });
});
