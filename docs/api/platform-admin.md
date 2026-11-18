# Platform administration and SaaS metadata API

**Status:** Documents the current Phase 12 backend implementation. The API
contract requires frontend-owner review before adoption in `packages/shared`.
The School Registration migration has been generated and validated at
[`packages/database/prisma/migrations/20261112120000_school_registration_foundation/migration.sql`](../../packages/database/prisma/migrations/20261112120000_school_registration_foundation/migration.sql).
It has not been applied to any database; deployment requires separate approval.

## Security boundary

Protected platform data and operation routes require the opaque session cookie,
an active `PlatformAdminAssignment`, and a TOTP verification on the current
session within the preceding 12 hours. The MFA status, enrollment, confirmation,
and verification endpoints are bootstrap self-service operations: they require
an active role-specific platform permission but not a prior TOTP step-up.
The approved `PLATFORM_ANALYST` amendment grants only its own
`platform.mfa.self.read`, `platform.mfa.self.enroll`, and
`platform.mfa.self.verify` permissions. The approved target role policy
includes Analyst aggregate Overview access, but the current runtime permission
map does not grant Analyst `platform.overview.read`. The only runtime
permission rollout approved under the original policy remains Analyst
self-MFA. Under the temporary TD-4 delegation recorded in
[`../workflows/collaboration.md`](../workflows/collaboration.md), effective
2026-11-12, the School mapping is additionally limited to Owner read-only
access and Administrator management using the existing create, update, and
supported status permissions. TD-4 does not authorize any other Superadmin
permission mapping. Platform authority is not a school role and cannot be
granted by an API, membership, profile update, or client-supplied role.
Assignments and recovery remain out-of-band operator procedures.

Mutations require the CSRF cookie/header pair. The first TOTP enrollment
requires the current password, returns the authenticator secret once with
`Cache-Control: no-store`, and expires its pending enrollment after 15 minutes.
TOTP uses six digits, a 30-second period, an adjacent-step clock tolerance,
and one-time step consumption. Factor secrets are AES-256-GCM encrypted in the
database using `PLATFORM_MFA_ENCRYPTION_KEY`, a 32-byte hexadecimal key. Never
log or commit this key or an enrollment secret. Losing/rotating the key
requires the out-of-band recovery/re-enrollment procedure and revocation of
existing sessions.

Platform reports expose school, plan, and subscription metadata and aggregate
counts only. There is no tenant impersonation, student/guardian/staff data
access, financial-record access, or export endpoint.

## Routes

All routes use `/api/v1`.

