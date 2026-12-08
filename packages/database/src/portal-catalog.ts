/**
 * School Portal Catalogue (Phase 1)
 * Fixed TypeScript catalogue of 11 school-facing portal identities.
 * Portal entitlements are configured per school via SchoolPortalEntitlementOverride.
 * Shared modules (Attendance, Assessments, Reports, Timetable, Calendar) are accessed
 * via permission checks only; never gated by portal entitlement.
 *
 * Provisioning:
 * - Standard portals are enabled unless the school's plan or an override disables them.
 * - Optional portals (OPTIONAL_PORTAL_KEYS) are disabled unless the school's plan lists them
 *   as true or a Superadmin GRANT override enables them. An optional portal is never implied
 *   by another portal's entitlement (e.g. FINANCE never grants REGISTRAR).
 */

export const SCHOOL_PORTAL_CATALOGUE = {
  // Leadership portals (non-portal-specific roles; can access all shared modules)
  SCHOOL_ADMIN: {
    key: "SCHOOL_ADMIN",
    displayName: "School Admin",
    productStatus: "current" as const,
    implementationStatus: "exists" as const,
    roleKey: "school_admin",
    description: "Administrative operations and configuration",
  },
  DIRECTOR: {
    key: "DIRECTOR",
    displayName: "Director Portal",
    productStatus: "current" as const,
    implementationStatus: "exists" as const,
    roleKey: "school_owner_director",
    description: "Strategic oversight and approvals",
  },
  HEADTEACHER: {
    key: "HEADTEACHER",
    displayName: "Headteacher Portal",
    productStatus: "current" as const,
    implementationStatus: "exists" as const,
    roleKey: "principal_headteacher",
    description: "Academic leadership and operational oversight",
  },
  DEPUTY_HEADTEACHER: {
    key: "DEPUTY_HEADTEACHER",
    displayName: "Deputy Headteacher Portal",
    productStatus: "current" as const,
    implementationStatus: "exists" as const,
    roleKey: "deputy_headteacher",
    description: "Academic coordination and reporting",
  },

  // Functional portals (portal-specific roles)
  FINANCE: {
    key: "FINANCE",
    displayName: "Finance Portal",
    productStatus: "current" as const,
    implementationStatus: "exists" as const,
    roleKey: "finance_officer",
    description: "Fee structures, payments, reconciliation, reports",
  },
  TEACHER: {
    key: "TEACHER",
    displayName: "Teacher Portal",
    productStatus: "current" as const,
    implementationStatus: "exists" as const,
    roleKey: "teacher",
    description: "Class management, attendance, marks entry",
  },

  // Planned portals (role keys TBD)
  ACADEMICS: {
    key: "ACADEMICS",
    displayName: "Academics Portal",
    productStatus: "current" as const,
    implementationStatus: "planned" as const,
    roleKey: undefined,
    description: "Academic configuration and coordination",
  },
  REGISTRAR: {
    key: "REGISTRAR",
    displayName: "Registrar Portal",
    productStatus: "current" as const,
    implementationStatus: "planned" as const,
    roleKey: undefined,
    description: "Admissions, student profiles, placements",
  },
  LIBRARIAN: {
    key: "LIBRARIAN",
    displayName: "Librarian Portal",
    productStatus: "current" as const,
    implementationStatus: "planned" as const,
    roleKey: undefined,
    description: "Library catalog, loans, reservations",
  },
  PARENT: {
    key: "PARENT",
    displayName: "Parent Portal",
    productStatus: "current" as const,
    implementationStatus: "planned" as const,
    roleKey: undefined,
    description: "Student results, attendance, fees, messages",
  },

  // HR: Planned dedicated portal (not in current scope but will exist)
  HR: {
    key: "HR",
    displayName: "HR / Staff Management Portal",
    productStatus: "planned" as const,
    implementationStatus: "not-started" as const,
    roleKey: undefined,
    description: "Staff profiles, employment, assignments",
  },
} as const;

export type PortalKey = keyof typeof SCHOOL_PORTAL_CATALOGUE;

/**
 * All portal keys in this catalogue
 */
export const PORTAL_KEYS: readonly PortalKey[] = Object.keys(SCHOOL_PORTAL_CATALOGUE) as readonly PortalKey[];

/**
 * School-facing portals only (all current scope portals).
 * Note: Student Portal and Superadmin are out-of-scope and not included.
 */
export const SCHOOL_PORTALS = PORTAL_KEYS.filter(
  (key) => SCHOOL_PORTAL_CATALOGUE[key].productStatus === "current" ||
          SCHOOL_PORTAL_CATALOGUE[key].productStatus === "planned"
);

/**
 * Product-status type definitions
 */
export type ProductStatus = "current" | "planned" | "excluded";
export type ImplementationStatus = "exists" | "planned" | "not-started";

/**
 * Portals a Superadmin provisions per school. They stay disabled unless explicitly enabled.
 */
export const OPTIONAL_PORTAL_KEYS: readonly PortalKey[] = ["REGISTRAR"];

/**
 * True when the portal must be explicitly provisioned for a school (fails closed by default).
 */
export function isOptionalPortalKey(value: unknown): value is PortalKey {
  return isValidPortalKey(value) && OPTIONAL_PORTAL_KEYS.includes(value);
}

/**
 * Validate a portal key
 */
export function isValidPortalKey(value: unknown): value is PortalKey {
  return typeof value === "string" && value in SCHOOL_PORTAL_CATALOGUE;
}
