import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, GraduationCap, ShieldAlert } from "lucide-react";
import { useLocation } from "react-router";
import { DashboardWorkspaceLayout } from "@/components/layout/dashboard-workspace-layout";
import { WorkspaceNavigationLinks } from "@/components/layout/workspace-navigation";
import { SuperadminAccountPanel } from "@/components/superadmin/superadmin-account-panel";
import { usePlatformAccess } from "@/components/superadmin/superadmin-access-gate";
import {
  getSuperadminSidebarSections,
  getVisibleSuperadminNavigationItems,
  superadminNavigationItems,
} from "@/config/superadmin-navigation";
import { apiRequest } from "@/lib/api/client";
import type { PlatformMfaStatus } from "@/lib/api/platform-types";
import { usePlatformTheme } from "@/lib/platform-theme";

function Brand() {
  return (
    <div className="flex items-center gap-3 px-5 py-5">
      <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <GraduationCap aria-hidden="true" className="size-5" strokeWidth={1.8} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-bold tracking-tight text-foreground">
          Elimara
        </span>
        <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Platform Console
        </span>
      </span>
    </div>
  );
}

type SidebarContentProps = {
  onNavigate?: () => void;
  theme: ReturnType<typeof usePlatformTheme>;
};

function SectionLabel({ children }: { children: string }) {
  return (
    <p className="mb-2 px-6 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
      {children}
    </p>
  );
}

function SidebarContent({ onNavigate, theme }: SidebarContentProps) {
  const { role } = usePlatformAccess();
  const { primary, administration } = getSuperadminSidebarSections(role);

  return (
    <div className="flex h-full flex-col">
      <Brand />
      <div className="mx-4 mb-5 rounded-xl border bg-muted/40 px-3.5 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Workspace
        </p>
        <p className="mt-1.5 truncate text-sm font-semibold text-foreground">
          Platform administration
        </p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">Separate control-plane access</p>
      </div>
      <SectionLabel>Platform</SectionLabel>
      <WorkspaceNavigationLinks
        ariaLabel="Platform navigation"
        items={primary}
        onNavigate={onNavigate}
      />
      {administration.length > 0 ? (
        <div className="mt-6">
          <SectionLabel>Administration</SectionLabel>
          <WorkspaceNavigationLinks
            ariaLabel="Platform administration"
            items={administration}
            onNavigate={onNavigate}
          />
        </div>
      ) : null}

      <div className="mt-auto border-t px-4 py-4">
        <SuperadminAccountPanel onNavigate={onNavigate} theme={theme} />
      </div>
    </div>
  );
}

export function SuperadminShell() {
  const location = useLocation();
  const { role } = usePlatformAccess();
  const theme = usePlatformTheme();
  const mfaStatus = useQuery({
    queryKey: ["platform-mfa-status"],
    queryFn: ({ signal }) =>
      apiRequest<{ data: PlatformMfaStatus }>("/platform/mfa/status", { signal }),
    retry: false,
  });
  const navigationItems = getVisibleSuperadminNavigationItems(role);
  const currentPath = location.pathname.replace(/\/+$/, "") || "/";
  const matchesPath = (item: { href: string }) =>
    item.href === "/superadmin"
      ? currentPath === item.href
      : currentPath === item.href || currentPath.startsWith(`${item.href}/`);
  // Title from the visible item for this path, then any known area (including ones the role
  // cannot open), so a role with no visible navigation never dereferences a missing item.
  const activeItem =
    navigationItems.find(matchesPath) ?? superadminNavigationItems.find(matchesPath) ?? null;

  return (
    <DashboardWorkspaceLayout
      navigationLabel="platform navigation"
      pageTitle={activeItem?.label ?? "Platform console"}
      workspaceHref="/superadmin"
      renderSidebar={(onNavigate) => <SidebarContent onNavigate={onNavigate} theme={theme} />}
      status={
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
            mfaStatus.data?.data.sessionVerified
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "border-border bg-muted text-muted-foreground"
          }`}
          role="status"
        >
          {mfaStatus.data?.data.sessionVerified ? (
            <CheckCircle2 aria-hidden="true" className="size-3" />
          ) : (
            <ShieldAlert aria-hidden="true" className="size-3" />
          )}
          {mfaStatus.isPending
            ? "Checking MFA"
            : mfaStatus.isError
              ? "MFA status unavailable"
              : mfaStatus.data.data.sessionVerified
                ? "MFA verified"
                : mfaStatus.data.data.enrolled
                  ? "Verification required"
                  : "MFA enrollment required"}
        </span>
      }
      workspaceLabel="Platform control plane"
    />
  );
}
