# Superadmin Milestone 1 Authorization and API Contract

> **TARGET ROLE POLICY APPROVED 2026-11-05 — RUNTIME ROLLOUT NOT APPROVED, except for the Analyst self-MFA amendment below**
>
> The role-level capability policy in section 3 is approved as the target
> policy as of 2026-11-05. This policy approval does not authorize changes to
> runtime permission mappings, middleware, routes, services, database code,
> frontend access gates, or tests that alter runtime behavior. The only
> runtime permission amendment approved to date is the narrow
> `PLATFORM_ANALYST` self-MFA amendment recorded below, effective 2026-11-03.
> All other runtime permission mappings remain unapproved for rollout. The
> Platform Users field-level projection was separately approved 2026-11-05 as
> recorded below. Any shared API or implementation changes remain subject to
> the applicable owner approvals.
>
> **Platform Users directory scope approved 2026-11-05 (Option B):** include
> accounts only when they have a platform-role assignment; exclude global
> accounts without a platform assignment. This scope decision does not approve
> runtime permission rollout. Role-specific field visibility is separately
> approved as recorded in section 4.2.
>
> **Runtime reconciliation under TD-5 (2026-11-13, project-owner delegation,
> not jointly approved):** the runtime Plans and Subscriptions mappings now
> match the target policy above. `PLATFORM_OWNER` holds only
> `platform.plans.read` and `platform.subscriptions.read`; `PLATFORM_ADMINISTRATOR`
> also holds `platform.plans.deactivate`. TD-5 also adds new permissions, not
> part of the original target policy: `platform.payments.read` (Owner,
> Administrator), `platform.payments.record` and
> `platform.settings.support.update` (Administrator),
> `platform.settings.support.read`, `platform.profile.self.read` and
> `platform.profile.self.update` (Owner, Administrator, Analyst). See
> `docs/api/platform-admin.md`. No other mapping changed.
>
> **Limited subsequent runtime authorization under TD-4 (2026-11-12):** the
> active temporary delegation in `docs/workflows/collaboration.md` authorizes
> only the existing School permission mapping to match the approved target
> policy: `PLATFORM_OWNER` may read School metadata, and
> `PLATFORM_ADMINISTRATOR` may perform the existing supported School management
> operations. This is not joint approval and does not authorize rollout of any
> other mapping.

## 1. Purpose and authority boundary

Milestone 1 defines a fixed platform authorization plane and a read-only
Platform Users directory. Platform authority is distinct from school
membership and school-role authorization. A platform assignment must never
create or imply a `SchoolMembership`, school role, branch grant, or ability to
read or modify tenant operational records.

All decisions are deny-by-default. The server resolves the authenticated
identity, current platform assignment, fixed role, global account status,
permission mapping, and MFA state on every protected request. Client-supplied
role names, permission arrays, school IDs, branch IDs, and UI visibility are
never authorization evidence. The browser may hide unavailable actions for
clarity, but direct API requests receive the same server-side authorization
checks.

The approved platform target policy does not grant any school-plane
permissions. Existing legacy assignments remain unmapped until individually
reviewed and explicitly mapped under a separately approved process.

## 2. Fixed platform roles

| Fixed role identifier | Display name | Boundary |
|---|---|---|
| `PLATFORM_OWNER` | Platform Owner | Target policy: full Overview, all platform audit events, all assigned platform accounts in Platform Users, read-only Schools/Plans/Subscriptions, and own-account self-MFA. No school or subscription mutations. Runtime mapping remains unapproved for rollout. |
| `PLATFORM_ADMINISTRATOR` | Platform Administrator | Target policy: full Overview, operational audit events, assigned Analyst-account directory rows, managed Schools/Plans/Subscriptions, and own-account self-MFA. No platform assignment or permission management. Runtime mapping remains unapproved for rollout. |
| `PLATFORM_SECURITY_ADMINISTRATOR` | Platform Security Administrator | Target policy: aggregate Overview, security audit events, all assigned platform accounts in Platform Users with minimized fields, no Schools/Plans/Subscriptions access, and own-account self-MFA. Runtime mapping remains unapproved for rollout. |
| `PLATFORM_SUPPORT` | Platform Support | Target policy: own-account self-MFA only; no Overview, audit, directory, school, plan, subscription, support-case, or tenant-data access. Support assignment remains excluded from Milestone 1; runtime mapping remains unapproved for rollout. |
| `PLATFORM_ANALYST` | Platform Analyst | Target policy: aggregate Overview and own-account self-MFA only; no audit, directory, school, plan, subscription, operational, or export access. Only the three self-MFA runtime permissions are currently approved for rollout. |

These are fixed server-defined identifiers, not custom roles. There is no
wildcard permission, client-editable permission grant, or role editor.
`PLATFORM_SUPPORT` cannot be assigned in Milestone 1. Its approved target
policy includes only self-MFA for its own account if an eligible assignment
exists; this does not authorize Support assignment or establish runtime
permission rollout. An existing, legacy, or out-of-band Support assignment
does not acquire runtime permissions merely from target-policy approval.

