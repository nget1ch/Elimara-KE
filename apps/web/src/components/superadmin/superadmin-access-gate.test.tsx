import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/auth-provider";
import { SuperadminOverviewPage } from "@/pages/superadmin/superadmin-overview-page";
import { jsonResponse, noContentResponse } from "@/test-utils/mock-response";
import { SuperadminAccessGate } from "./superadmin-access-gate";

const fetchMock = vi.fn<typeof fetch>();

function renderGate(page: ReactNode = <p>Protected platform page</p>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={["/superadmin"]}>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <Routes>
            <Route path="/superadmin" element={<SuperadminAccessGate />}>
              <Route index element={page} />
            </Route>
          </Routes>
        </AuthProvider>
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

describe("SuperadminAccessGate MFA workflow", () => {
  it("enrolls a factor using the supported API and verifies before rendering protected content", async () => {
    let hasAccess = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "operator-1", email: "operator@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) {
        return jsonResponse(200, { data: [] });
      }
      if (url.endsWith("/platform/access")) {
        return hasAccess
          ? jsonResponse(200, {
              data: { access: "platform", role: "PLATFORM_ADMINISTRATOR" },
            })
          : jsonResponse(403, {
              error: {
                code: "PLATFORM_MFA_REQUIRED",
                message: "Verify platform MFA.",
              },
            });
      }
      if (url.endsWith("/platform/mfa/status")) {
        return jsonResponse(200, {
          data: { enrolled: hasAccess, sessionVerified: hasAccess },
        });
      }
      if (url.endsWith("/platform/mfa/enrollment")) {
        return jsonResponse(201, {
          data: {
            secret: "TEST-ONLY-ENROLLMENT-SECRET",
            provisioningUri: "otpauth://totp/Elimara:test",
          },
        });
      }
      if (url.endsWith("/platform/mfa/enrollment/confirm")) {
        expect(JSON.parse(String(init?.body))).toEqual({ code: "123456" });
        hasAccess = true;
        return noContentResponse();
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderGate();

    expect(await screen.findByText("Set up your authenticator")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "current-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Begin enrollment" }));

    expect(await screen.findByText("TEST-ONLY-ENROLLMENT-SECRET")).toBeTruthy();
    const code = screen.getByLabelText("Six-digit authenticator code");
    fireEvent.change(code, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm enrollment" }));

    expect(await screen.findByText("Protected platform page")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/platform/mfa/enrollment",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ password: "current-password" }),
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/platform/mfa/enrollment/confirm",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ code: "123456" }),
      }),
    );
  });

  it("lets an Analyst complete self-MFA without exposing general platform content", async () => {
    let enrolled = false;
    let sessionVerified = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "analyst-1", email: "analyst@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access")) {
        return jsonResponse(403, {
          error: { code: "FORBIDDEN", message: "You are not authorized." },
        });
      }
      if (url.endsWith("/platform/mfa/status")) {
        return jsonResponse(200, { data: { enrolled, sessionVerified } });
      }
      if (url.endsWith("/platform/mfa/enrollment")) {
        expect(JSON.parse(String(init?.body))).toEqual({ password: "analyst-current-password" });
        return jsonResponse(201, {
          data: {
            secret: "ANALYST-TEST-ONLY-SECRET",
            provisioningUri: "otpauth://totp/Elimara:analyst",
          },
        });
      }
      if (url.endsWith("/platform/mfa/enrollment/confirm")) {
        expect(JSON.parse(String(init?.body))).toEqual({ code: "654321" });
        enrolled = true;
        sessionVerified = true;
        return noContentResponse();
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderGate(<SuperadminOverviewPage />);

    expect(await screen.findByText("Set up your authenticator")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "analyst-current-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Begin enrollment" }));
    expect(await screen.findByText("ANALYST-TEST-ONLY-SECRET")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Six-digit authenticator code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm enrollment" }));

    expect(
      await screen.findByRole("heading", { name: "Multi-factor authentication" }),
    ).toBeTruthy();
    expect(await screen.findByText("Enrolled")).toBeTruthy();
    expect(screen.getByText("Verified")).toBeTruthy();
    expect(screen.queryByText("Total schools")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Platform navigation" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/access", expect.any(Object));
    expect(
      fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/platform/access")),
    ).toHaveLength(1);
    expect(
      fetchMock.mock.calls.some(([input]) =>
        /\/platform\/(summary|audit-events|admins|schools|plans)/.test(String(input)),
      ),
    ).toBe(false);
  });

  it("keeps accounts without self-MFA permission out of the platform shell", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "operator-1", email: "operator@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access") || url.endsWith("/platform/mfa/status")) {
        return jsonResponse(403, {
          error: { code: "FORBIDDEN", message: "You are not authorized." },
        });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderGate(<SuperadminOverviewPage />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Set up your authenticator")).toBeNull();
    expect(screen.queryByText("Protected platform page")).toBeNull();
    expect(screen.queryByText("Total schools")).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        /\/platform\/(summary|audit-events|admins|schools|plans)/.test(String(input)),
      ),
    ).toBe(false);
  });
});
