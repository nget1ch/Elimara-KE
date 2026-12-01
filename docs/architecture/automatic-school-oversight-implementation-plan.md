# Automatic School Oversight: implementation-readiness plan

> **STATUS: PLANNING ONLY — NOTHING HERE IS APPROVED OR AUTHORIZED FOR
> IMPLEMENTATION.** Prepared 2026-11-17 at the project owner's request. It
> builds on the [inspection findings](automatic-school-oversight-inspection.md)
> and the project-owner decision
> [School Owner role and summary-only oversight](../decisions/2026-11-17-school-owner-role-and-summary-oversight.md).
> Developer A has not reviewed or approved that decision, the inspection
> findings, or this plan. TD-7 has expired, and TD-6 is limited to its
> Management Reports scope; neither is authority for any work here. Candidate
> names for permissions, endpoints, and DTOs are illustrative proposals, not
> contracts.

## How to read this plan

Each task carries one or more governance labels:

| Label | Meaning |
|---|---|
| **PO** | Project Owner decision required. |
| **DA** | Developer A review required (owner of `apps/api` and `packages/database`; see [module ownership](../development/module-ownership.md)). |
| **PERM** | Permission-owner approval required (T1/T2 and grants; the owners are not yet named in the repository). |
| **SEC** | Independent security review required. The reviewer is not yet designated. |
| **READY-AFTER** | Ready for implementation only after the listed approvals and an explicit implementation authorization. |

No task in this plan is ready for implementation today.

## Starting facts (from the inspection; not re-audited)

- School routes check permissions with `requireSchoolPermission`, which counts
  only active school-wide grants. Branch-limited grants never count.
- The permission catalog is `packages/database/src/permissions-catalog.ts`.
  Keys are seeded by SQL migrations (for example
  `20261108140000_registrar_transfer_permissions`), so **every new permission
  key needs a reviewed migration** and separate approval to apply it.
- No application code creates school roles or grants. Role rows come from the
  TD-3 provisioning script, which is designed but not built (the three TD-3
  keys and their migration are absent).
- The Owner portal is `apps/web/src/pages/owner-director-portal.tsx`, routed
  at `/leadership/owner-director` by
  `apps/web/src/components/leadership/school-leadership-route.tsx` behind the
  TD-1 leadership role context.
- Branch attribution exists only on student placements, transfers, and role
  grants.

---

## Workstream A — School Owner RBAC

**Goal:** introduce School Owner as a distinct school-level role with
summary-only access, without automatic reassignment and without operational
permissions.

