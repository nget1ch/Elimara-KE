import {
  Building2,
  CheckCircle2,
  GraduationCap,
  LogOut,
  User,
} from "lucide-react";
import { useRef, useState } from "react";
import { useLocation } from "react-router";
import { useAuth } from "@/app/auth-provider";
import {
  getLeadershipDashboardLinks,
  leadershipDashboardRoutes,
  schoolLeadershipRoleLabels,
  useSchoolRoleContext,
} from "@/components/leadership/school-leadership-route";
import { DashboardWorkspaceLayout } from "@/components/layout/dashboard-workspace-layout";
import {
  type WorkspaceNavigationItem,
  WorkspaceNavigationLinks,
} from "@/components/layout/workspace-navigation";
import { Button } from "@/components/ui/button";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { ownerSections } from "@/pages/owner-director-portal";
import { useSchoolData } from "@/lib/api/school-data";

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
          School management
        </span>
      </span>
    </div>
  );
}

type SidebarContentProps = {
  onNavigate?: () => void;
  transferAccessError: boolean;
  transferAccessPending: boolean;
  onRetryTransferAccess: () => void;
};

function SidebarContent({
  onNavigate,
  items,
  leadershipItems,
  directorItems,
  transferAccessError,
  transferAccessPending,
  onRetryTransferAccess,
}: SidebarContentProps & {
  items: ReturnType<typeof getVisibleSchoolNavigationItems>;
  leadershipItems: WorkspaceNavigationItem[];
  directorItems: WorkspaceNavigationItem[];
}) {
  const { school, user, logout, schools, selectSchool } = useAuth();
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [logoutPending, setLogoutPending] = useState(false);
  const logoutPendingRef = useRef(false);

  async function handleLogout() {
    if (logoutPendingRef.current) return;
    logoutPendingRef.current = true;
    setLogoutPending(true);
    setLogoutError(null);
    try {
      await logout();
    } catch {
      setLogoutError("Sign out could not be confirmed. Please try again.");
    } finally {
      logoutPendingRef.current = false;
      setLogoutPending(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <Brand />
      <div className="mx-4 mb-5 rounded-xl border bg-muted/40 px-3.5 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Workspace
        </p>
        <p className="mt-1.5 truncate text-sm font-semibold text-foreground">
          {school?.name ?? "School workspace"}
        </p>
        <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {school ? "School context loaded" : "No active school context"}
        </p>
        {schools.length > 1 && (
          <label className="mt-2 block">
            <span className="sr-only">Select school</span>
            <select
              aria-label="Select school"
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              onChange={(event) => selectSchool(event.target.value)}
              value={school?.id}
            >
              {schools.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {leadershipItems.length > 0 && (
        <>
          <p className="mb-2 px-6 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Leadership
          </p>
          <WorkspaceNavigationLinks
            ariaLabel="Leadership navigation"
            items={leadershipItems}
            onNavigate={onNavigate}
          />
          <div className="mb-4" />
        </>
      )}
      {directorItems.length > 0 && (
        <>
          <p className="mb-2 px-6 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Director Portal
          </p>
          <WorkspaceNavigationLinks
            ariaLabel="Director portal navigation"
            items={directorItems}
            onNavigate={onNavigate}
          />
          <div className="mb-4" />
        </>
      )}
      {transferAccessError && (
        <div className="mx-4 mb-3 space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          <p className="text-xs text-destructive" role="alert">
            Transfer navigation access could not be checked.
          </p>
          <Button
            disabled={transferAccessPending}
            onClick={onRetryTransferAccess}
            size="sm"
            type="button"
            variant="outline"
          >
            {transferAccessPending ? "Retrying…" : "Retry"}
          </Button>
        </div>
      )}
      <p className="mb-2 px-6 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        Menu
      </p>
      <WorkspaceNavigationLinks ariaLabel="Main navigation" items={items} onNavigate={onNavigate} />
      <div className="mt-auto border-t px-4 py-4">
        <div className="space-y-3 rounded-xl border bg-card p-3 shadow-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <User aria-hidden="true" className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-foreground">
                {user?.email ?? "Signed-in account"}
              </p>
              <p className="text-[10px] text-muted-foreground">Signed-in user</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={logoutPending}
            onClick={() => void handleLogout()}
            className="h-8 w-full text-xs text-muted-foreground hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut aria-hidden="true" className="mr-1.5 size-3.5" />
            {logoutPending ? "Signing out..." : "Sign Out"}
          </Button>
          {logoutError && (
            <p role="alert" className="text-xs text-destructive">
              {logoutError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const { school } = useAuth();
  const needsBranchTransferRead =
    Boolean(school) && !school?.permissions.includes("students.transfer.read");
  const branchAccessQuery = useSchoolData<{
    data: Array<{ permissions: string[] }>;
  }>("/student-transfers/branches", {}, { enabled: needsBranchTransferRead });
  const branchPermissions =
    branchAccessQuery.data?.data.flatMap((branch) => branch.permissions) ?? [];
  const roleContext = useSchoolRoleContext();
  const leadershipItems: WorkspaceNavigationItem[] = getLeadershipDashboardLinks(
    roleContext,
  ).map((link) => ({ label: link.label, href: link.path, icon: Building2 }));
  const location = useLocation();
  const currentPath = location.pathname.replace(/\/+$/, "") || "/";
  const leadershipRoute = leadershipDashboardRoutes.find((route) => route.path === currentPath);

  const isOwnerDirector =
    roleContext.status === "resolved" &&
    roleContext.landingRoleKey === "school_owner_director";

  const directorItems: WorkspaceNavigationItem[] = isOwnerDirector
    ? ownerSections.map((sec) => ({
        label: sec.label,
        href: sec.path,
        icon: sec.icon,
        end: sec.path === "/leadership/owner-director",
      }))
    : [];

  const effectiveLeadershipItems = isOwnerDirector ? [] : leadershipItems;

  const navigation = getVisibleSchoolNavigationItems(school, branchPermissions);

  function isItemAccessible(item: ReturnType<typeof getVisibleSchoolNavigationItems>[0]): boolean {
    if (isOwnerDirector) {
      return item.href === "/reports" || item.href === "/settings";
    }
    return true;
  }

  const items = navigation.filter(isItemAccessible);

  function findActiveInChildren(
    items: readonly ReturnType<typeof getVisibleSchoolNavigationItems>[0][],
    path: string,
  ): ReturnType<typeof getVisibleSchoolNavigationItems>[0] | undefined {
    for (const item of items) {
      if (item.href && (path === item.href || path.startsWith(`${item.href}/`))) {
        return item;
      }
      if (item.children) {
        const child = findActiveInChildren(item.children, path);
        if (child) return child;
      }
    }
    return undefined;
  }

  const directorActive = directorItems.find(
    (item) =>
      currentPath === item.href ||
      (item.href !== "/leadership/owner-director" && currentPath.startsWith(`${item.href}/`)),
  );

  const activeNavItem = findActiveInChildren(items, currentPath);
  const activeItem =
    directorActive ??
    activeNavItem ?? {
      label: leadershipRoute ? schoolLeadershipRoleLabels[leadershipRoute.role] : (items[0]?.label ?? "Workspace"),
    };

  return (
    <DashboardWorkspaceLayout
      navigationLabel="navigation"
      pageTitle={activeItem.label}
      workspaceHref={directorItems[0]?.href ?? leadershipItems[0]?.href ?? "/dashboard"}
      renderSidebar={(onNavigate) => (
        <SidebarContent
          items={items}
          leadershipItems={effectiveLeadershipItems}
          directorItems={directorItems}
          onNavigate={onNavigate}
          onRetryTransferAccess={() => void branchAccessQuery.refetch()}
          transferAccessError={needsBranchTransferRead && branchAccessQuery.isError}
          transferAccessPending={branchAccessQuery.isFetching}
        />
      )}
      status={
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 aria-hidden="true" className="size-3" />
          Signed in
        </span>
      }
      workspaceLabel={school?.name ?? "School workspace"}
    />
  );
}