| Method and path | Required state | Purpose |
| --- | --- | --- |
| `GET /platform/access` | `platform.overview.read` + recent MFA | Return the server-verified platform role after step-up. Analyst aggregate Overview is target policy only; the runtime map denies Analyst this permission, so the endpoint remains forbidden for Analyst. |
| `GET /platform/mfa/status` | `platform.mfa.self.read`; active Owner, Administrator, Security Administrator, or Analyst assignment | Return only the authenticated user's TOTP enrollment and current-session step-up state; no prior step-up required. |
| `POST /platform/mfa/enrollment` | `platform.mfa.self.enroll`; active eligible assignment, CSRF, current password | Begin first TOTP enrollment; secret is returned once with `Cache-Control: no-store`. |
| `POST /platform/mfa/enrollment/confirm` | `platform.mfa.self.verify`; active eligible assignment, CSRF | Confirm the authenticated user's enrollment and step up the current session. |
| `POST /platform/mfa/verify` | `platform.mfa.self.verify`; active eligible assignment, CSRF | Verify the authenticated user's enrolled factor and step up the current session. |
| `GET /platform/summary` | `platform.overview.read` + recent MFA | Return aggregate counts according to the current implementation. Analyst aggregate Overview is target policy only; the runtime map does not grant Analyst this permission. |
| `GET /platform/admins` | Active authenticated session, eligible active platform assignment, role-specific directory permission, and recent session-bound MFA | Read-only Platform Users directory. Account-row scope and role-specific field visibility were approved on 2026-11-05. Production directory permission rollout remains disabled and unapproved. |
| `GET /platform/schools` | `platform.schools.read` for `PLATFORM_OWNER` or `PLATFORM_ADMINISTRATOR` + recent MFA | List school metadata. Each item also carries `operations` (TD-5): active staff and active student counts, and administrator display names. |
| `POST /platform/schools` | `PLATFORM_ADMINISTRATOR` + `platform.schools.create` and `platform.subscriptions.assign`, recent MFA, CSRF | Transactionally create a suspended School tenant, DRAFT registration profile, initial checklist, and assignment to a required active plan. |
| `GET /platform/schools/{schoolId}` | `platform.schools.read` for `PLATFORM_OWNER` or `PLATFORM_ADMINISTRATOR` + recent MFA | Read school metadata. |
| `GET /platform/schools/{schoolId}/registration` | `platform.schools.read` + recent MFA | Read the latest registration profile, regulatory record, checklist outcomes, and decision history. |
| `PATCH /platform/schools/{schoolId}/registration` | `PLATFORM_ADMINISTRATOR` + `platform.schools.update`, recent MFA, CSRF | Save an incomplete DRAFT or CHANGES_REQUESTED registration profile and existing School contact fields. |
| `POST /platform/schools/{schoolId}/registration/submit` | `PLATFORM_ADMINISTRATOR` + `platform.schools.update`, recent MFA, CSRF | Validate required profile fields and move an open draft to SUBMITTED. |
| `POST /platform/schools/{schoolId}/registration/review` | `PLATFORM_ADMINISTRATOR` + `platform.schools.update`, recent MFA, CSRF | Start review, request changes, approve, or reject with an append-only decision record. |
| `PUT /platform/schools/{schoolId}/registration/checklist/{itemKey}` | `PLATFORM_ADMINISTRATOR` + `platform.schools.update`, recent MFA, CSRF | Record an internal checklist outcome during UNDER_REVIEW. |
| `PUT /platform/schools/{schoolId}/registration/regulatory-verification` | `PLATFORM_ADMINISTRATOR` + `platform.schools.update`, recent MFA, CSRF | Record Elimara's internal verification outcome for supplied regulatory information. |
| `PATCH /platform/schools/{schoolId}` | `PLATFORM_ADMINISTRATOR` + `platform.schools.update`, recent MFA, CSRF | Update school name and contact metadata; nullable contact fields may be cleared. |
| `PATCH /platform/schools/{schoolId}/status` | `PLATFORM_ADMINISTRATOR` + `platform.schools.status.change`, recent MFA, CSRF | Allows the ACTIVE/PAUSED/SUSPENDED transitions listed under School lifecycle and same-state no-ops. Requests to set CLOSED or change a CLOSED school return `409 INVALID_TRANSITION` without mutation or success audit. |
| `POST /platform/schools/{schoolId}/reopen` | `PLATFORM_ADMINISTRATOR` + `platform.schools.status.change`, recent MFA, CSRF | Retained for compatibility but disabled in Milestone 1; returns `409 INVALID_TRANSITION` without mutation or success audit. |
| `GET, POST /platform/plans` | Platform admin + recent MFA; CSRF for POST | List or create metadata-only plans. |
| `GET, PATCH /platform/plans/{id}` | Platform admin + recent MFA; CSRF for PATCH | Read or update plan metadata; deactivate with `active: false`. |
| `GET /platform/schools/{schoolId}/subscriptions` | Platform admin + recent MFA | List assignment history. |
| `PUT /platform/schools/{schoolId}/subscription` | Platform admin + recent MFA; CSRF | Assign an active plan; repeat assignment to the current plan is idempotent. |
| `POST /platform/schools/{schoolId}/subscription/end` | Platform admin + recent MFA; CSRF | End the current metadata assignment; repeated end is idempotent. |
| `POST /platform/schools/{schoolId}/subscription/renew` | `platform.subscriptions.assign` (Administrator) + recent MFA; CSRF | TD-5: start a new term of the current plan. `409` when there is no current assignment or the plan has no term. |
| `GET /platform/subscription-policy` | `platform.subscriptions.read` (Owner, Administrator) + recent MFA | TD-5: grace period and reminder schedule; defaults when never saved. |
| `PUT /platform/subscription-policy` | `platform.plans.update` (Administrator) + recent MFA; CSRF | TD-5: replace the policy; audited as `PLATFORM_SUBSCRIPTION_POLICY_UPDATED`. |
| `GET /platform/audit-events` | Platform admin + recent MFA | Paginated platform-only audit events. |

