import {
  Users,
  LogOut,
  User,
  LayoutDashboard,
  WalletCards,
  BookOpen,
  CalendarDays,
  MessageSquare,
} from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ParentPortalTabId =
  | "dashboard"
  | "children"
  | "fees"
  | "learning"
  | "updates"
  | "communication";

type ParentPortalLayoutProps = {
  activeTab: ParentPortalTabId;
  onTabChange: (tab: ParentPortalTabId) => void;
  children: ReactNode;
};

const parentPortalNavItems = [
  { id: "dashboard" as const, label: "Dashboard", icon: LayoutDashboard },
  { id: "children" as const, label: "My Children", icon: Users },
  { id: "fees" as const, label: "School Fees", icon: WalletCards },
  { id: "learning" as const, label: "Learning & Assignments", icon: BookOpen },
  { id: "updates" as const, label: "School Updates", icon: CalendarDays },
  { id: "communication" as const, label: "Communication", icon: MessageSquare },
];

export function ParentPortalLayout({
  activeTab,
  onTabChange,
  children,
}: ParentPortalLayoutProps) {
  const { user, logout, school } = useAuth();
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  async function handleLogout() {
    setLogoutPending(true);
    setLogoutError(null);
    try {
      await logout();
    } catch {
      setLogoutError("Sign out could not be confirmed. Please try again.");
    } finally {
      setLogoutPending(false);
    }
  }

  return (
    <div className="flex h-full flex-row">
      {/* Left Sidebar - Parent Portal Navigation */}
      <aside className="flex w-64 flex-col border-r bg-card">
        {/* Brand */}
        <div className="flex items-center gap-3 px-5 py-5">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Users aria-hidden="true" className="size-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <div className="block truncate text-[15px] font-bold tracking-tight text-foreground">
              Parent Portal
            </div>
            <div className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Family Engagement
            </div>
          </div>
        </div>

        {/* School Context */}
        <div className="mx-4 mb-5 rounded-xl border bg-muted/40 px-3.5 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Workspace
          </p>
          <p className="mt-1.5 truncate text-sm font-semibold text-foreground">
            {school?.name ?? "School workspace"}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Parent communication
          </p>
        </div>

        {/* Portal Navigation Menu */}
        <div className="flex-1 overflow-y-auto px-3">
          <div className="space-y-1">
            {parentPortalNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onTabChange(item.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer - User & Sign Out */}
        <div className="border-t px-4 py-4">
          <div className="space-y-3 rounded-xl border bg-card p-3 shadow-xs">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <User aria-hidden="true" className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">
                  {user?.email ?? "Signed-in account"}
                </p>
                <p className="text-[10px] text-muted-foreground">Parent</p>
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
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto">
        <div className="p-6">{children}</div>
      </main>
    </div>
  );
}
