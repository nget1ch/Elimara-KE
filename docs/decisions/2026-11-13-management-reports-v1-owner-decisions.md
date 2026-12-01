# Management Reports v1 project-owner decisions

> **STATUS: PROJECT-OWNER-APPROVED POLICY DECISIONS — NOT JOINT API,
> ARCHITECTURE, OR PERMISSION APPROVAL.** Recorded 2026-11-13 by explicit
> instruction from the Elimara project owner. Amended 2026-11-17 to record
> interim contract decisions TD6-1 to TD6-16 and an implementation
> authorization table approved by the project owner under TD-6; see
> "Interim contract decisions under TD-6" below. The project owner's personal
> name is not recorded in the repository. This decision record does not
> authorize application implementation, permission activation, schema
> changes, migrations, or production operations.
>
> **DIRECTION REVISED 2026-11-17.** The project owner revised the direction:
> School Owner oversight comes from operational records, and Headteacher
> commentary is optional. The decisions below are preserved unchanged as
> history. Their status under the revised direction (retained, revised, or
> superseded) is recorded in
> [Reassessment under the 2026-11-17 direction revision](#reassessment-under-the-2026-11-17-direction-revision). Further
> implementation under the implementation authorization table is paused.

## Context and authority

Developer A is unavailable. The project owner authorized this documentation task and explicitly approved
the following Management Reports v1 product and policy decisions. The
decisions may guide proposal refinement and technical design, but do not by
themselves approve shared API contracts or replace the backend/database
review assigned to Developer A. The narrow TD-6 exception is separately
recorded in the collaboration workflow.

The interim delegation is recorded as
[TD-6 in the collaboration workflow](../workflows/collaboration.md#td-6-management-reports-v1-interim-delegation).
TD-6 was amended on 2026-11-17 to allow individually approved, bounded
technical decisions and conditional Management Reports v1 implementation.
The amendment is not joint approval and does not approve any technical detail
by itself. Its scope, gates, exclusions, and review condition are recorded in
the collaboration workflow. These A–G decisions remain project-owner policy
decisions only.

## Approved project-owner decisions

### A. Management Reports v1 scope

- V1 is whole-school reporting only.
- V1 has no branch-level reports or branch breakdowns.
- School-wide authorization must be explicit.
- Branch-limited grants do not confer school-wide access.
- School access must never be inferred from branch membership.

### B. Leadership and visibility

- Owner-only users may access submitted reports, not drafts.
- Headteacher-only users may access submitted school reports and their own
  drafts.
- Dual-role users may access their own drafts through their Headteacher author
  capability.
- Owner privileges do not independently expose drafts.
- No user may access another Headteacher's draft merely because they hold an
  Owner role.
- Self-acknowledgement is prohibited and must be enforced server-side using
  authenticated actor identity.

These are approved product visibility and acknowledgement policies. The M4
general additive-permission rule, API DTOs, enforcement design, and permission
grants are not thereby approved.

### C. Reporting periods

- ISO weeks run Monday through Sunday.
- Monthly periods use calendar months.
- A school-local timezone is required.
- Do not assume UTC or Kenya time.
- Period validation remains blocked until an authoritative timezone/calendar
  source is approved and available. No School timezone field or source is
  assumed to exist.

### D. Draft revisions and submission

- Draft revisions are append-only.
- Submitted reports are immutable in v1.
- Submission freezes exactly the revision identified at submission.
- Submitted reports cannot be edited or resubmitted in v1.

### E. Idempotency

- The project owner approves 30-day retention for idempotency-key digests,
  request fingerprints, and stored outcomes as a project policy decision.
- Same-key/same-request retries replay the original outcome during retention.
- Same-key/different-request retries conflict.
- Expired keys must not silently permit duplicate report submissions.
- Backend persistence, transaction atomicity, response storage, and enforcement
  remain subject to technical and privacy review; this policy decision does
  not claim an existing system guarantee.

### F. Clarification recovery

- Preserve original reports, clarification requests, responses, and history.
- Do not fabricate responses or silently transfer authorship.
- Recovery or unanswered closure requires an explicitly authorized actor, a
  reason, and an audit event.
- Automatic reassignment remains disabled.
- The exact recovery permission, actor scope, API, and implementation remain
  subject to authorization and backend review. This decision does not create
  or grant a permission.

### G. Notifications and Owner decisions

- Notifications remain disabled in v1 until recipient policy, templates,
  access, and deduplication are approved.
- `reports.management.decide` remains deferred and unapproved.
- The acknowledgement permission does not authorize an Owner approval or
  decision workflow.

## Interim contract decisions under TD-6

Recorded 2026-11-17 by explicit instruction from the Elimara project owner.
Each decision below is an **interim project-owner-delegated decision under
[TD-6](../workflows/collaboration.md#td-6-management-reports-v1-interim-delegation)**.
None is a joint developer approval. Developer A is unavailable and has not
reviewed, consented to, or approved any of them; Developer A's later review
remains mandatory.

Each decision approves a **contract** item only. It does not by itself
authorize implementation: implementation also requires the other contract
items it depends on, an approved data model, the separate permission
authorization, and — for creation and submission — an approved authoritative
school-local timezone/calendar source. No decision below creates, activates,
or grants a permission or role, changes the schema, or authorizes a
migration. The contract text is in the
[API contract proposal](2026-11-17-management-reports-v1-api-contract-proposal.md).

### TD6-1. Pagination: offset with totals

- **Decision:** Management Reports v1 collection endpoints use the existing
  API convention: `limit` (default 25, range 1–100) and `offset` (from 0)
  query parameters, and `meta: { limit, offset, total }`. No cursor
  pagination in v1.
- **Rationale:** consistency with the implemented collection APIs; no new
  pagination mechanism to design, review, or secure.
- **Scope:** the draft list, submitted-report list, and revision-history
  endpoints. Ordering stays deterministic, and visibility and tenant filters
  apply before counting and paging, so `total` never counts records the
  caller may not see.
- **Required tests:** limit/offset bounds and defaults; deterministic
  ordering; totals that exclude drafts, other authors' drafts, and other
  schools' records.
- **Remaining review:** query efficiency of the counts (Developer A).

### TD6-2. Period reservation at submission

- **Decision:** a reporting period is reserved only when a report is
  successfully submitted, not when a draft is created. Multiple private drafts
  may exist for the same school, report type, and period. Uniqueness of
  submitted reports per `(school, reportType, periodKey)` is enforced at
  submission.
- **Non-disclosure:** a draft never causes a conflict, so no create or revise
  request can reveal that another author's private draft exists. Submitting
  when another report for that period is already submitted returns
  `409 REPORT_PERIOD_ALREADY_SUBMITTED`, which states only that the period
  has a submitted report and includes no report ID, author, or content.
- **Rationale:** avoids exposing private drafts through uniqueness conflicts
  and avoids an abandoned or inactive author's draft blocking a period.
- **Scope:** create, revise, and submit contracts. Concurrent submissions
  must be serialized by a database uniqueness constraint, not an in-memory
  check.
- **Required tests:** multiple drafts for one period; concurrent submissions
  where exactly one succeeds; the conflict response carries no draft or
  author data; drafts never conflict.
- **Remaining review:** constraint and transaction design (Developer A).
  Drafts left after a period is submitted cannot be submitted; whether and how
  such drafts may be discarded is not decided by this record.

### TD6-3. Acknowledgement eligibility

- **Decision:** only an explicitly authorized Owner-side reader may
  acknowledge a submitted report. The server requires explicit, active,
  school-wide grants of both `reports.management.read` and
  `reports.management.acknowledge` for the authenticated actor, and never
  infers authorization from a role name, presentation role key, or UI state.
  Self-acknowledgement remains prohibited (decision B).
- **Boundary:** this record creates no permission and grants none. Which
  roles receive these permissions is decided only through the separate
  permission authorization. Until then the endpoint refuses every caller.
- **Required tests:** both grants required; branch-limited grants refused;
  role names without grants refused; self-acknowledgement rejected for
  dual-role users.
- **Remaining review:** the permission matrix and grants (permission owners);
  enforcement (Developer A).

### TD6-4. Acknowledgement is a final read receipt

- **Decision:** in v1 an acknowledgement is a final read receipt. It cannot
  be reversed, repeated, or changed, and it is not an approval or decision.
  No Owner decision workflow is introduced; `reports.management.decide`
  stays deferred.
- **Contract effect:** acknowledging an `ACKNOWLEDGED` report returns
  `409 REPORT_INVALID_TRANSITION` (an idempotent same-key retry still replays
  the original outcome during retention).
- **Required tests:** second acknowledgement refused; no reversal route;
  replay returns the original response without a second audit event.
- **Remaining review:** state-transition enforcement (Developer A).

### TD6-5. Idempotency key format

- **Decision:** adopt the Finance convention: an `Idempotency-Key` header of
  1–128 printable ASCII characters (`!` to `~`); a missing or invalid key
  returns `400 IDEMPOTENCY_KEY_REQUIRED`.
- **Preserved:** the approved 30-day retention (decision E), same-key/
  same-request replay, same-key/different-request `409 IDEMPOTENCY_CONFLICT`,
  and raw-key protection (only a digest is stored).
- **Remaining review:** storage, transaction, and replay guarantees remain
  subject to Developer A's backend/database review and the privacy approver's
  review of stored outcomes.
- **Required tests:** key length and character bounds; replay; conflict; no
  raw key persisted.

### TD6-6. Acknowledgement authorization

Approved by the project owner on 2026-11-17. Consolidates TD6-3 and TD6-4.

- **Decision:** acknowledging a submitted report requires explicit, active,
  school-wide grants of both `reports.management.read` and
  `reports.management.acknowledge` for the authenticated actor. Authorization
  is never inferred from a role name, presentation role key, or UI state.
  Acknowledgement is a final read receipt: no reversal, repetition, or change,
  and no Owner decision workflow (`reports.management.decide` stays
  deferred).
- **Boundary:** no permission is created, activated, or granted to any role.
  Until the separate permission authorization, the endpoint refuses every
  caller.
- **Scope:** the acknowledgement endpoint only.
- **Rationale:** acknowledgement is an Owner-side read receipt; requiring the
  read grant as well ensures only an authorized reader of the report can
  acknowledge it.
- **Required tests:** each grant alone is refused; both grants succeed;
  branch-limited grants and role names without grants are refused; a second
  acknowledgement returns `409 REPORT_INVALID_TRANSITION`; no reversal route
  exists.
- **Outstanding reviews:** permission matrix and grants (permission owners);
  enforcement (Developer A, later).

### TD6-7. Drafts remaining after submission (superseded drafts)

Approved by the project owner on 2026-11-17.

- **Decision:** when a report for a school, report type, and period is
  successfully submitted, every other draft for that same school, type, and
  period becomes `SUPERSEDED` in the same transaction. Superseded drafts and
  all their revisions are preserved, never deleted. They are read-only, cannot
  be revised or submitted, and are visible only to their original author
  through the Headteacher author capability (`read` + `draft.write` and
  authorship). No other user, including Owners, can see them.
- **Contract effect:** `SUPERSEDED` is a draft status shown only to the
  author in the draft list, draft detail, and the author's revision history.
  Revising one returns `409 REPORT_INVALID_TRANSITION`; submitting one returns
  `409 REPORT_PERIOD_ALREADY_SUBMITTED`. Neither response, nor any other
  response, reveals that another author's draft exists or was superseded.
- **Concurrency and transactions:** one transaction performs, in order: the
  conditional transition of the submitting draft (`DRAFT` with the expected
  revision → `SUBMITTED`), freezing that revision; the insert or update that
  is guarded by a database uniqueness constraint on submitted reports per
  `(schoolId, reportType, periodKey)`; the conditional transition of every
  other `DRAFT` for that period to `SUPERSEDED`; the audit events; and the
  idempotency outcome. If any step fails, the whole transaction rolls back and
  nothing is superseded, recorded, or audited. Draft revisions and submissions
  use conditional updates on the draft row (`status = DRAFT` and the expected
  revision), so a revision racing with supersession either lands first and is
  kept, or fails with `409 REPORT_INVALID_TRANSITION`. Two simultaneous
  submissions for one period therefore produce exactly one submitted report;
  the other returns `409 REPORT_PERIOD_ALREADY_SUBMITTED` and its draft ends
  `SUPERSEDED`. The uniqueness constraint is the final guard; application
  checks alone are not sufficient.
- **Scope:** draft list, draft detail, revise, submit, and revision history.
- **Rationale:** preserves every author's work and history without silent
  deletion or disclosure, and keeps one authoritative report per period.
- **Required tests (disposable non-production PostgreSQL for the concurrency
  cases):** concurrent submissions yield one success; losing and other drafts
  become `SUPERSEDED` with revisions intact; revise and submit of a
  superseded draft fail with the stated codes; a revision racing supersession
  never lands after it; non-authors, including Owners and other Headteachers,
  see nothing; no response discloses another author's draft.
- **Outstanding reviews:** isolation level, lock ordering (to avoid
  deadlocks), and constraint design (Developer A, later; a data-model decision
  is required before persistence is implemented).

### TD6-8. Route scope and authenticated identity

Finalized under the project owner's 2026-11-17 authorization.

- **Decision:** the nine routes in the
  [API contract proposal](2026-11-17-management-reports-v1-api-contract-proposal.md)
  under `/api/v1/schools/{schoolId}/reports/management`, with the static
  `/drafts` routes registered before `/{reportId}`; no discard, delete,
  reversal, clarification, decision, export, or branch route. Every request is
  authenticated through the existing session middleware; the path
  `schoolId` is a selector, not authority. The actor comes only from the
  authenticated session; request bodies and queries that contain
  `schoolId`, `branchId`, `actorUserId`, `createdBy`, `submittedBy`,
  `acknowledgedBy`, timestamps, status, or revision visibility selectors are
  rejected by strict schemas. `POST` and `PATCH` require CSRF validation.
- **School-wide authorization and branch isolation:** each route checks the
  exact permissions with the existing school-wide permission middleware,
  which counts only active grants with no branch. No route accepts a branch
  parameter. Branch-limited grants and branch membership never satisfy a
  check. Every query is constrained by `schoolId` from the authorized path.
- **Required tests:** forged selectors and cross-school IDs; branch-only grants
  refused; identity fields in bodies rejected; CSRF enforced; route ordering.
- **Outstanding reviews:** enforcement (Developer A, later).

### TD6-9. Visibility for Owners, Headteachers, and dual-role users

Finalized under the project owner's 2026-11-17 authorization; applies
decision B.

- **Decision:** drafts (`DRAFT` or `SUPERSEDED`) and their revisions require
  `read` + `draft.write` and authorship by the authenticated actor. Submitted
  and acknowledged reports require `read`. Earlier draft revisions of a
  submitted report are returned only to its author with `draft.write`; other
  readers receive only the frozen submitted revision. Owner-only users never
  see drafts. A dual-role user sees only their own drafts, through the
  Headteacher author capability. A different author's draft is
  indistinguishable from a missing report (`404 MANAGEMENT_REPORT_NOT_FOUND`).
  Visibility filters apply before counting and paging.
- **Required tests:** Owner-only, Headteacher-only, and dual-role matrices;
  another Headteacher's draft hidden; totals exclude hidden records; an
  author who loses `draft.write` loses access to earlier revisions.
- **Outstanding reviews:** permission grants (permission owners).

### TD6-10. Self-acknowledgement prevention

Finalized under the project owner's 2026-11-17 authorization; applies
decision B.

- **Decision:** inside the acknowledgement transaction, the server compares
  the authenticated actor's user ID with the report's stored submitter ID and
  rejects a match with `409 REPORT_SELF_ACKNOWLEDGEMENT`, even for a
  dual-role user holding both grants. No role label or `primaryRoleKey` is
  used. If no other authorized acknowledger exists, the report stays
  unacknowledged.
- **Required tests:** dual-role self-acknowledgement rejected; another
  authorized user succeeds; the comparison uses stored data, not the request.

### TD6-11. Concurrency and transactions

Finalized under the project owner's 2026-11-17 authorization, as a contract.

- **Decision:** revise and submit require `expectedRevision`;
  acknowledgement requires `expectedStateVersion`. Every state change is a
  conditional database write, guarded by database constraints where
  uniqueness is involved, and commits in one transaction with its audit
  events and idempotency outcome. A failed check, constraint violation, or
  audit failure rolls back the whole operation and returns an error, never a
  partial success. Stale preconditions return `409 REPORT_REVISION_CONFLICT`
  or `409 REPORT_STATE_CONFLICT`.
- **Outstanding reviews:** isolation level, locking, and constraint design
  (Developer A, later; requires the data-model decision).

### TD6-12. Error codes and non-disclosure

Finalized under the project owner's 2026-11-17 authorization.

- **Decision:** the existing envelope `{ error: { code, message, requestId,
  issues? } }` and these codes: `400 VALIDATION_FAILED`, `400 INVALID_JSON`,
  `400 IDEMPOTENCY_KEY_REQUIRED`, `401 UNAUTHENTICATED`,
  `403 FORBIDDEN`, `403 CSRF_VALIDATION_FAILED`, `404 SCHOOL_NOT_FOUND`,
  `404 MANAGEMENT_REPORT_NOT_FOUND`, `409 REPORT_INVALID_TRANSITION`,
  `409 REPORT_REVISION_CONFLICT`, `409 REPORT_STATE_CONFLICT`,
  `409 REPORT_PERIOD_ALREADY_SUBMITTED`, `409 REPORT_SELF_ACKNOWLEDGEMENT`,
  `409 IDEMPOTENCY_CONFLICT`, `413 PAYLOAD_TOO_LARGE`,
  `503 REPORT_CALENDAR_UNAVAILABLE`, and `500 INTERNAL_ERROR`. Missing,
  other-school, other-author, and wrong-status records all return the same
  `404 MANAGEMENT_REPORT_NOT_FOUND`. Conflict responses carry no report ID,
  author, or content of a record the caller cannot see.
- **Required tests:** each code; identical responses for missing and hidden
  records.

### TD6-13. Audit events and redaction

Finalized under the project owner's 2026-11-17 authorization.

- **Decision:** event names `MANAGEMENT_REPORT_DRAFT_CREATED`,
  `MANAGEMENT_REPORT_DRAFT_REVISION_CREATED`,
  `MANAGEMENT_REPORT_DRAFT_SUPERSEDED` (one per superseded draft, actor = the
  submitting user), `MANAGEMENT_REPORT_SUBMITTED`,
  `MANAGEMENT_REPORT_ACKNOWLEDGED`, `MANAGEMENT_REPORT_DRAFT_LIST_VIEWED`,
  `MANAGEMENT_REPORT_DRAFT_VIEWED`, `MANAGEMENT_REPORT_LIST_VIEWED`,
  `MANAGEMENT_REPORT_VIEWED`, and `MANAGEMENT_REPORT_REVISIONS_VIEWED`.
  State-change events are written in the same transaction as the change;
  read events follow the existing report-read audit pattern. Metadata holds
  only identifiers, report type, revision numbers, and status transitions:
  never report content, revision text, filters, or narrative text. Idempotent
  replays create no new event. Denied attempts follow the existing
  security-event policy without revealing record existence.
- **Required tests:** each event written; no content in any event; replays
  write none; rollback writes none.
- **Outstanding reviews:** transactional audit implementation (Developer A,
  later).

### TD6-14. Report content validation and limits (interim)

Finalized under the project owner's 2026-11-17 authorization as **interim
technical bounds**; the designated privacy/governance approver may tighten
them and must confirm them before submission is enabled.

- **Decision:** `content` is a strict object with exactly the field names in
  the main proposal §5 for its `reportType`: weekly `overallProgress`,
  `academicDevelopments`, `operationalDevelopments`, `mattersForOwner`,
  `actionsTaken`, `supportRequested`; monthly `academicSummary`,
  `staffingOverview`, `majorAchievements`, `significantChallenges`,
  `correctiveActions`, `outstandingRisks`, `nextMonthPriorities`,
  `mattersForOwner`, `supportRequested`. The optional weekly staffing
  overview is excluded from v1. Each value is a plain-text string, stored and
  returned as text (never rendered as HTML), with leading and trailing
  whitespace trimmed, at most 4,000 characters, and no control characters
  other than line breaks and tabs. Drafts may omit fields or leave them empty.
  Submission requires every field for the type to be non-empty.
  The existing 1 MB request limit still applies (`413 PAYLOAD_TOO_LARGE`).
- **Rationale:** bounded, minimal narrative content; student, guardian,
  employee-level, safeguarding, and disciplinary details remain prohibited by
  policy, which validation cannot fully enforce.
- **Required tests:** unknown and mismatched fields rejected; limits and
  character rules; drafts may be partial; submission requires all fields.
- **Outstanding reviews:** privacy/governance approval of the field set,
  limits, submit requirements, and retention (approver to be designated).

### TD6-15. Pagination consistency

Finalized under the project owner's 2026-11-17 authorization; applies TD6-1.

- **Decision:** all three collections use `limit` (1–100, default 25),
  `offset` (0 or more, default 0), and `meta: { limit, offset, total }`.
  Ordering: drafts by `updatedAt` descending then ID descending; submitted
  reports by `submittedAt` descending then ID descending; revisions by
  revision number descending. The only filter is `reportType`; period filters
  stay blocked until the calendar source is approved.
- **Required tests:** bounds, defaults, ordering, and visibility-filtered
  totals.

### TD6-16. Idempotency replay and duplicate-submission prevention

Finalized under the project owner's 2026-11-17 authorization, as a contract;
applies decision E and TD6-5.

- **Decision:** create, revise, submit, and acknowledge require an
  `Idempotency-Key`. The key is scoped by school, operation, and
  authenticated actor; only a digest is stored. The fingerprint covers the
  method, canonical route, body, and concurrency precondition. During the
  30-day retention, after authentication and authorization and before state
  validation, a same-key/same-fingerprint retry returns the original committed
  status and response without re-running the mutation or writing an audit
  event; a different fingerprint returns `409 IDEMPOTENCY_CONFLICT`. The
  outcome is stored atomically with the mutation; failed or rolled-back
  requests store nothing. After expiry, a reused key is a new attempt, and
  duplicate submissions remain impossible because of submitted-period
  uniqueness, the `expectedRevision` precondition, and terminal states.
- **Required tests:** replay, conflict, expiry, concurrent same-key requests,
  no raw key stored, and no duplicate after expiry.
- **Outstanding reviews:** storage, cleanup, and concurrent-replay design
  (Developer A, later); privacy approver review of stored response content.

### Implementation authorization

> **Paused 2026-11-17** by the direction revision. This table authorized work
> for the original mandatory workflow; it does not authorize the redesigned
> feature. See [the reassessment](#reassessment-under-the-2026-11-17-direction-revision).

On 2026-11-17 the project owner authorized implementation, under TD-6, of
individually specified and recorded items. Applying the gates already in
TD-6:

| Work | Status |
| --- | --- |
| Pure policy rules: visibility (TD6-9), self-acknowledgement (TD6-10), acknowledgement authorization and finality (TD6-6), state transitions and supersession rules (TD6-7), as functions with focused unit tests | **Authorized for implementation under TD-6.** |
| Request and response schemas and DTO mapping: routes (TD6-8), errors (TD6-12), content validation (TD6-14, interim bounds), pagination (TD6-15), idempotency-key format (TD6-5) | **Authorized for implementation under TD-6.** |
| Route handlers using the exact permission checks, against a store interface with an in-memory test fake only; not mounted in the running server | **Authorized for implementation under TD-6.** |
| Audit event constants and redaction helpers (TD6-13) | **Authorized for implementation under TD-6.** |
| Persistence model, uniqueness constraints, transactions, idempotency storage, migration (TD6-7, TD6-11, TD6-16) | **Requires a separate data-model authorization**, review, and separate approval to apply any migration. |
| Permission catalog entries and role grants | **Requires the separate permission authorization.** Until then every route refuses every caller. |
| Enabling create and submit (period validation) | **Requires an approved school-local timezone/calendar source.** Until then both return `503 REPORT_CALENDAR_UNAVAILABLE`. |
| Final content field set, limits, submit requirements, retention | **Requires the privacy/governance safeguard** before submission is enabled. |
| Mounting routes in the running API, frontend screens | Not authorized until persistence and permissions exist. |
| Clarification, recovery, notifications, Owner decisions | Not authorized. |

Before any delegated implementation is treated as complete, the project owner
must identify the interim reviewer required by TD-6; otherwise the review is
recorded as outstanding. Developer A's later review remains mandatory.

## Permission and implementation boundary

The following proposed identifiers remain unapproved and inactive:

- `reports.management.read`
- `reports.management.draft.write`
- `reports.management.submit`
- `reports.management.acknowledge`
- `reports.management.clarify`
- `reports.management.respond`
- `reports.management.decide` (deferred)

This project-owner decision does not add catalog entries or assign role
grants. A separate explicit implementation authorization is required for
permission-catalog changes. Before any such change is implemented, verify the
role grants, server authorization middleware, tenant and branch boundaries,
and focused authorization tests. Do not grant all seven permissions to either
leadership role.

## Approval status and remaining review

- The decisions in sections A–G are approved by the project owner only, as
  product/policy requirements.
- TD6-1 to TD6-16 are interim contract decisions approved by the project
  owner under TD-6 (TD6-8 to TD6-16 finalized under the owner's 2026-11-17
  authorization). They approve contract items. Implementation is authorized
  only for the items marked as authorized in the implementation authorization
  table. None is Developer A's review or approval.
- No shared Management Reports API contract or technical architecture has
  been approved jointly.
- M4 and M7 in the School Leadership Roles proposal remain maintainer
  decisions, not joint approvals. The whole-school-only rule above is a
  separate project-owner-approved Management Reports v1 policy decision; it
  does not approve M7 as shared architecture.
- Developer A has not reviewed or approved these decisions and is not
  represented as consenting. Developer A's backend, persistence, transaction,
  audit, and database review remains outstanding.
- Under the normal collaboration policy, both developers review and approve
  shared API/DTO, visibility, permission-matrix, and school/branch contract
  changes. TD-6 is a limited exception only for Management Reports v1 items
  individually approved and recorded by the project owner; it is not joint
  approval, does not waive Developer A's later review, and does not approve
  the proposal wholesale.
- Permission owners must resolve T1/T2 and any role grants. Their identities
  are not specified in the current repository.
- The project owner must designate the governance/calendar and privacy
  approvers where required. No such person is named or represented as having
  approved.
- Period validation remains blocked until an authoritative timezone/calendar
  source is approved and available. Permission activation/grants and
  migration application remain blocked pending their separate approvals.
  Runtime implementation may proceed only for individually approved items
  within TD-6. Notifications and Owner decisions remain disabled/deferred as
  specified in the Management Reports proposal.

## Reassessment under the 2026-11-17 direction revision

Recorded 2026-11-17 by explicit instruction from the Elimara project owner,
under TD-6, as documentation and architecture alignment only. The direction
and its principles are in
[§0 of the Management Reports proposal](../api/management-reports-proposal.md#0-direction-operational-records-first-revised-2026-11-17).
This reassessment is project-owner direction, not joint approval; Developer A
has not reviewed or approved it. No decision above is deleted or rewritten.

Status meanings:

- **Retained:** the principle remains valid and is a reusable input for
  optional commentary or operational oversight.
- **Revised:** part remains valid; the part tied to mandatory reporting does
  not.
- **Superseded:** existed only to serve the mandatory reporting workflow and
  no longer applies.

**No status here re-approves anything.** Retained and revised items were
approved for the original workflow. Applying them to a redesigned commentary
or oversight feature requires a fresh, explicitly recorded project-owner
approval, and the TD-6 gates and Developer A's later review still apply.

### Project-owner policy decisions A–G

| Decision | Status | Reason |
| --- | --- | --- |
| A. Whole-school scope; explicit school-wide authorization; branch grants never confer school-wide access | **Retained** | Applies equally to commentary and to oversight reads. Whether oversight needs branch breakdowns from operational records is a new, open scope decision. |
| B. Visibility (Owner-only, Headteacher-only, dual-role) and self-acknowledgement prohibition | **Retained** | Private drafts and author-only access remain valid for commentary. Self-acknowledgement applies only if acknowledgement is kept. |
| C. Reporting periods (ISO weeks, calendar months, school-local timezone, no UTC/Kenya assumption) | **Revised** | No mandatory cadence. The timezone and calendar requirements still apply, and now also to time windows in operational oversight. |
| D. Append-only draft revisions; immutable once submitted | **Retained** | Applies to commentary once shared. "Submission" wording is reconsidered with the commentary design. |
| E. 30-day idempotency retention, replay, conflict | **Revised** | Retained for commentary mutations. "Expired keys must not permit duplicate report submissions" assumed one report per period and no longer applies. |
| F. Clarification recovery | **Superseded** as a workflow | The Owner–Headteacher clarification loop belonged to mandatory reports. Its guardrails (no fabricated responses, no silent authorship transfer) remain general principles. |
| G. Notifications disabled; `reports.management.decide` deferred; acknowledgement is not a decision | **Retained** | No reminders or overdue notices for optional commentary. |

### Interim contract decisions TD6-1 to TD6-16

| Decision | Status | Reason |
| --- | --- | --- |
| TD6-1 Offset pagination with totals | **Retained** | General collection convention. |
| TD6-2 Period reservation; one submitted report per school, type, and period | **Superseded** | Commentary is not a per-period deliverable. Any per-period limit would be a new decision. |
| TD6-3 Acknowledgement eligibility | **Revised** | Valid only if acknowledgement of commentary is kept. It can never mean the Owner reviewed operational data, and its absence never affects oversight. |
| TD6-4 Acknowledgement is a final read receipt | **Revised** | As TD6-3. |
| TD6-5 Idempotency-key format | **Retained** | General convention. |
| TD6-6 Acknowledgement authorization | **Revised** | As TD6-3. |
| TD6-7 Superseded drafts | **Superseded** | A consequence of TD6-2. |
| TD6-8 Routes and authenticated identity | **Revised** | Session-derived identity, strict schemas, CSRF, school-wide checks, and no branch parameter are retained. The nine-route set is superseded. |
| TD6-9 Visibility | **Retained** | Applies to private commentary drafts. |
| TD6-10 Self-acknowledgement prevention | **Retained** | Conditional on acknowledgement being kept. |
| TD6-11 Concurrency and transactions | **Revised** | Preconditions and transactional audit are retained; the submission uniqueness constraint is superseded. |
| TD6-12 Error codes and non-disclosure | **Revised** | The envelope and non-disclosure are retained. `REPORT_PERIOD_ALREADY_SUBMITTED` is superseded; `REPORT_CALENDAR_UNAVAILABLE` applies only if commentary is tied to periods. |
| TD6-13 Audit events and redaction | **Revised** | No content in audit is retained. The event list is reconsidered; `MANAGEMENT_REPORT_DRAFT_SUPERSEDED` is superseded. |
| TD6-14 Content fields and limits | **Revised** | The weekly and monthly field sets are **superseded**: they restate operational information, which the direction prohibits. The plain-text, length, and control-character bounds are retained as candidates. The rule requiring every field before submission is superseded. |
| TD6-15 Pagination consistency | **Revised** | The mechanism is retained; ordering by `submittedAt` belonged to submitted reports. |
| TD6-16 Idempotency replay and duplicate prevention | **Revised** | Replay is retained for commentary mutations; duplicate-submission prevention through period uniqueness is superseded. |

### Implementation authorization and Slice 1

- The 2026-11-17 implementation authorization table is **paused**. It
  authorized work for the mandatory workflow and does not authorize the
  redesigned feature.
- The Slice 1 code in `apps/api/src/modules/management-reports/` is kept
  unchanged, unmounted, and unused. It registers no permission and touches
  no persistence. Its school-wide permission check, visibility,
  self-acknowledgement, non-disclosing error, audit-redaction, idempotency-key,
  and plain-text validation logic are candidates for reuse. Its submission
  planning, superseded-draft handling, period-key schemas, weekly and monthly
  field schemas, and required-field check serve the superseded workflow.
  Whether to adapt, freeze, or remove it is a fresh decision.

### Decisions requiring fresh project-owner approval

- Whether optional commentary exists, and its shape and scope.
- Whether acknowledgement of commentary is kept, and whether any cadence
  survives as an optional tag.
- Re-adoption, for the redesigned feature, of each retained or revised item.
- The disposition of the Slice 1 code.
- Authority for cross-module operational oversight. This lies outside TD-6
  (Management Reports v1 only) and the modules are owned by Developer A, so it
  needs joint approval or a new explicit project-owner delegation.
- Owner oversight data sources and their permissions, with the permission
  owners (T1/T2) and Developer A.
