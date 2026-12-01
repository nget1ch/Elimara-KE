import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformAccessProvider } from "@/components/superadmin/superadmin-access-gate";
import type { PlatformRole } from "@/lib/api/platform-types";
import { jsonResponse } from "@/test-utils/mock-response";
import { PlatformAuditPage } from "./platform-audit-page";

const fetchMock = vi.fn<typeof fetch>();

function renderAuditPage(role: PlatformRole) {
  fetchMock.mockResolvedValue(
    jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformAccessProvider access={{ access: "platform", role }}>
          <PlatformAuditPage />
        </PlatformAccessProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Audit Logs role scope", () => {
  it.each([
    ["PLATFORM_OWNER", "Platform Owner", "all platform-only events", null],
    [
      "PLATFORM_ADMINISTRATOR",
      "Platform Administrator",
      "operational events only",
      "MFA and security events are not included",
    ],
    [
      "PLATFORM_SECURITY_ADMINISTRATOR",
      "Platform Security Administrator",
      "security events only",
      "School, plan, and subscription changes are not included",
    ],
  ] as const)("describes the server-applied scope for %s", async (role, label, scope, excluded) => {
    renderAuditPage(role);

    const note = await screen.findByRole("note", { name: "Audit scope for your role" });
    expect(note.textContent).toContain(`As a ${label}`);
    expect(note.textContent).toContain(scope);
    expect(note.textContent).toContain("The server applies this scope before pagination");
    if (excluded) expect(note.textContent).toContain(excluded);
    expect(await screen.findByText("No audit events")).toBeTruthy();
  });

  it.each(["PLATFORM_ANALYST", "PLATFORM_SUPPORT"] as const)(
    "shows no audit scope for %s, which has no audit access",
    async (role) => {
      renderAuditPage(role);

      await screen.findByRole("heading", { name: "Audit events" });
      expect(screen.queryByRole("note", { name: "Audit scope for your role" })).toBeNull();
    },
  );
});