## 3. Approved target role-permission policy

The following capability mapping was approved as target policy on 2026-11-05.
“Full” means the role's complete Overview or capability scope shown here, not
school/branch operational data or an unlisted operation. “Manage” is limited
to the Milestone 1 metadata operations described in this contract. For
Platform Users, the approved scope concerns which accounts may be viewed, and
the field-level projection approved in section 4.2. “All platform events”
excludes school-scoped events and tenant operational records.

| Capability | Platform Owner | Platform Administrator | Platform Security Administrator | Platform Analyst | Platform Support |
|---|---|---|---|---|---|
| Overview | Full | Full | Aggregate | Aggregate | None |
| Recent activity | All platform events | Operational events | Security events | None | None |
| Platform Users | All assigned platform accounts | Assigned Analyst accounts only | All assigned platform accounts, minimized fields | None | None |
| Schools | Read | Manage | None | None | None |
| Plans | Read | Manage | None | None | None |
| Subscriptions | Read | Manage | None | None | None |
| Self-MFA | Own account | Own account | Own account | Own account | Own account |

This is approval of the role-level target policy, not approval to deploy
runtime mappings. Except for the Analyst self-MFA amendment, the current
permission implementation remains unapproved for rollout. Details not specified by this table, including school-lifecycle operations,
are not approved by implication.

The 2026-11-05 target-policy approval did not itself approve runtime rollout.
The later, limited TD-4 delegation recorded above authorizes only the School
permission mapping shown by this target policy; it does not authorize other
platform permission mappings.

### 3.1 Permission identifiers and prior detailed proposal

The identifiers below are concrete, fixed keys used by the current permission
implementation and the prior detailed mapping proposal. The 2026-11-05
approval is at the capability level in the target-policy table above; it does
not approve these runtime mappings or independently decide sub-capabilities
not specified in that table. No permission is inferred from a role's name or
seniority.

| Module | Action | Permission identifier |
|---|---|---|
| Platform Overview | View aggregate overview | `platform.overview.read` |
| Schools | View/list platform school metadata | `platform.schools.read` |
| Schools | Create a suspended school metadata record | `platform.schools.create` |
| Schools | Update school metadata | `platform.schools.update` |
| Schools | Change school status under the documented transition rules | `platform.schools.status.change` |
| Platform Administrators | Read the role-scoped assignment directory (Owner / Administrator scope) | `platform.admins.read` |
| Platform Administrators | Read minimized security assignment metadata (Security Administrator scope) | `platform.admins.security.read` |
| Plans | View/list plan metadata | `platform.plans.read` |
| Plans and Subscriptions | Create a plan metadata record | `platform.plans.create` |
| Plans and Subscriptions | Update plan metadata | `platform.plans.update` |
| Plans and Subscriptions | Deactivate a plan | `platform.plans.deactivate` |
| Subscriptions | View/list subscription metadata | `platform.subscriptions.read` |
| Plans and Subscriptions | Assign a plan to a school | `platform.subscriptions.assign` |
| Plans and Subscriptions | End a school plan assignment | `platform.subscriptions.end` |
| Audit Logs | Read all platform-only audit events (Owner scope) | `platform.audit.read` |
| Audit Logs | Read operational audit events only (Administrator scope) | `platform.audit.read.operations` |
| Audit Logs | Read security audit events only (Security Administrator scope) | `platform.audit.read.security` |
| Security and MFA | Read own platform MFA status | `platform.mfa.self.read` |
| Security and MFA | Enroll or confirm own platform MFA | `platform.mfa.self.enroll` |
| Security and MFA | Verify own platform MFA for the current session | `platform.mfa.self.verify` |

No delete, hard-delete, export, permission-management, custom-role, invitation,
assignment-lifecycle, MFA-recovery, session-revocation, or impersonation
permission is defined for Milestone 1.

### 3.2 Prior detailed role/action proposal

This prior detailed breakdown is not itself approved by the 2026-11-05
capability-level decision and is not approval for runtime rollout. In
particular, the target table's broad `Manage` entries do not resolve
individual lifecycle operations listed below. `Allow` identifies the
permission key in this detailed proposal; `Deny` describes this proposal, not
an additional policy decision.
`N/A` means the module operation is not part of this milestone and has no
callable API permission.

