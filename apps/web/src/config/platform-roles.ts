import type { PlatformAssignmentStatus, PlatformRole } from "@/lib/api/platform-types";

/** Display names for the fixed platform roles (Superadmin Milestone 1 contract, section 2). */
export const platformRoleLabels: Record<PlatformRole, string> = {
  PLATFORM_OWNER: "Platform Owner",
  PLATFORM_ADMINISTRATOR: "Platform Administrator",
  PLATFORM_SECURITY_ADMINISTRATOR: "Platform Security Administrator",
  PLATFORM_ANALYST: "Platform Analyst",
  PLATFORM_SUPPORT: "Platform Support",
};

/** A missing or unrecognized stored role is shown as unmapped and never as a valid role. */
export function formatPlatformRole(role: PlatformRole | null): string {
  return role ? platformRoleLabels[role] : "Unmapped role";
}

/** Assignment-status meanings, in the contract's precedence order (section 5.1). */
export const platformAssignmentStatuses: ReadonlyArray<{
  status: PlatformAssignmentStatus;
  label: string;
  description: string;
}> = [
  {
    status: "REVOKED",
    label: "Revoked",
    description: "The assignment was revoked. It is kept as history and grants no access.",
  },
  {
    status: "INACTIVE",
    label: "Inactive",
    description: "The assignment is not active and grants no access.",
  },
  {
    status: "UNMAPPED",
    label: "Unmapped",
    description:
      "The assignment is active but has no recognized fixed role, so it grants no permissions.",
  },
  {
    status: "ACTIVE",
    label: "Active",
    description:
      "The assignment is active with a recognized fixed role. Access still requires an active account.",
  },
];

export function formatAssignmentStatus(status: PlatformAssignmentStatus): string {
  return platformAssignmentStatuses.find((entry) => entry.status === status)?.label ?? status;
}

/** Global account status is reported separately and never merged into assignment status. */
export function formatAccountStatus(status: string): string {
  if (!/^[A-Z][A-Z_]*$/.test(status)) return status;
  const words = status.toLowerCase().split("_");
  return words.map((word, index) => (index === 0 ? capitalize(word) : word)).join(" ");
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Audit categories each role is scoped to (contract section 6.2). Descriptive only: the
 * server applies the category allowlist before pagination and counting.
 */
export const platformAuditScopes: Record<PlatformRole, string | null> = {
  PLATFORM_OWNER:
    "all platform-only events: school, plan, and subscription changes, plus MFA enrollment and verification events",
  PLATFORM_ADMINISTRATOR:
    "operational events only: school, plan, and subscription changes. MFA and security events are not included",
  PLATFORM_SECURITY_ADMINISTRATOR:
    "security events only: MFA enrollment, verification, and rejected attempts. School, plan, and subscription changes are not included",
  PLATFORM_ANALYST: null,
  PLATFORM_SUPPORT: null,
};

/**
 * Directory rows and fields each role receives (contract section 4.2). Descriptive only:
 * the server filters rows and fields before pagination and counting.
 */
export const platformDirectoryScopes: Record<PlatformRole, string | null> = {
  PLATFORM_OWNER:
    "All assigned platform accounts are returned, including email and MFA enrollment.",
  PLATFORM_ADMINISTRATOR:
    "Only Analyst assignments are returned for Platform Administrators. Email and MFA enrollment are not included.",
  PLATFORM_SECURITY_ADMINISTRATOR:
    "All assigned platform accounts are returned with minimized fields: MFA enrollment is included and email is not.",
  PLATFORM_ANALYST: null,
  PLATFORM_SUPPORT: null,
};
