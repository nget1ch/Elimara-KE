# School Management Reports API

> **DIRECTION REVISED 2026-11-17 — OPERATIONAL RECORDS FIRST.** By explicit
> instruction of the Elimara project owner, the School Owner's oversight comes
> from operational records captured in Elimara, not from mandatory
> Headteacher reports. Headteacher commentary becomes optional and
> supplementary. See [§0](#0-direction-operational-records-first-revised-2026-11-17),
> which governs where it conflicts with §§1–11. The mandatory-reporting
> design in §§1–11 is kept below, unchanged except for status notes, as the
> historical record. This is documentation and architecture alignment only:
> it is project-owner direction under TD-6, not joint approval, and
> Developer A has not reviewed or approved it. It authorizes no
> implementation.

**Status before the 2026-11-17 direction revision (historical): PROPOSED —
the technical/API/permission contract is not approved wholesale.** The project owner approved the v1 product/policy decisions
recorded in
[`2026-11-13-management-reports-v1-owner-decisions.md`](../decisions/2026-11-13-management-reports-v1-owner-decisions.md).
The amended interim
[TD-6](../workflows/collaboration.md#td-6-management-reports-v1-interim-delegation)
allows itemized project-owner-delegated technical decisions and conditional
implementation within its narrow scope. It is not joint approval, and this
proposal does not itself approve any technical detail.

**Approval status at a glance**

- **Project-owner-approved policy:** the v1 product and policy decisions in
  the linked decision record (A–G).
- **Interim delegated technical decisions:** on 2026-11-17 the project owner
  approved TD6-1 to TD6-7 under TD-6 and authorized the remaining bounded v1
  contract items to be finalized (TD6-8 to TD6-16). The final v1 contract
  and its implementation authorization table are in the
  [owner decision record](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6);
  **where this proposal differs, that record governs.** This is
  project-owner authority, not joint approval or Developer A's review.
- **Developer A review pending:** backend, persistence, schema, transaction,
  audit, and security implementation review. Developer A is unavailable and
  has not consented to or approved this proposal.
- **Other approvals pending:** designated governance/calendar and privacy
  approvers, plus permission owners for permission-matrix and grant decisions.
- **Still blocked:** permission activation/grants, period validation without
  an approved authoritative school timezone/calendar source, clarification
  recovery without a separately approved actor/permission, notifications,
  Owner decisions, migration application, and any technical/API item not
  individually approved.

## 0. Direction: operational records first (revised 2026-11-17)

Recorded 2026-11-17 by explicit instruction from the Elimara project owner,
within the existing
[TD-6](../workflows/collaboration.md#td-6-management-reports-v1-interim-delegation)
delegation, as documentation and architecture alignment only. It is
project-owner direction, not joint approval; Developer A has not reviewed or
approved it. It authorizes no code, route, permission, schema, or migration.

### 0.1 Principles

1. **Operational records are the primary source.** The School Owner
   understands the state of the school through the records staff already
   capture in Elimara's operational modules (admissions and students,
   attendance, timetable, assessments and results, finance, staff, library,
   school configuration), consolidated through authorized, school-scoped
   reads.
2. **Owner oversight does not depend on Headteacher submissions.** No Owner
   view, figure, or alert waits for, or is gated by, a Headteacher report,
   submission, acknowledgement, or period close. There is no mandatory weekly
   or monthly report.
3. **Headteacher commentary is supplementary and optional.** A Headteacher
   may add context, explanations, or recommendations. Commentary is never
   required, never a deliverable with a deadline, and never the only place a
   fact is recorded.
4. **Missing commentary never makes oversight incomplete.** The Owner
   dashboard is complete when it shows the operational records the Owner is
   authorized to see. Absent commentary is not shown as overdue, missing, or
   failed, and never blocks access to operational information.
5. **No duplicate modules or duplicate entry.** Oversight reads from the
   module that owns each record. It creates no second store of enrollment,
   attendance, results, finance, or staffing figures and never asks staff to
   re-enter figures a module already holds. Commentary must not restate
   operational figures as its content.
6. **Gaps are data-quality and visibility issues, never filled in.** When
   records are missing or incomplete (for example, registers not taken,
   assessments without results, unreconciled payments, or a module the school
   does not use yet), oversight says so. It never estimates or infers a value,
   shows a missing value as zero, or substitutes narrative for a missing
   record. "Not recorded", "not visible to you", and "module not in use" are
   distinct states.

### 0.2 Module relationship

| Component | Responsibility | Does not |
| --- | --- | --- |
| Operational modules | Capture and manage school activities; own their records, validation, permissions, and audit. | Depend on the Owner portal or on commentary. |
| School Owner portal | Consolidates school-wide oversight from operational records the Owner is explicitly authorized to read, with data-quality and visibility status beside each figure. | Write operational records, perform Headteacher operations, or depend on commentary for completeness. |
| Headteacher portal | Manages daily school operations through the operational modules; may optionally add leadership context. | Produce a mandatory report for the Owner or re-enter figures for the Owner. |
| Optional management commentary | Supplements operational records with optional context, explanations, and recommendations. | Replace, override, or restate operational records; gate the Owner's view; act as an approval or decision. |

Oversight reads follow the rules for every school read: authenticated
actor, active membership, explicit school-wide grants for school-wide views,
branch-limited grants never conferring school-wide access, non-disclosing
errors, and no Platform Super Admin access to school data. Which operational
sources the Owner may read is decided through the permission process (T1/T2
in the
[leadership roles proposal](../architecture/school-leadership-roles-proposal.md)),
never inferred from the Owner role name.

### 0.3 Effect on this proposal and existing decisions

- §§2–3 describe a mandatory Headteacher reporting workflow: weekly and
  monthly reports, required fields, one submitted report per period, and
  superseded drafts. That workflow is **superseded as a direction**; the text
  is preserved as history.
- The decision-by-decision reassessment (retained, revised, superseded) is in
  the [owner decision record](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#reassessment-under-the-2026-11-17-direction-revision). **Existing
  approvals do not authorize the redesigned feature.** Retained items are
  reusable inputs that need fresh project-owner approval before they apply to
  optional commentary or operational oversight.
- Further implementation under the 2026-11-17 implementation authorization
  table is paused. The Slice 1 code in
  `apps/api/src/modules/management-reports/` is kept unchanged, unmounted, and
  unused; adapting or removing it is a separate decision.
- The routes, permissions, DTOs, and errors in §§4–9 must not be implemented
  as written.

### 0.4 Optional commentary: candidate constraints (not approved)

If optional commentary is pursued, these are candidates for a fresh
project-owner decision:

- Commentary belongs to the school, optionally tagged with a time window or
  an operational area. It is not tied to a mandatory reporting period: no
  per-period uniqueness, deadlines, overdue states, or reminders.
- Commentary may refer to operational views but stores no copied figures; the
  Owner reads live operational data beside it.
- Carried over as candidates from the earlier decisions: private drafts,
  append-only revisions, immutability once shared, self-acknowledgement
  prohibition (if acknowledgement is kept), school-wide authorization and
  branch isolation, non-disclosing errors, content-free audit, and plain-text
  bounds.
- Commentary never contains student-, guardian-, or employee-level,
  safeguarding, medical, or disciplinary details.

### 0.5 Inspection required before implementing automatic oversight

No oversight implementation begins until these are inspected and the
findings recorded:

1. **Operational modules and APIs.** For each module in `apps/api/src/modules`
   (admissions and students, attendance, timetable, assessments, finance,
   staff, library, communication, schools, reports), record the records it
   holds, the read endpoints and aggregates available, their permission keys
   and scope, their document status (several API documents remain proposals
   pending joint review), and whether date windows depend on a school-local
   timezone, which the School model does not have.
2. **Existing Owner dashboard sources.** The Owner/Director dashboard
   (`apps/web/src/config/owner-director-dashboard.ts` and its page) and
   `GET /schools/{schoolId}/reports/dashboard`, which requires
   `reports.dashboard.read` plus three source permissions. Record what is
   reused and what is unavailable. The listed unavailable capabilities
   include "Weekly/monthly Headteacher submissions", which reflects the
   superseded direction and needs a later, separately authorized code change.
3. **Existing Headteacher functionality.** The Principal/Headteacher dashboard
   and the operational workflows Headteachers already perform, to confirm what
   is captured in-system and avoid duplicate entry.
4. **Missing data and genuine gaps.** Separate (a) data that exists but has
   no authorized aggregate read, (b) data no module captures yet, and (c) data
   a school has not entered. Known examples in the
   [role dashboard integration requirements](../development/role-dashboard-integration-contract.md)
   include enrollment and retention aggregates, academic outcome summaries,
   and an Owner matters feed. Each gap is a proposal for its owning module,
   not a reason to collect it through commentary.
5. **Data-quality signals.** Per source, define how completeness and
   freshness are measured from records (for example, registers expected
   versus taken) and how the distinct missing and not-visible states are
   presented.
6. **Authorization, tenant isolation, and branches.** The derived Owner
   baseline (T1, pending confirmation) denies several record-level keys and
   relies on reports for oversight; confirm which aggregate reads oversight
   needs. Confirm that every oversight read uses explicit school-wide grants,
   that branch-limited grants never yield school-wide figures, and whether
   multi-branch schools need branch breakdowns (a new scope decision;
   decision A excluded them for reports).
7. **Ownership and authority.** The operational modules, the reports module,
   and `packages/database` are owned by Developer A. Cross-module oversight
   lies outside TD-6, which covers Management Reports v1 only. It requires
   joint approval or a new, explicit project-owner delegation.

### 0.6 Decisions requiring fresh project-owner approval

- Whether optional commentary exists at all, and its shape (§0.4).
- Whether acknowledgement of commentary is kept; whether any weekly or
  monthly cadence survives as an optional tag.
- Re-adoption of each item marked *retained* or *revised* in the
  [reassessment](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#reassessment-under-the-2026-11-17-direction-revision).
- The disposition of the Slice 1 code: adapt, keep frozen, or remove.
- The authority for operational oversight work outside TD-6 (§0.5 item 7).
- The Owner oversight data sources and their permissions, with the
  permission owners (T1/T2) and Developer A.

## 1. Scope and existing APIs

This proposal covers Headteacher-authored weekly/monthly reports and
School-Owner oversight of submitted reports. It does not replace the existing
school source reports.

The existing Phase 10 report routes provide on-demand summaries and
paginated source records. They do not persist management reports or support
report submissions, acknowledgements, clarifications, or Owner decisions.
The existing report DTOs remain a proposal pending joint review or an
itemized approval under TD-6; see
[`reports.md`](reports.md). The existing notifications API is a recipient's
own inbox, not a report feed; see [`notifications.md`](notifications.md).

The Owner and Headteacher permission baseline is still pending confirmation
(T1) in the
[`school leadership roles proposal`](../architecture/school-leadership-roles-proposal.md).
None of the permission identifiers below exists in the current catalog or
is granted by this proposal. The project-owner decisions do not activate or
grant any permission.

## 2. Original mandatory reporting workflow (superseded direction)

> **Superseded as a direction on 2026-11-17 (§0).** Owner oversight no longer
> depends on this workflow. The text below is preserved as the historical
> design; parts of it are candidates for optional commentary, as recorded in
> the [reassessment](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#reassessment-under-the-2026-11-17-direction-revision).

1. A Headteacher creates a weekly or monthly draft for a school reporting
   period, edits it while it is a draft, and submits it.
2. The server validates the period, content, authorization, and uniqueness
   before submission. A submitted report is immutable.
3. An authorized School Owner reads submitted reports and history, then
   acknowledges a report or requests clarification.
4. An authorized Headteacher responds to an open clarification. The Owner may
   then acknowledge the report or request further clarification.
5. Owner decisions or directions are a separate, optional extension. They are
   excluded from the initial contract until the governance model defines their
   authority, effect, visibility, and lifecycle.

An acknowledgement means “read and acknowledged”; it is not approval of the
report's contents, an operational instruction, or an authorization to change
school records. Owner actions do not edit or submit Headteacher reports.

### Proposed report lifecycle

Append-only draft revisions, freezing the exact submitted revision, and the
v1 prohibition on editing or resubmitting submitted reports are
project-owner-approved policy requirements. The transition implementation
below remains subject to technical and backend review.

```text
DRAFT (revision n) -> DRAFT (revision n+1)
                   -> SUPERSEDED (another draft for the period was submitted;
                                  read-only, author-only, preserved; TD6-7)
                   -> SUBMITTED (freezes current revision)
                        -> ACKNOWLEDGED
                        -> CLARIFICATION_REQUESTED
                             -> CLARIFICATION_RESPONDED
                                  -> ACKNOWLEDGED
                                  -> CLARIFICATION_REQUESTED
                             -> CLARIFICATION_CLOSED_UNANSWERED
                                  -> ACKNOWLEDGED
                                  -> CLARIFICATION_REQUESTED
```

- A new draft starts at revision 1. Each successful draft edit creates a new,
  immutable revision; it does not overwrite prior revision content.
- Only the draft author may edit or retrieve draft revisions, subject to the
  visibility rules below. No other user may read a draft or its prior
  revisions.
- Submission must identify the current revision. The transaction freezes
  exactly that revision; the submitted content is never overwritten.
- In v1, submitted reports cannot be edited or resubmitted. A correction or
  amendment requires a separately approved workflow that preserves the
  submitted revision.
- Only an unacknowledged report in `SUBMITTED`,
  `CLARIFICATION_RESPONDED`, or (after an approved recovery closure)
  `CLARIFICATION_CLOSED_UNANSWERED` can be acknowledged or receive another
  clarification request.
- Only the report author may respond to an open clarification. A response is
  stored as a separate, append-only clarification response; it never replaces
  the frozen report content.
- Permit at most one open clarification per report. A response closes that
  request and moves the report to `CLARIFICATION_RESPONDED`. The Owner may
  then acknowledge it or create a new clarification record. Prior requests
  and responses remain in history.
- If an inactive author cannot respond, a separately authorized administrator
  may, only after the recovery authority and permission are approved, close
  the clarification as `CLOSED_UNANSWERED`. This is not a response and does
  not change report authorship. The report enters
  `CLARIFICATION_CLOSED_UNANSWERED`, from which an authorized Owner may
  acknowledge it or request a new clarification. Automatic reassignment is
  disabled.
- Acknowledgement is terminal. Invalid or stale transitions return a
  conflict. State changes and their audit records are transactional.

**Project-owner-approved period requirements:** `WEEKLY` uses ISO-8601 week
keys (`YYYY-Www`), Monday through Sunday; `MONTHLY` uses a calendar-month key
(`YYYY-MM`). A school-local timezone is required; UTC and Kenya time must not
be assumed. The precise calendar source and technical validation remain
unapproved. The server computes date-only period boundaries; clients cannot
submit arbitrary start/end dates.

Period boundaries, the current reporting date, and period closure must use an
approved school-local timezone. The School model currently has no timezone
field, and this proposal does not assume one or fall back silently to UTC.
This additional recommendation is not part of the project-owner approval:
drafts may be created for the current or a closed period, but not a future
period, and submission is permitted only after the final date has closed in
the approved school timezone. The governance/calendar approver must review
these closure and future-period rules. Until the authoritative
timezone/calendar source is approved and available, period validation and
submission are blocked.
Reject invalid ISO week/year combinations and invalid month numbers. The
timezone decision must specify daylight-saving and calendar-boundary behavior
even if the initial schools do not observe daylight-saving changes.

Period reservation is **PROJECT-OWNER APPROVED UNDER TD-6** ([TD6-2](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)): a
period is reserved only when a report is successfully submitted. Multiple
private drafts may exist for the same school, report type, and period, so
draft creation never conflicts and cannot reveal another author's draft.
Uniqueness of submitted reports is enforced at submission by a database
constraint, not an in-memory check, so concurrent submissions resolve to
exactly one success. A later submission for an already submitted period
returns `409 REPORT_PERIOD_ALREADY_SUBMITTED` with no report ID, author, or
content. The uniqueness key is school-wide: `(schoolId, reportType,
periodKey)`; a different branch cannot submit a second report for the same
school period. Whether drafts left after a period is submitted may be
discarded is not decided.

If a draft author becomes inactive, preserve the draft and all revisions but
make it read-only and unavailable to other Headteachers. Do not silently
transfer authorship. Draft recovery or reassignment is outside this proposal
and requires a separately approved action and audit policy.

If the report author becomes inactive while a clarification is open, preserve
the submitted report and all clarification history. Do not fabricate a
response, change report authorship, or silently transfer response authority.
These recovery guardrails are project-owner-approved policy; the exact actor,
permission, and implementation are not approved.
The Owner may raise an out-of-band recovery request, but cannot execute
recovery solely through an
Owner grant. A separately authorized administrator must perform any approved
recovery action. The proposed v1 recovery action is an explicit closure
without response, recorded as `CLOSED_UNANSWERED`; reassignment of response
authority is excluded. No route or permission for recovery is proposed as
available in v1. Until the responsible administrator, authority, permission,
reason requirements, and audit behavior are approved, the clarification
remains open and the report cannot progress through that clarification path.

### Visibility and dual-role behavior

These visibility and self-acknowledgement requirements are project-owner
approved. Their permission mapping and server/API implementation remain
subject to the reviews in §11.

- **Owner-only user:** may read submitted reports only; Owner access never
  grants draft or prior-draft-revision visibility.
- **Headteacher-only user:** may read submitted school reports and their own
  drafts and draft revisions, subject to the approved read and author
  permissions. They may not read another Headteacher's draft.
- **Dual-role user:** may read their own drafts only through their separately
  authorized Headteacher author capability. Their Owner capability never
  grants draft visibility, including drafts authored by another Headteacher.
  Holding an Owner role does not permit reading another Headteacher's draft.
- After submission, otherwise-authorized Owners and school-wide Headteachers
  may read the frozen submitted revision and report history. Earlier draft
  revisions remain limited to the author.
- The server must reject acknowledgement when the authenticated actor's user
  ID equals the report's `submittedBy.userId`, even if the actor also has
  Owner acknowledgement permission. Do not use role labels or
  `primaryRoleKey` for this check. If no other authorized Owner is available,
  the report remains unacknowledged.
- An inactive author's submitted report remains immutable and visible to
  otherwise authorized users. An inactive author cannot edit drafts or
  respond to clarifications. Any recovery closure is blocked until its
  authorization and audit policy are approved.

## 3. Original minimum content (superseded direction)

> **Superseded as a direction on 2026-11-17 (§0).** Several of these fields
> (academic summary, staffing overview, achievements, challenges) restate
> information that belongs in operational modules, which §0.1 prohibits as
> duplicate entry. The plain-text and privacy bounds remain useful candidates
> for optional commentary.

Content is authored by the Headteacher. It must not be populated from
unrelated endpoints or presented as a verified metric. Each narrative field
is bounded plain text; the exact size limits and required-on-submit rules need
contract review. Free-text validation cannot guarantee that authors omit
personal or sensitive information; the content policy, access rules, and
training remain necessary safeguards.

### Weekly

- Overall school progress.
- Significant academic developments.
- Significant operational developments.
- Matters requiring Owner attention.
- Actions already taken.
- Support or decisions requested from the Owner.
- A concise staffing overview may be considered only without employee names,
  individual performance details, or HR/disciplinary records.

### Monthly

- Academic progress summary, without student-level marks or identifiers.
- Staffing overview, without employee-level records.
- Major achievements and significant challenges.
- Corrective actions taken.
- Outstanding institutional risks.
- Priorities for the next month.
- Matters requiring Owner attention and support or decisions requested.

Enrollment/retention and financial summaries are intentionally excluded from
the initial content contract. The Owner baseline does not authorize student
record reporting and the Headteacher baseline does not authorize the existing
finance report. These summaries may be added only after their aggregate
sources, minimum fields, and source permissions are separately approved.
Staffing content must remain aggregate and non-identifying. Safeguarding,
disciplinary, medical, student, guardian, and individual employment details
must not be put into report narratives; any such workflow needs its own
restricted policy and access controls.

## 4. Proposed routes

All paths are under `/api/v1`. `{schoolId}` is a selector, never authority.
All mutations require the existing authenticated session and CSRF protection.
The server must authorize every operation using active membership, approved
permissions, and server-derived scope.

| Method and path | Proposed behavior |
| --- | --- |
| `POST /schools/{schoolId}/reports/management` | Create a `DRAFT`; body contains `reportType`, `periodKey`, and type-specific `content`. |
| `GET /schools/{schoolId}/reports/management` | List reports visible to the caller, with bounded pagination and allowlisted period/type filters. |
| `GET /schools/{schoolId}/reports/management/{reportId}` | Read an authorized report, including its permitted clarification history. |
| `GET /schools/{schoolId}/reports/management/{reportId}/revisions` | Retrieve revisions allowed by the caller's visibility. |
| `PATCH /schools/{schoolId}/reports/management/{reportId}` | Create a new draft revision; requires `expectedRevision`. |
| `POST /schools/{schoolId}/reports/management/{reportId}/submit` | Submit and freeze the current draft revision; requires `expectedRevision`. |
| `POST /schools/{schoolId}/reports/management/{reportId}/acknowledgement` | Record the Owner's acknowledgement; body requires `expectedStateVersion`. |
| `POST /schools/{schoolId}/reports/management/{reportId}/clarifications` | Create an Owner clarification request; body requires `expectedStateVersion`. |
| `POST /schools/{schoolId}/reports/management/{reportId}/clarifications/{clarificationId}/response` | Record the Headteacher's response to an open request; body requires `expectedStateVersion`. |

Every mutation requires an `Idempotency-Key` header as specified in §9.
No v1 route is proposed for inactive-author recovery or clarification closure.
No client-supplied `branchId` is accepted. For a school with multiple
branches, v1 still produces one whole-school report per type and period; it
does not create branch reports or branch breakdowns. Only authorized
school-wide grants qualify. A branch-limited grant does not authorize these
school-wide routes, and membership in a branch never implies school-wide
access. The server must not provide platform-wide access.

## 5. Proposed DTOs

These are illustrative shapes, not shared types. Responses use explicit DTO
mapping, opaque IDs, ISO-8601 UTC timestamps, and the repository's existing
`{ data }` / `{ data, meta }` conventions, subject to joint review or
itemized approval under TD-6.

### Create or edit a draft

```json
{
  "reportType": "WEEKLY",
  "periodKey": "2026-W46",
  "content": {
    "overallProgress": "Text",
    "academicDevelopments": "Text",
    "operationalDevelopments": "Text",
    "mattersForOwner": "Text",
    "actionsTaken": "Text",
    "supportRequested": "Text"
  }
}
```

For monthly reports, `reportType` is `MONTHLY`, `periodKey` is `YYYY-MM`, and
`content` contains `academicSummary`, `staffingOverview`, `majorAchievements`,
`significantChallenges`, `correctiveActions`, `outstandingRisks`,
`nextMonthPriorities`, `mattersForOwner`, and `supportRequested`.

Draft updates use the same type-specific content and an `expectedRevision`
value. The server rejects unknown fields, a report-type/content mismatch,
invalid periods, and stale revisions. Each successful update creates a
retrievable immutable snapshot. Drafts may be incomplete; submit validates
required fields and freezes exactly the revision named by
`expectedRevision`.

### Report summary/detail

```json
{
  "data": {
    "id": "opaque-report-id",
    "reportType": "WEEKLY",
    "period": {
      "key": "2026-W45",
      "startDate": "2026-11-02",
      "endDate": "2026-11-08"
    },
    "status": "SUBMITTED",
    "revision": 2,
    "stateVersion": 2,
    "submittedRevision": 2,
    "createdBy": { "userId": "opaque-user-id" },
    "createdAt": "2026-11-02T08:00:00.000Z",
    "submittedBy": { "userId": "opaque-user-id" },
    "submittedAt": "2026-11-09T08:30:00.000Z",
    "updatedAt": "2026-11-09T08:30:00.000Z",
    "acknowledgement": null,
    "clarifications": [],
    "content": {}
  }
}
```

`stateVersion` is a proposed monotonic concurrency value, initialized to 1
when the report is created and incremented on each report lifecycle
transition. For a draft, `submittedRevision`, `submittedBy`, and
`submittedAt` are null.
`createdBy` and `createdAt` identify the draft owner. An acknowledgement, when
present, contains only `acknowledgedBy: { userId }` and `acknowledgedAt`.
Each clarification contains its ID, requester user ID and timestamp, bounded
message, status, and (when answered) responder user ID, response timestamp,
and bounded response. These actor IDs and timestamps are the minimum
attribution proposal; do not include email addresses or unrelated staff
profile fields. Do not include internal audit metadata.

The revisions endpoint returns revision number, author user ID, creation
timestamp, and the snapshot content. It follows the visibility rules in §2:
the draft owner may see all of their revisions; Owner-only users see no draft
revisions; a dual-role user sees their own draft revisions only through their
Headteacher author capability. After submission, an Owner or other authorized
Headteacher sees only the frozen submitted revision. Earlier draft snapshots
are not visible to non-authors.

An illustrative revision response is:

```json
{
  "data": [
    {
      "revision": 1,
      "createdBy": { "userId": "opaque-user-id" },
      "createdAt": "2026-11-02T08:00:00.000Z",
      "content": {}
    }
  ],
  "meta": { "limit": 25, "offset": 0, "total": 1 }
}
```

### History

Pagination is **PROJECT-OWNER APPROVED UNDER TD-6** ([TD6-1](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)): use the
existing offset convention with totals. Accept `limit` (default 25, range
1–100), `offset` (default 0), `reportType`, and inclusive ISO date-only
`periodFrom` and
`periodTo` filters over the computed reporting interval. Reject invalid dates
and `periodFrom > periodTo`; include a report when its computed period
intersects the requested inclusive interval. Return summary DTOs and
`meta: { limit, offset, total }`. Order deterministically by computed period
start descending, then report ID descending. Apply visibility and tenant
predicates before counting and pagination, so `total` counts only visible
records. Revision history uses the same offset convention. The period filters
and period ordering depend on computed periods and stay blocked until the
timezone/calendar source is approved.

### Owner acknowledgement and clarification

- Acknowledgement request: `{ "expectedStateVersion": 2 }`; response includes
  `acknowledgedBy: { userId }`, `acknowledgedAt`, the current report status,
  and incremented `stateVersion`. The server compares the authenticated
  actor's user ID with `submittedBy.userId` and rejects self-acknowledgement.
- Clarification request:
  `{ "message": "...", "expectedStateVersion": 2 }`; response includes the
  clarification ID, `OPEN` status, `requestedBy: { userId }`, and
  `requestedAt`, plus the incremented `stateVersion`.
- Clarification response:
  `{ "message": "...", "expectedStateVersion": 3 }`; response includes
  `RESPONDED` status, `respondedBy: { userId }`, `respondedAt`, and the
  incremented `stateVersion`.
- The proposed recovery closure is not a v1 endpoint. If separately approved,
  it must be an explicit, authorized administrator action with a required
  reason; it records `CLOSED_UNANSWERED`, increments `stateVersion`, preserves
  all prior history, and does not create a response or change report
  authorship.
- Clarification and response messages are bounded plain text. Their exact
  limits and retention rules need approval.

Decision DTOs and allowed decision types are intentionally unspecified. A
decision record must not be represented as an unstructured instruction until
the governance model defines its authority, scope, status, visibility, and
relationship to Headteacher operations.

There is no decisions endpoint in the v1 route proposal. The suggested
`reports.management.decide` identifier remains unapproved and deferred under
§6 and §11.

## 6. Proposed permissions

The following are **suggested identifiers only**. They are not in the current
permission catalog, are not approved, and must not be added or granted based
on this proposal.

The current reports catalog instead defines `reports.dashboard.read`,
`reports.students.read`, `reports.attendance.read`,
`reports.academics.read`, `reports.finance.read`, `reports.staff.read`, and
`reports.exports.generate`. These are source-report/export permissions, not
management-report workflow permissions. The catalog also defines
`communication.notifications.read`; this proposal neither requests nor grants
it.

| Proposed permission identifier | Intended operation | Proposed role |
| --- | --- | --- |
| `reports.management.read` | List and read submitted reports; read own drafts for Headteacher history. | School Owner and Headteacher, subject to scope. |
| `reports.management.draft.write` | Create and edit own drafts. | Headteacher only. |
| `reports.management.submit` | Submit a complete report. | Headteacher only. |
| `reports.management.acknowledge` | Acknowledge a submitted report. | School Owner only. Eligibility is **PROJECT-OWNER APPROVED UNDER TD-6** ([TD6-3](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)): an explicitly authorized Owner-side reader holding explicit school-wide grants of both `read` and `acknowledge`; never inferred from a role name. No grant is authorized. |
| `reports.management.clarify` | Request clarification. | School Owner only. |
| `reports.management.respond` | Respond to a clarification request. | Headteacher only. |
| `reports.management.decide` | Deferred; no v1 endpoint or action. | Not assigned; unapproved pending a separate governance decision. |

Every identifier in this table is absent from the current permission catalog
and is a suggestion only. The existing `reports.*` keys cover source reports
and exports; none authorizes management-report actions. The existing
`communication.notifications.read` key is not included in this proposal and
must not be granted for this workflow.

Every action must be checked server-side against the exact permission and
scope; a role label, active landing role, UI visibility, or
`primaryRoleKey` is not authorization. Report permissions do not imply
student, staff, finance, assessment, export, notification, or operational
permissions.

The leadership proposal records M4 as a maintainer decision, not joint
approval. Its additive-permission rule remains subject to the required joint
approval before it is relied on by this contract. The proposal is that active
school-wide grants are additive and that the server does not role-switch based
on the UI. The self-acknowledgement prohibition is a separate server-side
business rule: compare the authenticated actor ID with the report submitter
ID, never a frontend role label. The project owner approved the prohibition
and dual-role visibility policy in the linked owner decision record. The
fallback when no other authorized Owner is available remains a decision for
review before implementation. Owner approval does not approve M4's general
additive-permission contract. Permission identifiers, role mappings, and
grants require the permission approval process, including resolution of
T1/T2. Permission-catalog changes require separate explicit implementation
authorization and verification of role grants, authorization middleware, and
focused tests. Catalog entries alone do not grant permissions.

## 7. Tenant isolation and privacy

- Resolve the active user and membership from the authenticated session.
  Treat the path `schoolId` only as a selector and verify membership and the
  exact approved permission on every request.
- Derive the report scope from trusted server-side grants. Never accept a body
  `schoolId`, role name, or branch selector as proof of authority.
- V1 is whole-school only, including for schools with multiple branches. This
  product scope is approved by the project owner; the shared API and
  authorization contract remains subject to the required review.
  Exactly one whole-school report is created per report type and period; it
  contains no branch-level reports or branch breakdowns.
- Require the relevant active school-wide grant for every v1 list, detail,
  revision, and mutation request. A branch-limited grant, branch membership,
  or selected branch does not authorize a school-wide report. Do not infer
  school-wide access from branch membership or a leadership role name.
- School-wide grants do not authorize any future branch-scoped route. Branch
  reports, branch comparisons, and branch inheritance require a separate
  approved scope contract and tests.
- Include `schoolId` in every persistence lookup and relationship. Enforce
  school-consistent references and the period uniqueness rule transactionally.
- Return the established non-disclosing `404` for inaccessible schools and
  report IDs. Do not reveal whether another school's report or a private draft
  exists.
- Require the relevant permission for each read and mutation, including
  clarification messages and optional decisions. Keep Owner access oversight
  only; do not grant Headteacher operational permissions to Owners.
- Keep school APIs and permissions in the school tenant plane. Do not add a
  Platform Super Admin route, permission, bypass, or cross-school report view.
- Keep report content aggregate and minimal. Do not query or embed student,
  guardian, employee, payment, safeguarding, or disciplinary records to
  manufacture report fields.
- Apply request-size limits, strict DTO validation, bounded pagination, and
  rate limits. Redact report and clarification text from logs and audit
  metadata.

## 8. Audit and notification proposals

### Audit

Use the existing school-scoped `SecurityAuditEvent` convention. Record each
successful state change in the same transaction as the report/clarification
change. Proposed event types:

- `MANAGEMENT_REPORT_DRAFT_CREATED`
- `MANAGEMENT_REPORT_DRAFT_REVISION_CREATED`
- `MANAGEMENT_REPORT_SUBMITTED`
- `MANAGEMENT_REPORT_ACKNOWLEDGED`
- `MANAGEMENT_REPORT_CLARIFICATION_REQUESTED`
- `MANAGEMENT_REPORT_CLARIFICATION_RESPONDED`
- `MANAGEMENT_REPORT_CLARIFICATION_CLOSED` (only if recovery is approved)
- `MANAGEMENT_REPORT_DECISION_RECORDED` (only if approved)

Also record `MANAGEMENT_REPORT_LIST_VIEWED`,
`MANAGEMENT_REPORT_VIEWED`, and (when used)
`MANAGEMENT_REPORT_REVISION_VIEWED`. Include actor, school, request ID,
outcome, report ID where applicable, report type, revision number, and status
transition where appropriate. A recovery closure must additionally preserve
the authenticated administrator's identity, action timestamp, and approved
reason reference. The audit timestamp supplies action time.
Do not copy report content, revision content, clarification/response text,
student/staff details, filters, or decision text into audit metadata. Read
events record access only; do not turn audit metadata into a second report
store. Denials must not leak record existence; audit treatment of denied
attempts follows the approved security-event policy.

### Notifications

Notifications are disabled in v1 by project-owner decision and outside this
proposal. Do not add templates,
triggers, enqueue calls, or grants to `communication.notifications.read`.
That permission exists in the catalog, but notification read access and
leadership grants require separate approval. The existing notification
implementation has no active business templates or automatic triggers.
Report history and status are authoritative; no report action depends on
notification delivery. Any future notification feature requires a separate
recipient, permission, deduplication, privacy, and retention approval.

## 9. Validation, errors, and concurrency

Use the established API error envelope and Zod boundary validation. Proposed
responses:

| Status | Proposed use |
| --- | --- |
| `400 VALIDATION_FAILED` | Invalid report type, period key, content, filter, or pagination. |
| `401 UNAUTHENTICATED` | No valid authenticated session. |
| `403 FORBIDDEN` | The active school membership lacks the required permission. |
| `404 SCHOOL_NOT_FOUND` | School is inaccessible to the active membership. |
| `404 MANAGEMENT_REPORT_NOT_FOUND` | Report is inaccessible or not found; do not disclose cross-tenant existence. |
| `409 REPORT_PERIOD_ALREADY_SUBMITTED` | A submitted report already exists for that school/type/period (TD6-2); returned at submission only, with no report ID, author, or content. |
| `409 REPORT_INVALID_TRANSITION` | The requested action is invalid for the current state. |
| `409 REPORT_REVISION_CONFLICT` | A draft was changed since the caller read its revision. |
| `409 REPORT_STATE_CONFLICT` | A lifecycle action used a stale `expectedStateVersion`. |
| `409 IDEMPOTENCY_CONFLICT` | An idempotency key was reused with a different request. |
| `409 CLARIFICATION_ALREADY_OPEN` | A clarification is already open for the report. |
| `409 CLARIFICATION_ALREADY_RESPONDED` | The clarification already has a response. |
| `409 REPORT_SELF_ACKNOWLEDGEMENT` | The submitter attempted to acknowledge their own report. |
| `413 PAYLOAD_TOO_LARGE` | The request exceeds the approved body-size limit. |
| `500 INTERNAL_ERROR` | Unexpected failure, returned without internal details. |

Use conditional updates and database constraints for transitions, period
uniqueness, and draft revisions. The project owner approved retaining an
idempotency-key digest, request fingerprint, and committed HTTP
status/response for 30 days from the successful mutation as a policy decision
in the linked owner decision record. This is not an existing system guarantee.
Do not retain the raw key. The storage design, transaction guarantees, and
handling/protection of response content remain subject to backend and privacy
review.

During the 30-day window, scope the key by school, operation, and
authenticated actor. After authentication, authorization, and tenant checks,
a same-key/same-fingerprint retry returns the original committed status and
response without re-running the mutation or recording a second audit event.
Reusing a key with a different fingerprint returns
`409 IDEMPOTENCY_CONFLICT`. Persist the fingerprint and outcome atomically
with the state change. The fingerprint covers the method, canonical path,
request body, and any concurrency precondition such as `expectedRevision` or
`expectedStateVersion`. Validation/authentication failures and rolled-back
transactions do not create a committed idempotency outcome.

After 30 days, the idempotency record is expired and the key is no longer
replayable or reserved; a request using it is treated as a new attempt, not as
a replay. The server must re-check current authorization, current state, and
all mutation preconditions. Clients must not blindly retry expired mutations:
they should first read the report's current state and use a new key only for a
new logical action. This proposal does not claim the existing system provides
such retention or replay behavior.

Apply this to create, draft revision, submit, acknowledgement, clarification
request, and clarification response. After key expiry, submitted-period
uniqueness prevents a duplicate submission
(`409 REPORT_PERIOD_ALREADY_SUBMITTED`, TD6-2); submitted reports cannot be
resubmitted (`409 REPORT_INVALID_TRANSITION`); draft updates require the
current `expectedRevision` (`409 REPORT_REVISION_CONFLICT`); and
acknowledgement is a final read receipt (TD6-4). Clarification
requests, responses, and any separately approved recovery closure require the
current `expectedStateVersion`; a stale attempt returns
`409 REPORT_STATE_CONFLICT`. A distinct key while a clarification is open
returns `409 CLARIFICATION_ALREADY_OPEN`, and a second response returns
`409 CLARIFICATION_ALREADY_RESPONDED`. These state and uniqueness constraints
protect against duplicate mutations even after the replay record expires.
Within retention, idempotency replay occurs after authorization but before
current-state validation. State checks and audit events remain transactional.

Only one clarification may be open for a report. A response is allowed once,
by the active report author, and is appended to that clarification record; it
does not modify the submitted revision. After response or an approved
`CLOSED_UNANSWERED` recovery closure, the Owner may acknowledge or create a
new clarification record using the current `stateVersion`. Concurrent
requests are serialized; only one request can open at a time. A stale
`expectedStateVersion` prevents an expired retry from being mistaken for a
new clarification after the report has progressed.

## 10. Approval status and implementation ownership

The project owner approved the v1 product/policy decisions listed in
[`2026-11-13-management-reports-v1-owner-decisions.md`](../decisions/2026-11-13-management-reports-v1-owner-decisions.md).
Those approvals do not approve this API/technical contract or implementation.
M4 and M7 remain maintainer decisions, not joint approvals. Developer A's
review remains pending. Under amended TD-6, Developer B may implement only
frontend and backend items whose contracts and necessary technical decisions
have been explicitly approved and recorded under the delegation. No
permission-catalog change or grant is authorized here; those require separate
explicit implementation authorization and verification of role grants,
authorization middleware, and focused tests. Database changes and migration
application remain subject to the separate gates in TD-6.

Backend and database ownership remains with Developer A. TD-6 is a narrow
interim exception permitting Developer B to implement only the exact
Management Reports v1 contract and technical items individually approved
under that delegation; it does not transfer module ownership or represent
joint approval. Developer A's backend, persistence, transaction, audit, and
database review remains required when available. Any schema or migration
requires an explicitly approved data-model decision and review; applying a
migration requires separate explicit approval.
The project owner must designate governance/calendar and privacy approvers;
the permission owners for T1/T2 and role grants must also be identified. No
permission-catalog change, role grant, or migration application is authorized
by this proposal or the owner policy decisions.

Before backend work, tests must cover authorized and denied operations;
school-wide versus branch-limited grants; cross-school and forged-selector
isolation; Owner-only, Headteacher-only, and dual-role draft visibility;
self-acknowledgement by authenticated actor identity; immutable submission and
clarification behavior; inactive authors and approved recovery closure;
concurrent submissions for one period, revision updates, clarification requests, and
transitions; same-key replay, different-fingerprint conflicts, expired-key
retries, and duplicate protection after expiry; actor/timestamp attribution;
read and mutation audit events without content leakage; and safe errors. Use
disposable non-production PostgreSQL for isolation, uniqueness, concurrency,
and transaction tests.

## 11. Remaining decisions and approvals

The project owner has approved the product/policy decisions in the linked
record; those decisions are not joint API or architecture approval. M4 and M7
remain maintainer decisions, not joint approvals. Developer A's review is
pending; Developer B's preliminary review of the leadership proposal does not
approve this Management Reports contract. TD-6 permits conditional
implementation only for individually approved and recorded Management
Reports v1 items; all other details remain proposed or blocked.
The project owner must designate governance/calendar and privacy approvers;
permission owners for T1/T2 and grants are not named in the repository. No
approval by an unnamed role is assumed.

**Direction revision, 2026-11-17.** Section 0 supersedes the mandatory
reporting direction. The rows below and the summary that follows are kept as
the record of the original design; the
[reassessment](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#reassessment-under-the-2026-11-17-direction-revision) shows which
items are retained, revised, or superseded. None authorizes the redesigned
feature without fresh project-owner approval.

**Status update, 2026-11-17.** The rows below predate the final v1 contract
decisions TD6-1 to TD6-16 in the [owner decision record](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6); where a row
differs, the record governs. In summary:

- **Project-owner approved or finalized under TD-6 (contract):** pagination,
  period reservation at submission, acknowledgement authorization and
  finality, superseded drafts, idempotency-key format and replay, route scope
  and identity, school-wide authorization and branch isolation, visibility,
  self-acknowledgement prevention, concurrency and transaction contract,
  error codes, audit events and redaction, and interim content bounds.
- **Authorized for implementation under TD-6:** pure policy functions, request
  and response schemas, route handlers against a test-only fake store (not
  mounted), error mapping, and audit constants.
- **Still requiring safeguards:** privacy/governance confirmation of content
  fields, limits, submit requirements, and retention before submission is
  enabled; the interim reviewer the project owner must identify; Developer
  A's later backend/database review.
- **Requiring separate authorization:** the data model, persistence,
  constraints, idempotency storage, and migrations; permission catalog
  entries and role grants; an approved school-local timezone/calendar source
  for create, submit, and period filters.

| Decision required | Recommendation | Required approver(s) | Current approval status | Blocks |
| --- | --- | --- | --- | --- |
| Reporting timezone, calendar source, period closure, and future-period rules. | ISO weeks run Monday–Sunday; monthly periods are calendar months; require a school-local timezone and do not assume UTC or Kenya time. | Project owner designates the governance/calendar approver; Developer A for data/architecture review; API details may be approved item-by-item under TD-6. | ISO/monthly period and timezone requirements approved by the project owner; authoritative source, future-period/closure rules, and technical contract outstanding. | **Yes.** Period validation and submission timing cannot be implemented reliably without an approved and available timezone/calendar source. |
| Draft history, visibility, immutability, and retention. | Keep append-only revisions; freeze exactly the submitted revision. Owner-only users see submitted reports only; Headteachers see their own drafts; dual-role users see their own drafts only through Headteacher author capability. | Project owner may approve specific API items under TD-6; Developer A for persistence review; designated privacy approver for retention. | Visibility and immutability policy approved by the project owner; technical contract and retention details outstanding. | **Yes.** |
| Submitted report amendments or resubmissions. | Prohibit edits and resubmissions in v1. Preserve the submitted revision; any future amendment needs a separate append-only workflow. | Project owner under TD-6 for itemized v1 API details; a separate governance decision and contract approval for any future amendment. | V1 prohibition approved by the project owner; API lifecycle review outstanding. | **Yes** for the v1 lifecycle; future amendment features are separately blocked. |
| Multiple Headteachers, duplicate-period drafts, and inactive draft authors. | One submitted report per school/type/period, reserved at submission; multiple private drafts allowed; drafts remain author-only and become read-only if the author is inactive; no automatic author transfer. | Project owner under TD-6 for itemized API decisions; Developer A for concurrency and persistence review; designated governance/role decision owner for unresolved role policy. | **PROJECT-OWNER APPROVED UNDER TD-6** for period reservation at submission (TD6-2), as a contract decision only. Inactive-author handling, discarding superseded drafts, and implementation remain outstanding. | **Yes** for implementation. |
| M4 additive permissions and self-acknowledgement. | Owner privileges do not expose drafts; enforce self-acknowledgement rejection by comparing authenticated actor ID with `submittedBy.userId`. The general M4 additive-permission rule remains subject to joint approval. | Both developers for the shared role/API contract; permission owners for T1/T2 and role grants; governance decision owner designated by the project owner for any unresolved self-acknowledgement handling. | Draft-visibility and self-acknowledgement policies approved by the project owner. Acknowledgement eligibility (an explicitly authorized Owner-side reader) and finality (a final read receipt) are **PROJECT-OWNER APPROVED UNDER TD-6** (TD6-3, TD6-4) as contract decisions only. M4, grants, and technical enforcement outstanding. | **Yes.** |
| Whole-school-only v1 scope for multi-branch schools. | Require explicit school-wide authorization; branch-limited grants and branch membership do not authorize; no branch reports or breakdowns. | Project owner under TD-6 for itemized API details; Developer A for server-enforcement review. | Product scope approved by the project owner; M7 is not joint approval, and API/security review remains outstanding. | **Yes.** |
| Content fields, sensitive-data policy, and report retention. | Keep content minimal; exclude student/staff identifiers and safeguarding/disciplinary details; use only authorized aggregates. | Project owner designates the privacy approver; project owner under TD-6 for itemized DTO/API decisions; Developer A for persisted fields and retention review. | Outstanding; no privacy approval recorded. | **Yes.** |
| Management-report permission identifiers and role grants. | Keep every `reports.management.*` identifier unapproved; add and grant none until the action/scope matrix and T1/T2 are resolved. | Both developers under collaboration policy; permission owners for T1/T2 and any grant decisions; Developer A implements only after approval. No delegation covers this work. | Outstanding; no approval recorded. | **Yes** for all endpoints and actions. |
| API DTOs, errors, pagination, idempotency semantics, and audit coverage. | Use the proposals in §§4–9 only after joint review or itemized TD-6 approval; audit reads and state changes without content. | Project owner under TD-6 for individually recorded shared-contract items; Developer A for backend, transaction, audit, and database review. | Pagination (offset with totals, TD6-1) is **PROJECT-OWNER APPROVED UNDER TD-6** as a contract decision only. DTOs, errors, audit coverage, and implementation remain outstanding. | **Yes.** |
| Idempotency key, fingerprint, and outcome retention. | Retain the key digest, fingerprint, and committed status/response for 30 days; after expiry treat the request as new and enforce current state, version, and uniqueness constraints. | Project owner under TD-6 for itemized contract/design decisions; Developer A for persistence/transaction review; designated privacy approver for response-content retention. | The 30-day policy is approved by the project owner. The key format (1–128 printable characters, Finance convention) is **PROJECT-OWNER APPROVED UNDER TD-6** (TD6-5) as a contract decision only. Technical storage, replay, and transaction guarantees remain subject to review. | **Yes.** |
| Inactive clarification author recovery and closure. | Preserve reports and clarification history; Owner may request recovery out of band; only an explicitly authorized administrator may close unanswered. No fabricated response, silent authorship transfer, or automatic reassignment. | Both developers for contract and visibility; permission owners for the recovery authority; Developer A for persistence/audit; governance/privacy approver designated by the project owner for actor, reason, and audit policy. | Recovery guardrails approved by the project owner; exact actor, permission, API, and audit implementation remain outstanding. | **Yes** for the recovery path; unresolved cases remain open. |
| Clarification limits, response authority, and message retention. | One open request per report; only the active report author responds once; later requests create new records only against the current `stateVersion`. | Both developers for contract; Developer A for persistence/concurrency; designated privacy/governance approver for message limits and retention. | Outstanding; no approval recorded. | **Yes.** |
| Notifications and `communication.notifications.read`. | Keep notifications disabled; add no templates, triggers, or grants. | No additional approval needed to keep them disabled. Any future enablement requires both developers and a designated privacy approver. | Disabled by project-owner decision; no permission grant proposed. | No for core reports; **yes** for notification features. |
| Owner decisions or directions. | Keep the endpoint absent and `reports.management.decide` unapproved/deferred; acknowledgement is not an approval. | Governance decision owner designated by the project owner and both developers for any future contract/permission. | Deferral approved by the project owner; no v1 endpoint or permission approval. | No for core reports; **yes** for decision recording. |
| Schema and migration plan. | Record and review any data-model decision before drafting a migration; do not apply a migration from this document. | Developer A for database review; project owner under TD-6 for an individually recorded data-model decision; both developers under the normal rule or TD-6's narrow shared-contract exception for affected shared contracts. Obtain separate explicit approval before applying any migration. | Outstanding; no schema or migration is approved. | **Yes** for backend persistence. |
