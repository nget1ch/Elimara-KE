import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useLocation, MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api/client";
import {
  classifyPlatformQueryError,
  PlatformMutationError,
  PlatformQueryError,
} from "./platform-query-error";

function apiError(status: number, code: string) {
  return new ApiClientError("Server message", status, code);
}

function CurrentLocation() {
  const location = useLocation();
  return <output data-testid="current-location">{location.pathname + location.search}</output>;
}

function renderError(error: Error | null, props: { onRetry?: () => void; notFound?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <CurrentLocation />
        <PlatformQueryError
          error={error}
          notFoundMessage={props.notFound}
          onRetry={props.onRetry}
          resource="the test resource"
        />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return { invalidate };
}

afterEach(() => {
  cleanup();
});

describe("classifyPlatformQueryError", () => {
  it.each([
    [apiError(401, "UNAUTHENTICATED"), "session-expired"],
    [apiError(403, "PLATFORM_MFA_REQUIRED"), "mfa-required"],
    [apiError(403, "FORBIDDEN"), "forbidden"],
    [apiError(403, "SOMETHING_ELSE"), "forbidden"],
    [apiError(404, "SCHOOL_NOT_FOUND"), "not-found"],
    [apiError(500, "INTERNAL"), "retryable"],
    [apiError(429, "TOO_MANY_ATTEMPTS"), "retryable"],
    [new TypeError("Network unavailable"), "retryable"],
    [null, "retryable"],
  ] as const)("classifies %o as %s", (error, kind) => {
    expect(classifyPlatformQueryError(error)).toBe(kind);
  });
});

describe("PlatformQueryError", () => {
  it("explains a role denial without offering a retry that cannot succeed", () => {
    const onRetry = vi.fn();
    renderError(apiError(403, "FORBIDDEN"), { onRetry });

    expect(screen.getByRole("alert").textContent).toContain("Not available for your role");
    expect(
      screen.getByText(/did not authorize your platform role to view the test resource/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("navigates to the MFA verification flow when verification has expired", async () => {
    const { invalidate } = renderError(apiError(403, "PLATFORM_MFA_REQUIRED"), {
      onRetry: vi.fn(),
    });

    expect(screen.getByText("Verification required")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Verify now" }));

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["platform-mfa-status"] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["platform-access"] });
      expect(screen.getByTestId("current-location").textContent).toBe(
        "/superadmin/security?verify=1",
      );
    });
  });

  it("directs an ended session to sign in again", () => {
    renderError(apiError(401, "UNAUTHENTICATED"), { onRetry: vi.fn() });

    expect(screen.getByText("Session ended")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe("/login");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("shows a not-found message without a retry when one is provided", () => {
    renderError(apiError(404, "SCHOOL_NOT_FOUND"), {
      notFound: "This school does not exist.",
      onRetry: vi.fn(),
    });

    expect(screen.getByText("This school does not exist.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("keeps a 404 retryable when no not-found message is provided", () => {
    const onRetry = vi.fn();
    renderError(apiError(404, "NOT_FOUND"), { onRetry });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("offers a retry for server and network failures without echoing server text", () => {
    const onRetry = vi.fn();
    renderError(apiError(500, "INTERNAL"), { onRetry });

    expect(
      screen.getByText("This information could not be loaded. Please try again."),
    ).toBeTruthy();
    expect(screen.queryByText("Server message")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("PlatformMutationError", () => {
  function renderMutationError(error: Error | null) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const view = render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <PlatformMutationError error={error} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    return { invalidate, view };
  }

  it("renders nothing without an error and needs no query client to do so", () => {
    const { container } = render(<PlatformMutationError error={null} />);
    expect(container.textContent).toBe("");
  });

  it("explains an expired MFA step-up, warns about unsaved changes, and re-checks access", async () => {
    const { invalidate } = renderMutationError(apiError(403, "PLATFORM_MFA_REQUIRED"));

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("this change was not saved");
    expect(alert.textContent).toContain("discards unsaved changes");
    fireEvent.click(screen.getByRole("button", { name: "Verify now" }));

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["platform-mfa-status"] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["platform-access"] });
    });
  });

  it("explains a role denial for a write without a retry action", () => {
    renderMutationError(apiError(403, "FORBIDDEN"));

    expect(screen.getByRole("alert").textContent).toContain(
      "Your platform role is not authorized to make this change",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("links an ended session to sign-in", () => {
    renderMutationError(apiError(401, "UNAUTHENTICATED"));

    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe("/login");
  });

  it("keeps the server's message for validation, conflict, and transition errors", () => {
    renderMutationError(
      new ApiClientError(
        "School closure is unavailable in Milestone 1.",
        409,
        "INVALID_TRANSITION",
      ),
    );

    expect(screen.getByRole("alert").textContent).toBe(
      "School closure is unavailable in Milestone 1.",
    );
  });
});
