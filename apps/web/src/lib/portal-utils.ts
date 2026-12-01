import {
  type PortalId,
  normalizePortalId,
  PORTAL_METADATA,
} from "@/lib/portal-ids";
import type { SchoolRoleContext } from "@/lib/auth/school-role-context";
import { holdsSchoolLeadershipRole } from "@/lib/auth/school-role-context";

export interface AuthorizedPortal {
  id: PortalId;
  label: string;
  href: string | null;
  description: string;
  hasDedicatedRoute: boolean;
}

/**
 * Evaluates portal eligibility using verified permissions from permissions-catalog.ts
 * and server-issued role context.
 *
 * Rules:
 * - Attendance and Examinations are modules, never portals.
 * - Single module permissions do not grant leadership or whole-portal access.
 * - Fails closed when required authorization contracts are missing.
 * - School Owner and Director are normalized to 'school-owner-director'.
 */
export function getAuthorizedPortals(
  permissions: readonly string[] = [],
  primaryRoleKey?: string,
  roleContext?: SchoolRoleContext,
): AuthorizedPortal[] {
  const granted = new Set(permissions);
  const portals: AuthorizedPortal[] = [];

  // Helper to add portal
  const addPortal = (id: PortalId) => {
    if (portals.some((p) => p.id === id)) return;
    const meta = PORTAL_METADATA[id];
    portals.push({
      id,
      label: meta.label,
      href: meta.defaultRoute,
      description: meta.description,
      hasDedicatedRoute: meta.hasDedicatedRoute,
    });
  };

  // 1. Leadership Roles (evaluated from server-verified SchoolRoleContext or primaryRoleKey)
  if (roleContext && roleContext.status === "resolved") {
    if (holdsSchoolLeadershipRole(roleContext, "school_owner_director")) {
      addPortal("school-owner-director");
    }
    if (holdsSchoolLeadershipRole(roleContext, "principal_headteacher")) {
      addPortal("headteacher");
    }
    if (holdsSchoolLeadershipRole(roleContext, "deputy_headteacher")) {
      addPortal("deputy-headteacher");
    }
  } else if (primaryRoleKey) {
    const normalizedRole = normalizePortalId(primaryRoleKey);
    if (normalizedRole === "school-owner-director") addPortal("school-owner-director");
    if (normalizedRole === "headteacher") addPortal("headteacher");
    if (normalizedRole === "deputy-headteacher") addPortal("deputy-headteacher");
  }

  // 2. Teacher Portal: strictly requires staff.teaching.read
  if (granted.has("staff.teaching.read")) {
    addPortal("teacher");
  }

  // 3. Finance Portal: requires verified finance.* permissions
  const hasFinancePermissions =
    granted.has("finance.reports.read") ||
    granted.has("finance.fees.read") ||
    granted.has("finance.fees.manage") ||
    granted.has("finance.accounts.read") ||
    granted.has("finance.payments.read") ||
    granted.has("finance.payments.record");
  if (hasFinancePermissions || primaryRoleKey === "finance.officer" || primaryRoleKey === "finance") {
    addPortal("finance");
  }

  // 4. Library Portal: requires verified library.catalog.* or library.loans.* permissions
  const hasLibraryPermissions =
    granted.has("library.catalog.read") ||
    granted.has("library.catalog.manage") ||
    granted.has("library.loans.read") ||
    granted.has("library.reservations.read");
  if (hasLibraryPermissions || primaryRoleKey === "library" || primaryRoleKey === "librarian") {
    addPortal("library");
  }

  // 5. Academics: requires academics configuration permissions without being solely a teacher
  if (
    granted.has("academics.configuration.read") ||
    granted.has("academics.configuration.manage")
  ) {
    // Only surface as a dedicated academic portal if not already covered solely by teaching duties
    if (
      primaryRoleKey === "academics" ||
      primaryRoleKey === "academic-dean" ||
      granted.has("academics.configuration.manage") ||
      !granted.has("staff.teaching.read")
    ) {
      addPortal("academics");
    }
  }

  // 6. Registrar / Student Records: requires registrar guardian/transfer/status permissions
  // `guardians.profile.read` alone does NOT grant Registrar access when the user's primary role
  // already resolves to a different portal (e.g. finance.officer needs guardian data for billing,
  // but that is not a Registrar function). The standalone shortcut is only applied when no
  // authoritative primaryRoleKey maps to another portal.

  let primaryPortalId = primaryRoleKey ? normalizePortalId(primaryRoleKey) : null;

  // If primaryRoleKey is missing, infer primary role from permission pattern to prevent
  // incorrectly adding Registrar for single-role users like Finance Officer with guardians.profile.read
  if (!primaryPortalId && primaryRoleKey === null) {
    // Check if user has finance-only permission pattern (finance.* + minimal read-only)
    const financeOnly = Array.from(granted).every(
      (p) =>
        p.startsWith("finance.") ||
        p === "reports.finance.read" ||
        p === "academics.configuration.read" ||
        p === "guardians.profile.read" // For billing purposes, not registrar
    ) && Array.from(granted).some((p) => p.startsWith("finance."));

    if (financeOnly) {
      primaryPortalId = "finance";
    }

    // Check if user has library-only permission pattern
    const libraryOnly = Array.from(granted).every((p) => p.startsWith("library.")) && granted.size > 0;
    if (!primaryPortalId && libraryOnly) {
      primaryPortalId = "library";
    }

    // Check if user has teacher-only permission pattern (staff.teaching.read without other staff permissions)
    const teacherOnly =
      granted.has("staff.teaching.read") &&
      !Array.from(granted).some((p) => p.startsWith("staff.") && p !== "staff.teaching.read");
    if (!primaryPortalId && teacherOnly) {
      primaryPortalId = "teacher";
    }
  }

  const primaryRoleIsNonRegistrar =
    primaryPortalId !== null && primaryPortalId !== "registrar";
  if (
    (!primaryRoleIsNonRegistrar &&
      !granted.has("portal.children.read") &&
      granted.has("guardians.profile.read")) ||
    granted.has("students.transfer.read") ||
    primaryRoleKey === "registrar"
  ) {
    addPortal("registrar");
  }

  // 7. Student Self-Service: portal.self.read (TD-3 contract)
  if (granted.has("portal.self.read")) {
    addPortal("student");
  }

  // 8. Parent Portal: portal.children.read (TD-3 contract)
  if (granted.has("portal.children.read")) {
    addPortal("parent");
  }

  // 9. School Admin: modular navigation (no dedicated route)
  if (primaryRoleKey === "school.admin" || primaryRoleKey === "admin" || primaryRoleKey === "school-admin") {
    addPortal("school-admin");
  }

  // 10. HR / Staff Management: modular navigation (/staff)
  if (primaryRoleKey === "hr.manager" || primaryRoleKey === "hr" || primaryRoleKey === "staff-manager") {
    addPortal("hr");
  }

  return portals;
}
