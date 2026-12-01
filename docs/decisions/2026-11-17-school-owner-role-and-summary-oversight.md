# School Owner role and summary-only oversight

> **STATUS: PROJECT-OWNER ARCHITECTURAL DECISION — DIRECTION ONLY, NOT JOINT
> APPROVAL.** Recorded 2026-11-17 by explicit instruction from the Elimara
> project owner. This is a new decision. It is separate from TD-6 (Management
> Reports v1) and from TD-7 (the expired read-only oversight inspection), and
> it is not made under either. Developer A has not reviewed or approved it;
> their review is pending. It authorizes **no implementation**: see
> [§7](#7-what-this-decision-does-not-authorize).

## Context

The [Automatic School Oversight inspection](../architecture/automatic-school-oversight-inspection.md)
(findings F1, F2, and H1–H2) found that:

- the TD-3 [nine-role RBAC design](../architecture/rbac-redesign-design.md)
  contains no School Owner role and plans to move existing Owner/Director
  holders to School Admin or Headteacher;
- the derived Owner permission baseline (T1, unconfirmed) relies on the
  record-level keys `assessments.read` and `attendance.register.read` to
  reach the existing reports. Those keys also open per-student marks, report
  cards, and attendance records.

This conflicts with the operational-records-first direction in
[§0 of the Management Reports proposal](../api/management-reports-proposal.md#0-direction-operational-records-first-revised-2026-11-17),
which makes Owner oversight a core function.

This decision restores the intent of maintainer decision **M1** in the
[leadership roles proposal](../architecture/school-leadership-roles-proposal.md):
Owner/Director and Principal/Headteacher are distinct school-level leadership
roles. TD-3 said it would supersede M1 once applied.

## 1. School Owner role

The project owner decides:

1. **School Owner is a distinct school-level institutional leadership role.**
   It is a per-school role, not a platform role. It holds school membership
   like the other school roles. The existing reserved key
   `school_owner_director` (TD-1 leadership role context) is the candidate
   identifier; confirming the key is part of the implementation review.
2. **School Owner is not School Admin**, and **is not Headteacher**. Holding
   one of these roles never implies another.
3. **Responsibilities:**

   | Role | Responsibility |
   |---|---|
   | School Owner | Institutional oversight of the whole school, and handling exceptional matters. |
   | Headteacher | Daily school leadership and operations. |
   | School Admin | Authorized administrative operations. |

4. **Ownership confers no operational management permissions.** Owner
   oversight is read-only and summary-only (§3). Any operational permission
   the Owner may need must be decided key by key, like any other grant.
5. **No automatic reassignment.** Existing accounts holding Owner/Director
   must not be reassigned automatically, in bulk or individually, to School
   Admin or Headteacher. Any change to a specific holder needs an explicit,
   audited, per-holder decision under M10 and M11.
6. **Handling exceptional matters is not yet defined.** It is a
   responsibility statement, not an action, workflow, or permission. Any
   Owner action (for example a decision or approval workflow) needs its own
   design and approval. `reports.management.decide` remains deferred, and M9
   still applies: an operator key never makes its holder an approver.

## 2. Effect on TD-3

TD-3 is not rewritten or deleted. A dated
[reassessment](../architecture/rbac-redesign-design.md#12-reassessment-2026-11-17-school-owner-role)
in the RBAC design identifies the omission and the items needing future
review. That reassessment, and this decision, are project-owner direction.
They do not amend TD-3's authorization by themselves, and Developer A's review
of TD-3 and of this decision is still pending.

## 3. Summary-only Owner oversight

### 3.1 What the Owner may receive

The Owner may receive **authorized, school-wide, aggregate** information,
including:

- student enrolment and admissions totals;
- transfers and student population trends;
- attendance summaries and register completion;
- academic performance summaries;
- financial summaries and reconciliation exceptions;
- staff and HR summaries;
- library activity summaries, where supported.

### 3.2 What the Owner does not receive

The Owner must not receive individual student marks, report cards, or
detailed attendance records merely because they have school-wide oversight
access. Any record-level access would need a separate, explicit,
justified permission decision.

### 3.3 Security principles

1. **No record-level shortcuts.** `assessments.read`,
   `attendance.register.read`, `students.profile.read`, and
   `admissions.application.read` must not be granted to the Owner to reach
   summaries. The same applies to any other key that opens record-level
   routes. The existing `/reports/attendance`, `/reports/academics`, and
   `/reports/students` routes require such source keys, so they are not
   suitable for the Owner as designed.
2. **Narrow summary-read permissions and endpoints are needed.** Each
   aggregate needs a narrowly scoped summary-read permission that opens only
   aggregate endpoints. The keys, their names, and their domain ownership are
   a permission-owner decision. Two existing keys already open only
   aggregates and can be reviewed for reuse: `finance.reports.read` opens only
   `/finance/reports/summary`, and `library.reports.read` opens only
   `/library/reports/loans`.
3. **Aggregate DTOs only.** Summary endpoints return counts, totals, rates,
   distributions, and timestamps. They never return student, guardian, or
   staff identifiers, names, or individual records. Small-group suppression
   (when a count could identify an individual) is a privacy-review item.
4. **Explicit school-wide authorization.** Every summary read requires an
   active, explicit school-wide grant for the path school, checked
   server-side. Role names, the `primaryRoleKey`, and UI state are never
   authorization.
5. **Branch boundaries.** Branch-limited grants never confer school-wide
   access or school-wide figures. Branch breakdowns are produced only where
   source records carry branch attribution. Today only student placements,
   transfers, and role grants do. Do not infer or allocate branches for
   attendance, finance, staff, assessment, or library figures.
6. **Tenant isolation.** One school per request, non-disclosing `404` for
   inaccessible schools, no cross-school aggregation, and no Platform Super
   Admin access to school data.
7. **The frontend is not an authorization boundary.** Hiding widgets is
   presentation only. The server must refuse unauthorized reads.

## 4. Data-quality principles

Oversight distinguishes these states and never presents one as another:

| State | Meaning | Must not be shown as |
|---|---|---|
| **Genuine zero** | Records exist for the scope and window, and the measured count is zero. | — |
| **No records entered** | The module is in use, but nothing was recorded for the scope or window. | Zero |
| **Incomplete records** | Some expected records are missing or unfinalized (for example, open attendance registers or missing results). | Complete figures |
| **Stale information** | The latest record is older than the freshness expectation for that source. | Current |
| **Module unavailable** | The school does not use the module, or the capability does not exist. | Zero or "no records" |
| **Access not authorized** | The viewer lacks the required grant. | Missing data or zero |

- A displayed **last-recorded timestamp** must come from a reliable source:
  a persisted record timestamp such as a creation, update, finalization, or
  payment date. It must never be inferred from when the dashboard was opened
  or the request was made.
- "Expected" records (for example, registers per instructional day) need an
  authoritative school calendar and school-local timezone, neither of which
  exists yet. Until they do, completeness is reported only from recorded
  states (finalized against total), never against an assumed calendar.
- Freshness thresholds per source are a later product decision.

## 5. Headteacher responsibility

The Headteacher must be able to **perform** authorized daily school
operations, not merely read them. The derived Headteacher baseline (T1)
denies, or leaves for separate decision, nearly every operational key.

This decision does **not** broaden any Headteacher permission. These keys and
their workflows need a separate assessment, which must reconcile with the
Deputy Headteacher, Teacher, and School Admin baselines in TD-3 and with M9:

| Area | Keys | Workflow |
|---|---|---|
| Attendance | `attendance.register.manage`, `attendance.register.correct` | Open, mark, finalize, and correct registers |
| Assessments and results | `assessments.manage`, `results.moderate`, `results.finalize`, `results.publish`, `results.correct` | Assessment lifecycle through publication |
| Timetable | `timetable.manage`, `timetable.publish` | Build and publish the timetable |
| Students | `students.profile.update`, `students.profile.status` | Record corrections and status changes |
| Admissions | `admissions.application.review`, `admissions.application.admit` | Admissions decisions |
| Transfers | `students.transfer.*` initiate and review keys | Transfer workflows |
| Staff | `staff.assignment.manage` | Class and subject assignments |
| Academic configuration | `academics.configuration.manage` | Classes, streams, subjects |
| Reports | `reports.dashboard.read` | Blocked by its `finance.reports.read` dependency until T3 |

**Update (2026-11-18): contradiction C1 resolved for now.** The project
owner, as delegated maintainer, approved the Headteacher's read-only 12-key
scope (T1) and chose a frontend-only resolution of T3, in
[`2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md`](2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md).
The statement above that the Headteacher must be able to perform daily
operations is kept as direction for the separate assessment this section
calls for. It is not rejected, and it grants nothing: until that assessment
is reviewed and recorded, the Headteacher is read-only. Under T3,
`reports.dashboard.read` keeps its `finance.reports.read` dependency and has
no effect for the Headteacher. The table and text above are unchanged. Not
Developer A's review or approval.

## 6. Review required before implementation

| Item | Developer A | Permission owners | Independent security review |
|---|:-:|:-:|:-:|
| Activating the School Owner role and its key; changes to TD-3 provisioning, the assignment matrix, and retirement | ✔ | ✔ | ✔ |
| Handling of existing Owner/Director holders (per holder, no automatic reassignment) | ✔ | ✔ | — |
| New summary-read permission keys and catalog entries | ✔ | ✔ | ✔ |
| Owner permission baseline (replacing T1's record-level keys) | ✔ | ✔ | ✔ |
| Aggregate endpoints in Developer A-owned modules (students and admissions, attendance, assessments, staff, library, reports) | ✔ | — | ✔ |
| Aggregate DTO shapes and small-group suppression | ✔ | — | ✔ (with the privacy approver) |
| Last-recorded timestamps and data-quality states | ✔ | — | — |
| School calendar and timezone; branch attribution | ✔ (data model, migration approval) | — | — |
| Headteacher operational permissions (§5) | ✔ | ✔ | ✔ |
| Owner portal changes in `apps/web` | Shared-contract review where API contracts change | — | — |

## 7. What this decision does not authorize

This decision establishes architectural direction only. It does not
authorize:

- runtime role or permission activation;
- permission catalog modifications;
- account or role reassignment;
- backend endpoint implementation;
- database schema changes or migrations;
- changes to Developer A-owned modules;
- frontend changes; or
- production changes.

Each requires its own explicit authorization and the reviews in §6.
