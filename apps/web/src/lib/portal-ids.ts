/**
 * Elimara Canonical Portal Identifiers
 *
 * Defines the 13 approved portal families with stable IDs and verified route mappings.
 * School Owner and Director are treated as one portal ('school-owner-director').
 *
 * Note: A portal identity does not imply that a dedicated route or shell already exists.
 * School Admin and HR utilize shared modular navigation rather than dedicated routes.
 */

export type PortalId =
  | "superadmin"
  | "school-admin"
  | "school-owner-director"
  | "headteacher"
  | "deputy-headteacher"
  | "finance"
  | "academics"
  | "teacher"
  | "registrar"
  | "library"
  | "hr"
  | "student"
  | "parent";

export const ALL_PORTAL_IDS: readonly PortalId[] = [
  "superadmin",
  "school-admin",
  "school-owner-director",
  "headteacher",
  "deputy-headteacher",
  "finance",
  "academics",
  "teacher",
  "registrar",
  "library",
  "hr",
  "student",
  "parent",
] as const;

/**
 * Verified existing frontend route mappings.
 * Portals without dedicated single destinations map to null (modular navigation).
 */
export const PORTAL_ROUTES: Record<PortalId, string | null> = {
  "superadmin": "/superadmin",
  "school-admin": null, // Modular navigation (/dashboard, /settings, /staff, /admissions)
  "school-owner-director": "/leadership/owner-director",
  "headteacher": "/leadership/principal-headteacher",
  "deputy-headteacher": "/leadership/deputy-headteacher",
  "finance": "/finance",
  "academics": "/academics",
  "teacher": "/teacher",
  "registrar": "/registrar",
  "library": "/library",
  "hr": null, // Modular navigation (/staff)
  "student": "/student",
  "parent": "/parent",
};

export interface PortalMetadata {
  id: PortalId;
  label: string;
  description: string;
  defaultRoute: string | null;
  hasDedicatedRoute: boolean;
}

export const PORTAL_METADATA: Record<PortalId, PortalMetadata> = {
  "superadmin": {
    id: "superadmin",
    label: "Superadmin",
    description: "Platform-wide operations, school management, and platform analytics.",
    defaultRoute: "/superadmin",
    hasDedicatedRoute: true,
  },
  "school-admin": {
    id: "school-admin",
    label: "School Admin",
    description: "School operations, general settings, and administration.",
    defaultRoute: null,
    hasDedicatedRoute: false,
  },
  "school-owner-director": {
    id: "school-owner-director",
    label: "School Owner / Director",
    description: "Executive oversight, financial summaries, and governance.",
    defaultRoute: "/leadership/owner-director",
    hasDedicatedRoute: true,
  },
  "headteacher": {
    id: "headteacher",
    label: "Headteacher",
    description: "School-wide academic oversight, leadership coordination, and operations.",
    defaultRoute: "/leadership/principal-headteacher",
    hasDedicatedRoute: true,
  },
  "deputy-headteacher": {
    id: "deputy-headteacher",
    label: "Deputy Headteacher",
    description: "Curriculum supervision, schedule coordination, and student welfare.",
    defaultRoute: "/leadership/deputy-headteacher",
    hasDedicatedRoute: true,
  },
  "finance": {
    id: "finance",
    label: "Finance",
    description: "Fee structures, invoicing, payments, receipts, and financial reporting.",
    defaultRoute: "/finance",
    hasDedicatedRoute: true,
  },
  "academics": {
    id: "academics",
    label: "Academics",
    description: "Curriculum, academic structure, classes, streams, and subject configurations.",
    defaultRoute: "/academics",
    hasDedicatedRoute: true,
  },
  "teacher": {
    id: "teacher",
    label: "Teacher",
    description: "Classroom instruction, schemes of work, marks entry, and attendance.",
    defaultRoute: "/teacher",
    hasDedicatedRoute: true,
  },
  "registrar": {
    id: "registrar",
    label: "Registrar / Student Records",
    description: "Student enrollment, demographic records, guardians, and transfers.",
    defaultRoute: "/registrar",
    hasDedicatedRoute: true,
  },
  "library": {
    id: "library",
    label: "Library",
    description: "Catalogue management, book loans, circulation, and reservations.",
    defaultRoute: "/library",
    hasDedicatedRoute: true,
  },
  "hr": {
    id: "hr",
    label: "HR / Staff Management",
    description: "Staff profiles, employment contracts, and department assignments.",
    defaultRoute: null,
    hasDedicatedRoute: false,
  },
  "student": {
    id: "student",
    label: "Student",
    description: "Student portal: course schedules, academic records, and attendance.",
    defaultRoute: "/student",
    hasDedicatedRoute: true,
  },
  "parent": {
    id: "parent",
    label: "Parent",
    description: "Parent portal: linked children's records, academic progress, and fee balances.",
    defaultRoute: "/parent",
    hasDedicatedRoute: true,
  },
};

/**
 * Normalizes any role key or legacy portal identifier into a canonical PortalId.
 * Director and School Owner are strictly equivalent and resolve to 'school-owner-director'.
 */
export function normalizePortalId(raw: string | null | undefined): PortalId | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase().replace(/_/g, "-");
  switch (clean) {
    case "superadmin":
    case "platform-superadmin":
    case "platform":
      return "superadmin";

    case "school-admin":
    case "school-administrator":
    case "admin":
      return "school-admin";

    case "school-owner":
    case "director":
    case "school-director":
    case "owner":
    case "owner-director":
    case "school-owner-director":
      return "school-owner-director";

    case "headteacher":
    case "principal":
    case "principal-headteacher":
    case "principal_headteacher":
      return "headteacher";

    case "deputy":
    case "deputy-headteacher":
    case "deputy_headteacher":
    case "deputy-head-teacher":
      return "deputy-headteacher";

    case "finance":
    case "finance-officer":
    case "accountant":
    case "bursar":
      return "finance";

    case "academics":
    case "academic":
    case "academic-dean":
    case "dean":
      return "academics";

    case "teacher":
    case "teaching":
    case "staff-teaching":
      return "teacher";

    case "registrar":
    case "student-records":
    case "admissions-officer":
      return "registrar";

    case "library":
    case "librarian":
      return "library";

    case "hr":
    case "staff-manager":
    case "hr-staff-manager":
    case "staff":
      return "hr";

    case "student":
    case "portal-self":
      return "student";

    case "parent":
    case "portal-children":
    case "guardian":
      return "parent";

    default:
      return null;
  }
}
