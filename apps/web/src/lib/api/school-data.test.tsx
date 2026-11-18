import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSchoolData, useSchoolList } from "./school-data";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  useAuthMock.mockReturnValue({ school: { id: "school-1", name: "School", permissions: [] } });
  // Never settles: the test inspects resolved query options, not request timing.
  fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Renders a hook under a client whose default retry is `defaultRetry`; returns the resolved retry. */
function resolvedRetry(useHook: () => unknown, defaultRetry: boolean | number) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: defaultRetry } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  renderHook(useHook, { wrapper });
  const [query] = queryClient.getQueryCache().getAll();
  return query?.options.retry;
}

describe("school data hooks retry option", () => {
  it("keeps the QueryClient default when the caller omits retry", () => {
    expect(resolvedRetry(() => useSchoolData("/reports/finance"), false)).toBe(false);
    cleanup();
    expect(resolvedRetry(() => useSchoolList("/staff"), 1)).toBe(1);
  });

  it("uses the caller's retry when it is provided", () => {
    expect(resolvedRetry(() => useSchoolData("/reports/finance", {}, { retry: false }), 1)).toBe(
      false,
    );
    cleanup();
    expect(resolvedRetry(() => useSchoolList("/staff", {}, { retry: true }), false)).toBe(true);
  });
});
