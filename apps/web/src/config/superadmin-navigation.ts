import {
  Building2,
  ChartNoAxesCombined,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  type LucideIcon,
  Settings2,
  ShieldCheck,
  UserRoundCog,
  UsersRound,
} from "lucide-react";
import { platformCapabilityRoles } from "@/config/platform-capabilities";
import type { PlatformRole } from "@/lib/api/platform-types";

/**
 * Where an area appears. `primary`: the main sidebar tabs. `administration`: the secondary
 * platform-administration group. `unavailable`: no role can open it yet; its route is kept and
 * explains why, but it is not linked.
 */
export type SuperadminNavigationPlacement = "primary" | "administration" | "unavailable";

export type SuperadminNavigationItem = {
  label: string;
  href: string;
  description: string;
  icon: LucideIcon;
  allowedRoles: readonly PlatformRole[];
  placement: SuperadminNavigationPlacement;
};

export const superadminNavigationItems: SuperadminNavigationItem[] = [
  {
    label: "Overview",
    href: "/superadmin",
    description: "Platform-wide overview and recent activity.",
    icon: LayoutDashboard,
    allowedRoles: platformCapabilityRoles.viewOverview,
    placement: "primary",
  },
  {
    label: "Schools",
    href: "/superadmin/schools",
    description: "School tenant management.",
    icon: Building2,
    allowedRoles: platformCapabilityRoles.readSchools,
    placement: "primary",
  },
  {
    label: "Plans & subscriptions",
    href: "/superadmin/subscriptions",
    description: "Platform plan catalog and school assignment history.",
    icon: CreditCard,
    allowedRoles: platformCapabilityRoles.readPlansAndSubscriptions,
    placement: "primary",
  },
  {
    label: "School Administrators",
    href: "/superadmin/school-administrators",
    description:
      "Not implemented: the platform API does not provide a school-administrator directory or invitation workflow.",
    icon: UserRoundCog,
    allowedRoles: [],
    placement: "unavailable",
  },
  {
    label: "Platform Users",
    href: "/superadmin/platform-users",
    description:
      "Unavailable: the server does not yet grant the platform directory permission to any role.",
    icon: UsersRound,
    allowedRoles: platformCapabilityRoles.readPlatformUsers,
    placement: "unavailable",
  },
  {
    label: "Analytics",
    href: "/superadmin/analytics",
    description: "Not implemented: no platform analytics endpoint is available.",
    icon: ChartNoAxesCombined,
    allowedRoles: [],
    placement: "unavailable",
  },
  {
    label: "Audit logs",
    href: "/superadmin/audit-logs",
    description: "Platform audit events.",
    icon: ClipboardList,
    allowedRoles: platformCapabilityRoles.readAuditEvents,
    placement: "primary",
  },
  {
    label: "Security",
    href: "/superadmin/security",
    description: "View your platform MFA and session status.",
    icon: ShieldCheck,
    allowedRoles: platformCapabilityRoles.viewSecurityStatus,
    placement: "administration",
  },
  {
    label: "Platform Settings",
    href: "/superadmin/settings",
    description:
      "Configuration is unavailable; view the supported security status and documented operator boundaries.",
    icon: Settings2,
    allowedRoles: [],
    placement: "unavailable",
  },
];

export const superadminOverviewNavigationItem = superadminNavigationItems[0];

export function getVisibleSuperadminNavigationItems(role: PlatformRole) {
  return superadminNavigationItems.filter((item) => item.allowedRoles.includes(role));
}

/** The sidebar: primary tabs, then the secondary administration group, each filtered by role. */
export function getSuperadminSidebarSections(role: PlatformRole) {
  const visible = getVisibleSuperadminNavigationItems(role);
  return {
    primary: visible.filter((item) => item.placement === "primary"),
    administration: visible.filter((item) => item.placement === "administration"),
  };
}
