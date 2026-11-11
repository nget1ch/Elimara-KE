# Platform Analytics Owner Approval Specification

> **OWNER DECISION CONFIRMED — separate later Superadmin milestone.**
> Platform Analytics is not part of the currently approved Superadmin
> milestone.
>
> **OWNER DIRECTION CONFIRMED — proposed initial viewers: Platform Owner and
> Platform Administrator. FINAL AUTHORIZATION PENDING.**
>
> **IMPLEMENTATION: NOT APPROVED. RUNTIME PERMISSION ACTIVATION: NOT APPROVED.**
>
> This specification is for owner review. It does not amend the Superadmin
> Milestone 1 contract, authorize implementation, approve any runtime
> permission mapping, authorize database/schema changes, or approve exports.
> All other metrics, API behavior, detailed role projection, privacy controls,
> date semantics, and technical recommendations remain proposals unless
> explicitly approved below. The existing Analytics preview remains
> unavailable. The production permission map must remain unchanged.

## 1. Purpose and scope

The proposed module would present privacy-conscious, platform-wide operational
aggregates without exposing school-specific records or tenant academic,
student, staff, guardian, attendance, library, or financial information.

The proposal distinguishes:

- **Current snapshots:** counts as of one server-side instant, derived from
  current school, plan, and subscription-assignment state.
- **Historical trends:** counts attributed to stored event timestamps. These
  are only valid for the period and event coverage actually retained in the
  database; they must not be presented as complete platform history unless
  retention and coverage are defined.
- **Unsupported metrics:** concepts for which the current data model has no
  authoritative source, such as paid subscriptions, renewal dates, and
  expirations. These must not be inferred from metadata assignments.

The module is read-only. No individual school drill-down, account
identification, subscription mutation, payment activity, or export is proposed
for an initial implementation.

## 2. Authority and approved-versus-proposed boundary

### Confirmed owner decisions

- **Separate later milestone: OWNER DECISION CONFIRMED.** Analytics is outside
  the currently approved Superadmin milestone.
- **Initial viewer direction: OWNER DIRECTION CONFIRMED, FINAL AUTHORIZATION
  PENDING.** Platform Owner and Platform Administrator are the proposed initial
  viewers. This does not yet approve detailed access scope or permission
  activation.
- **Implementation: NOT APPROVED.**
- **Runtime permission activation: NOT APPROVED.**

### Existing approved constraints

- The Superadmin authorization contract requires deny-by-default server-side
  authorization. Frontend navigation and route checks are not authorization.
- The approved target policy permits role-scoped Overview aggregates, but it
  does not approve Platform Analytics access or runtime permission rollout.
- Only the three Analyst self-MFA runtime permissions are currently approved
  for rollout.
- Milestone 1 excludes detailed analytics and exports. Nothing in this
  proposal changes that exclusion.
- Platform roles do not imply school memberships, branch grants, or access to
  school operational records.

### Proposals in this document

All Analytics KPIs, time periods, API endpoints, permissions, role scopes,
comparisons, retention behavior, and UI behavior are proposals. In particular,
aggregate data is not automatically safe or authorized merely because it
contains no names or identifiers. Confirmation of milestone placement and
viewer direction must not be read as approval of these technical details,
implementation, or permission rollout.

## 3. Evidence from the current implementation

The following describes the repository as inspected for this proposal:

- [The current Analytics page](../../apps/web/src/pages/superadmin/platform-analytics-page.tsx)
  is a local preview. It does not call an API and explicitly states that no
  live or sample analytics are available. Its date controls only validate
  local start/end values.
- [The Overview page](../../apps/web/src/pages/superadmin/superadmin-overview-page.tsx)
  calls `GET /platform/summary` and `GET /platform/audit-events`. The summary
  displays current counts of schools by status, active plans, and current
  subscription assignments. Its activity list is a small page of audit events,
  not an analytics time series.
- [The platform summary store query](../../packages/database/src/platform-store.ts)
  counts current `School` statuses, active `SaasPlan` rows, and
  `SchoolSubscription` rows whose `endedAt` is null. It has no date-range
  aggregation.
- [The Prisma schema](../../packages/database/prisma/schema.prisma) stores
  `School.createdAt`, `SaasPlan.active` and timestamps,
  `SchoolSubscription.assignedAt` and nullable `endedAt`, and
  `SecurityAuditEvent.occurredAt`. Subscription assignment rows snapshot plan
  code, name, and entitlements.
- School status is `ACTIVE`, `SUSPENDED`, or `CLOSED`; there is no separate
  `INACTIVE` school status. `CLOSED` remains visible as historical/current
  status, but transitions to or from it are excluded from Milestone 1.
- Subscription metadata does not model price, billing interval, payment,
  renewal, trial, grace period, or expiration. An assignment with `endedAt`
  null means a current metadata assignment only; it is not evidence of payment
  or a billing entitlement.
- The audit store contains timestamped platform events and the contract
  defines role-specific event allowlists. No audit-retention or historical
  completeness policy was found in the inspected contract/schema.
- `User` has account status and creation timestamps, but global user
  aggregates can include school users. No approved Platform Analytics
  user-account metric or scope was found.