All list queries use `limit` (default 25, range 1–100) and `offset` (default
0, maximum 1,000,000). School lists optionally filter by `status` and `search`;
school search is case-insensitive and matches school name, contact email, or
contact phone when present. Plan lists optionally filter by `active` and
`search`.

### Platform Users directory

`GET /api/v1/platform/admins` requires the session cookie, a current active
platform assignment for an active global account, and a TOTP step-up verified
in that session within the preceding 12 hours. The request has no CSRF
requirement because it is a GET. Authentication, assignment, role, permission,
and MFA checks run on the server before the directory service is called.

The following describes the **current implementation only**. The 2026-11-05
target policy approves Owner all-assigned-account scope, Administrator
assigned-Analyst-account scope, Security Administrator all-assigned-account
minimized scope, and denial for Analyst and Support. Option B, approved
2026-11-05, includes only accounts with a platform-role assignment; global
accounts without an assignment are excluded. Inactive and revoked assignment
rows remain visible with their distinct status and do not grant platform
access. Existing unrecognized assignment roles remain represented as
`UNMAPPED` rows without gaining permissions. The field matrix below was also
approved on 2026-11-05. These policy approvals do not approve production
permission rollout.

| Role | Required permission check | Approved row scope and fields |
| --- | --- | --- |
| `PLATFORM_OWNER` | `platform.admins.read` | All assignment rows; base fields, `email`, and `mfaEnrolled`. |
| `PLATFORM_ADMINISTRATOR` | `platform.admins.read` | Only `PLATFORM_ANALYST` assignment rows; base fields only, without `email` or `mfaEnrolled`. |
| `PLATFORM_SECURITY_ADMINISTRATOR` | `platform.admins.security.read` | All assignment rows; base fields and `mfaEnrolled`, without `email`. |
| `PLATFORM_ANALYST`, `PLATFORM_SUPPORT`, unknown/unmapped role | Denied | No directory rows returned. |

The API applies the row filters and field projections on the server. The
production permission map grants none of the directory permissions at this
time, so the endpoint remains denied for all roles until explicit runtime
rollout approval. The approved Analyst self-MFA runtime permissions do not
authorize directory access; Analyst aggregate Overview access is separately
approved as target policy, but its runtime permission mapping is not approved
for rollout.

`limit` is an integer from 1 through 100 (default 25). `offset` is an integer
from 0 through 1,000,000 (default 0). Both are parsed from query-string values.
The query schema is strict: other parameters, including `sort`, are rejected.
Ordering is fixed server-side: role priority (Owner, Administrator, Security
Administrator, Analyst, Support, then other/unmapped roles), `userId`
ascending, then `grantedAt` descending with null values last. No user-selectable
sorting is available. `total` is the count after the implemented row filter
and before pagination. A valid offset beyond the available rows returns an
empty `data` array and the unchanged filtered `total`.

