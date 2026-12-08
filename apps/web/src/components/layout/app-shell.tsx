import {
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GraduationCap,
  Headphones,
  LayoutDashboard,
  Lock,
  LogOut,
  MessagesSquare,
  ShieldCheck,
  User,
  Users,
  WalletCards,
} from "lucide-react";
import { useRef, useState } from "react";
import { Link, useLocation, Outlet } from "react-router";
import { useAuth } from "@/app/auth-provider";
import {
  getLeadershipDashboardLinks,
  leadershipDashboardRoutes,
  schoolLeadershipRoleLabels,
  useSchoolRoleContext,
} from "@/components/leadership/school-leadership-route";
import { DashboardWorkspaceLayout } from "@/components/layout/dashboard-workspace-layout";
import {
  MobileNavigationDrawer,
  type WorkspaceNavigationItem,
  WorkspaceNavigationLinks,
} from "@/components/layout/workspace-navigation";
import { Button } from "@/components/ui/button";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { useEnabledOptionalPortals } from "@/lib/auth/optional-portals";
import { ownerSections } from "@/pages/owner-director-portal";
import { useSchoolData } from "@/lib/api/school-data";
import { hasParentPortalAccess, isParentOnlyAccess } from "@/lib/api/parent-portal";
import { cn } from "@/lib/utils";