- [The API denial tests](../../apps/api/src/modules/platform-admin/platform-admin-router.test.ts)
  verify unapproved protected routes against the production permission map.
  Existing Overview page tests cover summary response rendering and loading,
  error, and empty recent-activity behavior. There are no Analytics API or
  Analytics component behavior tests; current frontend coverage only confirms
  that Analytics remains marked not implemented.

The existing `/platform/summary` response is already documented as a
closed-shape aggregate contract. This proposal does not recommend silently
changing that response.

## 4. Proposed MVP metrics

The proposed MVP separates current snapshots from historical trends. The
owner's viewer direction does not approve any metric or response field.
Every metric below remains **PROPOSED** until approved.

### Current snapshots — proposed MVP

| Metric | Proposed exact definition | Labels and limitations |
|---|---|---|
| Schools by status | `COUNT(*)` of school rows by current `School.status`, captured at one database snapshot; statuses are `ACTIVE`, `SUSPENDED`, and `CLOSED` | Display each status and total schools. There is no `INACTIVE` school status. `CLOSED` is historical/current state only; this later Analytics proposal does not authorize transitions to/from CLOSED. |
| Active plans | Count of `SaasPlan` catalog records with `active = true` at `asOf` | “Active plans” means active catalog records, not plans assigned to schools, usage, entitlements, or revenue. |
| Inactive plans | Count of `SaasPlan` catalog records with `active = false` at `asOf` | “Inactive plans” means inactive catalog records; do not label them expired. |
| Current assignment records | Count of `SchoolSubscription` rows with `endedAt IS NULL` at `asOf` | This is an assignment-record count, not a distinct-school count, paying-customer count, or proof of access/entitlement. |
| Ended assignment records | Count of `SchoolSubscription` rows with non-null `endedAt` at `asOf` | This counts ended metadata-assignment records, not renewals, expirations, delinquency, or canceled billing subscriptions. |

The counts must be labelled as platform-wide snapshots and carry a server
`asOf` timestamp. “Total schools” is the sum of the three represented status
counts in the same consistent database snapshot. If the implementation cannot
guarantee that snapshot, the API must not claim exact cross-metric
consistency.

The API currently has an `activeSubscriptions` property counting rows with
`endedAt IS NULL`; a future Analytics schema must not silently relabel that
field as distinct schools or billing subscriptions. Any distinction between
assignment records and unique schools requires separate explicitly named
metrics and owner approval.

### Historical trends — proposed, gated MVP follow-up

| Trend | Proposed definition | Gate before display |
|---|---|---|
| School creation | Count of school rows by `School.createdAt` UTC bucket | Verify historical row coverage/deletion behavior, approve maximum history/date semantics, and meet query-performance acceptance criteria. Until all gates pass, do not expose this series or imply complete onboarding history. |

No assignment trend is included in the recommended MVP. Although
`assignedAt`/`endedAt` fields exist, coverage and semantics have not been
validated for a complete longitudinal series. Such trends require separate
owner approval. No current status history is available from the `School`
record alone.

### Explicitly deferred or excluded

Defer revenue, payment status, renewals, expirations, global account/user
statistics, security-event analytics, exports, plan-grouped or
school-specific drill-downs, and education/tenant usage metrics. Most are
unsupported by the current data model or require a separately approved
purpose, role scope, privacy design, and data contract. Do not infer them from
metadata assignment rows, `User` records, or audit events.

### Historical completeness

The presence of timestamps is not evidence that all records/events for a
requested period still exist. Before enabling school-creation trends, inspect
retention, deletion, correction, and backfill behavior in the supported
non-production environment and establish a documented coverage start date.
The API must reject or clearly mark ranges outside that verified coverage; it
must never fill missing history with zero.

**PROPOSED:** initially support only the most recent 12 months of verified
school-creation history, and expose no earlier period. Owner approval is
required for that horizon and for any later retention/backfill policy. This is
a cap, not a claim that 12 months of complete history currently exists.
The current schema has no explicit analytics-history coverage marker. Before
implementation, owners must identify an authoritative, maintained coverage
start source. Do not guess or hard-code a date from development fixtures. The
development team must not inspect production databases; any production
coverage attestation must come from an explicitly authorized operational
process that does not expose production rows or credentials to development.
If no reliable coverage marker/attestation exists, the trend remains
unavailable.

## 5. Proposed dashboard behavior

### Layout

1. Page title, a short explanation that values are platform-wide aggregates,
   and an “as of” timestamp for snapshots.
2. Preset/custom date-range control for trend panels only. Snapshot cards
   remain current and are labelled “Current snapshot”.
3. Operational KPI cards: school counts by current status, active/inactive
   plan counts, and current/ended assignment-record counts, limited to data
   approved for the role.
4. A school-creation trend only after its data coverage, date rules, and query
   performance have been verified and approved.

The layout should use responsive card/chart grids with a readable single-column
mobile layout. Every chart should have an accessible title, labelled axes or
legend, and a textual/tabular equivalent. Color must not be the only encoding
of status or series. The snapshot view must remain usable without the
historical trend.

