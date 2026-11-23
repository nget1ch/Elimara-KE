import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { ExaminationsPage } from "./examinations-page";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
const termId = "11111111-2222-4333-8444-555555555555";
const classId = "66666666-7777-4888-8999-aaaaaaaaaaaa";

function renderAt(search: string) {
  window.history.replaceState(null, "", `/examinations${search}`);
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "School", permissions: ["assessments.read"] },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ExaminationsPage />
    </QueryClientProvider>,
  );
}

const assessmentRequests = () =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input), "http://local"))
    .filter((url) => url.pathname.endsWith("/assessments"));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async () =>
    jsonResponse(200, { data: [], meta: { total: 0, limit: 25, offset: 0 } }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("Examinations starting filters from the URL", () => {
  it("applies a known status and UUID class and term from the link", async () => {
    renderAt(`?status=MODERATION&classId=${classId}&termId=${termId}`);

    await waitFor(() => expect(assessmentRequests()).toHaveLength(1));
    const params = assessmentRequests()[0]?.searchParams;
    expect(params?.get("status")).toBe("MODERATION");
    expect(params?.get("classId")).toBe(classId);
    expect(params?.get("termId")).toBe(termId);
    expect(params?.get("schoolId")).toBeNull();
    expect(assessmentRequests()[0]?.pathname).toContain("/schools/school-1/");
  });

  it("ignores unknown statuses and non-UUID identifiers", async () => {
    renderAt("?status=APPROVED&classId=../other-school&termId=term-1");

    await waitFor(() => expect(assessmentRequests()).toHaveLength(1));
    const params = assessmentRequests()[0]?.searchParams;
    expect(params?.get("status")).toBeNull();
    expect(params?.get("classId")).toBeNull();
    expect(params?.get("termId")).toBeNull();
  });

  it("keeps the unfiltered default without URL filters", async () => {
    renderAt("");

    await waitFor(() => expect(assessmentRequests()).toHaveLength(1));
    const params = assessmentRequests()[0]?.searchParams;
    expect(params?.get("status")).toBeNull();
    expect(params?.get("classId")).toBeNull();
    expect(params?.get("termId")).toBeNull();
  });
});