| Module / action | Platform Owner | Platform Administrator | Platform Security Administrator | Platform Support | Platform Analyst |
|---|---|---|---|---|---|
| Overview — view aggregate data | Allow `platform.overview.read` | Allow `platform.overview.read` | Allow `platform.overview.read` | Deny | Allow `platform.overview.read` |
| Overview — create, update, suspend, revoke, approve, export, manage permissions | Deny | Deny | Deny | Deny | Deny |
| Schools — view/list metadata | Allow `platform.schools.read` | Allow `platform.schools.read` | Deny | Deny | Deny |
| Schools — create suspended metadata record | Deny | Allow `platform.schools.create` | Deny | Deny | Deny |
| Schools — update metadata | Deny | Allow `platform.schools.update` | Deny | Deny | Deny |
| Schools — change status (`ACTIVE` ↔ `SUSPENDED` only) | Deny | Allow `platform.schools.status.change` | Deny | Deny | Deny |
| Schools — close, delete, revoke school access, approve, export, manage permissions | Deny | Deny | Deny | Deny | Deny |
| Platform Users — read all assignment rows and proposed Owner fields | Allow `platform.admins.read` | Deny | Deny | Deny | Deny |
| Platform Users — read Analyst assignment rows and proposed Administrator fields only | Deny | Allow `platform.admins.read` | Deny | Deny | Deny |
| Platform Users — read all assignment rows with minimized security fields | Deny | Deny | Allow `platform.admins.security.read` | Deny | Deny |
| Platform Users — invite, create account, activate, suspend, reinstate, revoke assignment, emergency freeze, export, manage permissions | Deny | Deny | Deny | Deny | Deny |
| Roles and Permissions — read fixed catalogue | Deny | Deny | Deny | Deny | Deny |
| Roles and Permissions — create custom role, update role, assign/revoke role, approve, export, manage permissions | Deny | Deny | Deny | Deny | Deny |
| Plans — read metadata | Allow `platform.plans.read` | Allow `platform.plans.read` | Deny | Deny | Deny |
| Plans — create metadata | Deny | Allow `platform.plans.create` | Deny | Deny | Deny |
| Plans — update metadata | Deny | Allow `platform.plans.update` | Deny | Deny | Deny |
| Plans — deactivate | Deny | Allow `platform.plans.deactivate` | Deny | Deny | Deny |
| Subscriptions — read metadata | Allow `platform.subscriptions.read` | Allow `platform.subscriptions.read` | Deny | Deny | Deny |
| Subscriptions — assign plan metadata | Deny | Allow `platform.subscriptions.assign` | Deny | Deny | Deny |
| Subscriptions — end assignment metadata | Deny | Allow `platform.subscriptions.end` | Deny | Deny | Deny |
| Plans/Subscriptions — delete, payment action, approve, export, manage permissions | Deny | Deny | Deny | Deny | Deny |
| Billing and Payments — view, create, update, suspend, revoke, approve, export, manage permissions | N/A | N/A | N/A | N/A | N/A |
| Platform Analytics — detailed records, create, update, suspend, revoke, approve, export, manage permissions | Deny | Deny | Deny | Deny | Deny |
| Audit Logs — read all current platform-only events | Allow `platform.audit.read` | Deny | Deny | Deny | Deny |
| Audit Logs — read operational events only | Deny | Allow `platform.audit.read.operations` | Deny | Deny | Deny |
| Audit Logs — read security events only | Deny | Deny | Allow `platform.audit.read.security` | Deny | Deny |
| Audit Logs — create, update, suspend, revoke, approve, export, manage permissions | Deny | Deny | Deny | Deny | Deny |
| Security/MFA — read own MFA status | Allow `platform.mfa.self.read` | Allow `platform.mfa.self.read` | Allow `platform.mfa.self.read` | Allow `platform.mfa.self.read` | Allow `platform.mfa.self.read` |
| Security/MFA — enroll/confirm own factor | Allow `platform.mfa.self.enroll` | Allow `platform.mfa.self.enroll` | Allow `platform.mfa.self.enroll` | Allow `platform.mfa.self.enroll` | Allow `platform.mfa.self.enroll` |
| Security/MFA — verify own factor for current session | Allow `platform.mfa.self.verify` | Allow `platform.mfa.self.verify` | Allow `platform.mfa.self.verify` | Allow `platform.mfa.self.verify` | Allow `platform.mfa.self.verify` |
| Security/MFA — manage another user's factor, recover MFA, revoke sessions, freeze/restore Owner, change security settings, export | Deny | Deny | Deny | Deny | Deny |
| Platform Settings — view, create, update, suspend, revoke, approve, export, manage permissions | Deny | Deny | Deny | Deny | Deny |
| Notifications — view, create, update, suspend, revoke, approve, export, manage permissions | N/A | N/A | N/A | N/A | N/A |
| Support — view cases, create, update, suspend, revoke, approve, export, manage permissions or access tenant records | N/A | N/A | N/A | N/A | N/A |
| Integrations — view, create, update, suspend, revoke, approve, export, manage permissions | N/A | N/A | N/A | N/A | N/A |
| System Monitoring — view, create, update, suspend, revoke, approve, export, manage permissions | N/A | N/A | N/A | N/A | N/A |
| Data Governance — view, create, update, suspend, revoke, approve, export, manage permissions | N/A | N/A | N/A | N/A | N/A |

### 3.3 Roles catalogue endpoint

`GET /api/v1/platform/roles` is not part of Milestone 1. No
`platform.roles.read` permission is defined or granted. The directory and UI
do not need a roles catalogue endpoint to enforce access.

## 4. Platform Users directory DTO

The directory is read-only. The API resource is `platform/admins`; the product
may label its read-only page “Platform Users”. Proposed endpoint:

```text
GET /api/v1/platform/admins?limit=25&offset=0
```