### Date presets and custom ranges

**PROPOSED — owner approval required before becoming contract:**

- `7d`, `30d`, and `90d` mean rolling elapsed durations of 7, 30, and 90
  24-hour days ending at the request's server-computed `asOf`.
- `12m` means the interval from the same UTC instant 12 calendar months
  earlier through `asOf`. If subtraction lands on a day unavailable in the
  earlier month, clamp to that month's last day. This is not treated as 365
  days.
- Custom `from` and `to` are ISO calendar dates. Both are inclusive UTC dates,
  converted to `[00:00 UTC on from, 00:00 UTC on the day after to)`. Reject a
  `to` date after the current UTC date. If `to` is today, cap the effective
  end at `asOf`; do not include future time or label the current date as
  complete. Accept only real `YYYY-MM-DD` dates; reject timestamps, invalid
  calendar dates, and timezone offsets.
- Buckets align to UTC calendar boundaries. Every UTC day/month bucket
  intersecting the requested interval is returned, including zero-count
  buckets. The first and last bucket may be partial; each point carries the
  bucket's UTC `periodStart` and the effective intersection
  (`coveredFrom`, `coveredToExclusive`) so partial coverage is visible.
- Rolling presets may therefore start/end within a calendar bucket. The
  series includes that partial edge bucket and counts only records inside the
  requested half-open interval.
- Default buckets: day for 7d/30d/90d; month for 12m. For custom dates, use
  day through 90 inclusive calendar days and month for longer ranges. The
  client cannot choose an arbitrary bucket; the server computes and validates
  it.
- Proposed maximum range: 12 calendar months. Reject any request outside the
  verified coverage horizon even if it is within this maximum. The actual
  maximum available history is the shorter of the approved 12-month cap and
  verified complete coverage. If coverage is not established, do not serve
  the trend.
- Reject a range whose start follows its end and reject conflicting preset
  and custom parameters.
- Comparison is **PROPOSED**: for any selected range, compare the immediately
  preceding interval with exactly the same elapsed duration as the effective
  primary interval. Its `endExclusive` equals the primary interval's
  `startInclusive`; its start is computed by subtracting that exact duration.
  This applies to `12m` after its calendar subtraction/clamping and to custom
  ranges capped at `asOf`. Return both explicit intervals and each partial
  bucket's covered bounds. If the comparison interval is outside verified
  history, reject the comparison request rather than substitute zeros or a
  shorter period. Whether comparison is included in the MVP remains for owner
  approval.

These recommendations resolve the proposal's semantics for review; they are
not approved product requirements or current API behavior.

### States and refresh behavior

**PROPOSED — OWNER APPROVAL REQUIRED:** The metric-state and refresh
behaviors below are recommendations, not approved product or privacy policy.

- **Loading:** skeletons preserving card/chart layout; announce loading status.
- **Success with data:** show counts with timestamp and date window labels.
- **Verified zero:** show `0` only when the exact value is verified and safe
  to disclose under the approved privacy rules.
- **Suppressed value:** show the explicit suppressed/unavailable state, never
  zero. In the proposed API, a suppressed count is `null` and has an explicit
  suppression status or indicator; `null` must not be interpreted as zero or
  as unavailable history.
- **Empty history:** distinguish a verified empty period (shown as zero only
  when safe to disclose) from suppressed counts, unavailable history, and a
  zero current snapshot.
- **Error:** show a retry action and never fabricate fallback values. After a
  failed refresh, previously successful data may remain only with its original
  `asOf` and a visible stale/error state as specified below.
- **Forbidden:** show an access-denied state; never translate 401/403 into
  empty metrics.
- **Unavailable/not implemented:** show an explicit unavailable state until
  the endpoint and approved access are deployed. Do not show demo values.
- **Invalid range:** validate in the UI for usability and on the server for
  correctness; return the repository-standard validation error.
- **Refresh:** refresh both the current snapshot and requested trend data;
  display their independent timestamps if they are not captured in a single
  consistent database snapshot.

### Data freshness and refresh policy

**PROPOSED — OWNER APPROVAL REQUIRED; not current product policy:**

- Maximum acceptable snapshot age: recommend **5 minutes** from the response's
  server-generated `asOf` time. The owner must approve or replace this
  threshold before implementation.
- **PROPOSED — OWNER APPROVAL REQUIRED:** Manual refresh should initiate a
  fresh authorized database read. A cached response must not be presented as
  the result of a successful manual refresh. No cache is approved by this
  proposal. If server-side caching is proposed later, it requires explicit
  owner approval, a defined maximum cache age, and clear disclosure of the
  source `asOf`; it must preserve the authenticated role boundary and never
  make data appear newer than its source.
- The UI must display the response's `asOf` timestamp. Once the approved age
  threshold is exceeded, it must clearly mark the value as stale (including
  an accessible textual status, not color alone). It must never label an
  over-threshold snapshot “current.”
- If refresh fails after a successful load, the UI may retain the last
  successful result only if it preserves and visibly labels its original
  `asOf`, marks it stale/unrefreshed, and displays the refresh error and retry
  action. It must not replace the error with zero counts or present the
  retained result as current. If no successful result exists, show the error
  state without metric values.