The success response is `{ "data": [...], "meta": { "limit", "offset",
"total" } }`. Every row includes `userId` (string), `role` (fixed role string
or `null` for an unmapped role), `assignmentStatus` (`ACTIVE`, `INACTIVE`,
`REVOKED`, or `UNMAPPED`), `accountStatus` (string), `grantedAt` (date-time or
`null`), and `revokedAt` (date-time or `null`). Depending on the viewer role,
the response may additionally include `email` (string) and/or `mfaEnrolled`
(boolean), as shown above; omitted fields are not returned as `null`.

The endpoint is read-only. It does not create invitations or accounts, change
or revoke platform assignments, or manage their lifecycle. No directory-read
audit event is generated by this endpoint.

| HTTP status | Error code | Meaning |
| --- | --- | --- |
| `401` | `UNAUTHENTICATED` | Missing/invalid session or an inactive global account. |
| `400` | `VALIDATION_FAILED` | Invalid pagination value or unsupported query parameter. The standard error may include validation `issues`. |
| `403` | `FORBIDDEN` | No eligible active assignment, unknown/unmapped role, or no implemented directory permission. |
| `403` | `PLATFORM_MFA_REQUIRED` | The current session has no valid recent MFA step-up. |

All errors use the standard `{ "error": { "code", "message", "requestId" } }`
envelope; validation errors may also include `issues`.

## School lifecycle and suspension

The following describes the current Milestone 1 implementation only. It does
not authorize new lifecycle behavior. TD-4 authorizes the
`PLATFORM_ADMINISTRATOR` School status permission only for the existing
supported transitions described below.
The approved target policy's `Schools: Manage` capability does not resolve
detailed lifecycle operations. Under TD-4, the existing School status
permission is mapped only to `PLATFORM_ADMINISTRATOR`; `PLATFORM_OWNER` has
read-only Schools access. This limited mapping does not resolve lifecycle
operations beyond the existing supported transitions. Closure and every
transition to or from `CLOSED` remain unresolved and are excluded from Milestone 1 by
[`superadmin-milestone-1-contract.md`](../architecture/superadmin-milestone-1-contract.md),
and remain unavailable. Historical `CLOSED` status remains readable; it cannot
be entered or exited through the Milestone 1 API.

The current implementation supports these status transitions:

- `ACTIVE -> SUSPENDED`
- `SUSPENDED -> ACTIVE`
- `ACTIVE -> PAUSED`, `PAUSED -> ACTIVE` and `PAUSED -> SUSPENDED` (TD-5)
- Requesting the current status is a no-op
- `SUSPENDED -> PAUSED` returns `409 INVALID_TRANSITION`: a platform
  suspension is never softened to a pause
- Any request to set `CLOSED`, any status change from `CLOSED`, and
  `POST /platform/schools/{schoolId}/reopen` return `409 INVALID_TRANSITION`

The status PATCH body requires `status` and a non-empty `reason` (up to 500
characters). The optional `confirmed` field does not enable closure; a request
with `status: "CLOSED"` returns `409 INVALID_TRANSITION`. The reopening
endpoint requires the normal authenticated, CSRF-protected route but does not
accept a request body and always returns `409 INVALID_TRANSITION`.

Every actual status change is written transactionally with its state update.
The audit event records the actor, previous and new statuses, reason, request
ID, and timestamp. Rejected transitions do not mutate the school or write a
success audit event. Status changes update only the school lifecycle metadata.
Existing `CLOSED` records remain unchanged and continue to block new
school-scoped API requests.

**School operational summaries (TD-5, project-owner delegated decision, not
jointly approved).** Each school in `GET /platform/schools` includes
`operations: { activeStaff, activeStudents, administrators: [{ name }] }`.
`activeStaff` counts the school's `Staff` rows with status `ACTIVE`;
`activeStudents` counts `Student` rows with status `ACTIVE`.
`administrators` lists members with an `ACTIVE` membership and an active
school-wide grant of the reserved `school_admin` role, oldest grant first;
`name` is the given and family name from their `ACTIVE` staff profile, or
`null` when none is linked. No email, user ID, staff ID or other tenant
record leaves the school. The figures are computed per request with three
grouped queries for the returned page only. The single-school endpoint does
not include them.

