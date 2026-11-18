import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { AssessmentStagesPanel } from "./assessment-stages-panel";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
const headteacher = ["assessments.read", "academics.configuration.read"];
const stageTotals: Record<string, number> = { OPEN: 3, MODERATION: 2, FINALIZED: 0, PUBLISHED: 7 };

type Responder = (url: URL) => Promise<Response>;

function respond(assessments?: Responder) {
  fetchMock.mockImplementation((input) => {
    const url = new URL(String(input), "http://local");
    if (url.pathname.endsWith("/academic-years")) {
      return Promise.resolve(
        jsonResponse(200, {
          data: [
            { id: "year-1", name: "2026", status: "ACTIVE" },
            { id: "year-2", name: "2027", status: "ACTIVE" },
          ],
          meta: { total: 2, limit: 100, offset: 0 },
        }),
      );
    }
    if (url.pathname.endsWith("/terms")) {
      const prefix = url.searchParams.get("academicYearId") === "year-2" ? "y2-" : "";
      return Promise.resolve(
        jsonResponse(200, {
          data: [
            { id: `${prefix}term-1`, name: "Term 1", status: "ACTIVE" },
            { id: `${prefix}term-2`, name: "Term 2", status: "ACTIVE" },
          ],
          meta: { total: 2, limit: 100, offset: 0 },
        }),
      );
    }
    if (url.pathname.endsWith("/assessments")) {
      if (assessments) return assessments(url);
      const status = url.searchParams.get("status") ?? "";
      return Promise.resolve(
        jsonResponse(200, {
          data: [{ id: "assessment-1", title: "Private Mock Exam", marks: [{ score: "97" }] }],
          meta: { total: stageTotals[status] ?? 0, limit: 1, offset: 0 },
        }),
      );
    }
    return Promise.resolve(jsonResponse(404, { error: { message: "Unexpected request" } }));
  });
}

function renderPanel(permissions: string[]) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AssessmentStagesPanel />
    </QueryClientProvider>,
  );
}