| # | Topic | Plan | Status and labels |
|---|---|---|---|
| A1 | Role definition | Add School Owner as a reserved per-school role alongside TD-3's eight school roles. Candidate key: the existing `school_owner_director`, which keeps the TD-1 contract stable. Display name to be decided. | **Unresolved:** key and display name. PO, DA |
| A2 | Role-context representation | Keep `GET /schools/{schoolId}/access` (TD-1) as the source of `leadershipRoleKeys` and the presentation-only `primaryRoleKey`. Confirm Owner-first precedence still holds once Headteacher users may also hold Owner, and that role keys remain presentation only, never authorization. | PO, DA (TD-1 contract) |
| A3 | Permission assignment | The Owner role holds **only** summary-read keys (Workstream B) plus `school.profile.read`, and possibly `school.profile.update` (T1 #2 needs reconfirming). No `manage`, `correct`, `finalize`, `publish`, `record`, or record-level `read` keys. T1's `assessments.read` and `attendance.register.read` grants are withdrawn from the proposed Owner baseline. | **Unresolved:** final baseline. PERM, DA, SEC |
| A4 | Authorization boundaries | Server-side, school-wide grants only. Branch-limited Owner grants confer nothing school-wide. There is no Owner path into the platform plane. The Owner role confers no assignment authority over other roles. | DA, SEC |
| A5 | Who may assign the Owner role | **Unresolved; no process is approved.** TD-3 §7 lets School Admin assign school roles except School Admin under `school.accounts.manage`. Whether School Admin may assign or remove School Owner is undecided. Because the Owner oversees the school, letting an administrator grant or revoke it is a governance question. The least-privileged interim position is that **no in-app path assigns School Owner**. | PO, PERM, SEC |
| A6 | First-Owner setup | Follow M11 option (A) in the [leadership proposal §5](school-leadership-roles-proposal.md): a reviewed, audited, per-school operator script with no self-assignment, refusal on drift, refusal for platform-assigned users, and second-person review for production runs. **Blocker:** credential bootstrap. No delivery channel exists, so it needs its own design. TD-3 explicitly excluded first-Owner provisioning. | PO, DA, SEC |
| A7 | Existing Owner accounts and legacy handling | No automatic reassignment. Run a separately authorized, read-only inventory of `school_owner_director` holders per environment. Each holder keeps their current grants until an explicit, audited per-holder decision (M10). Holders whose current grants exceed the summary-only baseline need a per-holder decision before the baseline is enforced. Narrowing someone's access is a change too. | PO, DA |
| A8 | Retirement-script implications | The TD-3 provisioning and retirement script (not yet built) must exclude `school_owner_director` from retirement. It must refuse to deactivate it, and refuse to adopt it with permissions that differ from the confirmed baseline. The legacy table row in [RBAC design §8](rbac-redesign-design.md) is not to be applied (§12). | DA, SEC |
| A9 | Backend tests | Owner allowed on each summary endpoint and denied (`403`) on every record-level route, including marks, report cards, registers and records, students, applications, accounts, and payments. Branch-only Owner grant is denied school-wide. Cross-school access returns `404`. Inactive role grants nothing. The provisioning script is idempotent, refuses drift, never deactivates Owner, and never reassigns holders. No self-assignment. Audit events are written. Database-backed cases run on disposable PostgreSQL only. | DA |
| A10 | Frontend tests | Owner portal renders only server-authorized widgets. Each data state (Workstream C) renders distinctly. A Headteacher-only or School Admin-only user does not get the Owner route. A dual-role user sees each role's context correctly. | Developer B |
| A11 | Reviews | DA for role, catalog, provisioning, and authorization changes. SEC for the assignment model, first-Owner script, credential bootstrap, and baseline. PERM for the baseline. | — |

---

## Workstream B — Summary-only oversight permissions and APIs

### B.1 Permission model

- **Unresolved (PERM, PO):** per-domain summary keys or a single oversight
  key. **Recommendation:** per-domain keys, owned by each module, for least
  privilege and module ownership. Illustrative candidates, none in the
  catalog: `students.summary.read`, `attendance.summary.read`,
  `results.summary.read`, `staff.summary.read`.
- **Reuse candidates:** two existing keys already open only aggregates, but
  reuse still needs PERM review.
  - `finance.reports.read` opens only `GET /finance/reports/summary`.
  - `library.reports.read` opens only `GET /library/reports/loans`.
- **Not substitutes:** `assessments.read`, `attendance.register.read`,
  `students.profile.read`, `admissions.application.read`,
  `students.transfer.read`, `staff.profile.read`, `staff.assignment.read`,
  `timetable.read`, and the `reports.*` keys whose routes require those
  source keys. Each also opens record-level routes.
- **Rules:**
  - Every new key needs a catalog entry and a seeding migration (DA, plus
    migration approval).
  - Summary keys must open only aggregate endpoints, so no record-level route
    may accept them.
  - Every summary endpoint is school-wide only and refuses branch-only grants.

### B.2 Endpoint and DTO conventions (proposal)

- Each aggregate lives in the module that owns the source records, behind
  that module's application interface. A composite Owner endpoint is
  optional and later, and would only compose module summaries under each
  module's own key.
- **Aggregate DTOs only:** counts, totals, rates, distributions, the window
  used, and source timestamps. No names, identifiers, or per-person rows.
  **Unresolved (PO, privacy, SEC):** small-group suppression.
- **Freshness fields:** each summary carries a `lastRecordedAt` from a
  persisted record timestamp (B.3), or `null` when none exists. It is never
  the request time.
- **State fields:** each summary distinguishes module not in use, no records,
  and incomplete (Workstream C) from the data, not from client guesses.
- **Windows:** prefer server-resolved academic windows (the active term's
  `startsOn`–`endsOn`) over client dates. Arbitrary date windows wait for the
  school timezone decision.
- **Route ordering:** a static path such as `/students/summary` must be
  registered before `/students/:id`. UUID validation would otherwise reject
  it.

### B.3 Indicator matrix

"Aggregate?" describes the existing endpoint or service. "Reuse?" asks whether
it can safely back the Owner indicator as is.

| Indicator (meaning) | Source module | Existing endpoint or service | Aggregate? | Reuse? | Summary permission needed | New endpoint/DTO? | Branch | Freshness and completeness | Owner, reviewers |
|---|---|---|---|---|---|---|---|---|---|
| **Student attendance rate** (share of marks present or late over the term) | attendance | `attendanceTermSummary` in `operations-store.ts` (unexposed); `GET /attendance/summary` (date × status counts) | Store: yes. Route: yes, but gated by record-level `attendance.register.read`. | Store logic: yes. Route: **no** (key). | Candidate `attendance.summary.read` | Yes: expose the term summary through the attendance service and a new route, typed `STUDENT_DAILY` | None: registers have no branch. Do not break down by branch. | `lastRecordedAt` = latest `AttendanceRecord.markedAt` or register `finalizedAt`. Exclude or flag open registers. | attendance (DA); PERM, SEC |
| **Register completion** (finalized ÷ total sessions, per class and term) | attendance | `attendanceClassSummary` and `attendanceTermSummary` (`finalizedSessions`, `totalSessions`; unexposed) | Yes | Logic yes; needs a route | `attendance.summary.read` | Yes | None | Measures recorded sessions only. "Expected sessions" needs a school calendar (H5), so do not claim an absolute rate. | attendance (DA); PERM, SEC |
| **Staff attendance** | attendance | Same summaries with type `STAFF_DAILY` | Yes | Same as above | `attendance.summary.read` (or a separate staff key; PERM) | Yes (typed) | None | As above. Never combine staff with students. | attendance (DA); PERM |
| **Assessment completeness** (results entered, missing, published) | assessments | `GET /academic-summary`, `/reports/academics` → `AcademicSummary` | Yes | **No**: `assessments.read` also opens marks and report cards | Candidate `results.summary.read` | Route only; the DTO exists | None | Needs an active year and term. Add `lastRecordedAt` = latest `AssessmentResult.enteredAt`/`updatedAt`. | assessments (DA); PERM, SEC |
| **Academic performance** (grade-band distribution, mean percentage, per class or subject) | assessments | None | — | — | `results.summary.read` | **Yes**: new aggregate | None | **Unresolved (PO, privacy, SEC):** include only `PUBLISHED` (or also `FINALIZED`) assessments; minimum group size; weighting (no weighted summaries exist). | assessments (DA); PO, PERM, SEC |
| **Enrolment by status** (active, transferred, graduated, withdrawn; term change) | students | Only `GET /students` `meta.total` (record-level) | No | No | Candidate `students.summary.read` | **Yes** | Optional, from current `StudentPlacement.branchId` only, with an explicit "unattributed" bucket | `lastRecordedAt` = latest `StudentStatusEvent.occurredAt`/`Student.updatedAt`. Trends from status events. | students (DA); PERM, SEC |
| **Admissions pipeline** (applications by status, admitted this term) | admissions | Only `GET /admission-applications` (record-level) | No | No | `students.summary.read` or a separate admissions key (PERM) | **Yes** | None | `submittedAt`, `admittedAt`, etc. | admissions (DA); PERM, SEC |
| **Transfers** (in progress, completed, by type) | students (transfers) | `GET /student-transfers` (record-level, `students.transfer.read`) | No | No | `students.summary.read` (PERM) | **Yes** | Transfers carry branches, so school-wide counts by destination or source branch are possible | `completedAt`, `updatedAt` | students (DA); PERM, SEC |
| **Fees collected, outstanding, unapplied credit, reconciliation exceptions** | finance | `GET /finance/reports/summary` → `FinanceReport` (also `/reports/finance`) | **Yes** | **Yes**, under `finance.reports.read` (PERM confirms) | `finance.reports.read` (existing) | Add `lastRecordedAt` only | None | `lastRecordedAt` = latest `FinancialPayment.receivedAt`. "Outstanding" is as of the request. Reconciliation-exception **records** stay behind `finance.payments.reconcile`. | finance (DA); PERM |
| **Staff summary** (active or inactive, by department) | staff | `GET /reports/staff`, `GET /staff` (directory rows: names, numbers) | No | No | Candidate `staff.summary.read` | **Yes** | None | `Staff.updatedAt`, `StaffStatusEvent.occurredAt` | staff (DA); PERM, SEC |
| **Teaching coverage** (class-subject offerings without an active teacher assignment) | staff and academics | None | — | — | `staff.summary.read` | **Yes** | None | `StaffSubjectAssignment.createdAt`/`endedAt` | staff (DA); PERM |
| **Timetable status** (published for the active year) | timetable | Timetable list (record-level, `timetable.read`) | No | No | Status-only; key to be decided (PERM) | Yes (minimal) | None | `Timetable.publishedAt` | timetable (DA); PERM |
| **Library activity** (loans checked out, active, returned, overdue) | library | `GET /library/reports/loans` → `LibraryLoanReport` | **Yes** | **Yes**, under `library.reports.read` (PERM confirms) | `library.reports.read` (existing) | Add `lastRecordedAt` | None | `LibraryLoan.checkedOutAt`/`returnedAt`. Overdue depends on the server's "now" (timezone, H5). | library (DA); PERM |

Excluded: Management Reports commentary (deferred under TD-6 and the
2026-11-17 direction), and any indicator needing a non-existent module
(facilities, inventory, transport, health, discipline, payroll, expenditure).

---

## Workstream C — School Owner dashboard

**Owner:** `apps/web` (Developer B). Changes that consume new API contracts
need shared-contract review.

| # | Change | Notes |
|---|---|---|
| C1 | Present authorized aggregates only | Each widget calls one summary endpoint and renders only server-returned values. Widgets for endpoints the user isn't authorized for render "Not authorized", based on a `403` response, not on hiding. |
| C2 | Six data states | Shared state renderer: **zero**, **no records**, **incomplete** (with the server's completeness figure), **stale** (server `lastRecordedAt` older than a threshold; thresholds are a PO decision), **unavailable** (module not in use or capability absent), and **not authorized** (`403`). Loading and error-with-retry stay distinct. Zero is shown only when the server says the data is genuine. |
| C3 | Last-recorded information | Display the server `lastRecordedAt` only. Never use the page-open or request time. Hide the label when the value is `null`. |
| C4 | No browser-local dates | Replace `datePeriods()` (browser-local 30 days) with server-resolved windows: the active term, or a server-computed window once the timezone exists. Until then, label every window by its server-returned range. |
| C5 | Remove the obsolete dependency | Remove the "Latest Headteacher report" card and the "Management Reports" tab's dependency. Update the "Weekly/monthly Headteacher submissions" entry in `ownerDirectorUnavailableCapabilities`. Optional commentary is not built. |
| C6 | No invented branches | Show branch breakdowns only for summaries whose DTO includes server-attributed branches (transfers, and enrolment by placement), with an "unattributed" bucket. |
| C7 | Preserve states | Keep the existing loading, error-retry, empty, and forbidden behaviours and their tests. |

**Reusable components:**

- `RoleDashboardLayout` (`components/dashboard/role-dashboard-layout`);
- `ReportCard`, `DataState`, `Metric`, and `MissingCapability` (local to
  `owner-director-portal.tsx`; extract and share them);
- `RequestError` (`components/api/request-state`);
- `useSchoolData` and `useSchoolList` (`lib/api/school-data`);
- `ApiClientError` (`lib/api/client`);
- `formatKes` (`lib/finance-format`);
- `canViewReport` (`config/report-permissions`): presentation gating only;
- existing tests: `owner-director-dashboard.test.tsx` and
  `role-dashboards.test.tsx`.

**Frontend hiding is never treated as authorization.**

---

## Workstream D — Headteacher operational readiness

**Goal:** identify what a Headteacher needs to **perform** daily operations,
measured against the derived T1 Headteacher baseline (12 read-mostly keys).
This plan widens nothing.

| Area | Existing workflow (implemented) | Keys required | Planned Headteacher access (T1) | Overlapping TD-3 role | Gap and decision |
|---|---|---|---|---|---|
| Attendance | Open, mark, finalize, correct registers | `attendance.register.manage`, `.correct` | Read only | Teacher (teacher scope undecided) | Should the Headteacher mark, finalize, or correct? Correction is sensitive. PO, PERM, SEC |
| Assessments and results | Create, enter, moderate, finalize, publish, correct | `assessments.manage`, `results.*` | `assessments.read` only | Deputy (`assessments.manage`, `results.moderate`); Teacher (`results.enter`). Finalize and publish are denied to all under TD-3. | Who finalizes and publishes? M9: operator ≠ approver. PO, PERM, SEC |
| Timetable | Build, publish, unpublish | `timetable.manage`, `.publish` | `timetable.read` | Deputy (`timetable.manage`); publish denied | Headteacher publication authority. PO, PERM |
| Students and transfers | Update, status change, transfer initiate, review, complete | `students.profile.update`, `.status`, `students.transfer.*` | `students.profile.read` | School Admin; Deputy (TD-2 outgoing keys) | Headteacher role in status and transfer approvals. PO, PERM, SEC |
| Admissions | Review, admit | `admissions.application.review`, `.admit` | None | School Admin | Should admissions decisions involve the Headteacher? PO, PERM |
| Staff assignments | Assign or end class and subject assignments; Class Teacher (TD-3) | `staff.assignment.manage` | `staff.assignment.read` | Deputy, School Admin | Headteacher assignment authority. PO, PERM |
| Academic setup | Years, terms, classes, streams, subjects | `academics.configuration.manage` | Read | Deputy | Headteacher configuration authority. PO, PERM |
| Reports/dashboard | Shared school overview | `reports.dashboard.read` (+ `finance.reports.read` dependency) | Approved in the T1 scope but non-functional | — | T3 decided 2026-11-18: frontend-only; the dependency stays and no API change is made. Server-side separation deferred. DA, PERM if reopened |

**Before widening anything:**

1. Write a Headteacher operational permission assessment, key by key and
   reconciled with Deputy, Teacher, and School Admin (PO, PERM).
2. Apply M9 for finalize and publish keys.
3. Get SEC review of correction and status keys.
4. Get DA review of any scoped-authorization dependency (TD-3 §9).

---

## Recommended implementation sequence (proposals)

Each milestone is small and independently testable. **None is authorized.**
Each needs an explicit implementation authorization when its approvals exist.

### M0 — Decisions and reviewer designation (no code)

- **Scope:**
  - PO decides A1, A5, A6 (path and credential bootstrap), B.1 (key model),
    the academic-performance rules, stale thresholds, and the small-group
    rule.
  - PO designates the independent security reviewer and the permission
    owners.
  - Developer A review is requested.
- **Affected:** documentation only.
- **Approvals:** PO; DA and PERM as available.
- **Risks:** proceeding to code without these leaves the Owner over-exposed
  or locked out.
- **Validation:** decision records with explicit status.
- **Exclusions:** all code.

### M1 — Owner portal hygiene using already-authorized aggregates (frontend only)

- **Scope:**
  - C5: remove the Headteacher-report card and tab dependency; update the
    unavailable list.
  - C2/C7: introduce the shared state renderer using only existing responses.
  - Display fields `FinanceReport` already returns (unapplied credit,
    reconciliation-exception count) under the existing finance report gating.
  - C4 interim: label windows explicitly.
- **Affected:** `apps/web/src/pages/owner-director-portal.tsx`,
  `apps/web/src/config/owner-director-dashboard.ts`, and their tests.
- **Dependencies:** none on backend.
- **Approvals:** PO authorization of the frontend change. No shared-contract
  change.
- **Risks:** low. It doesn't change what the server returns or authorizes.
- **Tests:** portal tests for each state and the removed card; the forbidden
  state is preserved.
- **Exclusions:** new API calls; permission changes; record-level reads; any
  change to how attendance or academics widgets obtain data (they remain
  gated as today until M4).

### M2 — School Owner role definition (backend, no grants)

- **Scope:**
  - A1/A2: add Owner to the reserved school roles in code and design.
  - A8: the provisioning and retirement script refuses to retire or adopt
    Owner on drift.
  - No catalog change, grant, or reassignment.
- **Affected:** `packages/database/src/contracts.ts`, the TD-3 provisioning
  script (when built), and identity and authorization tests.
- **Dependencies:** M0 (A1); TD-3 implementation status.
- **Approvals:** PO, DA, SEC.
- **Risks:** accidental retirement or reassignment of Owner holders;
  role-context precedence regressions.
- **Tests:** A9 (script and role context); existing
  `school-access-context.test.ts`.
- **Exclusions:** first-Owner provisioning; assignment UI or API; grants.

### M3 — Summary permission keys in the catalog (no grants)

- **Scope:** add the approved summary keys to `permissions-catalog.ts` with a
  seeding migration. No role receives them.
- **Affected:** `packages/database/src/permissions-catalog.ts`; a new
  migration; `permissions-catalog.test.ts`.
- **Dependencies:** M0 (B.1).
- **Approvals:** PERM, DA, migration review, and separate approval to apply.
- **Risks:** a key accidentally accepted by a record-level route.
- **Tests:** catalog count and contents; migration integrity on disposable
  PostgreSQL.
- **Exclusions:** grants; endpoints.

### M4 — Aggregate endpoints, one module per sub-milestone

Order: lowest risk and existing logic first.

| Sub | Scope | Main files | Notes |
|---|---|---|---|
| M4a | Finance: add `lastRecordedAt` to the existing summary; confirm `finance.reports.read` opens nothing else | `finance-router.ts`, `finance-store.ts`, `finance-contracts.ts` | Existing aggregate |
| M4b | Library: add `lastRecordedAt` to the loan report | `library-router.ts`, `library-store.ts` | Existing aggregate |
| M4c | Attendance: expose term and class summaries (typed) under the attendance summary key, with completion | `attendance-router.ts`, `attendance-service.ts`, `operations-store.ts` | Store logic exists |
| M4d | Assessments: completeness summary under the results summary key (same DTO) | `assessment-router.ts`, `assessment-service.ts` | DTO exists |
| M4e | Students, admissions, transfers: count-only aggregates | `admissions-router.ts`, `admissions-service.ts`, `admissions-store.ts` | New queries |
| M4f | Staff: status, department, and teaching coverage counts | `staff-router.ts`, `staff-service.ts`, `staff-store.ts` | New queries |
| M4g | Academic performance distribution | `assessment-*` | Only after the PO, privacy, and SEC rules |

- **Dependencies:** M3 (keys) for M4c–M4g.
- **Approvals:** DA (module owner), SEC (DTO exposure), shared-contract
  review for API docs.
- **Risks:**
  - record leakage through DTOs;
  - small-group identification;
  - cross-school queries missing `schoolId`;
  - branch-only grants accepted;
  - summary keys opening record-level routes.
- **Tests, for each endpoint:**
  - allowed with the summary key;
  - `403` without it;
  - record-level keys alone don't satisfy it, and the summary key alone
    doesn't open record-level routes;
  - branch-only grant refused;
  - cross-school returns `404`;
  - DTO contains no identifiers;
  - state and `lastRecordedAt` semantics;
  - disposable PostgreSQL for queries.
- **Exclusions:** grants; Owner role activation; new data capture; schema
  changes. A future branch attribution would be a separate data-model
  decision.

### M5 — Owner baseline and controlled provisioning

- **Scope:**
  - A3: confirm the Owner baseline of summary keys and profile keys.
  - A6: build and review the first-Owner operator script, including the
    credential bootstrap design.
  - A7: per-holder review procedure for existing Owner holders.
- **Dependencies:** M2–M4 for the keys it grants; M0 decisions.
- **Approvals:** PO, PERM, DA, SEC; runbook second-person review; separate
  approval for any non-disposable run.
- **Risks:** privilege escalation; self-assignment; holders silently
  narrowed or widened.
- **Tests:** A9 provisioning cases; audit events; drift refusal.
- **Exclusions:** in-app Owner assignment (A5 unresolved); production runs
  without approval.

### M6 — Owner dashboard on summary endpoints

- **Scope:** C1–C6 against the M4 endpoints, retiring the record-level-gated
  report calls in the Owner portal.
- **Dependencies:** M4 endpoints and their approved contracts; M1.
- **Approvals:** PO; shared-contract review for consumed DTOs.
- **Risks:** a UI fallback to record-level endpoints, which must not exist.
- **Tests:** every widget in all six states, plus loading and error; no
  request to record-level routes from the Owner portal.
- **Exclusions:** commentary; branch breakdowns without attribution.

### M7 — Headteacher operational permission assessment (documentation)

- **Scope:** Workstream D assessment and decision record. Any later grant
  change is its own milestone.
- **Approvals:** PO, PERM, SEC; DA for scoped-authorization dependencies.
- **Exclusions:** any permission change.

**Prerequisites carried from the RBAC design §11:** commit the pending
migrations and schema base, fix or explain the known test failures, and
designate disposable PostgreSQL before any backend milestone.

## Governance classification summary

| Task | PO | DA | PERM | SEC | Then |
|---|:-:|:-:|:-:|:-:|---|
| A1 Role key and display name | ✔ | ✔ | | | READY-AFTER |
| A2 Role context and precedence | ✔ | ✔ | | | READY-AFTER |
| A3 Owner baseline | ✔ | ✔ | ✔ | ✔ | READY-AFTER |
| A5 Who assigns Owner | ✔ | | ✔ | ✔ | Decision first |
| A6 First-Owner setup and credential bootstrap | ✔ | ✔ | | ✔ | READY-AFTER |
| A7 Existing holders | ✔ | ✔ | | | READY-AFTER |
| A8 Retirement script | | ✔ | | ✔ | READY-AFTER |
| B.1 Summary key model and keys (M3) | ✔ | ✔ | ✔ | | READY-AFTER (+ migration approval) |
| B aggregate endpoints (M4a–f) | | ✔ | ✔ | ✔ | READY-AFTER |
| B academic performance (M4g) | ✔ | ✔ | ✔ | ✔ | Decision first (+ privacy) |
| C dashboard hygiene (M1) | ✔ | | | | READY-AFTER (PO authorization) |
| C dashboard on summaries (M6) | ✔ | Shared contract | | | READY-AFTER |
| D Headteacher assessment (M7) | ✔ | ✔ | ✔ | ✔ | Decision first |

## Unresolved decisions (consolidated)

1. The Owner role key and display name (A1).
2. Who may assign or remove School Owner; whether any in-app path exists (A5).
3. The first-Owner provisioning path and credential bootstrap (A6).
4. The final Owner baseline, including `school.profile.update` (A3).
5. Per-domain summary keys or a single key; key names and owners (B.1).
6. Academic performance rules: publication state, minimum group size,
   weighting (M4g).
7. Small-group suppression across all summaries.
8. Stale thresholds per source (C2).
9. The school timezone and calendar for windows and "expected" records
   (inspection H5).
10. Branch attribution, if per-branch oversight is wanted (inspection H6).
11. Headteacher operational authority per area (Workstream D).
12. Designation of the independent security reviewer and the permission
    owners.
