import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformSchoolCreateSheet } from "@/components/superadmin/platform-school-create-sheet";
import { PlatformAccessProvider } from "@/components/superadmin/superadmin-access-gate";
import type {
  PlatformPlan,
  PlatformRole,
  PlatformSchool,
  PlatformSchoolRegistrationProfile,
  SchoolRegistrationWorkflowStatus,
} from "@/lib/api/platform-types";
import { jsonResponse } from "@/test-utils/mock-response";
import { PlatformSchoolDetailsPage } from "./platform-school-details-page";

const fetchMock = vi.fn<typeof fetch>();
const school: PlatformSchool = {
  id: "school-1",
  name: "Mwangaza Ridge Academy",
  contactEmail: null,
  contactPhone: null,
  status: "SUSPENDED",
  createdAt: "2026-10-20T00:00:00.000Z",
  updatedAt: "2026-10-20T00:00:00.000Z",
};

const plan: PlatformPlan = {
  id: "plan-active",
  code: "PRIMARY",
  name: "Primary",
  description: "Primary school starter plan",
  entitlements: { learners: 300, attendance: true },
  termLengthDays: null,
  active: true,
  createdAt: "2026-10-20T00:00:00.000Z",
  updatedAt: "2026-10-20T00:00:00.000Z",
};

function makeProfile(
  status: SchoolRegistrationWorkflowStatus = "DRAFT",
  overrides: Partial<PlatformSchoolRegistrationProfile> = {},
): PlatformSchoolRegistrationProfile {
  return {
    id: "registration-1",
    schoolId: school.id,
    cycleNumber: 1,
    workflowStatus: status,
    ownership: null,
    schoolType: null,
    county: null,
    subCounty: null,
    physicalLocation: null,
    ownerOrSponsor: null,
    headteacherFullName: null,
    headteacherPhone: null,
    headteacherEmail: null,
    educationLevel: "PRIMARY",
    curriculum: null,
    approximateLearnerCount: null,
    approximateTeacherCount: null,
    approximateNonTeachingCount: null,
    primaryContactPerson: null,
    primaryContactPhone: null,
    submittedAt: null,
    createdAt: "2026-10-20T00:00:00.000Z",
    updatedAt: "2026-10-20T00:00:00.000Z",
    regulatoryRecord: {
      id: "regulatory-1",
      schoolId: school.id,
      profileId: "registration-1",
      registrationNumber: null,
      status: null,
      issuingAuthority: null,
      certificateType: null,
      certificateIssueDate: null,
      certificateExpiryDate: null,
      verificationOutcome: "NOT_REVIEWED",
      verificationReviewerUserId: null,
      verificationReviewedAt: null,
      verificationComments: null,
      createdAt: "2026-10-20T00:00:00.000Z",
      updatedAt: "2026-10-20T00:00:00.000Z",
    },
    checklist: [],
    decisions: [],
    ...overrides,
  };
}

function registrationResponse(
  activeSchool: PlatformSchool,
  profile: PlatformSchoolRegistrationProfile,
) {
  return { data: { school: activeSchool, registration: profile } };
}

