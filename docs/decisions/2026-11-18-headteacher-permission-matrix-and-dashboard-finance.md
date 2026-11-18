# Headteacher permission matrix (T1) and dashboard finance dependency (T3)

> **STATUS: MAINTAINER DECISIONS, RECORDED 2026-11-18. NOT JOINT APPROVAL.**
>
> The Elimara project owner, acting as delegated maintainer, made these
> decisions on 2026-11-18. Developer A is unavailable and has not reviewed or
> approved them. They are recorded so that design work can proceed; Developer A
> reviews them when available.
>
> **Nothing here changes runtime behaviour.** No permission is registered,
> activated or granted, no role is created, and no API, schema, migration,
> seed or provisioning script changes. Approval of the intended matrix is not
> authorization to implement it.

Sources:
[`school-leadership-roles-proposal.md`](../architecture/school-leadership-roles-proposal.md)
§0.4 (T1, T3), §2.3 and §4.5;
[`rbac-redesign-design.md`](../architecture/rbac-redesign-design.md) §2;
[`2026-11-17-school-owner-role-and-summary-oversight.md`](2026-11-17-school-owner-role-and-summary-oversight.md) §5;
[`collaboration.md`](../workflows/collaboration.md) TD-1 and TD-3.

## 1. Authority

| Decision | Basis |
|---|---|
| T1, Headteacher column | TD-3 delegates "the per-role permission baseline in the reviewed design" to the project owner as delegated maintainer. For the Headteacher that baseline is "the 12 keys in §2.3 of the leadership proposal". This decision confirms those keys. It is TD-3 delegated work: not joint approval, and subject to TD-3's review condition. |
| T3 | The selected option changes no API contract, shared type or backend code. It keeps the existing frontend behaviour in `apps/web` (Developer B's area). It needs no shared-contract approval; Developer A is informed through this record. |

Neither decision is Developer A's approval.

## 2. T1: Headteacher permission matrix (approved intended scope)

### 2.1 Decision

The Principal/Headteacher (`principal_headteacher`) intended permission scope
is exactly these 12 school-wide, read-only keys. No other key is in scope.

| # | Permission key | Description (catalog) | Routes it opens (all `GET`, under `/api/v1/schools/:schoolId`) | Headteacher justification | In catalog and migrations | Runtime state |
|--:|---|---|---|---|:-:|---|
| 1 | `academics.configuration.read` | View academic years, terms, classes, streams, and subject configurations | `/academic-years`, `/terms`, `/classes`, `/streams`, `/subjects`, `/class-subjects` (list and item) | Academic oversight. Needed to choose the year and term for dashboards, reports, timetable, attendance and examinations. | ✔ | Not granted |
| 2 | `students.profile.read` | View student profiles, enrollment status, and records | `/students`, `/students/:id`, `/students/:id/profile-history`, `/students/:id/placements`, `/students/:id/guardian-management-access` (a yes/no flag only); source key for `/reports/students` | Student oversight, rosters and report-card selection | ✔ | Not granted |
| 3 | `staff.profile.read` | View staff directory, profiles, qualifications, and employment status | `/departments`, `/staff`, `/staff/:id`; source key for `/reports/staff` | Teacher oversight; teacher names on timetable and attendance | ✔ | Not granted |
| 4 | `staff.assignment.read` | View class teacher and subject teacher assignments | `/staff/:staffId/assignments` | Who teaches which class and subject | ✔ | Not granted |
| 5 | `attendance.register.read` | View daily and lesson-level attendance registers and student records | `/attendance/reasons`, `/attendance/summary`, `/attendance/registers`, `/attendance/registers/:id/records`; source key for `/reports/attendance` and `/reports/dashboard` | Attendance oversight | ✔ | Not granted |
| 6 | `timetable.read` | View school timetables, class schedules, and period definitions | `/timetable-periods`, `/rooms`, `/staff/:staffId/availability`, `/academic-years/:id/timetables`, `/timetables/:id/lessons` | Operational oversight | ✔ | Not granted |
| 7 | `assessments.read` | View assessment schedules, configurations, and grading scales (see I6) | `/grading-scales`, `/assessments`, `/assessments/:id`, `/assessments/:id/marks`, `/students/:studentId/report-card`, `/academic-summary`; source key for `/reports/academics` and `/reports/dashboard` | Academic oversight | ✔ | Not granted |
| 8 | `reports.dashboard.read` | View executive summary metrics and dashboard analytics | `/reports/dashboard`, which also requires #5, #7 **and `finance.reports.read`** | School overview. **Has no effect for the Headteacher** under the T3 decision (§3). | ✔ | Not granted |
| 9 | `reports.students.read` | Generate demographic and student enrollment reports | `/reports/students` (with #2) | Student reporting | ✔ | Not granted |
| 10 | `reports.attendance.read` | Generate student and staff attendance summary reports | `/reports/attendance` (with #5) | Attendance reporting | ✔ | Not granted |
| 11 | `reports.academics.read` | Generate academic performance and grade distribution reports (see I6) | `/reports/academics` (with #7; the frontend also needs #1 to choose year and term) | Academic reporting | ✔ | Not granted |
| 12 | `reports.staff.read` | Generate staff assignment and workload reports | `/reports/staff` (with #3) | Staff reporting | ✔ | Not granted |

Routes were mapped by inspecting the routers on 2026-11-18. They have not
been verified against a database (§5).

### 2.2 Boundaries kept

- **Read-only.** None of the 12 keys guards a `POST`, `PATCH`, `PUT` or
  `DELETE` route. Routes without a permission middleware (guardian links,
  admissions transitions, transfers) check other keys inline. CSV exports also
  need `reports.exports.generate`, which is not in scope.
- **Not in scope (denied):** every `*.manage` key; `results.*`;
  `attendance.register.correct`; `timetable.publish`; `admissions.*`;
  `students.profile.update`, `.status`; `students.guardian.manage`;
  `students.placement.manage`; `students.transfer.*`; `guardians.profile.*`;
  `staff.employment.*`; every `finance.*` and `library.*` key;
  `school.profile.*`; `reports.finance.read`; `reports.exports.generate`;
  `communication.notifications.read`; and every platform key.
- **No Owner privilege.** The Headteacher receives none of the Owner-only
  keys (`school.profile.*`, `finance.fees.read`, `finance.reports.read`,
  `reports.finance.read`).
- **No Superadmin privilege.** School routes check school memberships only;
  platform authority is a separate plane (D-05).
- **School-wide only.** Every key is checked by `requireSchoolPermission`,
  which counts only grants with no branch. A branch-limited Headteacher grant
  opens nothing (M7).

### 2.3 Headteacher visibility versus School Owner oversight

The two roles stay distinct:

- **Headteacher:** daily school leadership. Keys #2, #3, #5 and #7 open
  record-level data (individual marks, report cards, register entries, dates
  of birth, staff contact details). This is the narrowest option the existing
  API offers for that responsibility.
- **School Owner:** summary-only oversight under the 2026-11-17 decision. The
  Owner must not receive `assessments.read`, `attendance.register.read`,
  `students.profile.read` or `admissions.application.read`.

This decision covers the Headteacher column of §2.3 only. **The Owner column
of §2.3 is not confirmed**; it is superseded in direction by the 2026-11-17
decision and stays under that decision's review.

### 2.4 Contradiction C1 and its resolution

**Contradiction.** §5 of the 2026-11-17 decision says the Headteacher "must be
able to **perform** authorized daily school operations, not merely read
them". The T1 baseline is read-only.

**Resolution.**

1. The approved Headteacher scope **today** is the read-only matrix in §2.1.
2. The 2026-11-17 §5 statement is kept as **direction for a separate,
   deferred assessment**: the Headteacher operational permission assessment
   (milestone M7 in
   [`automatic-school-oversight-implementation-plan.md`](../architecture/automatic-school-oversight-implementation-plan.md)).
   It is not rejected.
3. No operational key is added to the Headteacher until that assessment is
   written, reviewed by the project owner, the permission owners and security,
   and recorded as a new decision. That decision must reconcile with the
   Deputy Headteacher, Teacher and School Admin baselines and with M9.
4. The portal presents the Headteacher as read-only until then.

### 2.5 Technical definitions checked

Each key was checked on 2026-11-18 against
`packages/database/src/permissions-catalog.ts`, the migration history and the
route guards. Every key exists in all three. Inconsistencies found:

| # | Inconsistency | Effect | Resolution |
|---|---|---|---|
| I1 | `reports.dashboard.read` cannot work for the Headteacher: `/reports/dashboard` also requires `finance.reports.read`. | The key has no runtime effect for this role. | Kept in the approved scope by the maintainer. Under T3 (§3) the frontend loads separate sections instead. Re-assess if the server-side alternative is ever selected. |
| I2 | The leadership proposal §1.4 says the catalog has 61 keys. It has 69 (the eight `students.transfer.*` keys were added later). The RBAC design §2 expects 72 after TD-3's migration, which has not been applied (`portal.self.read`, `portal.children.read`, `school.accounts.manage` are absent). | Documentation only. | Correction note added to the proposal §1. |
| I3 | The leadership proposal §1.2 says no domain route uses `requireBranchPermission` and no domain record has a branch. The student-transfer routes now use branch checks, and student placements and transfers carry a branch. | Documentation only. None of the 12 keys is branch-checked. | Correction note added to the proposal §1. |
| I4 | The Deputy Headteacher baseline (TD-3) holds 9 of the 12 keys plus operational keys the Headteacher lacks. | The Deputy can act where the Headteacher can only read. | Not changed. Recorded as an input to the M7 assessment (§2.4). |
| I5 | No `principal_headteacher` role, role-permission rows or grants exist, and nothing can create them. | The approved scope cannot be used yet. | Provisioning is proposed separately in [`headteacher-role-provisioning-proposal.md`](../architecture/headteacher-role-provisioning-proposal.md). |
| I6 | Two catalog descriptions do not match what the routes return. `assessments.read` says "schedules, configurations, and grading scales" but also opens individual marks, report cards and the academic summary. `reports.academics.read` says "academic performance and grade distribution" but the report returns completeness counts, not marks or grades. | Reviewers could misjudge what the key exposes. | Not changed (the catalog is out of scope). Reviewers should rely on the routes column. A description correction is a separate catalog change. |

## 3. T3: dashboard finance dependency (frontend-only)

### 3.1 Decision

The **frontend-only option** is selected.

- `GET /schools/:schoolId/reports/dashboard` is **unchanged**: it keeps
  requiring `reports.dashboard.read`, `attendance.register.read`,
  `assessments.read` and `finance.reports.read`, and its response and
  documentation (`docs/api/reports.md`, `reports.openapi.yaml`) stay as they
  are.
- The shared dashboard page keeps its existing behaviour:
  - users holding all four keys (plus `academics.configuration.read`) use
    `/reports/dashboard`;
  - everyone else loads independent sections from `/reports/attendance`,
    `/reports/academics` and `/reports/finance`, each authorized separately by
    the server, with its own loading, error and unauthorized states.
- `finance.reports.read` is not weakened or bypassed. The Headteacher receives
  no finance key and no finance data; its finance section shows "Financial
  information is restricted to finance-authorized users."

### 3.2 Not selected

The server-side conditional-finance alternative (option (i) in the leadership
proposal §4.5) is **not selected and is deferred**. It would change a shared
API contract and needs agreement from both developers or a separate
delegation. The split alternative (option (ii)) is also not selected.

### 3.3 Consequence

`reports.dashboard.read` (#8) has no runtime effect for the Headteacher while
this decision stands (I1).

## 4. What this decision does not authorize

- registering, activating or granting any permission;
- creating roles, role-permission rows or grants;
- changes to `permissions-catalog.ts`, `schema.prisma`, migrations, the seed,
  provisioning scripts or API authorization;
- any change to `/reports/dashboard`;
- any Headteacher operational permission (§2.4);
- treating the decision as joint approval.

## 5. Evidence and limits

- Inspection only: routers, `requireSchoolPermission`,
  `requireBranchPermission`, the identity store's grant filter, the catalog
  and migrations.
- API unit and fake-store tests passed on 2026-11-18 (35 files, 485 tests). No
  real-database integration or end-to-end test has run: no disposable
  PostgreSQL database is designated, and no Headteacher account exists.

## 6. Review record

| Party | Status | Date |
|---|---|---|
| Project owner, as delegated maintainer | **Decided** (T1 Headteacher column under TD-3; T3 frontend-only) | 2026-11-18 |
| Developer A | **Unavailable; review pending.** Has not reviewed or approved these decisions. | — |
| Joint approval | **Not given** | — |
