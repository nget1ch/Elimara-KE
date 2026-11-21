import type { LucideIcon } from "lucide-react";
import { ChevronDown, Menu } from "lucide-react";
import { useState, type ReactNode } from "react";
import { NavLink } from "react-router";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export type WorkspaceNavigationItem = {
  label: string;
  href?: string;
  icon: LucideIcon;
  description?: string;
  end?: boolean;
  children?: readonly WorkspaceNavigationItem[];
  requiredPermissions?: readonly string[];
  requiredPermissionSets?: readonly (readonly string[])[];
  requiredBranchPermissions?: readonly string[];
  readOnly?: { label: string; description: string; writePermissions: readonly string[] };
};

function NavItem({
  item,
  onNavigate,
}: {
  item: WorkspaceNavigationItem;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const [isExpanded, setIsExpanded] = useState(false);
  const hasChildren = item.children && item.children.length > 0;

  if (!item.href && hasChildren) {
    return (
      <div>
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className={cn(
            "group relative flex min-h-10 min-w-0 w-full items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <Icon
            aria-hidden="true"
            className="size-[17px] shrink-0 text-muted-foreground group-hover:text-foreground"
            strokeWidth={1.8}
          />
          <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-[17px] shrink-0 transition-transform",
              isExpanded ? "rotate-180" : "",
            )}
            strokeWidth={1.8}
          />
        </button>
        {isExpanded && (
          <nav className="ml-3 mt-1 space-y-1 border-l border-muted px-3 py-1">
            {item.children?.map((child) => (
              <NavItem key={child.href || child.label} item={child} onNavigate={onNavigate} />
            ))}
          </nav>
        )}
      </div>
    );
  }

  if (!item.href) {
    return null;
  }

  return (
    <NavLink
      to={item.href}
      end={
        item.end !== undefined
          ? item.end
          : item.href === "/dashboard" ||
            item.href === "/superadmin" ||
            item.href === "/platform"
      }
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "group relative flex min-h-10 min-w-0 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          isActive
            ? "bg-accent text-accent-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span
              aria-hidden="true"
              className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary"
            />
          )}
          <Icon
            aria-hidden="true"
            className={cn(
              "size-[17px] shrink-0",
              isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
            )}
            strokeWidth={1.8}
          />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

export function WorkspaceNavigationLinks({
  items,
  ariaLabel,
  onNavigate,
}: {
  items: WorkspaceNavigationItem[];
  ariaLabel: string;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label={ariaLabel} className="space-y-1 px-3">
      {items.map((item) => (
        <NavItem key={item.href || item.label} item={item} onNavigate={onNavigate} />
      ))}
    </nav>
  );
}

export function MobileNavigationDrawer({
  open,
  onOpenChange,
  label,
  children,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  label: string;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <Button aria-label={`Open ${label}`} className="lg:hidden" size="icon" variant="outline">
          <Menu aria-hidden="true" className="size-4" />
        </Button>
      </SheetTrigger>
      <SheetContent
        className="w-[min(280px,calc(100vw-1rem))] overflow-x-hidden overflow-y-auto p-0 sm:max-w-[280px]"
        side="left"
      >
        <SheetTitle className="sr-only">{label}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}
