export type PlatformRole =
  | "PLATFORM_OWNER"
  | "PLATFORM_ADMINISTRATOR"
  | "PLATFORM_SECURITY_ADMINISTRATOR"
  | "PLATFORM_ANALYST"
  | "PLATFORM_SUPPORT";

export type PlatformPermission =
  | "platform.overview.read"
  | "platform.audit.read"
  | "platform.audit.read.operations"
  | "platform.audit.read.security"
  | "platform.admins.read"
  | "platform.admins.security.read"
  | "platform.schools.read"
  | "platform.schools.create"
  | "platform.schools.update"
  | "platform.schools.status.change"
  | "platform.plans.read"
  | "platform.plans.create"
  | "platform.plans.update"
  | "platform.plans.deactivate"
  | "platform.subscriptions.read"
  | "platform.subscriptions.assign"
  | "platform.subscriptions.end"
  | "platform.mfa.self.read"
  | "platform.mfa.self.enroll"
  | "platform.mfa.self.verify"
  // TD-5 (project-owner delegated, not jointly approved):
  | "platform.profile.self.read"
  | "platform.profile.self.update"
  | "platform.settings.support.read"
  | "platform.settings.support.update"
  | "platform.payments.read"
  | "platform.payments.record";

export const platformRolePermissions = {
  // TD-5: reconciled with the approved Milestone 1 target policy. Owners read Schools, Plans
  // and Subscriptions; they do not create, update, deactivate, assign or end.
  PLATFORM_OWNER: [
    "platform.overview.read",
    "platform.schools.read",
    "platform.plans.read",
    "platform.subscriptions.read",
    "platform.audit.read",
    "platform.mfa.self.read",
    "platform.mfa.self.enroll",
    "platform.mfa.self.verify",
    "platform.profile.self.read",
    "platform.profile.self.update",
    "platform.settings.support.read",
    "platform.payments.read",
  ],
  PLATFORM_ADMINISTRATOR: [
    "platform.overview.read",
    "platform.schools.read",
    "platform.schools.create",
    "platform.schools.update",
    "platform.schools.status.change",
    "platform.plans.read",
    "platform.plans.create",
    "platform.plans.update",
    "platform.plans.deactivate",
    "platform.subscriptions.read",
    "platform.subscriptions.assign",
    "platform.subscriptions.end",
    "platform.audit.read.operations",
    "platform.mfa.self.read",
    "platform.mfa.self.enroll",
    "platform.mfa.self.verify",
    "platform.profile.self.read",
    "platform.profile.self.update",
    "platform.settings.support.read",
    "platform.settings.support.update",
    "platform.payments.read",
    "platform.payments.record",
  ],
  PLATFORM_SECURITY_ADMINISTRATOR: [],
  PLATFORM_ANALYST: [
    "platform.mfa.self.read",
    "platform.mfa.self.enroll",
    "platform.mfa.self.verify",
    "platform.profile.self.read",
    "platform.profile.self.update",
    "platform.settings.support.read",
  ],
  PLATFORM_SUPPORT: [],
} as const satisfies Record<PlatformRole, readonly PlatformPermission[]>;

export function isPlatformRole(role: string): role is PlatformRole {
  return Object.hasOwn(platformRolePermissions, role);
}

export function hasPlatformPermission(role: PlatformRole, permission: PlatformPermission): boolean {
  return (platformRolePermissions[role] as readonly PlatformPermission[]).includes(permission);
}

export const platformAuditEventAllowlist = {
  PLATFORM_OWNER: [
    "PLATFORM_SCHOOL_CREATED",
    "PLATFORM_SCHOOL_UPDATED",
    "PLATFORM_SCHOOL_STATUS_CHANGED",
    "PLATFORM_PLAN_CREATED",
    "PLATFORM_PLAN_UPDATED",
    "PLATFORM_SUBSCRIPTION_ASSIGNED",
    "PLATFORM_SUBSCRIPTION_ENDED",
    "PLATFORM_SUBSCRIPTION_RENEWED",
    "PLATFORM_SUBSCRIPTION_EXPIRED",
    "PLATFORM_SUBSCRIPTION_POLICY_UPDATED",
    "PLATFORM_SUPPORT_CONTACTS_UPDATED",
    "PLATFORM_PAYMENT_RECORDED",
    "PLATFORM_PAYMENT_VOIDED",
    "PLATFORM_MFA_ENROLLMENT_STARTED",
    "PLATFORM_MFA_ENROLLMENT_COMPLETED",
    "PLATFORM_MFA_VERIFIED",
    "PLATFORM_MFA_REJECTED",
    "PLATFORM_ACCOUNT_PROFILE_UPDATED",
  ],
  PLATFORM_ADMINISTRATOR: [
    "PLATFORM_SCHOOL_CREATED",
    "PLATFORM_SCHOOL_UPDATED",
    "PLATFORM_SCHOOL_STATUS_CHANGED",
    "PLATFORM_PLAN_CREATED",
    "PLATFORM_PLAN_UPDATED",
    "PLATFORM_SUBSCRIPTION_ASSIGNED",
    "PLATFORM_SUBSCRIPTION_ENDED",
    "PLATFORM_SUBSCRIPTION_RENEWED",
    "PLATFORM_SUBSCRIPTION_EXPIRED",
    "PLATFORM_SUBSCRIPTION_POLICY_UPDATED",
    "PLATFORM_SUPPORT_CONTACTS_UPDATED",
    "PLATFORM_PAYMENT_RECORDED",
    "PLATFORM_PAYMENT_VOIDED",
  ],
  PLATFORM_SECURITY_ADMINISTRATOR: [
    "PLATFORM_MFA_ENROLLMENT_STARTED",
    "PLATFORM_MFA_ENROLLMENT_COMPLETED",
    "PLATFORM_MFA_VERIFIED",
    "PLATFORM_MFA_REJECTED",
    "PLATFORM_ACCOUNT_PROFILE_UPDATED",
  ],
  PLATFORM_ANALYST: [],
  PLATFORM_SUPPORT: [],
} as const satisfies Record<PlatformRole, readonly string[]>;