`limit` defaults to 25 and is bounded to 1–100; `offset` defaults to 0 and is
bounded to 1,000,000. Results have deterministic ordering by fixed-role
precedence in ascending order (`PLATFORM_OWNER`,
`PLATFORM_ADMINISTRATOR`, `PLATFORM_SECURITY_ADMINISTRATOR`,
`PLATFORM_ANALYST`, `PLATFORM_SUPPORT`), followed by null or unrecognized
roles, then `userId ASC`, `grantedAt DESC NULLS LAST`, and the persisted
unique assignment identifier `userId ASC` as the final tie-breaker.
Unrecognized stored role values are not exposed as valid role identifiers;
they are represented by `role: null` and sort after all recognized roles.
Ordering does not use email. The approved field projection is recorded in
section 4.2.
In the current Prisma model, `userId` is the primary key (`@id`) of
`PlatformAdminAssignment`, so it is the actual persisted unique assignment
identifier; the final tie-breaker repeats the earlier `userId ASC` sort key
and does not introduce or assume another field.

The approved 2026-11-05 Option B directory scope includes only accounts that
have a platform-role assignment. Global user accounts without a
`PlatformAdminAssignment` are excluded. Inactive and revoked assignment rows
remain visible as assignment-history records so their status can be
distinguished; their presence does not confer platform access. Existing
unrecognized assignment roles are represented as `role: null` and
`UNMAPPED`, and do not receive permissions by virtue of appearing in the
directory.

The server applies role, status, and field-visibility rules before
pagination, counting, and response construction. No client-selectable role or
field list is accepted. The approved target scope is all assigned platform
accounts for Owner, assigned Analyst accounts only for Administrator, all
assigned platform accounts with minimized fields for Security Administrator,
and no directory access for Analyst or Support. Global accounts without a
platform-role assignment are excluded. The
corresponding current permission checks and row filters are implementation
behavior; their runtime rollout is not approved by the target-policy
decision. The approved field projection is specified in section 4.2. The
permission identifier is only an endpoint gate; it never replaces
server-side row and field filters.

### 4.1 Directory DTO

```json
{
  "data": [
    {
      "userId": "opaque-user-id",
      "role": "PLATFORM_ADMINISTRATOR",
      "assignmentStatus": "ACTIVE",
      "accountStatus": "ACTIVE",
      "grantedAt": "2026-11-03T00:00:00.000Z",
      "revokedAt": null,
      "email": "operator@example.test",
      "mfaEnrolled": true
    }
  ],
  "meta": {
    "limit": 25,
    "offset": 0,
    "total": 1
  }
}
```

The DTO fields are exactly `userId`, `role`, `assignmentStatus`,
`accountStatus`, `grantedAt`, `revokedAt`, `email`, and `mfaEnrolled`; the
last two are role-dependent and omitted where the visibility matrix says No.
`role` is one of the fixed identifiers or `null` when the stored role is
missing or unrecognized. It is not accepted from a request or client.
`accountStatus` is the global `User.status` and is never merged into
`assignmentStatus`. The endpoint must not return password hashes, session
tokens, CSRF material, MFA secrets/recovery codes, school membership or branch
data, student/parent/staff records, financial data, or arbitrary audit
metadata.

The current schema does not record a platform last-login timestamp; this DTO
therefore does not invent or expose one. `lastSeenAt` is a global session
field, not a platform-specific activity measure, and is excluded.

### 4.2 Approved field projection

The following role-specific fields were approved on 2026-11-05. This approval
authorizes the DTO projection and its tests, but does not approve production
permission rollout. Platform Administrator receives only Analyst assignment
rows. Analyst and Support have no directory access.

| Field | Platform Owner | Platform Administrator (Analyst rows only) | Platform Security Administrator | Platform Support | Platform Analyst |
|---|---|---|---|---|---|
| `userId` | Yes | Yes | Yes | No endpoint | No endpoint |
| `role` | Yes; null if missing/unknown | `PLATFORM_ANALYST` only | Yes; null if missing/unknown | No endpoint | No endpoint |
| `assignmentStatus` | Yes | Yes | Yes | No endpoint | No endpoint |
| `accountStatus` | Yes | Yes | Yes | No endpoint | No endpoint |
| `grantedAt` | Yes | Yes | Yes | No endpoint | No endpoint |
| `revokedAt` | Yes | Yes | Yes | No endpoint | No endpoint |
| `email` | Yes | No | No | No endpoint | No endpoint |
| `mfaEnrolled` | Yes | No | Yes | No endpoint | No endpoint |

No display name, phone number, school membership, branch affiliation, session
details, authentication history, or operational record is authorized by this
field policy. MFA enrollment status is metadata only; factor secrets,
recovery codes, and credentials remain excluded.

The current branch's `PlatformAdminAssignment` Prisma model includes a
nullable `platformRole` field (`packages/database/prisma/schema.prisma`,
model `PlatformAdminAssignment`); a forward migration is authored at
`packages/database/prisma/migrations/20261103090000_platform_assignment_roles/migration.sql`.
This does not establish that the migration has been applied to any database or
that existing assignments have been mapped. Role storage does not approve
runtime permission rollout, assignment lifecycle, or automatic legacy role
mapping. Do not silently infer or promote roles from legacy assignments.

