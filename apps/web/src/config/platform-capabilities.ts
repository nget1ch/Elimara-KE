import type { PlatformRole } from "@/lib/api/platform-types";

/**
 * What each platform role may see and do in the Superadmin console.
 *
 * This mirrors the server's runtime permission map in
 * `apps/api/src/modules/authorization/platform-permissions.ts` and the audit and directory guards
 * in `auth-middleware.ts`. It only decides what the console shows: the server checks every
 * request and stays the final authority. Never grant a role here that the server does not grant.
 */
export const platformCapabilityRoles = {
  /**
   * Opening the Overview page. Its data is checked separately by the server: the summary needs
   * `platform.overview.read` (Owner, Administrator).
   */
  viewOverview: [
    "PLATFORM_OWNER",
    "PLATFORM_ADMINISTRATOR",
    "PLATFORM_SECURITY_ADMINISTRATOR",
    "PLATFORM_ANALYST",
  ],
  /** `platform.schools.read`. */
  readSchools: ["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"],
  /** `platform.schools.create`, `.update` and `.status.change`. */
  manageSchools: ["PLATFORM_ADMINISTRATOR"],
  /** `platform.plans.read` and `platform.subscriptions.read`. */
  readPlansAndSubscriptions: ["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"],
  /** Plan create, update and deactivate; subscription assign, renew and end; policy changes. */
  managePlansAndSubscriptions: ["PLATFORM_ADMINISTRATOR"],
  /** `platform.payments.read`: recorded payments and revenue. */
  readPayments: ["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"],
  /** `platform.payments.record`: record and void payments. */
  recordPayments: ["PLATFORM_ADMINISTRATOR"],
  /**
   * `platform.audit.read` (Owner) and `platform.audit.read.operations` (Administrator). The
   * Security Administrator's `platform.audit.read.security` is not rolled out, so the server
   * refuses that role.
   */
  readAuditEvents: ["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"],
  /**
   * `platform.admins.read` / `platform.admins.security.read`. No role holds either at runtime,
   * so the server refuses the platform directory to everyone until it is rolled out.
   */
  readPlatformUsers: [],
  /** The Security page: the caller's own MFA and session status. */
  viewSecurityStatus: [
    "PLATFORM_OWNER",
    "PLATFORM_ADMINISTRATOR",
    "PLATFORM_SECURITY_ADMINISTRATOR",
    "PLATFORM_ANALYST",
  ],
  /** `platform.profile.self.*` and `platform.settings.support.read`. */
  useAccountSettings: ["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR", "PLATFORM_ANALYST"],
  /** `platform.settings.support.update`. */
  editSupportContacts: ["PLATFORM_ADMINISTRATOR"],
} as const satisfies Record<string, readonly PlatformRole[]>;

export type PlatformCapability = keyof typeof platformCapabilityRoles;

export function hasPlatformCapability(role: PlatformRole, capability: PlatformCapability) {
  return (platformCapabilityRoles[capability] as readonly PlatformRole[]).includes(role);
}