- Whether the same 5-minute freshness threshold and refresh behavior apply
  to the school-creation trend, if approved later, remains an owner decision.
  Until decided, the trend must show its own source `asOf` and must not imply
  it shares the snapshot's freshness or database-read time.

### Freshness acceptance criteria

These are **PROPOSED acceptance criteria pending owner approval**, not
approved service-level objectives:

- Tests establish that the UI computes/display freshness from the server
  `asOf`, not from the browser fetch completion time.
- At or below the approved age threshold, show the value as current; above
  the threshold, show the stale status. Test the exact boundary and clock/time
  calculations.
- A manual refresh performs a new authorized database read; assert that a
  cached response is not reported as the successful refresh result. Any
  separately approved cache must not change this manual-refresh requirement.
- On refresh failure, retain prior data only with its unchanged original
  `asOf`, stale label, visible error, and retry action. Verify no zero-value
  fallback and no “current” label. With no prior success, render no metric
  counts.
- If trend metrics are later approved, separately test their freshness and
  refresh behavior against the owner-approved policy and their own `asOf`.

### Export

No export is recommended for the initial implementation. Milestone 1 excludes
exports and no export endpoint or permission exists. Any future export would
need separate scope approval, data minimization, server-side authorization,
audit behavior, rate/size limits, and a decision on whether each role may
export its visible aggregates.

## 6. Proposed API contract

The endpoints below are proposals only. They are separate from the existing
`GET /platform/summary` contract and must not be added until API ownership and
policy approvals are obtained.

### Snapshot endpoint

**PROPOSED:** `GET /api/v1/platform/analytics/snapshot`

No query parameters are proposed. Unknown query parameters are rejected. The
response contains only the approved snapshot metrics, computed server-side in
PostgreSQL. There is no pagination.

Illustrative closed response shape (all metrics remain proposed):

```json
{
  "data": {
    "asOf": "2026-11-05T17:00:00.000Z",
    "schools": {
      "total": 30,
      "ACTIVE": 18,
      "SUSPENDED": 7,
      "CLOSED": 5
    },
    "plans": {
      "activeRecords": 8,
      "inactiveRecords": 6
    },
    "subscriptionAssignmentRecords": {
      "current": 8,
      "ended": 6
    },
    "suppressedMetrics": []
  }
}
```

Proposed schema rules: outer keys are exactly `data`; `data` keys exactly
`asOf`, `schools`, `plans`, `subscriptionAssignmentRecords`, and
`suppressedMetrics`; each metric object has only the shown keys. `asOf` is an
RFC 3339 UTC timestamp. A count is a non-negative integer, including `0` only
when verified and safe to disclose, or `null` when suppressed. Every
suppressed count must have its exact metric path (for example,
`schools.ACTIVE`) in `suppressedMetrics`; paths must identify known count
fields, with no duplicates. A null without that indicator is invalid. The
array is empty when nothing is suppressed. `null` never means zero or
unavailable history. The response contains no identifiers, school-level rows,
account fields, plan names/codes/entitlements, assignment records, or tenant
data.

### School creation trend endpoint

**PROPOSED, gated on verified history:** `GET
/api/v1/platform/analytics/school-creations`

Exactly one of `range` or the complete `from`/`to` pair is required; there is
no implicit default range. `from` and `to` together are required for custom
dates.

Parameters:

| Parameter | Type | Rule |
|---|---|---|
| `range` | enum | `7d`, `30d`, `90d`, or `12m`; mutually exclusive with `from` / `to` |
| `from` | ISO date | Required with `to`; inclusive UTC calendar date |
| `to` | ISO date | Required with `from`; inclusive UTC calendar date |
| `compare` | boolean | Optional; previous period under section 5; availability requires owner approval |

`bucket` is not client-selectable; the server applies the proposal in section
5. Unknown parameters, malformed or partial dates, invalid ranges, requests
outside verified history, and conflicting preset/custom parameters are
rejected. Return a bounded, ordered series with every intersecting bucket,
including zeros. The trend endpoint must not return school records or IDs.
Although custom date parameters are described for eventual API completeness,
they must be rejected/disabled in the initial release until the privacy review
in section 8 approves controls against overlapping-window differencing.
Likewise, `compare=true` remains unavailable until its privacy and product
decisions are approved.

Illustrative closed response shape:

```json
{
  "data": {
    "asOf": "2026-11-05T17:00:00.000Z",
    "historyCoverageStart": "2025-11-05T00:00:00.000Z",
    "window": {
      "startInclusive": "2026-11-04T00:00:00.000Z",
      "endExclusive": "2026-11-05T17:00:00.000Z",
      "bucket": "day"
    },
    "buckets": [
      {
        "periodStart": "2026-11-04T00:00:00.000Z",
        "coveredFrom": "2026-11-04T00:00:00.000Z",
        "coveredToExclusive": "2026-11-05T00:00:00.000Z",
        "countStatus": "available",
        "count": 6
      },
      {
        "periodStart": "2026-11-05T00:00:00.000Z",
        "coveredFrom": "2026-11-05T00:00:00.000Z",
        "coveredToExclusive": "2026-11-05T17:00:00.000Z",
        "countStatus": "available",
        "count": 8
      }
    ],
    "comparison": null
  }
}
```