**PAUSED (TD-5, project-owner delegated decision, not jointly approved).**
`PAUSED` is a temporary hold, distinct from `SUSPENDED` platform
enforcement. Every tenant-scoped check requires `status = ACTIVE`, so a
paused school is denied school sign-in, school-scoped API requests and
background work exactly like a suspended school; its data is retained. Pausing
and resuming use the same `platform.schools.status.change` permission,
recent MFA, CSRF, required reason and transactional audit as other status
changes. `GET /platform/summary` reports `PAUSED`, and
`GET /platform/schools` accepts `status=PAUSED`. Migration
`20261113100000_school_status_paused` adds the enum value and must be
applied before deploying code that reads or writes `PAUSED`.

School metadata updates are audited transactionally using changed field names
only; submitted contact values are not copied into audit metadata. An empty
update request is rejected.

Onboarding creates only a school tenant record, initially `SUSPENDED`. It does
not create a user, invite a school owner, activate an account, or grant a
school role. Those actions remain deferred until the account invitation and
school permission matrix are jointly approved.

## Primary School registration foundation

`School` remains the canonical tenant identity. `School.name`, `contactPhone`,
and `contactEmail` are the official school name and school contact fields;
the separate primary-contact person and phone, ownership, school type,
location, governance, headteacher, education level, curriculum, approximate
staff/learner counts, and regulatory details belong to the registration
profile or its one-to-one regulatory record. Registration workflow status is
independent of both regulatory status and `SchoolStatus`.

The create request requires `name` and an active `planId`; school and primary
contact phones are distinct. The `registration` object may be partial so
drafts can be saved incomplete. A newly created School remains `SUSPENDED`,
and its registration starts `DRAFT`. Active plan validation is repeated inside
the School creation transaction; a failed plan assignment leaves no School,
profile, checklist, subscription, or success audit record.

Submission requires the school phone, ownership, school type, county,
sub-county, physical location, owner/proprietor/sponsoring body, headteacher
name and phone, primary-contact name and phone, and regulatory status. School
email, headteacher email, curriculum, approximate counts, official
registration number, issuing authority, certificate type, and certificate
dates are optional. The regulatory record stores supplied official details
separately from Elimara's internal verification result. `VERIFIED` means only
that an internal reviewer recorded an outcome; Elimara does not grant or
represent Ministry or County Education Board registration or approval.

The transitions are `DRAFT -> SUBMITTED -> UNDER_REVIEW`, with review actions
from `UNDER_REVIEW` to `CHANGES_REQUESTED`, `APPROVED`, or `REJECTED`.
`CHANGES_REQUESTED` can be edited and resubmitted. Decision rows are
append-only and record the actor, timestamp, comments, and reason. Approval
requires every applicable required internal checklist item to be verified
and an internal verification outcome for the supplied regulatory information.
Neither submission nor approval changes `SchoolStatus`, creates an account,
provisions a School Owner, or sends an invitation.

The initial versioned Primary checklist contains only internal school-details
and regulatory-information consistency review items. It does not assert
statutory compliance; no external legal source references are seeded until
they have been checked against current authoritative requirements. Checklist
templates can be versioned and checklist items can specify controlled
ownership applicability.

The database migration adds registration tables and restrictive foreign keys
to Schools and reviewer users, seeds checklist template version 1, and adds a
PostgreSQL partial unique index over open workflow states to enforce at most
one open registration cycle per School. No existing School receives
invented registration data. The migration is generated and validated but has
not been applied to any database. Database deployment remains pending separate
approval.

