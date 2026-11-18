# Management Reports v1 API contract proposal

> **STATUS: CONTRACT FINALIZED UNDER TD-6 — PROJECT-OWNER AUTHORITY, NOT
> JOINT APPROVAL.** Prepared 2026-11-17 under interim delegation TD-6. On
> 2026-11-17 the project owner approved TD6-1 to TD6-7 and authorized the
> remaining bounded contract items to be finalized under TD-6 (TD6-8 to
> TD6-16). All sixteen are recorded, with their implementation authorization,
> in the
> [owner decision record](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6).
> **Where this proposal and that record differ, the record governs.**
> Developer A has not reviewed or approved any of it; their later review
> remains mandatory. Permission activation, role grants, schema changes,
> and migration application are not authorized here. See the approval
> matrix at the end.
>
> **DIRECTION REVISED 2026-11-17.** This contract was written for the
> original mandatory Headteacher reporting workflow, which the project owner
> has superseded: Owner oversight now comes from operational records, and
> Headteacher commentary is optional. The contract is preserved as history
> and **must not be implemented further as written**. Which elements are
> retained, revised, or superseded is recorded in the
> [reassessment](2026-11-13-management-reports-v1-owner-decisions.md#reassessment-under-the-2026-11-17-direction-revision); none applies to a redesigned feature
> without fresh project-owner approval.

## Context and scope

The project-owner-approved product and policy decisions are recorded in
[`2026-11-13-management-reports-v1-owner-decisions.md`](2026-11-13-management-reports-v1-owner-decisions.md).
The broader feature proposal is
[`management-reports-proposal.md`](../api/management-reports-proposal.md).
This record proposes the first technical contract slice only:

1. create and revise a Headteacher-authored draft;
2. list and retrieve the authenticated author's drafts;
3. submit a draft;
4. list and retrieve submitted reports for authorized School Owners and
   Headteachers;
5. acknowledge a submitted report; and
6. read revision history subject to the approved visibility policy.

Clarification requests/responses and all clarification recovery are outside
this contract slice. Notifications, Owner decisions, branch reports,
branch breakdowns, exports, and any Platform Super Admin access are also
excluded. No application code, permission, schema, migration, seed, or
database operation is authorized by this proposal.

Developer A is unavailable and has not reviewed or approved this record.
Backend/database implementation and transaction review remain outstanding.
The technical choices below are candidates for item-by-item project-owner
approval under
[TD-6](../workflows/collaboration.md#td-6-management-reports-v1-interim-delegation);
they are not approved merely because they appear here.

## Existing repository capabilities and gaps

- School API routes are mounted under `/api/v1`; existing reports use
  `/schools/{schoolId}/reports/...`. See
  [`app.ts`](../../apps/api/src/app.ts) and
  [`reports-router.ts`](../../apps/api/src/modules/reports/reports-router.ts).
- `requireAuthentication` derives the user from the session cookie.
  `requireCsrf` protects state-changing browser requests.
  `requireSchoolPermission` obtains access for the path `schoolId` and checks
  the exact permission key. See
  [`auth-middleware.ts`](../../apps/api/src/modules/identity/auth-middleware.ts).
- School access requires an active user, membership, and school. The
  authoritative school-wide grant filter uses `branchId: null` and an active
  role. Branch-limited grants are checked separately by
  `requireBranchPermission`; they do not contribute school-scope permissions.
  The path `schoolId` is a selector, not authority. See
  [`identity-store.ts`](../../packages/database/src/identity-store.ts).
- Leadership role context is server-derived, but the role and
  `primaryRoleKey` values are presentation context, not authorization.
  Authorization must use explicit permission grants, never a role label.
  See [`authentication.md`](../api/authentication.md).
- School routes use strict Zod request schemas with `validateRequest`, then
  map validated values into explicit service inputs and response DTOs. Mutating
  school routes use the authenticated actor from `response.locals.auth` and
  return `{ data }`; collection routes use `{ data, meta }`. See
  [`school-configuration-router.ts`](../../apps/api/src/modules/schools/school-configuration-router.ts)
  and [`school-configuration.md`](../api/school-configuration.md).
- The established error handler maps `ApiError` and Zod errors to the
  `{ error: { code, message, requestId, issues? } }` envelope. Inaccessible
  school context is a non-disclosing `404 SCHOOL_NOT_FOUND`. See
  [`api-error.ts`](../../apps/api/src/http/errors/api-error.ts) and
  [`error-handler.ts`](../../apps/api/src/http/errors/error-handler.ts).
- Current implemented collection routes use bounded `limit`/`offset`
  pagination (typically default 25, maximum 100), an allowlist of filters and
  sorts, and deterministic secondary ordering. No reusable cursor mechanism
  was found in the API or database packages. The broader Management Reports
  proposal originally recommended opaque cursors for report history; the
  project owner has since approved offset pagination with totals instead
  (TD6-1).
- Existing report reads are audited through
  `AuthService.recordReportAudit`; school-domain mutations write a
  `SecurityAuditEvent` in the same Prisma transaction as the change. Audit
  records support actor, school, event type, outcome, request ID, timestamp,
  and JSON metadata. See
  [`auth-service.ts`](../../apps/api/src/modules/identity/auth-service.ts),
  [`school-configuration-store.ts`](../../packages/database/src/school-configuration-store.ts),
  and the `SecurityAuditEvent` model in
  [`schema.prisma`](../../packages/database/prisma/schema.prisma).
- Finance uses entity-scoped idempotency keys and fingerprints; Admissions
  also fingerprints requests and resolves same-key retries to the created
  record. These are useful patterns, not a generic 30-day store of committed
  HTTP outcomes. The approved 30-day retention/replay policy needs a
  Management Reports persistence and transaction design. See
  [`finance-router.ts`](../../apps/api/src/modules/finance/finance-router.ts),
  [`finance-store.ts`](../../packages/database/src/finance-store.ts), and
  [`admissions-store.ts`](../../packages/database/src/admissions-store.ts).
- The current permission catalog has no `reports.management.*` entries.
  The `School` model has no timezone field and the repository has no
  Management Reports persistence model. This proposal assumes neither
  exists. See
  [`permissions-catalog.ts`](../../packages/database/src/permissions-catalog.ts)
  and [`schema.prisma`](../../packages/database/prisma/schema.prisma).

## Proposed contract choices

The following are proposed choices, not approved decisions:

| Topic | Proposed choice | Alternative and trade-off |
| --- | --- | --- |
| Draft visibility | Separate `/drafts` list and `/drafts/{reportId}` detail routes. The server queries only drafts owned by the authenticated actor. | A common list with a status filter is shorter, but makes it easier to accidentally return drafts through the submitted-report listing. |
| Permission enforcement | Check exact proposed permission keys with school-wide permission middleware, then apply server-side author and state checks. Do not inspect role names to authorize an action. | Role-name route gates would conflict with the current permission middleware and could grant access without the exact approved permission. |
| Collection pagination | **PROJECT-OWNER APPROVED UNDER TD-6 ([TD6-1](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)):** offset pagination with totals — `limit` default 25 / range 1–100, `offset` from 0, `meta: { limit, offset, total }` — with stable ordering. No cursor in v1. | Cursor pagination was considered; rejected for v1 to keep the existing convention and avoid a new mechanism. Offset pages may shift as reports are added. |
| Period readiness | Do not accept create or submit while the authoritative school-local timezone/calendar source is unavailable. Return a proposed `503 REPORT_CALENDAR_UNAVAILABLE`; do not assume UTC, Kenya time, or a new School field. | Accepting a syntactically plausible key without authoritative period validation could reserve or submit the wrong reporting period. |
| Concurrency | Require `expectedRevision` for draft revision and submission, and `expectedStateVersion` for acknowledgement. | Last-write-wins would allow stale content or acknowledgements to overwrite a newer state. |
| Period reservation | **PROJECT-OWNER APPROVED UNDER TD-6 ([TD6-2](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)):** a period is reserved only by a successful submission. Multiple private drafts may exist for one school/type/period; uniqueness is enforced at submission. | Reserving at draft creation would let a conflict reveal another author's private draft and let an abandoned draft block a period. |
| Audit | Use explicit Management Reports event names. Couple state-change events transactionally with the state change and keep report text out of audit metadata. | Reusing generic audit event names loses action specificity; storing report content in audit metadata creates an unnecessary second content store. |

TD-6 allows the project owner to decide these Management Reports v1 contract
items individually. Only the rows marked as approved under TD-6 are approved;
the others remain proposed. Permission
catalog changes, role grants, and data-model/migration work remain subject to
their separate authorization and review requirements.

## Shared request, response, and authorization rules

All paths below are under `/api/v1`. The route parameter `{schoolId}` is a
UUID selector only. Requests must:

- authenticate through the existing session middleware;
- resolve active membership and the exact required permission on every
  request;
- use school-wide access only; no route accepts `branchId`, and no branch
  membership or branch-only grant can satisfy a school-wide check;
- use CSRF validation for `POST` and `PATCH`;
- take the actor ID only from the authenticated session; reject unknown body
  fields such as `schoolId`, `branchId`, `actorUserId`, `createdBy`, or
  `submittedBy`;
- use strict request DTOs and explicit response mapping; timestamps are
  ISO-8601 UTC strings; and
- require an `Idempotency-Key` for every mutation. **PROJECT-OWNER APPROVED
  UNDER TD-6 ([TD6-5](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)):** 1–128 printable ASCII characters (`!` to `~`),
  the Finance convention; a missing or invalid key returns
  `400 IDEMPOTENCY_KEY_REQUIRED`. The Admissions router's different check is
  not changed by this decision.

The proposed permission names below are all unregistered and inactive. They
are requirements for a future, separately authorized permission review, not
permission grants. Role capability labels describe the intended product
capability only; the server must check the exact permission grant. The
permission-to-role mapping remains unapproved.

| Capability | Proposed permission requirement | Additional server rule |
| --- | --- | --- |
| Create or edit an author's draft | `reports.management.draft.write` | The report author must equal the authenticated actor for edits. |
| Read a draft or its prior revisions | `reports.management.read` and `reports.management.draft.write` | The report author must equal the authenticated actor. The `draft.write` grant is the proposed Headteacher-author capability; it is not inferred from a role name. |
| Submit an author's draft | `reports.management.submit` and `reports.management.draft.write` | The report author must equal the authenticated actor. |
| Read submitted reports and their submitted revision | `reports.management.read` | Requires an explicit active school-wide grant. |
| Acknowledge a submitted report | `reports.management.read` and `reports.management.acknowledge` | **Eligibility approved under TD-6 ([TD6-3](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)):** an explicitly authorized Owner-side reader only — explicit active school-wide grants of both permissions, never a role name. The authenticated actor must differ from the submitter. No grant is authorized. |

Thus, Owner-only access does not expose a draft. A dual-role user can use the
draft capability only when their explicit school-wide permissions include
the proposed Headteacher-author permission and the report is theirs. Neither
the Owner role nor a presentation role key independently grants draft access.
The exact grants and role mapping remain blocked pending permission approval.

### Candidate DTOs

``DraftSummaryDto` (returned in a draft list) contains `id`, `reportType`,
`periodKey`, `status` (`"DRAFT"` or, for the author only, `"SUPERSEDED"`;
[TD6-7](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)), current `revision`, `createdAt`, and
`updatedAt`. It does not include content.

`ReportSummaryDto` (returned in a submitted-report list) contains `id`,
`reportType`, `periodKey`, `status`, `revision`, `submittedRevision`,
`submittedBy: { userId }`, `submittedAt`, `updatedAt`, and
`acknowledgement` (null or `{ acknowledgedBy: { userId }, acknowledgedAt }`).
It does not include report content.

`DraftDetailDto` contains:

```json
{
  "id": "opaque-report-id",
  "reportType": "WEEKLY",
  "periodKey": "2026-W46",
  "status": "DRAFT",
  "revision": 2,
  "stateVersion": 1,
  "createdBy": { "userId": "opaque-user-id" },
  "createdAt": "2026-11-17T09:00:00.000Z",
  "updatedAt": "2026-11-17T09:30:00.000Z",
  "submittedRevision": null,
  "submittedBy": null,
  "submittedAt": null,
  "content": {}
}
```

`SubmittedReportDto` contains `id`, `reportType`, `periodKey`, `status`
(`"SUBMITTED"` or `"ACKNOWLEDGED"` in this contract slice), `revision`,
`submittedRevision`, `stateVersion`, `createdBy`, `createdAt`, `submittedBy`,
`submittedAt`, `updatedAt`, `acknowledgement` (null or
`{ acknowledgedBy: { userId }, acknowledgedAt }`), and the frozen submitted
`content`. It contains no clarification history because clarification
endpoints are outside this contract slice.

`RevisionDto` contains `revision`, `createdBy: { userId }`, `createdAt`, and
the immutable revision `content`. Only the report author may receive earlier
draft revisions. Other authorized readers of a submitted report receive the
frozen submitted revision only.

Do not include computed period `startDate` or `endDate` in these DTOs until an
authoritative school-local timezone/calendar source is approved and available.
Content fields follow the weekly/monthly field names in
[`management-reports-proposal.md`](../api/management-reports-proposal.md)
§5. Drafts may be incomplete. Field names, text limits, and submit-required
fields are set as interim bounds by [TD6-14](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6); the privacy/governance approver
must confirm them before submission is enabled.

List shape (**PROJECT-OWNER APPROVED UNDER TD-6, [TD6-1](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)**):

```json
{
  "data": [],
  "meta": { "limit": 25, "offset": 0, "total": 0 }
}
```

`total` counts only records the caller may see: visibility, author, and
tenant filters apply before counting and paging.

## Endpoint proposals

The common error responses below apply to every endpoint unless a more
specific response is listed: `400 VALIDATION_FAILED`, `400 INVALID_JSON`,
`401 UNAUTHENTICATED`, `403 FORBIDDEN`,
`404 SCHOOL_NOT_FOUND`, `413 PAYLOAD_TOO_LARGE`, and safe `500 INTERNAL_ERROR`.
Inaccessible reports and drafts return a non-disclosing
`404 MANAGEMENT_REPORT_NOT_FOUND`. Mutations also return
`403 CSRF_VALIDATION_FAILED` when CSRF validation fails and
`400 IDEMPOTENCY_KEY_REQUIRED` for a missing or invalid idempotency key;
same-key/different-request mutation retries return
`409 IDEMPOTENCY_CONFLICT`.
These are proposed contract responses; the exact Management Reports error
codes require approval.

### 1. Create a draft

- **Method and route:** `POST /schools/{schoolId}/reports/management`
- **Required permission:** proposed `reports.management.draft.write`.
- **Authorized capability:** Headteacher-author capability, expressed by the
  exact permission grant; not a role-name check.
- **School/branch scope:** active membership and explicit school-wide grant.
  The server sets `createdBy` from the authenticated actor. No client school,
  branch, or author field is accepted.
- **Request DTO:**

  ```json
  {
    "reportType": "WEEKLY",
    "periodKey": "2026-W46",
    "content": {
      "overallProgress": "Text",
      "academicDevelopments": "Text"
    }
  }
  ```

- **Response DTO:** `201 { "data": DraftDetailDto }`.
- **Validation:** strict object; `reportType` is `WEEKLY` or `MONTHLY`;
  `content` has only the fields for that report type and string values.
  Drafts may be incomplete. Candidate key forms are `YYYY-Www` and
  `YYYY-MM`, but no calendar, boundary, current-period, or future-period
  validation may run until the authoritative timezone/calendar source is
  approved and available. While unavailable, fail closed with proposed
  `503 REPORT_CALENDAR_UNAVAILABLE`. Content follows the interim bounds in
  [TD6-14](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6).
- **Period reservation ([TD6-2](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)):** creating a draft does not reserve the
  period. Multiple private drafts may exist for the same school, report type,
  and period, so creation never returns a period conflict and cannot reveal
  another author's draft.
- **Additional errors:** `503 REPORT_CALENDAR_UNAVAILABLE`.
- **Audit:** on success, `MANAGEMENT_REPORT_DRAFT_CREATED`, transactionally
  with the new report and initial revision. Record actor, school, request ID,
  report ID, type, and revision number; never record content.

### 2. Append a draft revision

- **Method and route:** `PATCH /schools/{schoolId}/reports/management/{reportId}`
- **Required permission:** proposed `reports.management.draft.write`.
- **Authorized capability:** Headteacher-author capability; authenticated
  actor must own the draft.
- **School/branch scope:** query by both `schoolId` and `reportId`, and by
  authenticated author ID. Never accept a client-supplied author.
- **Request DTO:** a complete new content snapshot, not a field-level merge:

  ```json
  {
    "expectedRevision": 2,
    "content": {
      "overallProgress": "Revised text",
      "academicDevelopments": "Text"
    }
  }
  ```

- **Response DTO:** `200 { "data": DraftDetailDto }` with the newly appended
  revision number.
- **Validation:** strict body; `expectedRevision` is a positive integer;
  content keys must match the immutable report type. `reportType` and
  `periodKey` cannot be changed. The write appends a revision and never
  overwrites prior content.
- **Additional errors:** `409 REPORT_REVISION_CONFLICT` for a stale revision;
  `409 REPORT_INVALID_TRANSITION` if the report is no longer a draft,
  including a `SUPERSEDED` draft ([TD6-7](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)).
- **Audit:** on success, `MANAGEMENT_REPORT_DRAFT_REVISION_CREATED`,
  transactionally with the appended revision. Metadata includes report ID,
  type, and revision number, not content.

### 3. List the authenticated author's drafts

- **Method and route:** `GET /schools/{schoolId}/reports/management/drafts`
- **Required permissions:** proposed `reports.management.read` and
  `reports.management.draft.write`.
- **Authorized capability:** Headteacher-author capability; the server
  filters by the authenticated actor's ID.
- **School/branch scope:** explicit school-wide access; query is restricted
  to the selected school and authenticated author. Owner-only access never
  returns drafts.
- **Request DTO:** query `limit` (default 25, range 1–100), `offset`
  (default 0), and optional `reportType`. No `branchId` or arbitrary sort
  field.
- **Response DTO:** `200 { "data": DraftSummaryDto[], "meta":
  { "limit": number, "offset": number, "total": number } }` ([TD6-1](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)).
- **Validation:** reject unknown query fields; filter by school and
  authenticated author before counting and paging; order drafts by
  `updatedAt` descending and ID descending. Register this static `/drafts`
  route before a generic `/{reportId}` route.
- **Audit:** on success, `MANAGEMENT_REPORT_DRAFT_LIST_VIEWED`; record actor,
  school, request ID, and outcome, but not filters or report content.

### 4. Retrieve one of the authenticated author's drafts

- **Method and route:** `GET /schools/{schoolId}/reports/management/drafts/{reportId}`
- **Required permissions:** proposed `reports.management.read` and
  `reports.management.draft.write`.
- **Authorized capability:** Headteacher-author capability and report author
  equality with the authenticated actor.
- **School/branch scope:** lookup by school, report ID, and authenticated
  author. A different author's draft is indistinguishable from a missing
  report.
- **Request DTO:** UUID path parameters; no body.
- **Response DTO:** `200 { "data": DraftDetailDto }`.
- **Validation:** reject malformed school/report UUIDs. Return only draft
  state; this route does not expose another author's draft or a submitted
  report.
- **Additional errors:** non-draft or non-owned report returns
  `404 MANAGEMENT_REPORT_NOT_FOUND`.
- **Audit:** on success, `MANAGEMENT_REPORT_DRAFT_VIEWED`; include report ID
  and type, never revision content.

### 5. Submit a draft

- **Method and route:** `POST /schools/{schoolId}/reports/management/{reportId}/submit`
- **Required permissions:** proposed `reports.management.submit` and
  `reports.management.draft.write`.
- **Authorized capability:** Headteacher-author capability; actor must own
  the draft.
- **School/branch scope:** explicit school-wide access and lookup by school,
  report ID, and authenticated author. The submitted revision is selected
  server-side by `expectedRevision`.
- **Request DTO:** `{ "expectedRevision": 2 }`.
- **Response DTO:** `200 { "data": SubmittedReportDto }` containing the
  exact frozen revision and server-derived submitter identity.
- **Validation:** positive integer revision must equal the current draft
  revision. Validate period closure only through an approved authoritative
  school-local timezone/calendar source. Until one is approved and available,
  fail closed with proposed `503 REPORT_CALENDAR_UNAVAILABLE`. Submission
  requires every content field for the type to be non-empty (interim bound,
  [TD6-14](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)); the privacy/governance approver must confirm it before submission
  is enabled.
- **Period reservation ([TD6-2](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)):** submission reserves the period.
  Uniqueness of submitted reports per `(school, reportType, periodKey)` is
  enforced here by a database constraint, so concurrent submissions resolve to
  exactly one success. If the period already has a submitted report, return
  `409 REPORT_PERIOD_ALREADY_SUBMITTED`; the response states only that the
  period has a submitted report and contains no report ID, author, or content.
  Drafts never cause this conflict.
- **Additional errors:** `409 REPORT_REVISION_CONFLICT`,
  `409 REPORT_INVALID_TRANSITION`, `409 REPORT_PERIOD_ALREADY_SUBMITTED`, and
  `503 REPORT_CALENDAR_UNAVAILABLE`.
- **Superseded drafts ([TD6-7](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)):** in the same transaction, every other
  `DRAFT` for the same school, type, and period becomes `SUPERSEDED`
  (preserved, read-only, author-only). Submitting a `SUPERSEDED` draft
  returns `409 REPORT_PERIOD_ALREADY_SUBMITTED`. Two simultaneous submissions
  produce exactly one submitted report.
- **Audit:** on success, `MANAGEMENT_REPORT_SUBMITTED`, plus one
  `MANAGEMENT_REPORT_DRAFT_SUPERSEDED` per superseded draft, in the same
  transaction as freezing the revision. Record actor, school, report ID,
  type, frozen revision, and status transition; never record content.

### 6. List submitted reports

- **Method and route:** `GET /schools/{schoolId}/reports/management`
- **Required permission:** proposed `reports.management.read`.
- **Authorized capabilities:** School Owner oversight and Headteacher
  school-wide read, each represented by an explicit permission grant. Role
  labels alone do not authorize the request.
- **School/branch scope:** explicit school-wide access. Include only
  `SUBMITTED` and `ACKNOWLEDGED` records. Exclude all drafts before
  pagination. No branch filters or breakdowns.
- **Request DTO:** query `limit` (default 25, range 1–100), `offset`
  (default 0), and optional `reportType` (`WEEKLY` or `MONTHLY`).
- **Response DTO:** `200 { "data": ReportSummaryDto[], "meta":
  { "limit": number, "offset": number, "total": number } }` ([TD6-1](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)).
- **Validation:** strict allowlist; use deterministic `submittedAt`
  descending then ID ordering. Exclude drafts before counting and paging.
- **Audit:** on success, `MANAGEMENT_REPORT_LIST_VIEWED`; record actor,
  school, request ID, and outcome, not filters or report content.

### 7. Retrieve a submitted report

- **Method and route:** `GET /schools/{schoolId}/reports/management/{reportId}`
- **Required permission:** proposed `reports.management.read`.
- **Authorized capabilities:** School Owner oversight or Headteacher
  school-wide read, represented by an explicit permission grant.
- **School/branch scope:** lookup by school and report ID; only
  `SUBMITTED`/`ACKNOWLEDGED` records are returned. A draft ID returns the
  same non-disclosing `404` as a missing/inaccessible report.
- **Request DTO:** UUID path parameters; no body.
- **Response DTO:** `200 { "data": SubmittedReportDto }` with the frozen
  submitted content and acknowledgement state, if any.
- **Validation:** no client identity or scope fields. Do not include
  clarification data in this contract slice.
- **Additional errors:** inaccessible, missing, or draft report returns
  `404 MANAGEMENT_REPORT_NOT_FOUND`.
- **Audit:** on success, `MANAGEMENT_REPORT_VIEWED`; record actor, school,
  request ID, report ID, and type, never content.

### 8. Read report revision history

- **Method and route:** `GET /schools/{schoolId}/reports/management/{reportId}/revisions`
- **Required permission:** proposed `reports.management.read`; access to a
  draft or to pre-submission revisions additionally requires
  `reports.management.draft.write`.
- **Authorized capabilities:** an authorized reader of a submitted report
  receives the frozen submitted revision only. The report author with the
  Headteacher-author permission may receive all revisions. An Owner-only
  reader never receives earlier draft revisions.
- **School/branch scope:** constrain by school and report ID. For draft
  history, require author equality with the authenticated actor. Hide another
  author's draft as `404 MANAGEMENT_REPORT_NOT_FOUND`.
- **Request DTO:** UUID path parameters, `limit` (default 25, range 1–100),
  and `offset` (default 0).
- **Response DTO:** `200 { "data": RevisionDto[], "meta":
  { "limit": number, "offset": number, "total": number } }` ([TD6-1](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)). For a
  submitted report, non-authors receive only the frozen submitted revision, and
  `total` counts only revisions they may see.
- **Validation:** no client-supplied author or revision visibility selector.
  Apply visibility before pagination and order revisions by revision number
  descending.
- **Additional errors:** inaccessible report follows the non-disclosing 404
  rule.
- **Audit:** on success, `MANAGEMENT_REPORT_REVISIONS_VIEWED`; record actor,
  school, request ID, report ID, and returned revision numbers, never content.

### 9. Acknowledge a submitted report

- **Method and route:** `POST /schools/{schoolId}/reports/management/{reportId}/acknowledgement`
- **Required permissions:** proposed `reports.management.read` and
  `reports.management.acknowledge`.
- **Eligibility (PROJECT-OWNER APPROVED UNDER TD-6, [TD6-3](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)):** only an
  explicitly authorized Owner-side reader: the server requires explicit,
  active, school-wide grants of both permissions for the authenticated actor.
  It never infers authorization from a role name, presentation role key, or
  UI state. No permission is created, activated, or granted by this decision;
  until the separate permission authorization, the endpoint refuses every
  caller.
- **School/branch scope:** lookup by school and report ID; only
  `SUBMITTED` reports are eligible. Resolve the actor solely from the
  authenticated session.
- **Request DTO:** `{ "expectedStateVersion": 2 }`. No `acknowledgedBy`,
  actor ID, or timestamp is accepted from the client.
- **Response DTO:** `200 { "data": SubmittedReportDto }`, including
  server-derived `acknowledgedBy`, `acknowledgedAt`, and the incremented
  `stateVersion`.
- **Validation:** positive integer state version must equal the current
  report version. Compare authenticated actor ID with `submittedBy.userId`
  inside the authorized state transition; reject self-acknowledgement even
  for a dual-role user. Acknowledgement means read/acknowledged, not approval
  or a decision. If no other authorized Owner is available, leave the report
  unacknowledged.
- **Finality (PROJECT-OWNER APPROVED UNDER TD-6, [TD6-4](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)):** acknowledgement
  is a final read receipt in v1. It cannot be reversed, repeated, or changed,
  there is no reversal route, and there is no Owner decision workflow;
  `reports.management.decide` stays deferred. Acknowledging an
  `ACKNOWLEDGED` report returns `409 REPORT_INVALID_TRANSITION`; a same-key
  retry during retention replays the original outcome instead.
- **Additional errors:** `409 REPORT_SELF_ACKNOWLEDGEMENT`,
  `409 REPORT_STATE_CONFLICT`, and `409 REPORT_INVALID_TRANSITION`.
- **Audit:** on success, `MANAGEMENT_REPORT_ACKNOWLEDGED`, transactionally
  with the state change. Record actor, school, request ID, report ID, and
  status transition; no report content.

## Common mutation, concurrency, error, and audit requirements

- For create, revision, submit, and acknowledgement, scope the idempotency
  key by school, operation, and authenticated actor. During the
  project-owner-approved 30-day retention period, same-key/same-request
  retries replay the original committed status and response; same-key/
  different-request retries return `409 IDEMPOTENCY_CONFLICT`. Do not retain
  raw keys. Fingerprint method, canonical route, body, and concurrency
  precondition. Persist outcome and mutation atomically, subject to Developer
  A's backend/database review.
- Expired keys are treated as new attempts only after current authorization
  and state preconditions are rechecked. Submitted-period uniqueness
  ([TD6-2](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)),
  `expectedRevision`, immutable submission, terminal acknowledgement, and
  `expectedStateVersion` must prevent expired retries from duplicating a
  logical report action. A failed validation, unavailable calendar, or rolled
  back transaction does not create a committed replay outcome.
- Successful state changes and their audit records are one transaction.
  Audit failure must fail the operation rather than report success without an
  audit record. Replayed outcomes must not create duplicate state changes or
  success audit events.
- Do not log or audit report content, draft/revision snapshots, or user
  supplied narrative text. Audit denied attempts only under the existing
  security-event policy and never in a way that leaks record existence.
- Use conditional writes/unique constraints for revision and state
  transitions; do not rely on check-then-write application logic. The exact
  model, transaction boundaries, isolation/locking, uniqueness constraints,
  idempotency storage, retention cleanup, and retry behavior require
  Developer A's backend/database review. No such model or guarantee currently
  exists for Management Reports.

## Approval, review, and blockers

### Approval matrix

> **Historical as of 2026-11-17.** The statuses below were recorded for the
> original mandatory workflow. Implementation authorization is paused; see
> the [reassessment](2026-11-13-management-reports-v1-owner-decisions.md#reassessment-under-the-2026-11-17-direction-revision).

"Contract" means the API behavior is approved; "Implementation" means code
may be written for it. Approval of a contract item does not authorize its
implementation.

| Item | Contract | Implementation under TD-6 | Remaining gate |
| --- | --- | --- | --- |
| Pagination: offset with totals | **PROJECT-OWNER APPROVED** ([TD6-1](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6), [TD6-15](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: query schemas and DTO mapping | Persistence for real data |
| Period reservation at submission | **PROJECT-OWNER APPROVED** ([TD6-2](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: transition rules as pure functions | Data model and uniqueness constraint; calendar source for submission |
| Acknowledgement authorization and finality | **PROJECT-OWNER APPROVED** ([TD6-3](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6), [TD6-4](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6), [TD6-6](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: policy functions and route handler against a fake store | **Separate permission authorization**; no grant exists |
| Superseded drafts | **PROJECT-OWNER APPROVED** ([TD6-7](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: transition and visibility rules as pure functions | Data model, constraint, and transaction design (Developer A, later) |
| Idempotency-key format | **PROJECT-OWNER APPROVED** ([TD6-5](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: header validation | — |
| Idempotency replay and duplicate prevention | **FINALIZED UNDER TD-6** ([TD6-16](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Not authorized beyond key validation | Data model for outcome storage; privacy review of stored outcomes |
| Routes, authenticated identity, school-wide scope, branch isolation | **FINALIZED UNDER TD-6** ([TD6-8](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: route handlers against a fake store, not mounted in the running API | Permission authorization and persistence before mounting |
| Owner, Headteacher, and dual-role visibility | **FINALIZED UNDER TD-6** ([TD6-9](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: policy functions | Permission grants |
| Self-acknowledgement prevention | **FINALIZED UNDER TD-6** ([TD6-10](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: policy function | — |
| Concurrency and transactions | **FINALIZED UNDER TD-6** as a contract ([TD6-11](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Not authorized beyond precondition validation | Data model; Developer A's review of isolation, locking, constraints |
| Error codes and non-disclosure | **FINALIZED UNDER TD-6** ([TD6-12](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized | — |
| Audit event names and redaction | **FINALIZED UNDER TD-6** ([TD6-13](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: constants and redaction helpers | Transactional writes need persistence |
| Content validation and limits | **FINALIZED UNDER TD-6 AS INTERIM BOUNDS** ([TD6-14](2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)) | Authorized: content schemas | **Privacy/governance safeguard** before submission is enabled |
| Period validation for create and submit | Blocked | Not authorized; both return `503 REPORT_CALENDAR_UNAVAILABLE` | Approved school-local timezone/calendar source |
| Permission catalog and role grants | Blocked | Not authorized | Separate permission authorization |
| Persistence model and migration | Blocked | Not authorized | Separate data-model authorization; migration approval |
| Mounting routes; frontend screens | — | Not authorized | Persistence and permissions |
| Clarification, recovery, notifications, Owner decisions | Out of scope / blocked | Not authorized | Separate authorizations |

Before any delegated implementation is treated as complete, the project
owner must identify the interim reviewer required by TD-6. Developer A's
later review remains mandatory.

### Developer A backend/database review required

- whether the proposed read/write permission composition and author checks
  can be enforced safely by the existing authorization boundary;
- persistence model, school-consistent references, one-report-per-period
  uniqueness, append-only revisions, exact submitted-revision freezing, and
  optimistic concurrency;
- 30-day idempotency fingerprint/outcome storage, expiry, transaction
  guarantees, safe replay, and behavior under concurrent requests;
- transactional audit writes, denial handling, and privacy of stored/audited
  data; and
- focused backend/database tests using disposable non-production PostgreSQL.

### Other approvals and blocked behavior

- The seven `reports.management.*` identifiers remain unregistered and
  inactive. The exact permission matrix, role grants, and any catalog change
  require separate explicit implementation authorization and verification
  of role grants, authorization middleware, school/branch isolation, and
  focused tests. Do not grant all permissions to either role.
- Period creation and submission remain blocked until an authoritative
  school-local timezone/calendar source is approved and available. Do not
  assume UTC/Kenya time or add a timezone field.
- Content limits, submit-required fields, and narrative privacy controls
  require the designated governance/privacy review. Do not add prohibited
  student, guardian, employee, safeguarding, or disciplinary details.
- Clarification, recovery, notifications, and Owner decisions are not part
  of these endpoints. Recovery needs separately authorized actor/permission
  and backend/audit review. Notifications remain disabled and
  `reports.management.decide` remains deferred.
- No migration or database operation is authorized. Any proposed schema or
  migration needs its own approved design and review; applying a migration
  requires separate explicit approval.

When Developer A becomes available, provide this record and all resulting
contract decisions, implementation, and tests for review. Pause new TD-6
approvals at that point and record the project owner's review outcome before
resuming or extending delegated work.