For `compare=true`, `comparison` is an object containing its own
`startInclusive`, `endExclusive`, and equally shaped `buckets`; otherwise it
is null. The response uses strict closed schemas, UTC RFC 3339 timestamps,
ascending bucket order, and a documented maximum bucket count. Each bucket's
`countStatus` is `available` or `suppressed`; `count` is a non-negative
integer (including zero only when verified and safe to disclose) when
available, and `null` when suppressed. Within verified coverage, an actual
empty period is zero only when safe to disclose; otherwise mark it suppressed.
Outside coverage the request is rejected or the trend is unavailable, never
represented as zero.
It must not assert complete history before the verified
`historyCoverageStart`.

The sample's custom window ends today and is capped at `asOf`; its final bucket
is partial through 17:00Z. The date-range rules above define the window as
inclusive of November 5, while the effective end is capped to avoid future
time. Sample counts are illustrative and intentionally above the proposed
small-cell threshold; production values below an approved threshold must use
the documented suppression representation.

### Deferred endpoints and data

No security/activity aggregate endpoint is proposed for the MVP. Security
Administrator, Analyst, and Support are excluded from the proposed access
matrix. Security-event analytics, account statistics, plan distribution,
assignment trends, and school-specific drill-downs require separate product,
authorization, privacy, and data-contract approval.

### Validation and error behavior

- Require authentication, active account, an active eligible platform
  assignment, a known fixed role, a specifically approved Analytics
  permission, and the existing session-bound recent-MFA condition.
- Reuse platform middleware and error conventions; do not authorize based on
  query/body role fields or the frontend.
- These are GET routes, so they do not need a CSRF token under the existing
  read-route pattern. Any future write/export operation requires its own
  reviewed CSRF and permission design.
- Reject malformed dates, invalid ranges, conflicting query options, and
  unknown parameters with the repository-standard validation error shape.
- Proposed responses: `200` with the closed schemas above; `400` for invalid
  parameters using the standard error envelope; `401` for missing or invalid
  authentication; `403` for missing permission, ineligible assignment, or
  unmet recent-MFA requirement; `422 HISTORY_RANGE_UNAVAILABLE` when a
  syntactically valid trend request exceeds verified history; `500`/`503` for
  internal or unavailable service failures using the standard error envelope.
  These status/code details are proposed; confirm exact mapping against API
  conventions during implementation design. Never return an empty success
  response after failure, or translate 401/403 into zero metrics.
- Read-side audit logging for Analytics access is not defined by the current
  contract and requires a decision before implementation.

## 7. Authorization proposal

The owner has confirmed the proposed initial viewer roles as Platform Owner
and Platform Administrator, but **FINAL AUTHORIZATION IS PENDING**. This
direction does not authorize implementation or production permission
activation. Every route must remain denied until the exact permission mapping
is explicitly approved and implemented server-side.

| Role | Proposed MVP access | Status |
|---|---|---|
| Platform Owner | Snapshot metrics and school-creation trend, if the trend gate is met | Proposed initial viewer; final authorization pending |
| Platform Administrator | Snapshot metrics and school-creation trend, if the trend gate is met | Proposed initial viewer; final authorization pending |
| Platform Security Administrator | None | Excluded from proposed MVP |
| Platform Analyst | None | Excluded from proposed MVP; aggregate Overview policy does not imply Analytics access |
| Platform Support | None | Excluded from proposed MVP |
| Unknown/unmapped role | None | Deny by default |

### Candidate least-privilege permission identifiers

These are **proposed identifiers only**. They are not existing permissions,
are not present in the current production permission map, and must not be
added to runtime contracts or configuration until approved:

- `platform.analytics.snapshot.read` — read only the proposed current snapshot.
- `platform.analytics.school-creations.read` — read the historical school
  creation series; only after the history, range, privacy, and performance
  gates are met.

Proposed role-to-permission matrix:

| Proposed permission | Owner | Administrator | Security Administrator | Analyst | Support |
|---|---:|---:|---:|---:|---:|
| `platform.analytics.snapshot.read` | Proposed allow | Proposed allow | Deny | Deny | Deny |
| `platform.analytics.school-creations.read` | Proposed allow | Proposed allow | Deny | Deny | Deny |

Final permission IDs, role assignment, and field scope all require owner
approval. The API must derive the role and permission from the authenticated
server-side platform assignment; client-supplied role values and frontend
visibility are never authorization evidence. Enforce active global account,
active eligible assignment, recent session-bound MFA, and route permission
for every request. Do not query unauthorized metrics before authorization.

The production map must remain unchanged. Current Owner, Administrator,
Security Administrator, and Support mappings have no grants; Analyst has only
own-account self-MFA. A frontend navigation change cannot substitute for
backend authorization.

## 8. Data access, privacy, and performance

### Data restrictions