Registration writes emit platform audit events in the same transaction as
their mutations and keep reviewer comments/reasons in the decision or review
records. The events include `PLATFORM_SCHOOL_REGISTRATION_DRAFT_CREATED`,
`PLATFORM_SCHOOL_REGISTRATION_DRAFT_UPDATED`,
`PLATFORM_SCHOOL_REGISTRATION_SUBMITTED`,
`PLATFORM_SCHOOL_REGISTRATION_REVIEWED`,
`PLATFORM_SCHOOL_REGISTRATION_CHECKLIST_REVIEWED`, and
`PLATFORM_SCHOOL_REGULATORY_INFORMATION_REVIEWED`. The existing audit endpoint
retains its current event allowlist.
There are no document upload, document retrieval, public URL, Owner
provisioning, or invitation routes in this stage.

Suspension and historical `CLOSED` status block new school-scoped API requests through existing
server-side school-status checks. Existing global user sessions remain usable
for other active schools; no session or membership is deleted. The in-process
notification worker stops claiming queued/retrying notifications for inactive
schools. In-flight provider calls may finish; queued notifications are retained
and become eligible again after reactivation. This phase adds no other
school-scoped scheduler.

## Plan and subscription metadata

Plans contain a unique code, name, optional description, active flag, and up to
100 named entitlement metadata entries. Each value is a string, boolean, or
non-negative number. No entitlements are seeded or interpreted by runtime
authorization or usage checks.

Each school has at most one current plan assignment. Assigning a different
plan atomically closes the prior assignment and creates a new history record.
The record snapshots plan code, name, and entitlements at assignment time, so
later catalog edits do not rewrite history. Deactivating a plan prevents new
assignments but does not change existing assignment records or school access.

This API does not model prices, currencies, trials, invoices, payments,
payment providers or entitlement enforcement. Ending an assignment changes
metadata only; it does not suspend a school or claim that payment is due or
has failed.

### Subscription terms, grace and reminders (TD-5)

Project-owner delegated decisions, not jointly approved.

- **Term.** `SaasPlan.termLengthDays` (1 to 1,095, or `null` for an
  open-ended plan) is set with `platform.plans.create`/`update`. At
  assignment the subscription stores `termEndsAt` (assignment time plus the
  term) and `graceEndsAt` (`termEndsAt` plus the grace period then in
  force). Later plan or policy changes never move existing dates. Assignments
  made before TD-5 stay open-ended.
- **State.** Subscription responses include a server-computed `state`:
  `OPEN_ENDED`, `ACTIVE`, `GRACE`, `EXPIRED` or `ENDED`. Grace and expiry
  describe the subscription only. They never change `School.status`;
  pausing, suspending and closing remain separate audited actions.
- **Renewal.** `POST .../subscription/renew` ends the current assignment and
  creates a new one for the same active plan, starting at the later of now and
  the current `termEndsAt`. Audited as `PLATFORM_SUBSCRIPTION_RENEWED`.
- **Policy.** One platform-wide record: `gracePeriodDays` (0 to 90),
  `reminderDaysBeforeExpiry` and `reminderDaysBeforeGraceEnd` (up to 5 unique
  values each), `remindOnExpiryDay` and `graceReminderIntervalDays` (1 to 90
  or `null`). Grace reminders require a grace period. No new permission was
  added: reading uses Subscriptions read and changing uses plan update.
- **Processing.** The API process runs a subscription processor every 15
  minutes. For current subscriptions with a term it queues `IN_APP`
  notifications through the existing notification queue, keyed
  `platform-subscription:{subscriptionId}:{kind}:{value}` so repeats are
  idempotent. Recipients are members with an active membership, an active
  account and an active school-wide `school_admin` grant. Only `ACTIVE`
  schools receive reminders. When `graceEndsAt` passes it sets
  `expiryRecordedAt` once and writes a system `PLATFORM_SUBSCRIPTION_EXPIRED`
  audit event with no actor. No email or SMS is sent, and reminder text names
  the plan and dates only, never an amount or payment.
