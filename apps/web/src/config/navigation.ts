import {
  ArrowLeftRight,
  BarChart3,
  BookMarked,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CheckSquare,
  Clock,
  ClipboardList,
  ClipboardCheck,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  type LucideIcon,
  MessagesSquare,
  Settings2,
  User,
  UserRound,
  Users,
  UsersRound,
  WalletCards,
  Waypoints,
} from "lucide-react";
import { reportViewPermissions } from "@/config/report-permissions";

export type NavigationItem = {
  label: string;
  href?: string;
  description: string;
  icon: LucideIcon;
  requiredPermissions?: readonly string[];
  requiredPermissionSets?: readonly (readonly string[])[];
  requiredBranchPermissions?: readonly string[];
  /** Presentation only: label and description for viewers holding none of `writePermissions`. */
  readOnly?: { label: string; description: string; writePermissions: readonly string[] };
  /** Sub-items for grouped navigation (like Finance portal) */
  children?: readonly NavigationItem[];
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
    label: "Academic Portal",
    href: "/academic-portal",
    description: "Executive academic dashboard, assessment pipeline, and performance overview.",
    icon: GraduationCap,
    requiredPermissions: ["academics.configuration.read"],
  },
  {
    label: "Library",
    icon: BookOpen,
    requiredPermissions: ["library.dashboard.read"],
    children: [
      {
        label: "Dashboard",
        href: "/library/dashboard",
        description: "Overview of library activity and key metrics.",
        icon: LayoutDashboard,
        requiredPermissions: ["library.dashboard.read"],
      },
      {
        label: "Catalogue & Inventory",
        href: "/library/catalogue",
        description: "Manage books, copies, categories and locations.",
        icon: BookOpen,
        requiredPermissions: ["library.catalogue.read"],
      },
      {
        label: "Circulation",
        href: "/library/circulation",
        description: "Issue, renew and view active loans.",
        icon: Clock,
        requiredPermissions: ["library.circulation.read"],
      },
      {
        label: "Returns",
        href: "/library/returns",
        description: "Process returned books and update status.",
        icon: ArrowLeftRight,
        requiredPermissions: ["library.returns.read"],
      },
      {
        label: "Reservations",
        href: "/library/reservations",
        description: "Manage reservation queue and approvals.",
        icon: Users,
        requiredPermissions: ["library.reservations.read"],
      },
      {
        label: "Borrowers",
        href: "/library/borrowers",
        description: "View borrower details and borrowing history.",
        icon: User,
        requiredPermissions: ["library.borrowers.read"],
      },
      {
        label: "Overdue",
        href: "/library/overdue",
        description: "Identify and act on overdue items.",
        icon: CalendarClock,
        requiredPermissions: ["library.overdue.read"],
      },
      {
        label: "Policies",
        href: "/library/policies",
        description: "Configure borrowing limits, loan periods and more.",
        icon: Settings2,
        requiredPermissions: ["library.policies.read"],
      },
      {
        label: "Reports",
        href: "/library/reports",
        description: "Analytics, usage statistics and custom reports.",
        icon: FileBarChart,
        requiredPermissions: ["library.reports.read"],
      },
      {
        label: "Audit Trail",
        href: "/library/audit",
        description: "History of key library actions.",
        icon: Waypoints,
        requiredPermissions: ["library.audit.read"],
      },
      {
        label: "Settings",
        href: "/library/settings",
        description: "General library configuration.",
        icon: Settings2,
        requiredPermissions: ["library.settings.read"],
      },
    ],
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
    label: "Teacher Portal",
    description: "Complete teaching and classroom management workspace for teachers.",
    icon: BookOpen,
    requiredPermissions: ["staff.teaching.read"],
    children: [
      {
        label: "Dashboard",
        href: "/teacher?section=dashboard",
        description: "Daily overview, pending tasks, upcoming lessons.",
        icon: LayoutDashboard,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "My Timetable",
        href: "/teacher?section=timetable",
        description: "Weekly and daily lesson schedules.",
        icon: CalendarDays,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "My Tasks & Reminders",
        href: "/teacher?section=tasks",
        description: "Action items and deadlines.",
        icon: CheckSquare,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "School Notices",
        href: "/teacher?section=notices",
        description: "Important announcements and updates.",
        icon: MessagesSquare,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "My Classes",
        href: "/teacher?section=classes",
        description: "Assigned classes and student lists.",
        icon: Users,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "My Subjects",
        href: "/teacher?section=subjects",
        description: "Teaching subjects and responsibilities.",
        icon: BookOpen,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Lesson Planning",
        href: "/teacher?section=lessons",
        description: "Create and manage lesson plans.",
        icon: BookMarked,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "My Students",
        href: "/teacher?section=students",
        description: "Student lists and information.",
        icon: Users,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Student Attendance",
        href: "/teacher?section=attendance",
        description: "Mark and track student attendance.",
        icon: ClipboardCheck,
        requiredPermissions: ["attendance.register.read"],
      },
      {
        label: "Marks Entry",
        href: "/teacher?section=marks",
        description: "Enter and submit student marks.",
        icon: FileBarChart,
        requiredPermissions: ["assessments.read"],
      },
      {
        label: "Assessments",
        href: "/teacher?section=assessments",
        description: "Create and manage assessments.",
        icon: FileBarChart,
        requiredPermissions: ["assessments.read"],
      },
      {
        label: "Schemes of Work",
        href: "/teacher?section=schemes",
        description: "Long-term teaching plans and curriculum mapping.",
        icon: BookOpen,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Curriculum Coverage",
        href: "/teacher?section=curriculum",
        description: "Track curriculum completion and coverage.",
        icon: FileBarChart,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Teaching Resources",
        href: "/teacher?section=resources",
        description: "Library of teaching materials and resources.",
        icon: BookOpen,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Assignments & Homework",
        href: "/teacher?section=assignments",
        description: "Create and manage student assignments.",
        icon: CheckSquare,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Student Performance",
        href: "/teacher?section=performance",
        description: "Analyze and track student academic performance.",
        icon: BarChart3,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Behavior & Conduct",
        href: "/teacher?section=behavior",
        description: "Track student behavior, discipline, and conduct records.",
        icon: CheckSquare,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Parent Communication",
        href: "/teacher?section=parent-comm",
        description: "Messages and notifications to parents and guardians.",
        icon: MessagesSquare,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Intervention Planning",
        href: "/teacher?section=interventions",
        description: "Create and track student support interventions.",
        icon: User,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Student Withdrawal",
        href: "/teacher?section=withdrawal",
        description: "Manage student transfers and withdrawals.",
        icon: ArrowLeftRight,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Create Assessments",
        href: "/teacher?section=create-assessments",
        description: "Create and configure new assessments and exams.",
        icon: FileBarChart,
        requiredPermissions: ["assessments.read"],
      },
      {
        label: "Grade Book",
        href: "/teacher?section=gradebook",
        description: "View, enter, and manage student grades.",
        icon: BarChart3,
        requiredPermissions: ["assessments.read"],
      },
      {
        label: "Results Publication",
        href: "/teacher?section=results-publication",
        description: "Publish and release assessment results.",
        icon: FileBarChart,
        requiredPermissions: ["assessments.read"],
      },
      {
        label: "Grade Analytics",
        href: "/teacher?section=grade-analytics",
        description: "Analyze grade distributions and trends.",
        icon: BarChart3,
        requiredPermissions: ["assessments.read"],
      },
      {
        label: "Class Announcements",
        href: "/teacher?section=announcements",
        description: "Post and manage class-wide announcements.",
        icon: MessagesSquare,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "File Sharing & Resources",
        href: "/teacher?section=file-sharing",
        description: "Share files, documents, and learning materials.",
        icon: BookOpen,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Discussion Forums",
        href: "/teacher?section=forums",
        description: "Facilitate class discussions and Q&A forums.",
        icon: MessagesSquare,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Collaborative Projects",
        href: "/teacher?section=projects",
        description: "Create and manage group projects.",
        icon: Users,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Teacher Collaboration",
        href: "/teacher?section=collaboration",
        description: "Collaborate with other teachers and staff.",
        icon: Users,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Class Form Management",
        href: "/teacher?section=form-management",
        description: "Manage your class form and pastoral duties.",
        icon: Users,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Form Period Activities",
        href: "/teacher?section=form-activities",
        description: "Plan and track form period activities.",
        icon: CalendarDays,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Student Welfare",
        href: "/teacher?section=welfare",
        description: "Monitor student wellbeing and pastoral care.",
        icon: User,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Form Teacher Reports",
        href: "/teacher?section=form-reports",
        description: "Create and manage form teacher reports.",
        icon: FileBarChart,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "Class Meetings & Minutes",
        href: "/teacher?section=meetings",
        description: "Schedule and document class meetings.",
        icon: MessagesSquare,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "End-of-Term Processing",
        href: "/teacher?section=eot-processing",
        description: "Complete term-end procedures and reports.",
        icon: CheckSquare,
        requiredPermissions: ["staff.teaching.read"],
      },
      {
        label: "My Profile",
        href: "/teacher?section=profile",
        description: "Personal details and account settings.",
        icon: User,
        requiredPermissions: ["staff.teaching.read"],
      },
    ],
  },
  {
    label: "Finance Portal",
    description: "Complete finance management and reporting for your school.",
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
    children: [
      {
        label: "Finance Dashboard",
        href: "/finance?section=dashboard",
        description: "KPIs, collection trends, and finance overview.",
        icon: FileBarChart,
        requiredPermissions: ["finance.reports.read"],
      },
      {
        label: "Fee Structures",
        href: "/finance?section=structures",
        description: "Create and manage school fee structures.",
        icon: WalletCards,
        requiredPermissions: ["finance.fees.manage"],
      },
      {
        label: "Student Accounts",
        href: "/finance?section=accounts",
        description: "View and manage individual student accounts.",
        icon: Users,
        requiredPermissions: ["finance.accounts.read"],
      },
      {
        label: "Payments & Receipts",
        href: "/finance?section=payments",
        description: "Record payments and manage payment receipts.",
        icon: WalletCards,
        requiredPermissions: ["finance.payments.read"],
      },
      {
        label: "Bulk Posting",
        href: "/finance?section=bulk-charges",
        description: "Post charges to multiple students at once.",
        icon: ClipboardList,
        requiredPermissions: ["finance.charges.post"],
      },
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
    label: "Leadership coordination",
    href: "/leadership-coordination",
    description: "Reports to the Headteacher, delegated tasks and matters between school leaders.",
    icon: MessagesSquare,
    requiredPermissions: [
      "leadership.reports.submit",
      "leadership.reports.review",
      "leadership.tasks.assign",
      "leadership.tasks.work",
      "leadership.matters.raise",
      "leadership.matters.respond",
    ],
  },
  {
    label: "Calendar",
    href: "/calendar",
    description: "School events and their preparation checklists, within your calendar scope.",
    icon: CalendarClock,
    // School-wide calendar.read only. Branch-only calendar access is discovered on the page itself
    // (GET /calendar/branches); the shell does not request it for every user.
    requiredPermissions: ["calendar.read"],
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

function isItemVisible(
  item: NavigationItem,
  granted: Set<string>,
  branchGranted: Set<string>,
): boolean {
  return (
    item.href === "/dashboard" ||
    (!item.requiredPermissions && !item.requiredPermissionSets) ||
    Boolean(item.requiredPermissions?.some((permission) => granted.has(permission))) ||
    Boolean(item.requiredBranchPermissions?.some((permission) => branchGranted.has(permission))) ||
    Boolean(
      item.requiredPermissionSets?.some((permissions) =>
        permissions.every((permission) => granted.has(permission)),
      ),
    )
  );
}

export function getVisibleSchoolNavigationItems(
  access: SchoolNavigationAccess,
  branchPermissions: readonly string[] = [],
) {
  const granted = new Set(access?.permissions ?? []);
  const branchGranted = new Set(branchPermissions);

  const processItem = (item: NavigationItem): NavigationItem | null => {
    if (!isItemVisible(item, granted, branchGranted)) {
      return null;
    }

    if (item.children) {
      const visibleChildren = item.children
        .map((child) => processItem(child))
        .filter((child): child is NavigationItem => child !== null);

      if (visibleChildren.length === 0) {
        return null;
      }

      const { readOnly, ...itemWithoutReadOnly } = item;
      const baseItem = {
        ...itemWithoutReadOnly,
        children: visibleChildren,
      } as NavigationItem;

      return readOnly && !readOnly.writePermissions.some((permission) => granted.has(permission))
        ? { ...baseItem, label: readOnly.label, description: readOnly.description }
        : baseItem;
    }

    const { readOnly, ...itemWithoutReadOnly } = item;
    return readOnly && !readOnly.writePermissions.some((permission) => granted.has(permission))
      ? { ...itemWithoutReadOnly, label: readOnly.label, description: readOnly.description }
      : itemWithoutReadOnly;
  };

  return navigationItems
    .map((item) => processItem(item))
    .filter((item): item is NavigationItem => item !== null);
}