- Use database-side `COUNT`/grouping queries that return only approved
  aggregates.
- Never load per-school, per-user, or per-subscription rows and hide them in
  the browser.
- Do not query or expose student, guardian, staff, academic, attendance,
  library, notification, fee, payment, financial, or branch records.
- Do not include identifiers, contact information, raw plan entitlements,
  actors, request IDs, or audit metadata in aggregate responses.
- No audit events are used in the proposed MVP. If an event aggregate is
  separately approved later, filter `schoolId IS NULL` and apply the exact
  role/event-type allowlist from the Superadmin contract before aggregation.
  Do not expand that allowlist by inference.
- Do not imply that a metadata subscription assignment is a billing
  relationship or an entitlement calculation.
- **PROPOSED — OWNER APPROVAL REQUIRED:** proposed minimum-cell threshold is
  five; under this proposal, counts from 1 through 4 receive primary
  suppression. A genuine count of zero may be returned as `0` only when
  verified and safe to disclose. Counts at or above five are not automatically
  safe to disclose. A suppressed value is `null` with an explicit suppression
  status or indicator; it must never be rendered as zero. The threshold and
  privacy policy remain pending owner approval.

  **PROPOSED — OWNER APPROVAL REQUIRED:** Primary suppression alone is
  insufficient. Apply complementary suppression whenever any displayed
  total, subtotal, or other dimension could reveal a primary-suppressed value
  by subtraction, addition, or reconciliation. This includes school totals
  and school-status breakdowns: if a status count is suppressed,
  suppress the total and enough other status counts to prevent recovering it;
  likewise suppress a component if a visible total and the remaining
  components would reveal it. Apply the same rule to every future aggregate
  dimension. The API must identify every suppressed value explicitly, and the
  UI must show an unavailable/suppressed state instead of a misleading
  partial, incomplete, or reconciling total. The exact complementary
  suppression method remains pending owner approval.
- Repeated-query differencing is not solved by a minimum cell threshold alone.
  Proposed controls are no arbitrary filters/group-by dimensions, approved
  preset windows only, bounded request rates, and privacy review of comparisons.
  Presets also overlap as `asOf` moves; test repeated snapshots and every
  preset combination, not just custom dates. Custom date windows and
  comparisons remain disabled until a test demonstrates that overlapping
  queries cannot trivially reconstruct suppressed cells or individual school
  activity. If that cannot be established, defer the trend entirely.
- Exact global status totals can also disclose a small category. Apply the
  same suppression review to snapshot cards; do not assume aggregate-wide
  means low risk.

### Query and storage considerations

- Use bounded date windows and a fixed maximum bucket count.
- Capture `asOf` and window bounds from the server. **PROPOSED consistency
  rule:** calculate `asOf` once as PostgreSQL `transaction_timestamp()` and
  execute every query contributing to one snapshot in one `REPEATABLE READ`
  transaction. A transaction at the default `READ COMMITTED` isolation is not
  sufficient to guarantee a shared snapshot across statements. Alternatively,
  use one SQL statement for all snapshot aggregates. If a consistent snapshot
  cannot be guaranteed, split and label the independently timed results;
  never claim exact cross-metric consistency.
- Inspect the generated SQL and query plans on a designated disposable
  PostgreSQL test database. Do not use Neon production/shared databases.
- `SecurityAuditEvent` currently has the exact index
  `(eventType, occurredAt)` named
  `security_audit_events_platform_type_occurred_idx`. It is not a partial
  platform-only index and does not include `schoolId`; it does not by itself
  guarantee efficient platform-scope filtering. Audit analytics are deferred,
  and any future query must be plan-checked against the `schoolId IS NULL`
  predicate and approved event-type filter. No audit-retention policy was
  found.
- `School.createdAt` and subscription `assignedAt`/`endedAt` do not show
  dedicated time-range indexes in the inspected model declarations. Measure
  query plans and realistic local data before proposing any index. Any schema
  migration requires separate authorization, review, and a disposable
  database; this proposal creates none.
- **PROPOSED — OWNER APPROVAL REQUIRED:** Manual refresh should perform a
  fresh authorized database read and cannot report a cached response as a
  successful refresh. Do not add a cache until freshness requirements,
  invalidation triggers, role separation, and consistency guarantees are
  approved. Any future server-side cache proposal requires explicit owner
  approval, a defined maximum cache age, and clear disclosure of the source
  `asOf`; do not share role-projected responses across roles.
- No retention cleanup, backfill, snapshot table, materialized view, or
  migration is proposed here.

### Proposed performance acceptance criteria

These are explicit **PROPOSED targets**, not measured results or owner-approved
service-level objectives:

- On a designated disposable PostgreSQL environment with representative data
  (at least 100,000 school rows and 1,000,000 subscription-assignment rows),
  snapshot SQL completes at p95 <= 500 ms.
- Under 20 concurrent read requests against that environment, snapshot API
  response time is p95 <= 1,000 ms, excluding browser rendering.
- School-creation trend SQL for the maximum permitted 12-month window meets
  the same 500 ms p95 target and returns no more than 367 daily buckets or 13
  monthly buckets (plus any explicitly required comparison buckets). Partial
  rolling windows can intersect one more UTC bucket than their nominal count
  of days or months.