Support and Analyst have no directory endpoint access.

## 5. Assignment status, global account status, and access

### 5.1 Deterministic assignment-status precedence

For directory display, derive `assignmentStatus` in this exact order:

1. **`REVOKED`** when `revokedAt` is set, regardless of the role or active
   flag.
2. **`INACTIVE`** when the assignment is not active and was not already
   classified as revoked.
3. **`UNMAPPED`** when the assignment is active, not revoked, and its role is
   missing or unrecognized.
4. **`ACTIVE`** when the assignment is active, not revoked, and mapped to a
   recognized fixed role.

The global account status remains a separate `accountStatus` field.
`accountStatus != ACTIVE` denies platform access even when the derived
assignment status is `ACTIVE`; the directory must not rewrite the assignment
status to disguise this distinction.

### 5.2 Authorization conjunction

A protected platform request is allowed only if all of the following hold:

1. The session authenticates an active global User.
2. Exactly one current platform assignment is resolved for that user. A
   current assignment is one with `active = true` and `revokedAt = null`. If
   more than one such row exists, authorization fails closed; the server must
   not choose the newest, strongest, or otherwise preferred row.
3. The assignment is `ACTIVE`, with `active = true` and `revokedAt = null`.
4. The assignment has a recognized fixed platform role; `UNMAPPED` and unknown
   values deny.
5. That role is usable in Milestone 1 and the current fixed server permission
   map allows the exact requested operation. This describes runtime behavior,
   not rollout approval for the target policy. `PLATFORM_SUPPORT` assignment
   remains excluded from Milestone 1; the approved target includes only
   self-MFA for its own account if an eligible assignment exists.
6. Any required platform TOTP condition for that operation is satisfied.
7. Mutation requests pass existing CSRF validation.

No combination of a school membership, branch grant, user-supplied role,
inactive/revoked assignment, unmapped role, or inactive global account may
grant platform access. Platform assignment suspension/revocation does not
change global user status or school memberships.

The currently implemented directory authorization gate is separately
role-scoped: Owner and Administrator use `platform.admins.read`, with
Administrator's query restricted server-side to recognized Analyst
assignment rows; Security Administrator uses
`platform.admins.security.read` and receives the currently implemented
security projection. These are implementation facts, not runtime rollout
approval. The permission gate never removes the need for the corresponding
row and field filters.

## 6. Audit event categories and access scopes

The server filters by authenticated fixed role and explicit event-category
allowlist **before** database pagination, total counting, and response DTO
construction. Filtering client-side or after the database page/count is not
sufficient. An event with `schoolId != null` is not returned by platform audit
routes.

### 6.1 Repository-verified event names

The current platform store and platform MFA service producers were inspected.
They emit these exact platform event names at the following source locations:

- Operational school metadata: `PLATFORM_SCHOOL_CREATED` at
  `packages/database/src/platform-store.ts:72`,
  `PLATFORM_SCHOOL_UPDATED` at
  `packages/database/src/platform-store.ts:93`, and
  `PLATFORM_SCHOOL_STATUS_CHANGED` at
  `packages/database/src/platform-store.ts:124`.
- Operational plan metadata: `PLATFORM_PLAN_CREATED` at
  `packages/database/src/platform-store.ts:173` and
  `PLATFORM_PLAN_UPDATED` at
  `packages/database/src/platform-store.ts:204`.
- Operational subscription metadata: `PLATFORM_SUBSCRIPTION_ASSIGNED` at
  `packages/database/src/platform-store.ts:275` and
  `PLATFORM_SUBSCRIPTION_ENDED` at
  `packages/database/src/platform-store.ts:304`.
- Security/MFA: `PLATFORM_MFA_ENROLLMENT_STARTED` at
  `packages/database/src/platform-store.ts:408`,
  `PLATFORM_MFA_ENROLLMENT_COMPLETED` at
  `packages/database/src/platform-store.ts:451`, and
  `PLATFORM_MFA_VERIFIED` at
  `packages/database/src/platform-store.ts:486`; failed MFA attempts emit
  `PLATFORM_MFA_REJECTED` at
  `apps/api/src/modules/platform-admin/platform-admin-service.ts:277`.

These are the complete event names verified in current platform producers.
No platform assignment, account, session, Owner-freeze, or support event
producer was found. Do not treat any proposed or future event name as
implemented or allowlisted without repository reconciliation before final
approval. Unknown `PLATFORM_*` event names are excluded until their producer,
scope, and role visibility are reviewed.

### 6.2 Role scopes