- **Permissions.** Under TD-5 the runtime map was reconciled with the approved
  Milestone 1 target policy: `PLATFORM_OWNER` keeps `platform.plans.read` and
  `platform.subscriptions.read` only, and `PLATFORM_ADMINISTRATOR` gains
  `platform.plans.deactivate`.
- **Migration (terms).** `20261113110000_subscription_terms_and_policy` is additive:
  nullable columns, a single-row policy table and check constraints. It must
  be applied, after separate approval, before deploying code that reads these
  columns.

### Payments, revenue, account settings and support contacts (TD-5)

Project-owner delegated decisions, not jointly approved.

| Endpoint | Authorization | Behavior |
| --- | --- | --- |
| `GET /platform/payments` | `platform.payments.read` (Owner, Administrator) + recent MFA | Recorded payments, newest received first; `includeVoided=true` adds voided records; optional `schoolId`. |
| `POST /platform/payments` | `platform.payments.record` (Administrator) + recent MFA; CSRF | Records a payment actually received: `schoolId`, optional `subscriptionId` (must belong to the school), `amountMinor` (1 to 2,000,000,000 minor units), ISO `currency`, `receivedOn` (not in the future) and `reference`. Audited as `PLATFORM_PAYMENT_RECORDED`. |
| `POST /platform/payments/{paymentId}/void` | `platform.payments.record` + recent MFA; CSRF | Requires a `reason`. Voided records are kept and excluded from revenue; voiding twice returns `409`. Audited as `PLATFORM_PAYMENT_VOIDED`. |
| `GET /platform/revenue?months=1..36` | `platform.payments.read` + recent MFA | Monthly totals of non-voided payments per currency, by UTC received month. Currencies are never combined or converted. |
| `GET /platform/me/profile` | `platform.profile.self.read` (Owner, Administrator, Analyst); MFA not required | The caller's own email (read-only), `contactPhone` and `themePreference`. |
| `PATCH /platform/me/profile` | `platform.profile.self.update` + recent MFA; CSRF | Updates only the caller's own `contactPhone` and `themePreference`. Email changes are not supported. Audited as `PLATFORM_ACCOUNT_PROFILE_UPDATED` with field names only, never the phone number. |
| `GET /platform/support-contacts` | `platform.settings.support.read` (Owner, Administrator, Analyst) + recent MFA | Platform-wide support email, phone, HTTPS website and hours. |
| `PUT /platform/support-contacts` | `platform.settings.support.update` (Administrator) + recent MFA; CSRF | Replaces the support contacts. Audited as `PLATFORM_SUPPORT_CONTACTS_UPDATED`. |

Revenue is defined only as the sum of these recorded, non-voided payments.
Plan details, subscription assignments and school fee records are never
counted. Personal account settings are stored on the platform assignment and
are separate from platform support contacts. `PLATFORM_SECURITY_ADMINISTRATOR`
and `PLATFORM_SUPPORT` hold no new permissions, because their runtime rollout
is not approved.

**Audit search (TD-5).** `GET /platform/audit-events` also accepts `search`
(case-insensitive match on event type, with spaces read as underscores, or on
request ID), `eventType`, `outcome`, `actorUserId`, `from` and `to` (UTC
calendar days, inclusive). Filters only narrow the role's allowlist: an event
type outside it returns no rows. Totals and pagination reflect the filtered
result.

Migration `20261113120000_platform_payments_profile_support` is additive and
must be applied, after separate approval, before deploying this code.

## Audit

Platform writes and TOTP enrollment/verification successes are coupled to
`SecurityAuditEvent` writes in the same database transaction as the mutation.
MFA failures are recorded without the submitted code, password, factor secret,
or other request payload. Audit metadata contains identifiers, status
transitions, and changed field names only. `GET /platform/audit-events`
returns only `PLATFORM_` events with no school foreign-key scope and does not
include school student or financial records.