- Record the database version, fixture size, query plan, and run conditions.
  If the target is not met, do not add indexes or schema changes without
  separate approval; revise the proposed limits/query design for owner review.
- These targets must be agreed before implementation and verified on
  non-production infrastructure. They are not claims about current
  production performance.

## 9. Testing strategy

### API authorization and contract

- Until rollout is separately approved, exercise the real production
  middleware and permission map and prove every Analytics request is denied
  for all roles. Do not use test-only permission overrides for these denial
  assertions.
- After rollout approval, test the exact approved role/permission matrix
  through the production map and real middleware. Test-only overrides may not
  be used as evidence of rollout authorization.
- Test anonymous requests, school-only users, inactive accounts, inactive or
  revoked assignments, unknown/unmapped roles, stale MFA, and direct API
  requests. All must fail closed as specified.
- Prove unauthorized roles cannot call either endpoint and that denied service
  methods are not reached.
- After explicit authorization, assert exact response keys and prove no
  identifiers, school details, account fields, assignment records, plan
  metadata, or tenant records leak.
- Test unknown query parameters, malformed dates, missing date pair,
  start-after-end, overlong/out-of-coverage ranges, invalid ranges, conflicting
  presets/custom dates, `compare` parsing, and maximum bucket enforcement.
- Verify UTC boundary behavior around midnight, leap day, month/year changes,
  month-end clamping, rolling interval endpoints, partial first/last buckets,
  and end-exclusive timestamps. Include DST dates and verify they do not
  change UTC bucket boundaries.
- Assert `asOf` and all snapshot metrics use one database snapshot, including
  a concurrent mutation test where practical.

### Metric correctness and PostgreSQL integration

- Use deterministic fixtures and a disposable local `*_test` or `*_ci`
  PostgreSQL database only.
- Compare school current-status totals, plan active/inactive **record**
  counts, and current/ended assignment **record** counts to the source rows at
  the defined transaction snapshot; cover all statuses and empty tables.
- Verify duplicate-current-assignment behavior against the approved database
  invariant. Do not silently report assignment records as distinct schools.
- After coverage is verified and trend access is approved, verify school
  creation counts in expected half-open UTC time buckets.
- Include records exactly at each start/end boundary and just outside the
  requested window.
- Prove assignment-ending is not named or counted as expiry/renewal.
- Test coverage boundary and prove unavailable historical data is not
  represented as a zero count.
- Test sparse/empty data, verified safe zero versus suppressed null/status,
  primary and complementary suppression (including school totals/status
  breakdown reconciliation), and repeated/overlapping query attempts for
  count reconstruction. Verify the UI never presents suppressed or partial
  totals as zero or as complete. If the
  approved controls cannot prevent practical differencing, disable custom
  windows/comparisons or the affected series.
- Test aggregate ordering, bounded bucket count, and query performance with
  `EXPLAIN` or an equivalent safe local check. Do not create a database, run
  migrations, or access a hosted database as part of this proposal.

### Frontend

- Test that until runtime rollout is approved, Analytics routes are
  unavailable and direct API calls remain denied. After rollout approval, test
  that only Owner and Administrator see the approved MVP content/routes.
- Test initial loading, successful current snapshot, real zero counts, empty
  history, unavailable endpoint, 401/403, retryable server/network errors,
  date validation, and refresh. Ensure zero, suppressed, unavailable, and
  incomplete-history states are distinct.
- Verify snapshot labels never imply a selected historical period and trend
  labels show exact UTC range, bucket, and partial-edge coverage.
- Test responsive layout at narrow and wide viewport sizes using browser
  viewport checks or equivalent visual/UI tests; also test keyboard operation,
  focus order, accessible chart names/legends, and equivalent textual/table
  data for every chart.
- Verify there are no export or drill-down controls unless separately
  approved.

## 10. Proposed implementation phases

These are sequencing suggestions only, not authorization to begin:

1. Complete owner approvals in section 11 and obtain backend/frontend
   agreement on the shared API/DTO contract.
2. Verify school and plan data semantics, assignment invariants, row-retention
   behavior, and query plans using only designated disposable PostgreSQL
   infrastructure. Do not propose migrations until evidence shows they are
   needed; migrations require separate authorization.
3. Validate historical completeness and privacy controls. If any gate fails,
   keep the school-creation trend unavailable; do not fabricate historical
   values.
4. After implementation authorization, implement and test the snapshot
   endpoint using the closed response contract and database-side aggregates.
5. Implement the school-creation trend only after its separate data-coverage,
   date-semantics, privacy, and performance gates pass.
6. Implement the responsive frontend using only approved fields and states;
   add API, database integration, accessibility, and viewport tests.
7. Run focused tests, typechecks, lint/build, approved local disposable-
   database integration checks, and `git diff --check`.
8. Treat production permission activation as a separate final approval and
   change. Approval of this specification or implementation does not activate
   permissions.

## 11. Final approval checklist

### Owner decisions already confirmed