| Role | Exact permitted audit categories | Explicitly excluded |
|---|---|---|
| Platform Owner | Permission `platform.audit.read`; all currently verified platform-only event names: `PLATFORM_SCHOOL_CREATED`, `PLATFORM_SCHOOL_UPDATED`, `PLATFORM_SCHOOL_STATUS_CHANGED`, `PLATFORM_PLAN_CREATED`, `PLATFORM_PLAN_UPDATED`, `PLATFORM_SUBSCRIPTION_ASSIGNED`, `PLATFORM_SUBSCRIPTION_ENDED`, `PLATFORM_MFA_ENROLLMENT_STARTED`, `PLATFORM_MFA_ENROLLMENT_COMPLETED`, `PLATFORM_MFA_VERIFIED`, `PLATFORM_MFA_REJECTED`. | Any event with `schoolId != null`, tenant operational records, and unknown/unreconciled event names. |
| Platform Administrator | Permission `platform.audit.read.operations`; operational events only: `PLATFORM_SCHOOL_CREATED`, `PLATFORM_SCHOOL_UPDATED`, `PLATFORM_SCHOOL_STATUS_CHANGED`, `PLATFORM_PLAN_CREATED`, `PLATFORM_PLAN_UPDATED`, `PLATFORM_SUBSCRIPTION_ASSIGNED`, `PLATFORM_SUBSCRIPTION_ENDED`. | MFA/security events, any event with `schoolId != null`, tenant operational records, and unknown/unreconciled event names. |
| Platform Security Administrator | Permission `platform.audit.read.security`; security events only: `PLATFORM_MFA_ENROLLMENT_STARTED`, `PLATFORM_MFA_ENROLLMENT_COMPLETED`, `PLATFORM_MFA_VERIFIED`, `PLATFORM_MFA_REJECTED`. | Operational school/plan/subscription events, any event with `schoolId != null`, tenant operational records, and unknown/unreconciled event names. |
| Platform Support | None; no audit permission in the approved target policy. | All platform audit categories and all school-scoped events. |
| Platform Analyst | None in the approved target policy. | All platform audit categories and all school-scoped events. |

The Owner's platform-wide visibility is read-only. It does not confer access to
school membership lists, branches, or tenant operations. The
Security Administrator's access is limited to the four verified security
events and the minimized security fields in the directory. The permission
identifier is an endpoint gate, not a substitute for the role-specific
category allowlist or the `schoolId == null` condition. All allowlist
filtering occurs server-side before pagination, counting, and response
construction. These role-level audit scopes are approved target policy;
runtime permission rollout and allowlist changes remain unapproved.

## 7. Analyst aggregate-only overview

The approved target policy permits `GET /api/v1/platform/summary` to return
exactly these aggregate fields to the Platform Analyst:

```json
{
  "data": {
    "schools": {
      "ACTIVE": 0,
      "SUSPENDED": 0,
      "CLOSED": 0
    },
    "activePlans": 0,
    "activeSubscriptions": 0
  }
}
```

No school IDs/names/contact information, user identifiers/email, assignment
details, plan or subscription records, event rows, operational data,
group-by-school values, drill-downs, record arrays, or exports may be included.
The response schema is closed to extra properties. The database operation
must aggregate only these approved target counts. It must not load records and
depend on the UI to conceal them. Analyst aggregate Overview is target policy
only: the current runtime permission map does not grant Analyst
`platform.overview.read`. Only Analyst self-MFA has runtime permission
approval, so the summary endpoint remains denied to Analyst unless a separate
runtime permission rollout is approved.

## 8. School status transitions in Milestone 1

The broad target-policy capability `Schools: Manage` does not approve any
particular lifecycle operation. School closure and every transition to or
from `CLOSED` remain unresolved and are excluded from Milestone 1 by section
12. Accordingly, the runtime rejects every request to set a school to
`CLOSED`, every status change from a `CLOSED` school, and the separate
reopening endpoint with `409 INVALID_TRANSITION`. The reopening route remains
for compatibility but cannot mutate a school. Existing `CLOSED` records
remain visible as historical status; this does not authorize changing them.

| Current status | Request `ACTIVE` | Request `SUSPENDED` | Request `CLOSED` |
|---|---|---|---|
| `ACTIVE` | No-op | Allowed | Rejected with `409 INVALID_TRANSITION` |
| `SUSPENDED` | Allowed | No-op | Rejected with `409 INVALID_TRANSITION` |
| `CLOSED` | Rejected with `409 INVALID_TRANSITION` | Rejected with `409 INVALID_TRANSITION` | Rejected with `409 INVALID_TRANSITION` |

Every allowed actual status change requires a reason and is audited
transactionally with actor, prior status, new status, reason, request ID, and
timestamp. Same-state requests for `ACTIVE` or `SUSPENDED` are idempotent
no-ops and do not append a status-change event. Rejected transitions do not
mutate the school or write a success audit event. Existing row locking and
transactional audit behavior remain in place. The existing
`platform.schools.status.change` permission and MFA/CSRF requirements
describe the current implementation. TD-4 separately authorizes only the
Administrator mapping for these existing supported transitions; it does not
authorize lifecycle behavior changes or other permission mappings. Outside
the TD-4 School subset, no runtime permission mapping is approved here beyond
the Analyst self-MFA amendment recorded in section 14.

All status changes preserve school, membership, and tenant-owned historical
data. They update only school lifecycle metadata and do not delete records.
Rejected transitions do not mutate the school or write a successful audit
event. Existing concurrency protection (school row lock and transactional audit
write) remains in place.