function renderDetailsPage(role: PlatformRole = "PLATFORM_ADMINISTRATOR") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={["/superadmin/schools/school-1"]}>
      <QueryClientProvider client={client}>
        <PlatformAccessProvider access={{ access: "platform", role }}>
          <Routes>
            <Route path="/superadmin/schools/:schoolId" element={<PlatformSchoolDetailsPage />} />
          </Routes>
        </PlatformAccessProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function mockDetailsApi(
  initialProfile = makeProfile(),
  options: {
    school?: PlatformSchool;
    denyRegistration?: boolean;
    registrationErrors?: Array<{ status: number; code: string }>;
  } = {},
) {
  let activeSchool = options.school ?? school;
  let profile = initialProfile;
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/platform/schools/school-1/portal-entitlements")) {
      return jsonResponse(200, {
        data: {
          schoolId: "school-1",
          optionalPortals: [
            {
              key: "REGISTRAR",
              displayName: "Registrar Portal",
              enabled: false,
              source: "SUBSCRIPTION",
            },
          ],
        },
      });
    }
    if (
      url.endsWith("/platform/schools/school-1/registration") &&
      (init?.method === undefined || init.method === "GET")
    ) {
      if (options.denyRegistration) {
        return jsonResponse(403, {
          error: { code: "FORBIDDEN", message: "Registration access is forbidden." },
        });
      }
      const failure = options.registrationErrors?.shift();
      if (failure) {
        return jsonResponse(failure.status, {
          error: { code: failure.code, message: "Registration request failed." },
        });
      }
      return jsonResponse(200, registrationResponse(activeSchool, profile));
    }
    if (url.endsWith("/platform/schools/school-1/subscriptions?limit=100&offset=0")) {
      return jsonResponse(200, {
        data: [
          {
            id: "subscription-1",
            schoolId: school.id,
            schoolName: activeSchool.name,
            planId: plan.id,
            planCode: plan.code,
            planName: plan.name,
            entitlements: plan.entitlements,
            assignedByUserId: "platform-admin",
            assignedAt: "2026-10-20T00:00:00.000Z",
            endedAt: null,
          },
        ],
        meta: { limit: 100, offset: 0, total: 1 },
      });
    }
    if (url.endsWith("/platform/schools/school-1") && init?.method === "PATCH") {
      const body = JSON.parse(String(init.body)) as {
        name: string;
        contactEmail: string | null;
        contactPhone: string | null;
      };
      activeSchool = { ...activeSchool, ...body, updatedAt: "2026-10-25T00:00:00.000Z" };
      return jsonResponse(200, { data: activeSchool });
    }
    if (url.endsWith("/platform/schools/school-1") && init?.method === "GET") {
      return jsonResponse(200, { data: activeSchool });
    }
    if (url.endsWith("/platform/schools/school-1/registration") && init?.method === "PATCH") {
      const input = JSON.parse(String(init.body)) as {
        name: string;
        contactEmail: string | null;
        contactPhone: string | null;
        registration: Partial<PlatformSchoolRegistrationProfile>;
      };
      activeSchool = {
        ...activeSchool,
        name: input.name,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        updatedAt: "2026-10-25T00:00:00.000Z",
      };
      profile = {
        ...profile,
        ...input.registration,
        updatedAt: "2026-10-25T00:00:00.000Z",
      };
      return jsonResponse(200, registrationResponse(activeSchool, profile));
    }
    if (url.endsWith("/platform/schools/school-1/registration/submit") && init?.method === "POST") {
      profile = { ...profile, workflowStatus: "SUBMITTED", submittedAt: "2026-10-25T00:00:00.000Z" };
      return jsonResponse(200, registrationResponse(activeSchool, profile));
    }
    if (url.endsWith("/platform/schools/school-1/registration/review") && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as { action: string; reason?: string; comments?: string };
      const nextStatus =
        body.action === "APPROVE"
          ? "APPROVED"
          : body.action === "REJECT"
            ? "REJECTED"
            : body.action === "REQUEST_CHANGES"
              ? "CHANGES_REQUESTED"
              : "UNDER_REVIEW";
      profile = {
        ...profile,
        workflowStatus: nextStatus,
        decisions: [
          ...profile.decisions,
          {
            id: "decision-1",
            fromStatus: profile.workflowStatus,
            toStatus: nextStatus,
            actorUserId: "platform-admin",
            occurredAt: "2026-10-25T00:00:00.000Z",
            comments: body.comments ?? null,
            reason: body.reason ?? null,
          },
        ],
      };
      return jsonResponse(200, registrationResponse(activeSchool, profile));
    }
    throw new Error(`Unexpected endpoint: ${url}`);
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Primary School Registration frontend", () => {
  it("renders all five sections and creates an incomplete draft with an active plan", async () => {
    const inactivePlan = { ...plan, id: "plan-inactive", code: "OLD", active: false };
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        data: [plan, inactivePlan],
        meta: { limit: 100, offset: 0, total: 2 },
      }),
    );
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <PlatformSchoolCreateSheet error={null} isPending={false} onCreate={onCreate} />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add school" }));

    expect(await screen.findByText("1. School information")).toBeTruthy();
    expect(screen.getByText("2. Ownership and leadership")).toBeTruthy();
    expect(screen.getByText("3. Basic school details")).toBeTruthy();
    expect(screen.getByText("4. Registration details")).toBeTruthy();
    expect(screen.getByText("5. Elimara platform setup")).toBeTruthy();
    expect(screen.getAllByText("SUSPENDED").length).toBeGreaterThan(0);
    expect(screen.getByText("DRAFT")).toBeTruthy();
    await screen.findByRole("option", { name: /Primary \(PRIMARY\)/ });
    expect(screen.queryByRole("option", { name: /OLD/ })).toBeNull();

    fireEvent.change(screen.getByLabelText(/Official school name/), {
      target: { value: "Mwangaza Ridge Academy" },
    });
    fireEvent.change(screen.getByLabelText(/Active subscription plan/), {
      target: { value: plan.id },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create suspended school draft" }));

    await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
    expect(onCreate.mock.calls[0][0]).toMatchObject({
      name: "Mwangaza Ridge Academy",
      planId: plan.id,
      registration: {
        ownership: null,
        schoolType: null,
        county: null,
        primaryContactPhone: null,
        regulatory: { status: null },
      },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/platform/plans?limit=100&offset=0&active=true",
      expect.any(Object),
    );
  });

  it("saves an incomplete draft, validates submission, then submits without changing operational status", async () => {
    mockDetailsApi();
    renderDetailsPage();

    expect(await screen.findByLabelText(/County/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/County/), { target: { value: "Nairobi" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/platform/schools/school-1/registration",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Validate and submit" }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      expect.stringContaining("Complete these fields before submission"),
    );
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
    ).toBe(false);

    const values: Array<[RegExp, string]> = [
      [/School phone/, "+254700000001"],
      [/Ownership/, "PRIVATE"],
      [/School type/, "DAY"],
      [/Sub-county/, "Westlands"],
      [/Physical location/, "Ridge Road, Nairobi"],
      [/Owner, proprietor, or sponsoring body/, "Ridge Education Trust"],
      [/Headteacher's full name/, "Amina Wanjiku"],
      [/Headteacher's phone/, "+254700000002"],
      [/Regulatory status/, "PENDING"],
      [/Primary contact person/, "Peter Otieno"],
      [/Primary contact phone/, "+254700000003"],
    ];
    for (const [label, value] of values) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Validate and submit" }));
    expect(await screen.findByText(/Submit this completed registration/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm submission" }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            String(input).endsWith("/platform/schools/school-1/registration/submit") &&
            init?.method === "POST",
        ),
      ).toBe(true),
    );
    expect(await screen.findByText("SUBMITTED")).toBeTruthy();
    expect(screen.getAllByText("SUSPENDED").length).toBeGreaterThan(0);
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/platform/schools/school-1/status") &&
          (init?.method === "PATCH" || init?.method === "POST"),
      ),
    ).toBe(false);
  });

  it("records review approval separately, displays checklist/history, and leaves the school suspended", async () => {
    const reviewProfile = makeProfile("UNDER_REVIEW", {
      ownership: "PRIVATE",
      regulatoryRecord: {
        ...makeProfile().regulatoryRecord!,
        status: "REGISTERED",
        verificationOutcome: "VERIFIED",
      },
      checklist: [
        {
          id: "checklist-1",
          key: "IDENTITY_CONFIRMED",
          title: "School identity information reviewed",
          required: true,
          sourceReference: null,
          ownershipApplies: null,
          outcome: "VERIFIED",
          reviewerUserId: "platform-admin",
          reviewedAt: "2026-10-24T00:00:00.000Z",
          comments: null,
          reason: null,
        },
      ],
    });
    mockDetailsApi(reviewProfile);
    renderDetailsPage();

    expect(await screen.findByText("School identity information reviewed")).toBeTruthy();
    expect(screen.getByText("UNDER_REVIEW")).toBeTruthy();
    expect(screen.getAllByText("REGISTERED").length).toBeGreaterThan(0);
    expect(screen.getAllByText("SUSPENDED").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Approve registration" }));
    expect(await screen.findByText(/Confirm approval/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm decision" }));

    expect((await screen.findAllByText("APPROVED")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("SUSPENDED").length).toBeGreaterThan(0);
    expect(screen.getByText(/Reviewer platform-admin/)).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/platform/schools/school-1/registration/review") &&
          init?.method === "POST" &&
          JSON.parse(String(init.body)).action === "APPROVE",
      ),
    ).toBe(true);
    expect(
      fetchMock.mock.calls.some(
        ([input]) => String(input).endsWith("/platform/schools/school-1/status"),
      ),
    ).toBe(false);
  });

  it("keeps revision and rejected states visible without granting the Owner write controls", async () => {
    const rejected = makeProfile("REJECTED", {
      decisions: [
        {
          id: "decision-rejected",
          fromStatus: "UNDER_REVIEW",
          toStatus: "REJECTED",
          actorUserId: "platform-admin",
          occurredAt: "2026-10-25T00:00:00.000Z",
          comments: null,
          reason: "Information could not be verified",
        },
      ],
    });
    mockDetailsApi(rejected);
    renderDetailsPage("PLATFORM_OWNER");

    expect((await screen.findAllByText("REJECTED")).length).toBeGreaterThan(0);
    expect(screen.getByText(/Reason: Information could not be verified/)).toBeTruthy();
    expect(screen.getAllByText("SUSPENDED").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve registration" })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH" || init?.method === "POST"),
    ).toBe(false);
  });

  it("allows an Administrator to continue editing a changes-requested draft", async () => {
    mockDetailsApi(makeProfile("CHANGES_REQUESTED"));
    renderDetailsPage();

    expect((await screen.findAllByText("CHANGES_REQUESTED")).length).toBeGreaterThan(0);
    expect(await screen.findByRole("button", { name: "Save draft" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Validate and submit" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start review" })).toBeNull();
  });

  it("shows registration API authorization failures instead of hiding them as an empty profile", async () => {
    mockDetailsApi(makeProfile(), { denyRegistration: true });
    renderDetailsPage();

    expect(await screen.findByText("Not available for your role")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve registration" })).toBeNull();
  });

  it("shows the empty state, not a retryable error, for a school without a registration profile", async () => {
    mockDetailsApi(makeProfile(), {
      registrationErrors: [{ status: 404, code: "SCHOOL_REGISTRATION_NOT_FOUND" }],
    });
    renderDetailsPage();

    expect(
      await screen.findByText("No registration profile was returned for this school."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve registration" })).toBeNull();
  });

  it("keeps genuine registration failures visible with a working retry", async () => {
    mockDetailsApi(makeProfile(), {
      registrationErrors: [{ status: 500, code: "INTERNAL_ERROR" }],
    });
    renderDetailsPage();

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByLabelText(/County/)).toBeTruthy();
    expect(screen.queryByText("No registration profile was returned for this school.")).toBeNull();
  });

  it("does not treat other 404 answers as a missing registration profile", async () => {
    mockDetailsApi(makeProfile(), {
      registrationErrors: [{ status: 404, code: "SCHOOL_NOT_FOUND" }],
    });
    renderDetailsPage();

    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.queryByText("No registration profile was returned for this school.")).toBeNull();
  });
});
