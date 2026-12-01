import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformAccessProvider } from "@/components/superadmin/superadmin-access-gate";
import {
  getSuperadminSidebarSections,
  superadminNavigationItems,
} from "@/config/superadmin-navigation";
import type { PlatformRole } from "@/lib/api/platform-types";
import { jsonResponse } from "@/test-utils/mock-response";
import { SuperadminShell } from "./superadmin-shell";

const { logoutMock } = vi.hoisted(() => ({ logoutMock: vi.fn(() => Promise.resolve()) }));
vi.mock("@/app/auth-provider", () => ({
  useAuth: () => ({
    logout: logoutMock,
    user: { id: "operator-1", email: "operator@example.test" },
  }),
}));

const allRoles: PlatformRole[] = [
  "PLATFORM_OWNER",
  "PLATFORM_ADMINISTRATOR",
  "PLATFORM_SECURITY_ADMINISTRATOR",
  "PLATFORM_ANALYST",
  "PLATFORM_SUPPORT",
];

let fetchMock = vi.fn<typeof fetch>();
let profile: {
  userId: string;
  email: string;
  contactPhone: string | null;
  themePreference: "LIGHT" | "DARK" | "SYSTEM" | null;
};
const supportContacts = {
  supportEmail: "help@elimara.test",
  supportPhone: null,
  supportUrl: null,
  supportHours: null,
  updatedAt: null,
  updatedByUserId: null,
};

function patchCalls() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH");
}

