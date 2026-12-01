# Automatic School Oversight: read-only inspection findings

> **STATUS: FINDINGS ONLY — NO DESIGN, CONTRACT, PERMISSION, OR
> IMPLEMENTATION IS APPROVED.** Prepared 2026-11-17 under
> [TD-7](../workflows/collaboration.md#td-7-automatic-school-oversight-read-only-inspection),
> a separate project-owner authorization for read-only inspection and
> reporting. TD-7 is not an extension of TD-6. Developer A has not reviewed
> or approved this inspection or its findings. Recommendations are
> proposals.
>
> **Follow-up 2026-11-17:** H1 and the direction for H2 are addressed by the
> project-owner decision
> [`2026-11-17-school-owner-role-and-summary-oversight.md`](../decisions/2026-11-17-school-owner-role-and-summary-oversight.md)
> (direction only; reviews pending). The findings below are unchanged.

## Method and limits

- **Inspected:** source code, tests, API documentation, decision records, and
  the Prisma schema in `apps/api`, `apps/web`, `packages/database`, and
  `docs`.
- **Not inspected:** no database, development or production, and no running
  server was queried. Findings describe what the code can return, not what
  any school has entered.
- **Accuracy:** route and permission findings come from the routers and the
  permission catalog (`packages/database/src/permissions-catalog.ts`). Most
  domain API documents remain proposals pending joint review (Phases 04–10).
  Anything described as available is implemented code, not an approved
  shared contract.
- **Principle applied:** operational modules capture and manage school
  activity. The Owner portal consolidates authorized information from them.
  Headteacher commentary may supplement this but is never a mandatory
  dependency ([proposal §0](../api/management-reports-proposal.md#0-direction-operational-records-first-revised-2026-11-17)).

## Summary

1. **Core operations are digitized.** Admissions and student records,
   transfers, academic structure, staff and HR records, student and staff
   attendance, timetabling, assessments and results, student finance, and
   library circulation all have implemented, school-scoped, permission-gated
   APIs backed by real database records. The web pages show no mocked data.
2. **The Owner sees four live figures and a lot of "unavailable".** The Owner
   portal reads four existing reports: attendance marks, academic
   completeness, finance summary, and staff total. Enrollment, school health,
   developments, and important matters are shown as unavailable. It still
   carries a "Latest Headteacher report" card from the superseded direction.
3. **Useful aggregates already exist but aren't exposed.** Class- and
   term-level attendance summaries that count finalized against total
   sessions are implemented in the database layer but are not called by any
   service or route.
4. **The Owner's legitimacy is unsettled.** The Owner permission baseline (T1)
   is unconfirmed, and no application code provisions any school role or
   grant. The TD-3 nine-role design does not include an Owner role: it plans
   to retire `school_owner_director` holders. That conflicts directly with an
   Owner-centred oversight direction and must be resolved first (H1).
5. **Oversight permissions are over-broad.** The source permissions behind the
   existing reports also open record-level data. `assessments.read` opens
   per-student marks and report cards; `attendance.register.read` opens
   per-student register records. The Owner baseline grants both, which
   contradicts the portal's "no student-level data" stance.
6. **There are no branch breakdowns.** Branch is recorded only on student
   placements, transfers, and role grants. Attendance, finance, staff,
   assessment, and library records carry no branch, so per-branch oversight
   is not possible from current data.

## Module inventory

Legend for **Owner view**:

- **Yes:** an aggregate read exists and the derived Owner baseline grants
  its permissions.
- **Partial:** an aggregate exists but is limited, or it comes with
  record-level access.
- **No:** nothing suitable.

All routes are under `/api/v1/schools/{schoolId}`. All school routes use
`requireSchoolPermission`, which counts only active school-wide grants, except
the two branch transfer reads, which use `requireBranchPermission`.

| Module | What it records | Workflows that exist | Key read endpoints (permission) | State | Scope | Owner view | Duplicated elsewhere? |
|---|---|---|---|---|---|---|---|
| **Admissions and students** | Applications with guardians and status history; students (`ACTIVE`, `TRANSFERRED`, `GRADUATED`, `WITHDRAWN`); profile revisions; guardians; placements (class, stream, optional branch); admission numbers | Application create, review, admit; student update and status change; guardian links; internal, outgoing, and incoming transfers with review | `/admission-applications` (`admissions.application.read`); `/students` (`students.profile.read`); `/student-transfers` (`students.transfer.read`); branch variant (branch grant) | Real | School-wide; branch only for transfers and placements | **No.** No enrollment aggregate exists. `/students` `meta.total` needs record-level `students.profile.read`, which the Owner baseline denies (★). | `/reports/students` is the same records, paginated |
| **Academic configuration** | Academic years, terms, classes, streams, subjects, class-subject assignments | Create and update structure | `/academic-years`, `/terms`, `/classes` (`academics.configuration.read`) | Real | School-wide | Yes (configuration only) | — |
| **Attendance** | Registers (`STUDENT_DAILY`, `STUDENT_LESSON`, `STAFF_DAILY`; `OPEN` or finalized, finalizer, timestamps); records with status (`PRESENT`, `ABSENT`, `LATE`, `EARLY_DEPARTURE`) and reasons; correction revisions | Open register, mark, finalize, correct with revision history | `/attendance/summary` (date × status counts); `/attendance/registers` and records (`attendance.register.read`); `/reports/attendance` (+`reports.attendance.read`) | Real | School-wide; no branch on registers | **Partial.** Counts of marks only: no rate, no expected-versus-taken. The same permission opens per-student records. | `/reports/attendance` duplicates `/attendance/summary` |
| **Timetable** | Periods, rooms, staff availability, timetables (draft or published), lessons, events | Build, publish, unpublish | `/timetable-periods`, `/rooms`, `/academic-years/{id}/timetables`, lessons (`timetable.read`) | Real | School-wide | No (Owner baseline denies `timetable.read`) | — |
| **Assessments and results** | Grading scales and bands; assessments (`DRAFT` → `OPEN` → `MODERATION` → `FINALIZED` → `PUBLISHED`); results with revisions and events | Create, enter (assignment-checked), correct, moderate, finalize, publish | `/academic-summary` and `/reports/academics` (counts: assessments, eligible, entered, missing, published); `/assessments/{id}/marks`; `/students/{id}/report-card` (all `assessments.read`) | Real | School-wide | **Partial.** Completeness counts only, with no outcomes, averages, or grade distribution. `assessments.read` also opens marks and report cards. | `/reports/academics` duplicates `/academic-summary` |
| **Finance and student accounts** | Fee structures and items; student accounts; charges; payments, receipts, allocations, reversals; adjustments; refunds; reconciliation outcomes | Post charges, record payments (idempotent), allocate, reverse, adjust, refund, reconcile | `/finance/reports/summary` and `/reports/finance` (`finance.reports.read`): payments received and count, charge count, outstanding, unapplied credit, reconciliation exceptions; `/finance/accounts` (`finance.accounts.read`); `/finance/reconciliation/exceptions` | Real | School-wide | **Yes** (summary). Record-level accounts and payments are denied (★). | `/reports/finance` duplicates the finance summary |
| **Staff and HR** | Departments; staff (`ACTIVE`/`INACTIVE`), status events; employment episodes; class and subject assignments | Create and update staff, status change, start and end employment, assign and end assignments | `/staff` (`staff.profile.read`); `/staff/{id}/employments` (`staff.employment.read`); `/staff/{id}/assignments` (`staff.assignment.read`); `/reports/staff` (+`reports.staff.read`) | Real | School-wide | **Partial.** A directory total only, with no status, department, or vacancy breakdown. | `/reports/staff` is the same directory |
| **Library** | Categories, items, copies, policy, loans, reservations | Catalog, issue, return, renew, reserve, set policy | `/library/reports/loans` (`library.reports.read`): checked out, active, returned, overdue | Real | School-wide | No (the Owner baseline denies all library keys) | — |
| **Communication** | Per-user notifications | Read own inbox, mark read | `/notifications` (`communication.notifications.read`) | Real | Own user only | No; not an oversight source | — |
| **School profile** | Name and contacts | Read and update | `GET /schools/{id}` (`school.profile.read`) | Real | School | Yes | — |
| **Facilities, inventory, transport, meals, health, discipline, payroll, expenditure** | — | — | — | **Unavailable**: no model, route, or page | — | No | — |

## A. Existing operational capabilities

All modules in the inventory except the last row are implemented end to end
(schema, store, service, router, tests) against real records. Their strengths
for oversight:

- **Histories.** Status-event and revision histories exist for applications,
  students, staff, results, and attendance corrections. Changes over time can
  be derived from records, not narrated.
- **Lifecycle states.** Attendance registers (open or finalized),
  assessments (draft to published), finance reconciliation outcomes, and
  library loans (overdue) all carry explicit states. These are natural
  completeness and exception signals.
- **Staff attendance.** `STAFF_DAILY` registers record staff attendance.

## B. Existing Owner dashboard capabilities

Sources: `apps/web/src/pages/owner-director-portal.tsx`,
`apps/web/src/config/owner-director-dashboard.ts`, and
`SchoolOwnerDirectorDashboardPage` in
`apps/web/src/pages/role-dashboards.tsx`. The Owner/Director dashboard is
routed at `/leadership/owner-director` behind the TD-1 leadership role
context.

| Widget | Source | Status |
|---|---|---|
| Total staff | `GET /reports/staff?limit=1` → `meta.total` | Live, if permitted |
| Attendance · 30 days | `GET /reports/attendance` (browser-local 30-day window) | Live. Shows the total count of marks, not a rate. |
| Academic progress | `GET /reports/academics` (first active year and term) | Live. Shows entered against eligible results and published counts. |
| Fee collections and balances | `GET /reports/finance` (30 days) | Live. Shows collected, payment count, and outstanding. |
| Overall school health | — | Shown as "Not assessed" |
| Student enrollment, enrollment and retention | — | Shown as unavailable (no aggregate, and the Owner is denied student records) |
| Important developments; Important matters | — | Shown as unavailable (no feed) |
| Latest Headteacher report; Management Reports tab | — | **Reflects the superseded mandatory-report direction**; needs a later, authorized change |

The portal handles `403` as "unavailable" and never invents values, which
matches the direction.

**Headteacher portal.** `PrincipalHeadteacherDashboardPage` renders the shared
school overview (`dashboard-page.tsx`: `/reports/dashboard`, `/students`,
`/admission-applications`, `/staff`, `/attendance/summary`) and links to
Academics, Attendance, Assessments, Staff, Timetable, and Reports.

The derived Headteacher baseline (T1, 12 keys) is almost entirely read-only.
Every `manage`, `correct`, `finalize`, and `publish` key is denied or left
for a separate decision. Headteachers therefore **observe** operations but,
under that baseline, do not perform them.

`reports.dashboard.read` cannot work for the Headteacher until T3 removes its
`finance.reports.read` dependency.

## C. Information already available but not exposed to the Owner

| Information | Where it exists | Why it isn't exposed |
|---|---|---|
| Attendance by class and term, with **finalized against total sessions**, enrolled count, and present, absent, late, and early-departure counts | `attendanceClassSummary` and `attendanceTermSummary` in `packages/database/src/operations-store.ts` | Implemented in the store but called by no service or route |
| Enrollment by status (active, transferred, graduated, withdrawn), admissions pipeline by status, transfers by status | Student, application, and transfer tables and their list filters | Available only through record-level list endpoints (`students.profile.read`, `admissions.application.read`); no count-only aggregate |
| Staff by status and department; current teaching assignments coverage | Staff, department, and assignment tables | The staff report returns a directory total only |
| Staff attendance | `STAFF_DAILY` registers | The Owner portal requests attendance without a register type, so staff and student marks are combined |
| Unapplied credit and reconciliation exceptions | `FinanceReport` already returns them | The Owner portal doesn't display them |
| Library overdue loans | `/library/reports/loans` | The Owner baseline denies `library.reports.read` |
| Timetable published or not for the active year | Timetable status | The Owner baseline denies `timetable.read` |
| Assessments by lifecycle status, and missing results | `AcademicSummary.missingCount`; assessment status | The portal shows entered and published only |

## D. Genuine operational functionality gaps

None of the following is captured by any module. Each would need a new
module or a module change; commentary must not stand in for any of them.

- facilities, rooms condition, assets and inventory;
- transport;
- meals and kitchen;
- health and medical;
- discipline, safeguarding, and incidents;
- payroll and staff payments;
- school expenditure, budgets, suppliers, and procurement;
- staff leave and appraisal;
- a school calendar of instructional days and holidays;
- a school-local timezone;
- an expenditure side of finance (only student receivables exist);
- academic outcome aggregates (averages, grade distributions, trends);
- a school-wide activity or developments feed;
- notification templates and triggers for oversight events.

Facilities and inventory, explicitly listed in the TD-7 scope, **do not
exist** in the codebase.

## E. Data-quality and freshness gaps

- **Freshness.** Every report is computed live from records on each request.
  There is no caching or snapshot, so freshness equals data-entry
  timeliness. No figure carries an "as of" or "last recorded" timestamp, and
  stale data looks the same as current data.
- **Completeness is not measured against expectation.** Attendance counts
  marks present but cannot tell missing registers from absent students.
  There is no school calendar and so no expected-days basis. The unexposed
  finalized/total session counts are the closest existing signal.
- **Open versus finalized.** The attendance report counts records from open
  (unfinalized) registers alongside finalized ones.
- **Time windows.** Date windows come from the browser's local date in the
  Owner portal. The School model has no timezone, so a school's "today" isn't
  authoritative.
- **Academic period selection.** The Owner portal picks the first active year
  and term returned. Schools with no active year or term show nothing,
  correctly shown as "No active academic year".
- **Module adoption.** A school that doesn't use a module returns empty
  results, which look identical to zero activity. "Module not in use" isn't
  distinguishable.
- **Mixed populations.** Untyped attendance summaries combine student and
  staff registers.
- **Overlapping endpoints.** `/reports/*` duplicate module summaries
  (`/attendance/summary`, `/academic-summary`, `/finance/reports/summary`).
  Oversight should use one source per figure.

## F. Authorization, school-isolation, and branch-boundary considerations

1. **Owner role status (blocking).** TD-1 reserves `school_owner_director`
   and the web routes an Owner dashboard. TD-3's nine approved roles omit an
   Owner, and its legacy table says Owner/Director holders are reviewed and
   moved to School Admin or Headteacher. Once inactive, "the existing
   dashboard shows as unavailable". No application code provisions any
   school role or grant, and the T1 Owner baseline is unconfirmed.
2. **Over-broad source permissions.** The derived Owner baseline grants
   `attendance.register.read` and `assessments.read`. These also authorize
   per-student register records, per-assessment marks, and student report
   cards. Owner oversight should rely on **aggregate-only** permissions or
   endpoints, not record-level source keys. Changing that is a permission
   decision (T1/T2, M8-style separation as in T3).
3. **School isolation.** Every inspected school route resolves access for the
   path `schoolId` through active membership and active school-wide grants,
   and returns a non-disclosing `404` for inaccessible schools. Platform
   access confers no school access. Oversight must keep these properties: one
   school per request, with no cross-school or platform aggregation of
   school data.
4. **Branch boundaries.** School-wide checks ignore branch-limited grants, as
   intended. Only transfers have branch-scoped reads. Because most records
   carry no branch, (a) a branch-limited holder can't receive branch-filtered
   oversight, and (b) per-branch Owner views would need branch attribution in
   attendance, finance, staff, and assessments first: a data-model decision.
5. **UI gating is not authorization.** The web hides widgets based on
   returned permission keys; the server enforces. Keep this split.
6. **Exports.** `reports.exports.generate` (up to 5,000 rows per CSV) is
   denied to both leadership roles (★). Oversight shouldn't require exports.

## G. Recommended Owner oversight indicators (proposals)

Each indicator reads from the module that owns the record and shows "not
recorded", "not visible to you", or "module not in use" rather than zero
when data is absent. None is approved.

| Indicator | Source module and existing basis | New work implied |
|---|---|---|
| Enrollment by status, with change over the term | Students and status events | Count-only aggregate endpoint; permission decision |
| Admissions pipeline by status | Admission applications | Count-only aggregate |
| Transfers in progress or completed | Student transfers | Count-only aggregate |
| Student attendance rate and **register completion** (finalized ÷ total sessions) per class and term | Attendance: `attendanceTermSummary` and `attendanceClassSummary` (exist, unexposed) | Expose through the attendance module; school calendar and timezone for "expected" |
| Staff attendance | Attendance, `STAFF_DAILY` | Typed summary in the Owner view |
| Assessment completeness: missing results, assessments by lifecycle state | Assessments: `AcademicSummary` (exists) | Show `missingCount` and status breakdown |
| Academic outcomes (grade distribution, averages) | Results and grading bands | New aggregate; privacy and moderation decision |
| Fees collected, outstanding, unapplied credit, reconciliation exceptions | Finance: `FinanceReport` (exists) | Display only |
| Staffing: active staff by department; classes or subjects without a current teacher | Staff and assignments; class-subject assignments | Aggregate endpoint |
| Timetable published for the active year | Timetable status | Status-only read |
| Library overdue loans | Library loan report (exists) | Permission decision |
| Data freshness per source (latest recorded date) | Each module's timestamps | Per-source "last recorded" field |

Optional Headteacher commentary may be shown beside these but never gates
them.

## H. Items requiring approval

| # | Item | Required approver(s) |
|---|---|---|
| H1 | Reconcile Owner oversight with TD-3, which retires `school_owner_director`: does an Owner role exist, and who holds it? | Project owner (TD-3 decision); Developer A review |
| H2 | Confirm the Owner and Headteacher permission baselines (T1/T2), and decide on aggregate-only oversight permissions instead of record-level source keys | Permission owners; both developers |
| H3 | New aggregate read endpoints in modules owned by Developer A (students, admissions, attendance, assessments, staff, library) | Developer A, or a new explicit project-owner delegation with Developer A's later review |
| H4 | Whether `/reports/*` or the module summaries become the single source for each figure | Developer A; both developers for shared contracts |
| H5 | An authoritative school-local timezone and school calendar | Project owner (designate approver); Developer A for the data model; migration approval |
| H6 | Branch attribution in operational records, if per-branch oversight is wanted | Project owner; Developer A; migration approval |
| H7 | Academic outcome aggregates (privacy, moderation, publication rules) | Project owner; privacy approver; Developer A |
| H8 | New operational modules for the section D gaps | Project owner (priority); Developer A |
| H9 | Updating the Owner portal's superseded "Latest Headteacher report" and Management Reports entries | Project owner authorization for a frontend change |
| H10 | The disposition of Management Reports Slice 1 and any optional commentary design | Project owner (fresh decision under the 2026-11-17 direction) |

## Recommended next implementation milestone (proposal; not authorized)

**Owner oversight, milestone 1: expose existing aggregates only.** No new
modules, no schema change, no new data entry.

1. Resolve H1 and H2 first. Without an Owner role and an aggregate-only
   permission decision, any Owner endpoint either fails closed or
   over-exposes record-level data.
2. Expose the existing attendance term and class summaries and typed staff
   attendance through the attendance module, read-only and school-wide.
3. Add count-only aggregates for enrollment, admissions, and transfers by
   status in the admissions/students module.
4. Show the figures already returned but not displayed: missing results,
   unapplied credit, and reconciliation exceptions.
5. Add a per-source "last recorded" timestamp, and separate "not recorded"
   from zero and from "not authorized".
6. Remove the superseded Headteacher-report widget from the Owner portal.

Every step needs its own authorization; steps 2, 3, and 5 touch modules owned
by Developer A (H3).