- [x] **Milestone placement:** Platform Analytics belongs in a separate,
  later Superadmin milestone; it is not part of the currently approved
  milestone.
- [x] **Initial viewer direction:** Platform Owner and Platform Administrator
  are the proposed initial viewers. Final authorization is still pending.
- [x] **No implementation authorization:** implementation is not approved.
- [x] **No runtime rollout authorization:** permission activation is not
  approved.

### Decisions still requiring owner approval

- [ ] Approve the exact snapshot metrics: school status counts; active and
  inactive plan record counts; current and ended subscription assignment
  record counts. Confirm labels and whether to apply small-cell suppression.
- [ ] Approve the proposed school-creation trend as gated follow-up, or exclude
  it. If included, approve the history coverage policy, maximum 12-month cap,
  and whether comparison is part of the first trend release.
- [ ] Approve the proposed UTC range definitions: rolling 7d/30d/90d,
  calendar-subtracted 12m, inclusive UTC custom dates, UTC calendar buckets,
  partial-edge bounds, and zero-filled buckets only within verified coverage.
- [ ] Approve the comparison-window rules or defer comparisons.
- [ ] Approve proposed permission identifiers
  `platform.analytics.snapshot.read` and
  `platform.analytics.school-creations.read`, and the proposed Owner +
  Administrator role matrix. These identifiers do not currently exist.
- [ ] Decide whether viewing Analytics must be read-audited and define minimal
  audit metadata/retention if required.
- [ ] Approve or replace the proposed five-minute maximum snapshot age;
  confirm the proposed fresh-database-read behavior for manual refresh,
  decide whether a future server-side cache may be used (including its
  maximum age and `asOf` disclosure), and whether the same freshness policy
  applies to a later school-creation trend.
- [ ] Approve privacy controls: proposed minimum-cell threshold of 5,
  explicit suppression status, complementary suppression for totals and
  dimensions, fixed presets first, and deferral of custom
  ranges/comparisons until overlapping-query differencing is addressed.
- [ ] Confirm exclusion of global account statistics, revenue, payments,
  renewals, expirations, security-event analytics, exports, plan distributions,
  assignment trends, and detailed drill-downs from the MVP.
- [ ] Approve the proposed performance targets or provide replacements.

### Technical validation required before implementation

- [ ] Confirm whether at most one current subscription assignment per school
  is a database-enforced invariant; label metrics as assignment **records**
  unless unique-school counting is explicitly selected.
- [ ] Verify timestamp coverage, retention, deletion, correction, and backfill
  semantics for School creation history in a designated disposable database;
  identify a coverage source without development access to production data.
- [ ] Confirm UTC bucket/calendar calculations and comparison behavior with
  boundary tests before adopting them as API contract.
- [ ] Verify PostgreSQL snapshot consistency using one SQL statement or a
  `REPEATABLE READ` transaction with a shared `transaction_timestamp()`.
- [ ] Measure the snapshot and trend queries against representative local data
  and inspect query plans. The exact existing audit index is
  `(eventType, occurredAt)`; no audit analytics is included in the proposed
  MVP.
- [ ] Test low-count and repeated-query differencing controls. Keep custom
  ranges and comparisons disabled if controls are insufficient.
- [ ] Verify API closed schemas, validation/error envelopes, performance
  targets, responsive layout, keyboard access, and chart text alternatives.
- [ ] Obtain backend/frontend owners' agreement on the shared API/DTO contract
  and required documentation before implementation.

### Separate approval required before production permission activation

- [ ] Explicitly approve implementation after reviewing this specification.
- [ ] Separately approve the exact role-to-permission mapping for production.
- [ ] Only after that approval, change runtime permission configuration and
  validate denials/allows with real production middleware and the production
  permission map. No proposal or frontend visibility change activates access.

## 12. References inspected

- [Superadmin Milestone 1 contract](./superadmin-milestone-1-contract.md)
- [Platform API documentation](../api/platform-admin.md)
- [Platform API OpenAPI document](../api/platform-admin.openapi.yaml)
- [Architecture overview](./overview.md)
- [Database design](./database-design.md)
- [Authorization model](./authorization-model.md)
- [Overview page](../../apps/web/src/pages/superadmin/superadmin-overview-page.tsx)
- [Analytics preview page](../../apps/web/src/pages/superadmin/platform-analytics-page.tsx)
- [Audit Logs page](../../apps/web/src/pages/superadmin/platform-audit-page.tsx)
- [Schools page](../../apps/web/src/pages/superadmin/superadmin-schools-page.tsx)
- [Plans and subscriptions page](../../apps/web/src/pages/superadmin/platform-plans-page.tsx)
- [Platform permission map](../../apps/api/src/modules/authorization/platform-permissions.ts)
- [Platform API router](../../apps/api/src/modules/platform-admin/platform-admin-router.ts)
- [Platform API tests](../../apps/api/src/modules/platform-admin/platform-admin-router.test.ts)
- [Platform store](../../packages/database/src/platform-store.ts)
- [Platform database contracts](../../packages/database/src/platform-contracts.ts)
- [Prisma schema](../../packages/database/prisma/schema.prisma)
