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
import type { PlatformRole } from "@/lib/api/platform-types";

export type SuperadminNavigationItem = {
  label: string;
  href: string;
  description: string;
  icon: LucideIcon;
  allowedRoles: readonly PlatformRole[];
};

const operationalRoles = ["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"] as const;
const directoryRoles = [
  "PLATFORM_OWNER",
  "PLATFORM_ADMINISTRATOR",
  "PLATFORM_SECURITY_ADMINISTRATOR",
] as const;
const overviewRoles = [...directoryRoles, "PLATFORM_ANALYST"] as const;
const securityStatusRoles = [...directoryRoles, "PLATFORM_ANALYST"] as const;

export const superadminNavigationItems: SuperadminNavigationItem[] = [
  {
    label: "Overview",
    href: "/superadmin",
    description: "Platform-wide overview and recent activity.",
    icon: LayoutDashboard,
    allowedRoles: overviewRoles,
  },
  {
    label: "Schools",
    href: "/superadmin/schools",
    description: "School tenant management.",
    icon: Building2,
    allowedRoles: operationalRoles,
  },
  {
    label: "Plans & subscriptions",
    href: "/superadmin/subscriptions",
    description: "Platform plan catalog and school assignment history.",
    icon: CreditCard,
    allowedRoles: operationalRoles,
  },
  {
    label: "School Administrators",
    href: "/superadmin/school-administrators",
    description:
      "Not implemented: the platform API does not provide a school-administrator directory or invitation workflow.",
    icon: UserRoundCog,
    allowedRoles: [],
  },
  {
    label: "Platform Users",
    href: "/superadmin/platform-users",
    description: "Review role-scoped platform assignment and account metadata.",
    icon: UsersRound,
    allowedRoles: directoryRoles,
  },
  {
    label: "Analytics",
    href: "/superadmin/analytics",
    description: "Not implemented: no platform analytics endpoint is available.",
    icon: ChartNoAxesCombined,
    allowedRoles: [],
  },
  {
    label: "Audit Logs",
    href: "/superadmin/audit-logs",
    description: "Platform audit events.",
    icon: ClipboardList,
    allowedRoles: directoryRoles,
  },
  {
    label: "Security",
    href: "/superadmin/security",
    description: "View your platform MFA and session status.",
    icon: ShieldCheck,
    allowedRoles: securityStatusRoles,
  },
  {
    label: "Platform Settings",
    href: "/superadmin/settings",
    description:
      "Configuration is unavailable; view the supported security status and documented operator boundaries.",
    icon: Settings2,
    allowedRoles: [],
  },
];

export const superadminOverviewNavigationItem = superadminNavigationItems[0];

export function getVisibleSuperadminNavigationItems(role: PlatformRole) {
  return superadminNavigationItems.filter((item) => item.allowedRoles.includes(role));
}