function renderShell(
  role: PlatformRole,
  path = "/superadmin",
  mfa: { enrolled: boolean; sessionVerified: boolean } | null = {
    enrolled: true,
    sessionVerified: true,
  },
) {
  fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/platform/me/profile")) {
      if (init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        profile = { ...profile, ...body };
      }
      return jsonResponse(200, { data: profile });
    }
    if (url.endsWith("/platform/support-contacts")) {
      return jsonResponse(200, { data: supportContacts });
    }
    return mfa
      ? jsonResponse(200, { data: mfa })
      : jsonResponse(500, { error: { code: "INTERNAL", message: "Unavailable" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={client}>
        <PlatformAccessProvider access={{ access: "platform", role }}>
          <Routes>
            <Route element={<SuperadminShell />} path="/superadmin">
              <Route element={<p>Overview content</p>} index />
              <Route element={<p>Security content</p>} path="security" />
              <Route element={<p>Other content</p>} path="*" />
            </Route>
          </Routes>
        </PlatformAccessProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function linkNames(navigation: HTMLElement) {
  return within(navigation)
    .getAllByRole("link")
    .map((link) => link.textContent?.trim());
}

function openPanel() {
  fireEvent.click(
    screen.getAllByRole("button", {
      name: "Account and preferences for operator@example.test",
    })[0] as HTMLElement,
  );
  return screen.getByRole("dialog", { name: "Account and preferences" });
}

beforeEach(() => {
  profile = {
    userId: "operator-1",
    email: "operator@example.test",
    contactPhone: null,
    themePreference: null,
  };
  logoutMock.mockClear();
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Superadmin navigation structure", () => {
  it("keeps every existing area and its route guard in the configuration", () => {
    expect(superadminNavigationItems.map((item) => item.href).sort()).toEqual(
      [
        "/superadmin",
        "/superadmin/schools",
        "/superadmin/subscriptions",
        "/superadmin/school-administrators",
        "/superadmin/platform-users",
        "/superadmin/analytics",
        "/superadmin/audit-logs",
        "/superadmin/security",
        "/superadmin/settings",
      ].sort(),
    );
    expect(
      superadminNavigationItems
        .filter((item) => item.placement === "primary")
        .map((item) => item.label),
    ).toEqual(["Overview", "Schools", "Plans & subscriptions", "Audit logs"]);
  });

  it.each(allRoles)(
    "never gives %s more than the four primary tabs or a duplicate link",
    (role) => {
      const { primary, administration } = getSuperadminSidebarSections(role);
      expect(primary.length).toBeLessThanOrEqual(4);
      expect(primary.every((item) => item.placement === "primary")).toBe(true);
      const hrefs = [...primary, ...administration].map((item) => item.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      for (const item of [...primary, ...administration]) expect(item.allowedRoles).toContain(role);
    },
  );

  it("shows a Platform Owner exactly the four primary tabs plus the administration group", () => {
    renderShell("PLATFORM_OWNER");
    const [primary] = screen.getAllByRole("navigation", { name: "Platform navigation" });
    expect(linkNames(primary as HTMLElement)).toEqual([
      "Overview",
      "Schools",
      "Plans & subscriptions",
      "Audit logs",
    ]);
    const [administration] = screen.getAllByRole("navigation", { name: "Platform administration" });
    // Platform Users stays hidden until the server grants its directory permission.
    expect(linkNames(administration as HTMLElement)).toEqual(["Security"]);
  });

  it("filters both groups by role", () => {
    renderShell("PLATFORM_ANALYST");
    const [primary] = screen.getAllByRole("navigation", { name: "Platform navigation" });
    expect(linkNames(primary as HTMLElement)).toEqual(["Overview"]);
    const [administration] = screen.getAllByRole("navigation", { name: "Platform administration" });
    expect(linkNames(administration as HTMLElement)).toEqual(["Security"]);
  });

  it("hides the administration group when the role can open none of it", () => {
    renderShell("PLATFORM_SUPPORT");
    expect(screen.queryByRole("navigation", { name: "Platform administration" })).toBeNull();
  });

  it("does not link areas that no role can open yet", () => {
    renderShell("PLATFORM_OWNER");
    for (const href of [
      "/superadmin/analytics",
      "/superadmin/settings",
      "/superadmin/school-administrators",
    ]) {
      expect(document.querySelector(`a[href="${href}"]`)).toBeNull();
    }
  });
});

describe("Superadmin account panel", () => {
  it("opens from the profile button and shows only supported settings", async () => {
    renderShell("PLATFORM_OWNER");
    const panel = openPanel();
    expect(within(panel).getByText("Platform Owner")).toBeTruthy();
    expect(await within(panel).findByText("Verified for this session")).toBeTruthy();
    expect(within(panel).getByText("operator@example.test")).toBeTruthy();
    const account = within(panel).getByRole("region", { name: "Account profile" });
    expect(
      within(account).getByText(/Changing your sign-in email is not available yet/),
    ).toBeTruthy();
    expect(within(account).getByText("operator@example.test")).toBeTruthy();
    expect(await within(account).findByText("Not recorded")).toBeTruthy();
    const support = within(panel).getByRole("region", { name: "Customer support contacts" });
    expect(within(support).getByText(/not your personal contact details/)).toBeTruthy();
    expect(await within(support).findByText("help@elimara.test")).toBeTruthy();
    expect(within(support).getAllByText("Not configured")).toHaveLength(3);
    expect(within(support).queryByText("operator@example.test")).toBeNull();
    // Owners read support contacts but cannot change them.
    expect(within(support).queryByRole("button", { name: "Edit support contacts" })).toBeNull();
    expect(within(panel).queryByRole("link", { name: /Verify MFA now|Set up MFA/ })).toBeNull();
  });

  it("saves the caller's own phone number through the server", async () => {
    renderShell("PLATFORM_OWNER");
    const panel = openPanel();
    fireEvent.click(await within(panel).findByRole("button", { name: "Add" }));
    const input = within(panel).getByLabelText("Your phone number");
    fireEvent.change(input, { target: { value: "phone?" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Save phone" }));
    expect(within(panel).getByRole("alert").textContent).toContain("7 to 40 digits");
    expect(patchCalls()).toHaveLength(0);
    fireEvent.change(input, { target: { value: "+254 700 123456" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Save phone" }));
    expect(await within(panel).findByText("Phone number saved.")).toBeTruthy();
    expect(within(panel).getByText("+254 700 123456")).toBeTruthy();
    expect(JSON.parse(String(patchCalls()[0]?.[1]?.body))).toEqual({
      contactPhone: "+254 700 123456",
    });
  });

  it("applies the account theme on load and saves changes to the account", async () => {
    profile.themePreference = "DARK";
    renderShell("PLATFORM_OWNER");
    await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
    const panel = openPanel();
    fireEvent.click(within(panel).getByRole("radio", { name: "Light" }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(await within(panel).findByText("Saved to your account.")).toBeTruthy();
    expect(JSON.parse(String(patchCalls()[0]?.[1]?.body))).toEqual({ themePreference: "LIGHT" });
  });

  it("lets Administrators edit support contacts", async () => {
    renderShell("PLATFORM_ADMINISTRATOR");
    const panel = openPanel();
    expect(
      await within(panel).findByRole("button", { name: "Edit support contacts" }),
    ).toBeTruthy();
  });

  it("keeps account settings browser-only for roles without them", async () => {
    renderShell("PLATFORM_SUPPORT");
    const panel = openPanel();
    expect(within(panel).getByText("Your role has no account settings.")).toBeTruthy();
    expect(within(panel).getByText(/Saved in this browser only/)).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) => /me\/profile|support-contacts/.test(String(input))),
    ).toBe(false);
  });

  it("offers MFA verification only when the server says this session needs it", async () => {
    renderShell("PLATFORM_OWNER", "/superadmin", { enrolled: true, sessionVerified: false });
    const panel = openPanel();
    expect(await within(panel).findByText("Verification required")).toBeTruthy();
    const verify = within(panel).getByRole("link", { name: "Verify MFA now" });
    expect(verify.getAttribute("href")).toBe("/superadmin/security?verify=1");
    fireEvent.click(verify);
    expect(await screen.findByText("Security content")).toBeTruthy();
  });

  it("offers MFA set-up when not enrolled, and no shortcut when status is unknown", async () => {
    const view = renderShell("PLATFORM_OWNER", "/superadmin", {
      enrolled: false,
      sessionVerified: false,
    });
    let panel = openPanel();
    expect(await within(panel).findByRole("link", { name: "Set up MFA" })).toBeTruthy();
    view.unmount();

    renderShell("PLATFORM_OWNER", "/superadmin", null);
    panel = openPanel();
    expect(await within(panel).findByText("Status unavailable")).toBeTruthy();
    expect(within(panel).queryByRole("link", { name: /Verify MFA now|Set up MFA/ })).toBeNull();
    expect(within(panel).queryByText("Verified for this session")).toBeNull();
  });

  it("saves the theme on this device and applies it only while the console is open", () => {
    const view = renderShell("PLATFORM_OWNER");
    const panel = openPanel();
    fireEvent.click(within(panel).getByRole("radio", { name: "Dark" }));
    expect(window.localStorage.getItem("elimara_platform_theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    fireEvent.click(within(panel).getByRole("radio", { name: "Light" }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    fireEvent.click(within(panel).getByRole("radio", { name: "Dark" }));
    view.unmount();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("restores the saved theme and follows the device when set to match it", () => {
    window.localStorage.setItem("elimara_platform_theme", "system");
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    renderShell("PLATFORM_OWNER");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    const panel = openPanel();
    expect((within(panel).getByRole("radio", { name: "System" }) as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it("explains when the browser refuses to store the theme", () => {
    renderShell("PLATFORM_OWNER");
    const panel = openPanel();
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    fireEvent.click(within(panel).getByRole("radio", { name: "Dark" }));
    expect(within(panel).getByRole("alert").textContent).toContain("did not allow the preference");
    setItem.mockRestore();
  });

  it("links to the retained Security area and closes", async () => {
    renderShell("PLATFORM_ANALYST");
    const panel = openPanel();
    fireEvent.click(within(panel).getByRole("link", { name: "Security and MFA" }));
    expect(await screen.findByText("Security content")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("does not offer Security to a role that cannot open it", () => {
    renderShell("PLATFORM_SUPPORT");
    const panel = openPanel();
    expect(within(panel).queryByRole("link", { name: "Security and MFA" })).toBeNull();
    expect(within(panel).getByText("Your role cannot open the Security area.")).toBeTruthy();
  });

  it("signs out from the panel and reports a failed sign-out", async () => {
    renderShell("PLATFORM_OWNER");
    const panel = openPanel();
    fireEvent.click(within(panel).getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(logoutMock).toHaveBeenCalledTimes(1));

    logoutMock.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    fireEvent.click(within(panel).getByRole("button", { name: "Sign out" }));
    expect((await within(panel).findByRole("alert")).textContent).toContain(
      "Sign out could not be confirmed",
    );
  });
});
