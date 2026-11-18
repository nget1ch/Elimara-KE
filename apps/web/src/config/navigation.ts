import {
  ArrowLeftRight,
  BookOpen,
  CalendarDays,
  ClipboardList,
  ClipboardCheck,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  type LucideIcon,
  Settings2,
  UserRound,
  Users,
  UsersRound,
  WalletCards,
  Waypoints,
} from "lucide-react";
import { reportViewPermissions } from "@/config/report-permissions";

export type NavigationItem = {
  label: string;
  href: string;
  description: string;
  icon: LucideIcon;
  requiredPermissions?: readonly string[];
  requiredPermissionSets?: readonly (readonly string[])[];
  requiredBranchPermissions?: readonly string[];
  /** Presentation only: label and description for viewers holding none of `writePermissions`. */
  readOnly?: { label: string; description: string; writePermissions: readonly string[] };
};

export const navigationItems: NavigationItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    description: "A starting point for your school workspace.",
    icon: LayoutDashboard,
  },
  {
    label: "My Student Portal",
    href: "/student",
    description: "Your own student record and attendance.",
    icon: UserRound,
    requiredPermissions: ["portal.self.read"],
  },
  {
    label: "My Children",
    href: "/parent",
    description: "Your linked children's records, attendance and fee balance.",
    icon: Users,
    requiredPermissions: ["portal.children.read"],
  },
  {
    label: "Student Records Dashboard",
    href: "/registrar",
    description:
      "A permission-scoped overview of student, guardian, placement, and transfer records.",
    icon: ClipboardList,
    // The registrar workspace needs registrar record access (guardians or transfers), not just
    // student profile reads. `students.profile.read` alone, for example a Headteacher's oversight
    // permissions, opens the Students list below, not this dashboard. Presentation only: the
    // route and every request remain server-authorized.
    requiredPermissionSets: [["guardians.profile.read"], ["students.transfer.read"]],
    requiredBranchPermissions: ["students.transfer.read"],
  },
  {
    label: "Registrar / Student Records",
    href: "/students",
    description: "Manage enrolled student profiles and linked guardian records.",
    icon: GraduationCap,
    requiredPermissions: ["students.profile.read"],
    readOnly: {
      label: "Students",
      description: "View enrolled student records and academic placements.",
      writePermissions: [
        "students.profile.update",
        "students.profile.status",
        "students.guardian.manage",
        "guardians.profile.manage",
        "admissions.application.admit",
      ],
    },
  },
  {
    label: "Student Transfers",
    href: "/student-transfers",
    description: "Review and manage authorized internal and inter-school student transfers.",
    icon: ArrowLeftRight,
    requiredPermissions: ["students.transfer.read"],
    requiredBranchPermissions: ["students.transfer.read"],
  },
  {
    label: "Academics",
    href: "/academics",
    description: "Manage academic years, terms, classes, streams, and subjects.",
    icon: BookOpen,
    requiredPermissions: ["academics.configuration.read"],
  },
  {
    label: "Attendance",
    href: "/attendance",
    description: "Manage school attendance registers and records.",
    icon: ClipboardCheck,
    requiredPermissions: ["attendance.register.read"],
  },
  {
    label: "Examinations",
    href: "/examinations",
    description: "Manage assessments and review student results.",
    icon: FileBarChart,
    requiredPermissions: ["assessments.read"],
  },
  {
    label: "Finance",
    href: "/finance",
    description: "Manage fee structures, accounts, and payment workflows.",
    icon: WalletCards,
    requiredPermissions: [
      "finance.accounts.read",
      "finance.fees.read",
      "finance.fees.manage",
      "finance.reports.read",
      "finance.payments.read",
      "finance.payments.record",
      "finance.adjustments.manage",
      "finance.refunds.manage",
      "finance.payments.reconcile",
    ],
  },
  {
    label: "Library",
    href: "/library",
    description: "Library catalog, circulation, and reservations.",
    icon: BookOpen,
    requiredPermissions: [
      "library.catalog.read",
      "library.catalog.manage",
      "library.loans.read",
      "library.loans.manage",
      "library.reservations.read",
      "library.reservations.manage",
      "library.policy.manage",
      "library.reports.read",
    ],
  },
  {
    label: "Staff",
    href: "/staff",
    description: "Manage staff profiles, departments, employment, and assignments.",
    icon: UsersRound,
    requiredPermissions: ["staff.profile.read"],
  },
  {
    label: "Timetable",
    href: "/timetable",
    description: "View and manage the school's timetable.",
    icon: CalendarDays,
    requiredPermissions: ["timetable.read"],
  },
  {
    label: "Reports",
    href: "/reports",
    description: "Review school reports available to your permissions.",
    icon: Waypoints,
    // Any complete on-screen report permission set; CSV export is gated separately on the page.
    requiredPermissionSets: Object.values(reportViewPermissions),
  },
  {
    label: "Settings",
    href: "/settings",
    description: "View or update the school profile and contact details.",
    icon: Settings2,
    requiredPermissions: ["school.profile.read"],
  },
];

export type SchoolNavigationAccess =
  | {
      permissions: readonly string[];
    }
  | null
  | undefined;

export function getVisibleSchoolNavigationItems(
  access: SchoolNavigationAccess,
  branchPermissions: readonly string[] = [],
) {
  const granted = new Set(access?.permissions ?? []);
  const branchGranted = new Set(branchPermissions);
  const visible = navigationItems.filter(
    (item) =>
      item.href === "/dashboard" ||
      (!item.requiredPermissions && !item.requiredPermissionSets) ||
      Boolean(item.requiredPermissions?.some((permission) => granted.has(permission))) ||
      Boolean(
        item.requiredBranchPermissions?.some((permission) => branchGranted.has(permission)),
      ) ||
      Boolean(
        item.requiredPermissionSets?.some((permissions) =>
          permissions.every((permission) => granted.has(permission)),
        ),
      ),
  );
  // Presentation only: visibility is decided above and is unchanged by the read-only wording.
  return visible.map(({ readOnly, ...item }) =>
    readOnly && !readOnly.writePermissions.some((permission) => granted.has(permission))
      ? { ...item, label: readOnly.label, description: readOnly.description }
      : item,
  );
}