## 9. MFA requirements

1. The approved target policy allows each fixed role, including
   `PLATFORM_SUPPORT`, to use self-MFA only for its own account. This does not
   authorize Support assignment, which remains excluded from Milestone 1.
   Runtime rollout is approved only for Analyst's
   `platform.mfa.self.read`, `platform.mfa.self.enroll`, and
   `platform.mfa.self.verify` permissions, effective 2026-11-03. Those
   permissions support mandatory step-up and grant no administrative or data
   access. Other roles' self-MFA target mappings remain unapproved for runtime
   rollout. Unknown and unmapped roles are denied.
2. Every MFA self-service operation is self-only. The target user ID is
   derived from the authenticated session; the API accepts no other user's
   identifier.
3. Preserve current password confirmation for initial enrollment, one-time
   secret display, `Cache-Control: no-store`, six-digit TOTP, rate limiting,
   replay-step protection, encrypted factor secrets, audit recording, and
   CSRF validation on mutations.
4. The current platform step-up is session-bound TOTP verified within the
   preceding **12 hours**. Do not describe it as five-minute fresh
   authentication. No password-plus-TOTP fresh-auth proof is implemented.
5. Preserve current global session behavior. Password reset currently revokes
   all sessions for the global identity and may affect school access.
   Milestone 1 must not introduce platform-only session revocation or alter
   that behavior.
6. MFA recovery, administrator-targeted factor reset, session listing or
   revocation, invitations, assignment lifecycle, and emergency Owner freeze
   are excluded.

## 10. OpenAPI and generated TypeScript/Zod workflow

This is a proposed tool workflow and requires joint approval before adding
tooling or generated files:

1. Treat `docs/api/platform-admin.openapi.yaml` as the human-reviewed,
   contract-first source of truth for platform endpoint schemas, DTOs,
   permissions, errors, pagination, and status semantics.
2. Pin `@hey-api/openapi-ts` to **0.99.0**. Its published engine requirement
   is Node `>=22.18.0`; repository Node `24.20.0` satisfies it. Its Zod v4
   plugin is documented; installed API/web Zod dependencies are 4.x, and the
   repository TypeScript is 5.9.x, within the package's declared peer range.
   This is a compatibility check, not an installation or a guarantee of
   generated output compatibility; prove generation and typechecking in a
   disposable branch/worktree before adoption.
3. Generate shared DTO types and Zod schemas into
   `packages/shared/src/generated/platform-admin/`. Do not hand-maintain
   duplicate frontend DTO definitions. API runtime route validation should
   consume the generated Zod schemas where request semantics match, while
   preserving any explicitly documented server-only refinements.
4. Commit generated output with its source OpenAPI document so frontend and
   backend consume the same reviewed version. Do not edit generated files by
   hand.
5. CI runs the pinned generator and fails if generation changes tracked output
   (`git diff --exit-code` for the generated directory). CI also validates
   OpenAPI syntax and typechecks API, database, shared package, and web.
6. The frontend imports generated DTO types/schemas from `@elimara/shared`;
   the API imports the same package rather than redeclaring shared request or
   response shapes. The shared package must expose generated artifacts through
   a reviewed package entry point.
7. No API contract, `packages/shared` package manifest, generator config,
   generated output, or CI workflow is changed by this document.

The repository currently has no OpenAPI generator or drift check,
`packages/shared` contains only `.gitkeep`, backend request Zod schemas are
inline in the platform router, and frontend platform DTOs are hand-maintained
in `apps/web/src/lib/api/platform-types.ts`.

## 11. Multi-campus and tenant isolation requirements

- A platform role never creates, implies, or substitutes for school
  membership, school role grants, branch access, or school-wide authority.
  Branch management is not introduced by Milestone 1.
- A platform API may return only the approved platform metadata, aggregates,
  minimized platform-assignment fields, and role-scoped platform audit
  events. It may not return student, parent/guardian, staff, academic,
  attendance, library, notification, or financial operational records.
- School IDs and branch IDs are selectors only; authorization must resolve
  independently and server-side.
- School access requires an active membership and an explicit school-wide
  grant. Branch access requires an explicit matching branch-specific grant.
  These are separate authorization scopes; neither is inferred from the
  other, and this milestone adds no branch-management operation.
- No cross-school or cross-branch access is inherited. A role grant in one
  school or branch provides no authority in another.
- Platform assignment and school membership remain separate records and
  authorization checks. Platform suspension or revocation does not suspend a
  global user or alter school memberships.
- Direct URL navigation and hidden UI controls do not replace backend
  permission checks.

## 12. Milestone 1 exclusions

Milestone 1 does not implement:

- Platform invitations, account creation/activation, assignment lifecycle,
  role changes, assignment suspension/reinstatement/revocation, or emergency
  freeze.
- Platform Support assignment or invitation.
- Automatic legacy assignment mapping or role promotion.
- Custom roles, editable permissions, client-supplied permission grants, or a
  role editor.