export const parentNavigationSections: readonly WorkspaceNavigationItem[] = [
  { label: "Dashboard", href: "/parent", icon: LayoutDashboard, end: true },
  { label: "My Children", href: "/parent?section=children", icon: Users },
  { label: "School Fees", href: "/parent?section=fees", icon: WalletCards },
  { label: "Learning & Assignments", href: "/parent?section=learning", icon: BookOpen },
  { label: "School Updates", href: "/parent?section=updates", icon: CalendarDays },
  { label: "Communication", href: "/parent?section=communication", icon: MessagesSquare },
];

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
  isParent,
  currentPath,
  currentSearch,
  transferAccessError,
  transferAccessPending,
  onRetryTransferAccess,
}: SidebarContentProps & {
  items: ReturnType<typeof getVisibleSchoolNavigationItems>;
  leadershipItems: WorkspaceNavigationItem[];
  directorItems: WorkspaceNavigationItem[];
  isParent?: boolean;
  currentPath?: string;
  currentSearch?: string;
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

  if (isParent) {
    const parentDisplayName =
      (user as { name?: string; email?: string } | null)?.name ??
      (user?.email ? user.email.split("@")[0] : "Festus Rotich");
    const parentInitials =
      parentDisplayName
        .split(" ")
        .map((part: string) => part[0])
        .filter(Boolean)
        .join("")
        .slice(0, 2)
        .toUpperCase() || "FR";

    return (
      <div className="flex h-full flex-col bg-[#0B192C] text-slate-100">
        {/* Deep Navy Logo Brand */}
        <div className="flex items-center gap-3 px-5 py-6">
          <span className="flex size-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md">
            <BookOpen aria-hidden="true" className="size-5" strokeWidth={2} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-base font-extrabold tracking-tight text-white uppercase">
              Elimara
            </span>
            <span className="block text-[10px] font-semibold tracking-wider text-slate-400">
              Academy
            </span>
          </span>
        </div>

        {/* Parent Portal Navigation */}
        <nav aria-label="Parent portal navigation" className="space-y-1.5 px-3">
          {parentNavigationSections.map((item) => {
            const Icon = item.icon;
            const isDashboard = item.href === "/parent";
            const isActive = isDashboard
              ? currentPath === "/parent" && (!currentSearch || currentSearch === "?section=dashboard")
              : currentPath === "/parent" && currentSearch === item.href?.slice("/parent".length);

            return (
              <Link
                key={item.label}
                to={item.href ?? "/parent"}
                onClick={onNavigate}
                className={cn(
                  "group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition-colors",
                  isActive
                    ? "bg-blue-600 text-white shadow-sm font-semibold"
                    : "text-slate-300 hover:bg-slate-800/60 hover:text-white",
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "size-[18px] shrink-0",
                    isActive ? "text-white" : "text-slate-400 group-hover:text-white",
                  )}
                  strokeWidth={2}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Bottom Help and Security */}
        <div className="mt-auto px-3 pb-4 pt-6 space-y-2.5">
          <Link
            to="/parent?section=communication"
            onClick={onNavigate}
            className="block rounded-xl bg-[#14233c] p-3 text-slate-200 border border-slate-700/50 hover:bg-[#1a2c4a] transition-colors"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-blue-500/20 text-blue-400">
                  <Headphones aria-hidden="true" className="size-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white">Need Help?</p>
                  <p className="text-[10px] text-slate-400">Contact the school</p>
                </div>
              </div>
              <ChevronRight aria-hidden="true" className="size-4 text-slate-400" />
            </div>
          </Link>

          <div className="flex items-center justify-between rounded-xl bg-[#0f1d33] px-3.5 py-2 text-[11px] text-slate-400 border border-slate-800">
            <span className="flex items-center gap-1.5 font-medium">
              <ShieldCheck aria-hidden="true" className="size-3.5 text-blue-400" />
              Secure Access
            </span>
            <Lock aria-hidden="true" className="size-3 text-slate-500" />
          </div>

          {/* User Sign out */}
          <div className="rounded-xl border border-slate-800 bg-[#0f1d33] p-3">
            <div className="flex min-w-0 items-center gap-2.5 mb-2.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-600 font-bold text-xs text-white">
                {parentInitials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white">
                  {parentDisplayName}
                </p>
                <p className="text-[10px] text-slate-400">Parent / Guardian</p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={logoutPending}
              onClick={() => void handleLogout()}
              className="h-8 w-full border-slate-700 bg-transparent text-xs text-slate-300 hover:border-destructive/40 hover:bg-destructive/20 hover:text-destructive"
            >
              <LogOut aria-hidden="true" className="mr-1.5 size-3.5" />
              {logoutPending ? "Signing out..." : "Sign Out"}
            </Button>
            {logoutError && (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {logoutError}
              </p>
            )}
          </div>
        </div>
      </div>
    );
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
  const { school, user } = useAuth();
  const needsBranchTransferRead =
    Boolean(school) && !school?.permissions.includes("students.transfer.read");
  const branchAccessQuery = useSchoolData<{
    data: Array<{ permissions: string[] }>;
  }>("/student-transfers/branches", {}, { enabled: needsBranchTransferRead });
  const branchPermissions =
    branchAccessQuery.data?.data.flatMap((branch) => branch.permissions) ?? [];
  const roleContext = useSchoolRoleContext();
  const enabledOptionalPortals = useEnabledOptionalPortals();
  const leadershipItems: WorkspaceNavigationItem[] = getLeadershipDashboardLinks(
    roleContext,
  ).map((link) => ({ label: link.label, href: link.path, icon: Building2 }));
  const location = useLocation();
  const currentPath = location.pathname.replace(/\/+$/, "") || "/";
  const currentSearch = location.search;
  const leadershipRoute = leadershipDashboardRoutes.find((route) => route.path === currentPath);

  const isParent =
    hasParentPortalAccess(school?.permissions) &&
    (currentPath.startsWith("/parent") || isParentOnlyAccess(school?.permissions));

  const isAcademic = currentPath.startsWith("/academics") && !currentPath.startsWith("/academics/configure");
  const isFinance = currentPath.startsWith("/finance");
  const isTeaching = currentPath.startsWith("/teacher");
  const isLibrary = currentPath.startsWith("/library");
  
  const isStaff = currentPath.startsWith("/staff");
  const isLeadership = currentPath.startsWith("/leadership-coordination");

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

  const effectiveLeadershipItems = leadershipItems;

  const navigation = getVisibleSchoolNavigationItems(
    school,
    branchPermissions,
    enabledOptionalPortals,
  );

  const items = navigation;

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

  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);

  const parentDisplayName =
    (user as { name?: string; email?: string } | null)?.name ??
    (user?.email ? user.email.split("@")[0] : "Festus Rotich");
  const parentInitials =
    parentDisplayName
      .split(" ")
      .map((part: string) => part[0])
      .filter(Boolean)
      .join("")
      .slice(0, 2)
      .toUpperCase() || "FR";

  const parentHeader = isParent ? (
    <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between gap-4 border-b bg-background/95 px-4 backdrop-blur sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <MobileNavigationDrawer
          label="Parent Navigation"
          onOpenChange={setMobileNavigationOpen}
          open={mobileNavigationOpen}
        >
          <SidebarContent
            items={items}
            leadershipItems={[]}
            directorItems={[]}
            isParent={true}
            currentPath={currentPath}
            currentSearch={currentSearch}
            onNavigate={() => setMobileNavigationOpen(false)}
            onRetryTransferAccess={() => {}}
            transferAccessError={false}
            transferAccessPending={false}
          />
        </MobileNavigationDrawer>
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Parent Portal
          </h1>
          <p className="truncate text-xs text-muted-foreground">
            Stay connected with {school?.name ?? "Elimara Academy"}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Notifications"
          className="relative flex size-10 items-center justify-center rounded-full border bg-background text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <Bell aria-hidden="true" className="size-5" />
          <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
            1
          </span>
        </button>
        <div className="flex items-center gap-2.5 rounded-full border bg-card py-1.5 pl-2 pr-3.5 shadow-xs">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-600 font-bold text-xs text-white">
            {parentInitials}
          </div>
          <div className="hidden min-w-0 text-left sm:block">
            <p className="truncate text-xs font-semibold text-foreground">
              {parentDisplayName}
            </p>
            <p className="text-[10px] text-muted-foreground leading-none">Parent / Guardian</p>
          </div>
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
        </div>
      </div>
    </header>
  ) : undefined;

  // For portal pages with dedicated layouts, render with Outlet only (sidebar handled by the portal)
  if (isAcademic || isFinance || isTeaching || isLibrary || isParent || isStaff || isLeadership) {
    return <Outlet />;
  }

  return (
    <DashboardWorkspaceLayout
      navigationLabel="navigation"
      pageTitle={activeItem.label}
      workspaceHref={directorItems[0]?.href ?? leadershipItems[0]?.href ?? "/dashboard"}
      asideClassName={isParent ? "bg-[#0B192C] text-slate-100 border-r-[#152338]" : undefined}
      headerContent={parentHeader}
      renderSidebar={(onNavigate) => (
        <SidebarContent
          items={items}
          leadershipItems={effectiveLeadershipItems}
          directorItems={directorItems}
          isParent={isParent}
          currentPath={currentPath}
          currentSearch={currentSearch}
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