const stage = (status: string) => {
  const element = document.querySelector(`[data-stage="${status}"]`);
  if (!(element instanceof HTMLElement)) throw new Error(`Stage ${status} not rendered.`);
  return element;
};
const stageState = (status: string) => stage(status).getAttribute("data-stage-state");
const assessmentRequests = () =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input), "http://local"))
    .filter((url) => url.pathname.endsWith("/assessments"));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AssessmentStagesPanel", () => {
  it("shows the server-provided total for each of the four stages", async () => {
    respond();
    renderPanel(headteacher);

    await waitFor(() => expect(stageState("PUBLISHED")).toBe("count"));
    expect(stage("OPEN").textContent).toContain("3");
    expect(stage("MODERATION").textContent).toContain("2");
    expect(stage("PUBLISHED").textContent).toContain("7");
    expect(stageState("FINALIZED")).toBe("zero");
    expect(stage("FINALIZED").textContent).toContain("No assessments at this stage");
    expect(screen.getByText("Open")).toBeTruthy();
    expect(screen.getByText("In moderation")).toBeTruthy();
    expect(screen.getByText("Finalized")).toBeTruthy();
    expect(screen.getByText("Published")).toBeTruthy();
  });

  it("passes the selected academic year and term to every stage request", async () => {
    respond();
    renderPanel(headteacher);
    await waitFor(() => expect(assessmentRequests()).toHaveLength(4));

    for (const url of assessmentRequests()) {
      expect(url.searchParams.get("academicYearId")).toBe("year-1");
      expect(url.searchParams.get("termId")).toBe("term-1");
      expect(url.searchParams.get("limit")).toBe("1");
      expect(url.searchParams.get("offset")).toBe("0");
    }
    expect(
      assessmentRequests()
        .map((url) => url.searchParams.get("status"))
        .sort(),
    ).toEqual(["FINALIZED", "MODERATION", "OPEN", "PUBLISHED"]);

    fireEvent.change(screen.getByLabelText("Assessment term"), { target: { value: "term-2" } });
    await waitFor(() =>
      expect(
        assessmentRequests().filter((url) => url.searchParams.get("termId") === "term-2"),
      ).toHaveLength(4),
    );

    fireEvent.change(screen.getByLabelText("Assessment academic year"), {
      target: { value: "year-2" },
    });
    await waitFor(() =>
      expect(
        assessmentRequests().filter(
          (url) =>
            url.searchParams.get("academicYearId") === "year-2" &&
            url.searchParams.get("termId") === "y2-term-1",
        ),
      ).toHaveLength(4),
    );
  });

  it("renders nothing and makes no request without assessments.read", () => {
    respond();
    const { container } = renderPanel(["academics.configuration.read", "attendance.register.read"]);

    expect(container.textContent).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never displays assessment rows, marks, or report-card data", async () => {
    respond();
    renderPanel(headteacher);
    await waitFor(() => expect(stageState("OPEN")).toBe("count"));

    expect(screen.queryByText(/Private Mock Exam/)).toBeNull();
    expect(screen.queryByText(/97/)).toBeNull();
    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls.some((url) => /\/marks|\/report-card|\/students/.test(url))).toBe(false);
    expect(
      screen.queryByRole("button", { name: /create|submit|finali[sz]e|publish|reopen|open/i }),
    ).toBeNull();
  });

  it("keeps the other stages visible when one stage fails, and retries it", async () => {
    let moderationCalls = 0;
    respond((url) => {
      const status = url.searchParams.get("status") ?? "";
      if (status === "MODERATION") {
        moderationCalls += 1;
        if (moderationCalls === 1) {
          return Promise.resolve(jsonResponse(503, { error: { message: "Counts unavailable" } }));
        }
      }
      return Promise.resolve(
        jsonResponse(200, {
          data: [],
          meta: { total: stageTotals[status] ?? 0, limit: 1, offset: 0 },
        }),
      );
    });
    renderPanel(headteacher);

    await waitFor(() => expect(stageState("MODERATION")).toBe("error"));
    expect(stage("MODERATION").textContent).toContain("Unavailable");
    expect(stage("MODERATION").textContent).not.toMatch(/\b0\b/);
    await waitFor(() => expect(stageState("PUBLISHED")).toBe("count"));
    expect(stage("OPEN").textContent).toContain("3");

    fireEvent.click(screen.getByRole("button", { name: "Retry in moderation count" }));
    await waitFor(() => expect(stageState("MODERATION")).toBe("count"));
    expect(stage("MODERATION").textContent).toContain("2");
    expect(moderationCalls).toBe(2);
  });

  it("shows a 403 as not authorized, never as zero, without a retry", async () => {
    respond((url) =>
      url.searchParams.get("status") === "PUBLISHED"
        ? Promise.resolve(jsonResponse(403, { error: { message: "Not authorized." } }))
        : Promise.resolve(
            jsonResponse(200, {
              data: [],
              meta: { total: stageTotals[url.searchParams.get("status") ?? ""] ?? 0 },
            }),
          ),
    );
    renderPanel(headteacher);

    await waitFor(() => expect(stageState("PUBLISHED")).toBe("restricted"));
    expect(stage("PUBLISHED").textContent).toContain("Not authorized");
    expect(stage("PUBLISHED").textContent).not.toMatch(/\b0\b/);
    expect(screen.queryByRole("button", { name: /retry published/i })).toBeNull();
    expect(stage("OPEN").textContent).toContain("3");
  });

  it("shows loading while counts are pending", async () => {
    respond(() => new Promise<Response>(() => {}));
    renderPanel(headteacher);

    await waitFor(() => expect(stageState("OPEN")).toBe("loading"));
    for (const status of ["OPEN", "MODERATION", "FINALIZED", "PUBLISHED"]) {
      expect(stage(status).textContent).toContain("Loading...");
    }
  });

  it("shows a genuine zero for every stage when the term has no assessments", async () => {
    respond(() =>
      Promise.resolve(jsonResponse(200, { data: [], meta: { total: 0, limit: 1, offset: 0 } })),
    );
    renderPanel(headteacher);

    await waitFor(() => expect(stageState("PUBLISHED")).toBe("zero"));
    for (const status of ["OPEN", "MODERATION", "FINALIZED", "PUBLISHED"]) {
      expect(stageState(status)).toBe("zero");
    }
  });

  it("asks for a term instead of counting when no active year exists", async () => {
    fetchMock.mockImplementation((input) =>
      Promise.resolve(
        String(input).includes("/academic-years")
          ? jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } })
          : jsonResponse(404, { error: { message: "Unexpected request" } }),
      ),
    );
    renderPanel(headteacher);

    expect(
      await screen.findByText("Select an active academic year and term to view assessment stages."),
    ).toBeTruthy();
    expect(assessmentRequests()).toHaveLength(0);
  });

  it("explains the missing period selection without counting when configuration is unreadable", () => {
    respond();
    renderPanel(["assessments.read"]);

    expect(screen.getByText(/cannot list them/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps every request scoped to the active school with no branch selector", async () => {
    respond();
    renderPanel(headteacher);
    await waitFor(() => expect(assessmentRequests()).toHaveLength(4));

    const urls = fetchMock.mock.calls.map(([input]) => new URL(String(input), "http://local"));
    expect(urls.every((url) => url.pathname.startsWith("/api/v1/schools/school-1/"))).toBe(true);
    expect(urls.some((url) => url.searchParams.has("branchId"))).toBe(false);
  });
});