- Platform Owner bootstrap, emergency recovery, or production custodian
  procedures.
- School closure or any transition to/from `CLOSED`.
- MFA recovery, administrator-targeted MFA reset, five-minute fresh
  authentication, platform-only session revocation, session listing, or
  administrator login history.
- Impersonation, tenant operational data access, support access to private
  student/parent/staff/financial records, or exports.
- Billing, payment processing, integrations, detailed analytics, unsupported
  monitoring, notifications administration, or data-governance operations.
- Production database inspection, migration deployment, production data
  changes, production Owner bootstrap, deploy, push, or merge.

The Platform Users page is a read-only directory only. It must not imply that
an unavailable lifecycle action is supported.

## 13. Security and testing acceptance criteria

These criteria specify verification expectations; they do not authorize
runtime changes or override any Milestone 1 exclusion in section 12. Any
implementation remains subject to the applicable explicit approval.

### Backend authorization

- For every platform route, test each allowed role and at least one denied
  role against the exact permission key.
- Test anonymous requests, school-only users, inactive global accounts,
  inactive assignments, revoked assignments, unmapped roles, and unknown role
  values. All fail closed.
- Test that multiple current assignments for one identity fail closed rather
  than selecting one based on ordering or privilege.
- Verify that supplying client role or permission fields cannot change
  authorization.
- Verify direct API requests cannot bypass route or service authorization.
- Verify self-MFA requests always use the authenticated user and reject
  attempts to target another identity.
- Verify existing CSRF, TOTP rate-limit, replay prevention, and session
  behavior remain unchanged.

### Directory and audit privacy

- Assert the directory response field set separately for Owner,
  Administrator (Analyst rows only), and Security Administrator, including
  fields omitted entirely and role filtering before totals/pagination.
- Test precedence for unmapped, revoked, inactive, and active assignments,
  independently of global account status; every non-active authorization
  combination denies.
- Assert role filtering happens before directory/audit pagination and total
  counts.
- Seed events from every category and prove each role cannot retrieve another
  role's categories, including through totals or page boundaries.
- Assert Support and Analyst cannot call the directory or audit endpoint;
  verify Support has no implemented overview or operational permission, and
  keep its target self-MFA-only capability distinct from the pending runtime
  rollout.
- Assert no secret, token, school membership, branch grant, or tenant
  operational record appears in any directory or audit response.

### Overview and school transitions

- After explicit runtime rollout approval, for an Analyst Overview
  implementation, assert exactly the approved aggregate response keys; seed
  identifying school, user, subscription, and operational data and prove no
  values or records leak.
- Test both allowed transitions and both same-state no-ops.
- In Milestone 1, test that every request to transition to or from `CLOSED`,
  including the reopening endpoint, returns `409 INVALID_TRANSITION`; verify
  there is no state mutation and no success audit event. A future change to
  this behavior requires the unresolved lifecycle policy to be separately
  decided and approved first.
- For rejected transitions, verify there is no state mutation and no success
  audit event. For allowed changes, verify exactly one transactionally
  coupled status-change event.
- Preserve and test concurrency locking so a stale read cannot allow a
  prohibited transition.

### Frontend and generated contract

- Replace mock-only Platform Users preview controls with the approved
  read-only DTO; never submit invitations or lifecycle mutations.
- Test role-appropriate field rendering, loading, empty, retryable error,
  unauthorized, and direct-route behavior. UI role visibility is not an
  authorization test substitute.
- Verify unknown or unavailable operations are not presented as supported.
- Generate from the pinned OpenAPI version; CI fails on generated drift.
- Validate API, shared-package, and web types against the same generated
  contract.
- Run backend role/tenant isolation tests, frontend route/page tests,
  typechecks, build, OpenAPI validation, and migration rehearsal only on a
  designated disposable non-production database. No production database or
  service may be accessed.

## 14. Approval record

**Target role policy: APPROVED 2026-11-05.** The capability matrix in section
3 records the approved target policy, including own-account self-MFA for all
five fixed roles. This approval does not authorize or approve rollout of
runtime role-permission mappings.

**Runtime permission approval:** The only approved runtime permission
amendment remains `PLATFORM_ANALYST` self-MFA:
`platform.mfa.self.read`, `platform.mfa.self.enroll`, and
`platform.mfa.self.verify`, effective 2026-11-03. All other current role
permission mappings remain implemented but unapproved for rollout. Exact
Platform Users field visibility in section 4.2 was separately approved on
2026-11-05. School lifecycle details not specified by the target capability
matrix remain unresolved.

| Approval | Decision | Scope | Date |
|---|---|---|---|
| User approval recorded in this task | Approved | Role-level target policy in section 3 only | 2026-11-05 |
| User approval recorded in this task | Approved | Platform Users field projection in section 4.2; does not enable production directory permissions | 2026-11-05 |
| Runtime permission rollout | Pending | All mappings except the approved Analyst self-MFA amendment | Pending |

Target-policy approval must not be inferred to authorize implementation.
Runtime changes remain subject to explicit rollout approval and the applicable
developer ownership and shared-contract coordination requirements.