For local development, generate a fresh 32-byte key with
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`
and store it only in the developer's ignored local environment file. The
placeholder in `.env.example` is intentionally invalid and must be replaced.

## Example request and responses

Create school request:

```json
{
  "name": "Mwangaza Ridge Academy",
  "contactPhone": "+254700000001",
  "planId": "c465a4e4-64ab-4db2-9d9e-b6d63045a0fe",
  "registration": {
    "ownership": "PRIVATE",
    "schoolType": "DAY",
    "county": "Nairobi",
    "subCounty": "Westlands",
    "physicalLocation": "Example location",
    "ownerOrSponsor": "Mwangaza Education Trust",
    "headteacherFullName": "Jane Example",
    "headteacherPhone": "+254700000002",
    "primaryContactPerson": "John Example",
    "primaryContactPhone": "+254700000003",
    "regulatory": {
      "status": "PENDING"
    }
  }
}
```

The create response preserves the School metadata response:

```json
{
  "data": {
    "id": "c465a4e4-64ab-4db2-9d9e-b6d63045a0fe",
    "name": "Example School",
    "contactEmail": null,
    "contactPhone": null,
    "status": "SUSPENDED",
    "createdAt": "2026-10-20T00:00:00.000Z",
    "updatedAt": "2026-10-20T00:00:00.000Z"
  }
}
```

Platform summary:

```json
{
  "data": {
    "schools": { "ACTIVE": 2, "SUSPENDED": 1, "CLOSED": 0 },
    "activePlans": 0,
    "activeSubscriptions": 0
  }
}
```

Common errors use the existing API envelope. Relevant codes include
`UNAUTHENTICATED`, `FORBIDDEN`, `PLATFORM_MFA_REQUIRED`,
`INVALID_MFA_CODE`, `TOO_MANY_ATTEMPTS`, `SCHOOL_NOT_FOUND`,
`PLAN_NOT_FOUND`, `PLAN_INACTIVE`, `VALIDATION_FAILED`, `CONFLICT`, and
`INVALID_TRANSITION`.

## Administrative security review

| Threat | Implemented control | Remaining risk |
| --- | --- | --- |
| School administrator elevates to platform authority | Platform assignment is separate from school memberships/roles; no public grant or role-update route exists. | Out-of-band provisioning/revocation must be tightly controlled and independently reviewed. |
| Password-only compromise | Every platform operation requires recent session-bound TOTP; enrollment rechecks the current password; MFA attempts are rate-limited and audited. | TOTP is phishing-resistant only to a limited degree; WebAuthn/passkeys were not selected. |
| Factor-secret database exposure | AES-256-GCM encrypted TOTP secrets, key supplied out of band, secret omitted from audit/logging, one-time secret response and replay-step prevention. | Compromise of both database and encryption key exposes factors. Key rotation/recovery must revoke sessions and re-enroll. |
| Cross-tenant data exposure via platform endpoints | Platform routes return lifecycle/plan/subscription metadata and aggregate counts only; no student/financial queries, impersonation, or downloads exist. | School contact fields are visible to platform admins as onboarding metadata. |
| Unauthorized/inconsistent lifecycle changes | Server-side platform + MFA gate, validated transitions, school-row lock, transactionally coupled audit, no destructive cascade. | PostgreSQL concurrency and constraint behavior still needs verification against a disposable non-production database. |
| Suspension leaves background work active | Queue claiming excludes suspended/closed schools; existing data is retained and work resumes on activation. | Already claimed provider calls cannot be recalled; there is no worker pause protocol for future schedulers yet. |
| Subscription state implies unapproved billing behavior | Catalog and assignment history are metadata only and do not enforce access or report payment state. | Pricing, billing, expiry, trials, and enforcement remain undefined and intentionally unimplemented. |

The migration must be reviewed before use. No PostgreSQL integration database
or production service was accessed for this implementation.
