# School Owner/Director and Principal/Headteacher roles

> **STATUS: MAINTAINER DECISIONS RECORDED — NOT JOINT APPROVAL.**
>
> On 2026-11-06 the active project maintainer made the decisions in §0.1 so
> the project can progress while Developer A is unavailable. **Developer A is
> unavailable and their review is pending.** Developer A has not approved or
> rejected anything in this document. Nothing here is recorded as jointly
> approved by Developer A and Developer B.
>
> Recording these decisions does not, by itself, seed roles, grant
> permissions, change runtime behaviour, change the schema, or authorize
> implementation. Items marked **technical design** (§0.4) need a reviewed
> design before anything is built. Items marked **separate decision** (§2.6)
> stay denied until decided.
>
> Every permission key named in this document already exists in
> `packages/database/src/permissions-catalog.ts` and in the migration history.
> No new school permission is proposed. Where a responsibility has no matching
> permission, it is recorded as a gap, not filled with an invented key.

This document addresses the first three decisions in the "Decisions requiring
joint approval" list of
[`../development/role-dashboard-integration-contract.md`](../development/role-dashboard-integration-contract.md):

- contract decision 1, role catalogue and grants: §2 and §3;
- contract decision 2, multiple roles and active role: §4.1–§4.3;
- contract decision 3, school and branch scope: §4.4.

It also covers first Owner provisioning (§5) and end-to-end testing (§6).
Earlier drafts numbered decisions 1.x, 2.x and 3.x; §7 maps each to its
current status. Sources: [`authorization-model.md`](authorization-model.md),
decision D-08 in [`decisions.md`](decisions.md),
[`../api/authentication.md`](../api/authentication.md),
[`../api/reports.md`](../api/reports.md) and
[`../workflows/collaboration.md`](../workflows/collaboration.md).

Throughout, **Existing** means behaviour present in the repository today.
**Proposed** means a change that needs design and review before it is built.
**Maintainer decision** means a decision recorded in §0.1.

## 0. Decisions and review status

### 0.1 Maintainer decisions (2026-11-06)

These are decisions of the active project maintainer, recorded while
Developer A is unavailable. They are not Developer A's approval.

| # | Maintainer decision | Where applied |
|---|---|---|
| M1 | Owner/Director and Principal/Headteacher are distinct school-level leadership roles. | §2, §3 |
| M2 | Use fixed, reserved role definitions within each school, not platform-wide roles. Custom role administration is out of scope for now. | §3 |
| M3 | Use existing permission keys only. Apply least privilege. Any ambiguous or unsupported permission is denied until it is justified. | §2 |
| M4 | Users with more than one active role keep additive (union) permissions. No role switching may bypass authorization. | §4.3 |
| M5 | Role context comes from the server. The frontend never infers roles from URLs, local storage or browser state. | §4.1, §4.2 |
| M6 | A default landing role is presentation and navigation only. It never influences server authorization. | §4.2 |
| M7 | Keep current branch authorization behaviour. School-wide grants must not silently authorize branch-scoped routes. | §4.4 |
| M8 | Separate general dashboard information from finance-report information. A Principal must not need finance-report permission just to see ordinary school dashboard information. | §2.5, §4.5 |
| M9 | Do not invent approval workflows or announcement permissions. Performing an action is distinct from approving it. | §2.7 |
| M10 | Duplicate grants: run a read-only audit first. Do not delete, merge or reinterpret existing grants. Cleanup is not a prerequisite for the leadership portals. | §4.6 |
| M11 | First Owner provisioning must be controlled, auditable, school-specific, and protected against self-assignment and privilege escalation. Document the safest path; do not pretend an onboarding mechanism exists. | §5 |
| M12 | End-to-end tests use approved disposable CI PostgreSQL fixtures, never hosted Neon. | §6 |

### 0.2 Developer B preliminary review (2026-11-06, earlier the same day)

Before the maintainer decisions, Developer B recorded preliminary support for:
separate Owner/Director and Principal/Headteacher roles; fixed role
definitions within each school's role system initially; additive permissions
for users with more than one active role; server-issued role context with
server-enforced authorization; and both leadership roles being school-wide
initially. The maintainer decisions in §0.1 now cover the first four points.
The fifth (school-wide initially) is recorded in §4.4 and is consistent with
M7.

### 0.3 Developer A

**Unavailable; review pending.** No approval, rejection or comment from
Developer A is recorded.

### 0.4 Not settled by the maintainer decisions (technical design required)

The maintainer decisions set direction and constraints. These items still
need a reviewed technical design before implementation:

| # | Item | Section |
|---|---|---|
| T1 | Confirm the per-key permission baseline in §2.3. It applies M3 but has not been confirmed key by key. **Headteacher column confirmed 2026-11-18** by the project owner as delegated maintainer under TD-3 (§0.6); not joint approval. The Owner column is not confirmed. | §2.3 |
| T2 | Resolve each **separate decision** permission in §2.6. All stay denied until then. | §2.6 |
| T3 | Dashboard separation (M8): the API change that removes the finance-report requirement from general dashboard information, and the matching frontend change. **Decided 2026-11-18: frontend-only** (§0.6, §4.5). No API change; the server-side alternatives are not selected. | §4.5 |
| T4 | Reserved role keys, how reserved roles are made read-only, and how each school's reserved roles are created and kept in sync. | §3.2 |
| T5 | The role-context response: where it is served, its exact fields, and the landing-role precedence. Minimal contract in §4.2, approved under TD-1 on 2026-11-06 (not joint approval); implementation status in §4.2.9. | §4.2 |
| T6 | The read-only duplicate-grant audit query and where it may be run. | §4.6 |
| T7 | First Owner provisioning, including user credential bootstrap. | §5 |
| T8 | Disposable CI PostgreSQL fixtures, CI test scope, and browser end-to-end tooling. | §6 |

### 0.5 Repository rules that still apply

[`AGENTS.md`](../../AGENTS.md) and
[`../workflows/collaboration.md`](../workflows/collaboration.md) require:

- agreement from both developers before treating a `docs/architecture`
  decision as approved;
- approval from both developers before changing a shared contract (API
  shapes, shared types, `packages/shared`);
- an explained, reviewed change before any migration is applied.

This document therefore records the M1–M12 decisions as **maintainer
decisions, not joint approval**. Work that changes a shared contract (T3,
T5) or adds a migration (parts of T4 and T7) still falls under those rules.
**Delegation TD-1 (recorded 2026-11-06).** The system owner recorded a
temporary delegation, TD-1, in
[`../workflows/collaboration.md`](../workflows/collaboration.md#td-1-school-leadership-role-context-contract).
It is authorized by the system owner, not jointly approved, and Developer A
has not reviewed it. It covers **only** the §4.2 role-context contract (T5,
3.5, 3.6 and the reserved key names from T4) and its implementation as
listed in §4.2.8. Every other change to a shared contract or migration named
above, including T3 and the rest of T4 and T7, still needs both developers
or a separate recorded delegation. TD-1 is reviewed when Developer A becomes
available. `AGENTS.md` recognizes active, temporary, scoped delegations
recorded in `collaboration.md` as the only exception to approval from both
developers, so TD-1 may be relied on within its scope. The system owner
approved the §4.2 contract under TD-1 on 2026-11-06 (§4.2.7). That is not
joint approval, and Developer A has not reviewed it.

### 0.6 Maintainer decisions (2026-11-18): T1 and T3

Recorded in
[`2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md`](../decisions/2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md).
The project owner made them as delegated maintainer. They are **not joint
approval**, and Developer A has not reviewed them.

- **T1 (Headteacher column).** The Principal/Headteacher intended scope is
  exactly the 12 read-only keys marked **Grant** in the Headteacher column of
  §2.3. Authority: TD-3, which delegates the per-role baseline. The Owner
  column is **not** confirmed; it is superseded in direction by the 2026-11-17
  Owner decision.
- **C1 resolved.** The 2026-11-17 Owner decision §5 says the Headteacher must
  be able to perform daily operations. That is kept as direction for a
  separate, deferred operational permission assessment. Until such an
  assessment is approved, the Headteacher scope is read-only.
- **T3: frontend-only.** `GET /reports/dashboard` and its contract are
  unchanged and keep requiring `finance.reports.read`. Users without it load
  independent dashboard sections from the per-report endpoints. Options (i)
  and (ii) in §4.5 are not selected and are deferred. Consequence:
  `reports.dashboard.read` has no runtime effect for the Headteacher.
- **Nothing is activated.** No permission is registered or granted and no
  role is created. Provisioning is proposed separately in
  [`headteacher-role-provisioning-proposal.md`](headteacher-role-provisioning-proposal.md).

## 1. Existing behaviour

### 1.1 Role and grant data model (Existing)

- `SchoolRole` (`school_roles`) is a **per-school** record: `school_id`, `key`,
  `display_name`, `active`. `(school_id, key)` is unique. There is no
  platform-wide role table and no "system role" or "locked" flag.
- `SchoolRolePermission` maps a school role to permission keys from the global
  `Permission` table.
- `MembershipRoleGrant` assigns a role to a `SchoolMembership`, with an
  optional `branch_id`. Composite foreign keys force the membership, role and
  branch to share `school_id`. The unique index is
  `(school_id, membership_id, role_id, branch_id)`. PostgreSQL's default
  treats NULLs as distinct, so this index does not stop duplicate school-wide
  grants of the same role to the same membership.
- A membership may already hold several grants: several roles, and the same
  role at school scope and at one or more branches.
- **No school roles, role-permission mappings or grants are seeded.** No
  role-administration endpoint exists (D-08). Platform onboarding creates
  schools suspended, with no owner membership or grant.

### 1.2 Permission resolution (Existing)

- **School scope.** `getSchoolAccess` and `listSchoolAccess` require an active
  membership, an active user and an active school. Effective permissions are
  the **union** of permissions from grants where `branch_id IS NULL` and the
  role is active. **Branch-limited grants contribute nothing to school-scope
  permissions.**
- **Branch scope.** `getBranchAccess` unions permissions **only** from grants
  for that exact `branch_id`, with an active branch and an active role.
  **School-wide grants are not inherited at branch scope.**
- **Enforcement.** `requireSchoolPermission` checks an exact permission key
  against school-scope access. `requireBranchPermission` exists and is
  unit-tested, but **no domain route uses it.** The Reports routes use
  `requireAllPermissions`. For example, `GET /schools/{schoolId}/reports/dashboard`
  requires `reports.dashboard.read`, `attendance.register.read`,
  `assessments.read` and `finance.reports.read` together, and requires
  `academicYearId` and `termId` query parameters.
- **Branch data.** Apart from `membership_role_grants`, no domain record in
  `schema.prisma` has a `branch_id` today. No student, staff, attendance,
  finance or other record can yet be filtered by branch.
- **Conflict handling.** There are no deny grants. Access is union-only: deny
  by default, allow if any qualifying grant contains the key.

> **Correction (2026-11-18).** Two statements above are out of date. The
> student-transfer routes now use `requireBranchPermission`, and student
> placements and transfers carry a branch. No other domain record has a
> branch. None of the 12 Headteacher keys is branch-checked.

### 1.3 What the client is told (Existing)

- `GET /api/v1/auth/schools` returns
  `{ data: [{ id, name, permissions }] }`, built from school-scope grants
  only.
- `GET /api/v1/schools/{schoolId}/access` returns
  `{ data: { school: { id, name, permissions } } }` for an active membership.
- **Neither response includes role identity, branch grants, branch
  permissions or an active role.** The frontend shows navigation by
  permission. The server re-checks membership and permissions on every
  request.

### 1.4 Existing permission catalogue

There are 61 keys. The catalogue matches the keys inserted by the migrations.
§2.3 has one row for each key.

> **Correction (2026-11-18).** The catalog now has 69 keys: the eight
> `students.transfer.*` keys were added later and are not rows in §2.3. The
> three keys TD-3 adds (`portal.self.read`, `portal.children.read`,
> `school.accounts.manage`) are not in the catalog yet.

| Domain | Keys |
|---|---|
| School | `school.profile.read`, `school.profile.update` |
| Academics | `academics.configuration.read`, `academics.configuration.manage` |
| Admissions | `admissions.application.read`, `.create`, `.review`, `.admit` |
| Students and guardians | `students.profile.read`, `.update`, `.status`; `students.guardian.manage`; `students.placement.manage`; `guardians.profile.read`, `.manage` |
| Staff | `staff.profile.read`, `.manage`; `staff.employment.read`, `.manage`; `staff.assignment.read`, `.manage` |
| Attendance | `attendance.register.read`, `.manage`, `.correct` |
| Timetable | `timetable.read`, `.manage`, `.publish` |
| Assessments and results | `assessments.read`, `.manage`; `results.enter`, `.correct`, `.moderate`, `.finalize`, `.publish` |
| Finance | `finance.fees.read`, `.manage`; `finance.accounts.read`; `finance.charges.post`; `finance.payments.read`, `.record`, `.reconcile`; `finance.receipts.read`; `finance.adjustments.manage`; `finance.refunds.manage`; `finance.reports.read` |
| Library | `library.catalog.read`, `.manage`; `library.loans.read`, `.manage`; `library.reservations.read`, `.manage`; `library.policy.manage`; `library.reports.read` |
| Communication | `communication.notifications.read` |
| Reports | `reports.dashboard.read`, `.students.read`, `.attendance.read`, `.academics.read`, `.finance.read`, `.staff.read`, `reports.exports.generate` |

### 1.5 Existing provisioning capabilities (Existing)

- **No runtime code creates users, school memberships, school roles,
  role-permission mappings or role grants.** Outside tests, the only code that
  creates such rows is the performance benchmark script.
- **No invitation mechanism exists**: no invitation table, endpoint or token.
- **No credential delivery is configured.** Password-reset request returns
  `503` until a recovery adapter is configured, so the system cannot currently
  deliver a link or token to a new user.
- **Platform school onboarding** (`POST /platform/schools`) creates the school
  **suspended**, with no membership or grant, by approved decision
  (2026-10-20). `PATCH /platform/schools/{schoolId}/status` can set
  ACTIVE/SUSPENDED and is audited.
- **The platform runtime permission map currently grants only Analyst self-MFA
  permissions**, so platform data and onboarding endpoints return `403` for
  every platform role today. Rolling out the platform policy is a separate,
  unapproved step.
- **No platform permission covers Owner provisioning.** The existing platform
  keys are `platform.overview.read`; `platform.schools.read`, `.create`,
  `.update`, `.status.change`; `platform.plans.*`;
  `platform.subscriptions.*`; `platform.admins.read`,
  `platform.admins.security.read`; `platform.audit.read*`;
  `platform.mfa.self.*`; and `platform.admin`. None describes creating a
  school membership or role grant.
- **Audit storage exists.** `SecurityAuditEvent` records actor, school, event
  type, outcome, request ID, time and JSON metadata, and platform writes are
  recorded transactionally.
- **Precedent.** Platform-admin assignment is provisioned out of band by a
  reviewed operator procedure, not through an API (D-05).

### 1.6 Existing test infrastructure (Existing)

- `apps/api/test/integration/database-safety.ts` refuses to run integration
  tests unless `ELIMARA_INTEGRATION_DB=disposable`. It allows only local hosts,
  plus container hosts `postgres`/`db` in GitHub Actions, and only database
  names matching `elimara_test`/`elimara_ci`. Hosted Neon is therefore
  refused.
- The GitHub Actions backend workflow creates a disposable PostgreSQL service.
  Its integration step is **temporarily limited** to two Superadmin
  integration files and a migration-history privileges test.
- `permissions-and-roles.integration.test.ts` creates school roles and grants
  directly through Prisma. It uses a `name` field and omits `schoolId` when
  creating `SchoolRolePermission`, so it does not match the current schema.
  It is outside the CI scope above.
- **No browser end-to-end tool** (Playwright, Cypress or similar) is installed.

## 2. Permissions (M1, M3, M8, M9)

### 2.1 Role responsibilities (blueprint text, not grants)

| Role | Blueprint responsibility/access intent |
|---|---|
| School Owner/Director | Strategic oversight and approvals; school-wide dashboards, finance, reports, staff, and settings. |
| Principal/Headteacher | Academic and operational leadership; students, teachers, academics, attendance, reports, and announcements. |

### 2.2 How the baseline was derived

M3 was applied to each of the 61 keys:

1. **Grant** only when a key is needed for a responsibility named above, or is
   a server-enforced dependency of a granted capability. The dependency is
   stated in the notes.
2. **Mutations are denied** unless the responsibility clearly requires the
   role to perform that action. Under M9, "approvals" does not justify an
   operator key, because no existing operation has a separate approver.
3. **Record-level personal data** (student, guardian, applicant, payment,
   account and employment records) is denied unless a named responsibility
   needs it.
4. **Ambiguous keys** are marked **Deny — separate decision**, with a
   least-privileged recommendation in §2.6.
5. **No count target.** The resulting counts follow from the rules; they are
   not goals.

### 2.3 Per-key baseline (Headteacher column confirmed 2026-11-18; Owner column not confirmed)

**Grant** = baseline grant. **Deny** = not granted. **Deny ★** = denied,
separate decision needed (§2.6). This table creates no grant.

**Status (2026-11-18).** The **Principal/Headteacher** column is the
maintainer-approved intended scope (§0.6): its 12 **Grant** rows, and nothing
else. It is still not a provisioned permission set: no role or grant exists.
The **Owner/Director** column is not confirmed and is superseded in direction
by the 2026-11-17 Owner decision.

| # | Permission | Owner/Director | Principal/Headteacher | Basis |
|--:|---|:-:|:-:|---|
| 1 | `school.profile.read` | Grant | Deny | Owner: "settings". Not a Principal responsibility. |
| 2 | `school.profile.update` | Grant | Deny | Owner: "settings" (school name and contact fields only). |
| 3 | `academics.configuration.read` | Grant | Grant | Principal: "academics". Owner: dependency, because the dashboard and academic report need `academicYearId`/`termId`, which the client lists through this read. Configuration only, no personal data. |
| 4 | `academics.configuration.manage` | Deny | Deny ★ | Structural change. The blueprint assigns classes and subjects to Deputy/Academic Admin. |
| 5 | `admissions.application.read` | Deny ★ | Deny ★ | Applicant personal data. Neither responsibility names admissions. |
| 6 | `admissions.application.create` | Deny | Deny | Registrar-type operation. |
| 7 | `admissions.application.review` | Deny | Deny ★ | Performing an admissions decision, not approving it (M9). |
| 8 | `admissions.application.admit` | Deny | Deny ★ | Creates a Student record. |
| 9 | `students.profile.read` | Deny ★ | Grant | Principal: "students". Owner: record-level student data is not named; it is also the source permission for student reports (#56). |
| 10 | `students.profile.update` | Deny | Deny ★ | Record correction; records staff by default. |
| 11 | `students.profile.status` | Deny | Deny ★ | One-way terminal status transition. |
| 12 | `students.guardian.manage` | Deny | Deny | Records-staff operation. |
| 13 | `students.placement.manage` | Deny | Deny | Reserved; no standalone route exists. |
| 14 | `guardians.profile.read` | Deny | Deny ★ | Sensitive guardian contact data; "students" does not clearly include it. |
| 15 | `guardians.profile.manage` | Deny | Deny | Records-staff operation. |
| 16 | `staff.profile.read` | Grant | Grant | Owner: "staff". Principal: "teachers". Also the source for staff reports. |
| 17 | `staff.profile.manage` | Deny ★ | Deny | Staff record administration belongs to HR/Admin by blueprint. |
| 18 | `staff.employment.read` | Deny ★ | Deny | Employment episodes are HR data. |
| 19 | `staff.employment.manage` | Deny ★ | Deny | HR/Admin operation. |
| 20 | `staff.assignment.read` | Deny ★ | Grant | Principal: "teachers" (who teaches which class and subject). Not needed for Owner reports. |
| 21 | `staff.assignment.manage` | Deny | Deny ★ | Shared with Deputy/Academic Admin by blueprint. |
| 22 | `attendance.register.read` | Grant | Grant | Principal: "attendance". Owner: dependency of the dashboard and attendance report. Exposes record-level registers; see §2.5. |
| 23 | `attendance.register.manage` | Deny | Deny | Teacher operation; teacher scope is still undecided. |
| 24 | `attendance.register.correct` | Deny | Deny ★ | Changes finalized registers. |
| 25 | `timetable.read` | Deny | Grant | Principal: academic and operational leadership; read-only. Not an Owner responsibility. |
| 26 | `timetable.manage` | Deny | Deny ★ | Deputy/Academic Admin by blueprint. |
| 27 | `timetable.publish` | Deny | Deny ★ | Performing publication, not approving it (M9). |
| 28 | `assessments.read` | Grant | Grant | Principal: "academics". Owner: dependency of the dashboard and academic report. |
| 29 | `assessments.manage` | Deny | Deny | Deputy/Academic Admin. |
| 30 | `results.enter` | Deny | Deny | Teacher operation; requires a staff assignment. |
| 31 | `results.correct` | Deny | Deny ★ | Changes results. |
| 32 | `results.moderate` | Deny | Deny ★ | Changes results. |
| 33 | `results.finalize` | Deny | Deny ★ | Performing finalization, not approving it (M9). |
| 34 | `results.publish` | Deny | Deny ★ | Performing publication, not approving it (M9). |
| 35 | `finance.fees.read` | Grant | Deny | Owner: "finance" (fee structures; no personal data). |
| 36 | `finance.fees.manage` | Deny ★ | Deny | Operator action. Not an approval (M9). |
| 37 | `finance.accounts.read` | Deny ★ | Deny | Per-student balances. The finance report covers oversight. |
| 38 | `finance.charges.post` | Deny | Deny | Bursar/Finance operation. |
| 39 | `finance.payments.read` | Deny ★ | Deny | Per-payment records. The finance report covers oversight. |
| 40 | `finance.payments.record` | Deny | Deny | Bursar/Finance operation. |
| 41 | `finance.payments.reconcile` | Deny | Deny | Bursar/Finance operation. |
| 42 | `finance.receipts.read` | Deny ★ | Deny | Per-payment records. |
| 43 | `finance.adjustments.manage` | Deny ★ | Deny | Moves money directly; no approval step exists (M9). |
| 44 | `finance.refunds.manage` | Deny ★ | Deny | Moves money directly; no approval step exists (M9). |
| 45 | `finance.reports.read` | Grant | Deny | Owner: "finance". Principal: denied under M8. |
| 46 | `library.catalog.read` | Deny | Deny | Not a leadership responsibility; Librarian decision pending. |
| 47 | `library.catalog.manage` | Deny | Deny | As #46. |
| 48 | `library.loans.read` | Deny | Deny | As #46. |
| 49 | `library.loans.manage` | Deny | Deny | As #46. |
| 50 | `library.reservations.read` | Deny | Deny | As #46. |
| 51 | `library.reservations.manage` | Deny | Deny | As #46. |
| 52 | `library.policy.manage` | Deny | Deny | As #46. |
| 53 | `library.reports.read` | Deny | Deny | As #46. |
| 54 | `communication.notifications.read` | Deny ★ | Deny ★ | The user's own inbox only. Decide once for all school roles. |
| 55 | `reports.dashboard.read` | Grant | Grant | Both: "dashboards"/"reports". For the Principal this works only after the M8 separation (T3); today the route also requires `finance.reports.read`. |
| 56 | `reports.students.read` | Deny ★ | Grant | Principal: "students" and "reports". Owner: follows #9, because the route also requires `students.profile.read`. |
| 57 | `reports.attendance.read` | Grant | Grant | Both: "reports". Requires #22. |
| 58 | `reports.academics.read` | Grant | Grant | Both: "reports". Requires #28. |
| 59 | `reports.finance.read` | Grant | Deny | Owner: "finance" and "reports". Principal: denied under M8. |
| 60 | `reports.staff.read` | Grant | Grant | Both: "staff"/"teachers" and "reports". Requires #16. |
| 61 | `reports.exports.generate` | Deny ★ | Deny ★ | Bulk data egress (CSV up to 5,000 rows). |

**Result.** Owner/Director: 13 grants (#1, 2, 3, 16, 22, 28, 35, 45, 55, 57,
58, 59, 60). Principal/Headteacher: 12 grants (#3, 9, 16, 20, 22, 25, 28, 55,
56, 57, 58, 60), confirmed 2026-11-18. Both baselines are read-only, apart from the Owner's
`school.profile.update`.

### 2.4 Changes from the earlier draft

Applying M3, M8 and M9 changed the earlier draft as follows:

- Every **?** row became **Deny ★**.
- The Owner no longer receives `admissions.application.read`,
  `students.profile.read`, `reports.students.read`, `staff.employment.read`,
  `staff.assignment.read`, `timetable.read`, `finance.accounts.read`,
  `finance.payments.read`, `communication.notifications.read` or
  `reports.exports.generate`.
- The Principal no longer receives `school.profile.read`,
  `admissions.application.read`, `guardians.profile.read` or
  `communication.notifications.read`.
- Every Principal mutation the earlier draft defaulted to a grant is now
  **Deny ★**. That includes `students.profile.status`,
  `staff.assignment.manage`, `attendance.register.correct`,
  `timetable.publish`, `results.finalize`, `results.publish` and
  `reports.exports.generate`.

### 2.5 Server-enforced dependencies

- **Report source permissions.** Each report requires its report key plus a
  source-domain key (for example `reports.attendance.read` plus
  `attendance.register.read`). The source key also opens the source domain's
  record-level reads. Granting the Owner `attendance.register.read` and
  `assessments.read` therefore exposes more than aggregates. That is the
  narrowest option the existing API offers; a narrower one would need an API
  change, which is a separate decision.
- **The dashboard's finance requirement (M8).** The dashboard currently
  requires `finance.reports.read`, so the Principal baseline cannot load it
  until T3 is done (§4.5).
- **The dashboard's year and term.** The dashboard and academic report require
  `academicYearId` and `termId`. The client discovers these through
  `academics.configuration.read`, so both roles hold it.
- **Owner student and admissions totals.** The current school dashboard page
  reads student and admissions totals through `students.profile.read` and
  `admissions.application.read`. The Owner baseline holds neither, so those
  tiles show as unavailable for the Owner. An aggregate-only count would be a
  new capability, which is a separate decision.

### 2.6 Separate decisions (all denied until decided)

The recommended least-privileged option for every item is **keep denied**.
Grant one only with a written justification that names the responsibility
and why no narrower option works.

| Permission | Role(s) | Question to decide | Least-privileged recommendation |
|---|---|---|---|
| `admissions.application.read` | Both | Should leadership see applicant records, or only totals? | Deny. If totals are needed, design an aggregate-only capability. |
| `students.profile.read`, `reports.students.read` | Owner | Does the Owner need record-level student data? | Deny. |
| `guardians.profile.read` | Principal | Does the Principal need guardian contact details? | Deny. |
| `staff.profile.manage`, `staff.employment.read`, `staff.employment.manage` | Owner | Is the Owner a staff-record operator, or is HR/Admin? | Deny; HR/Admin operates. |
| `staff.assignment.read` | Owner | Does the Owner need teaching assignments? | Deny. |
| `academics.configuration.manage`, `timetable.manage`, `staff.assignment.manage` | Principal | Does the Principal configure academics, or does Deputy/Academic Admin? | Deny. |
| `students.profile.update`, `students.profile.status` | Principal | Does the Principal correct records or close them? | Deny. |
| `admissions.application.review`, `admissions.application.admit` | Principal | Does the Principal decide admissions? | Deny. |
| `attendance.register.correct` | Principal | Does the Principal correct finalized registers? | Deny. |
| `results.correct`, `results.moderate`, `results.finalize`, `results.publish`, `timetable.publish` | Principal | Does the Principal perform these actions? Granting them makes the Principal the operator, not an approver (M9). | Deny. |
| `finance.fees.manage`, `finance.adjustments.manage`, `finance.refunds.manage` | Owner | Should the Owner move money directly? | Deny. |
| `finance.accounts.read`, `finance.payments.read`, `finance.receipts.read` | Owner | Does oversight need record-level finance data beyond the finance report? | Deny. |
| `communication.notifications.read` | Both | A baseline for all school roles: read one's own inbox. | Deny until a notifications feature is in scope for leaders, then decide for all roles together. |
| `reports.exports.generate` | Both | May leadership export CSV in bulk? | Deny. |

### 2.7 Performing versus approving (M9)

- No existing operation has a separate approver. Finance adjustments and
  refunds, fee changes, results finalization and publication, timetable
  publication and admissions decisions are each performed directly by whoever
  holds the key.
- Granting such a key makes the holder an **operator**. It never makes them
  an **approver**. The Owner's blueprint "approvals" responsibility is
  therefore **unsupported**, and no approval workflow or approval permission
  is proposed.
- The Principal's "announcements" responsibility is **unsupported**. The only
  communication permission is `communication.notifications.read`, the user's
  own inbox. No announcement permission is proposed.
- Academic performance outcomes are **unsupported**. The reports return
  completeness counts, not marks, grades or averages.
- School role administration, invitations and school audit reads are
  **unsupported**.

The leadership portals must say plainly that these capabilities are
unavailable. They must not present any action as an approval.

## 3. Fixed reserved roles within each school (M2)

### 3.1 Decision

**Maintainer decision M2:** Owner/Director and Principal/Headteacher are
fixed, reserved role definitions held inside each school's existing role
system as per-school `SchoolRole` records, not platform-wide roles. Custom
role administration is out of scope.

Background for the decision, from the earlier options analysis:

- Fixed definitions give a predictable permission set that can be reviewed
  and tested once, and remove the risk of a school widening a leadership
  role.
- Per-school templates would require a role-administration API, delegation
  rules and privilege-escalation guards, none of which exist.
- Custom roles can be proposed later; M2 does not rule them out.

### 3.2 Technical design still needed (T4)

- **Reserved keys.** Proposed keys: `school_owner_director` and
  `principal_headteacher`. They become part of the shared contract once
  exposed (§4.2).
- **Read-only enforcement.** Options: a schema flag (needs a reviewed
  migration), or a rule that no API may change reserved keys. The rule is
  possible today because no role-administration API exists, but every future
  endpoint would have to follow it.
- **Creation and sync.** Each school's reserved roles must be created with
  exactly the confirmed baseline (§2.3) by an audited, idempotent mechanism.
  A later baseline change must reach every school, with drift detection.
  Nothing creates them today (§1.5).
- **Existing rows with a reserved key.** `(school_id, key)` is unique, and
  without a role-administration API no school can have created such a row.
  The provisioning mechanism must still refuse to proceed if a reserved key
  exists with a different permission set, rather than adopting or overwriting
  it.

## 4. Role context, multiple roles and branch scope (M4–M8, M10)

### 4.1 Principles (M5)

1. Authorization stays permission-based and is checked by the server on every
   request. Role identity in a response is for **presentation only**.
2. Role context comes **only** from the server. The frontend never infers a
   role from a URL, local storage, session storage, cookies it can read, or
   any other browser state, and never sends a role claim the server trusts.
   The school ID remains an untrusted selector.
3. Inactive roles, inactive branches, inactive memberships, inactive users and
   inactive schools are excluded, exactly as in today's permission resolution.

### 4.2 Minimal role-context contract (T5) — APPROVED UNDER TD-1

> **Status: approved under delegation TD-1 on 2026-11-06 by the Elimara
> system owner. Not joint approval.** Developer A has not reviewed or approved
> it, and will review it under TD-1's review condition. Implementation status
> is in §4.2.9. This section replaced an earlier illustrative draft that also
> had `displayName`, `branches[]` and branch names. The frontend does not need
> those, so they were dropped.

#### 4.2.1 Endpoint

An **additive** extension of the existing, already-implemented
`GET /api/v1/schools/{schoolId}/access`. There is no new endpoint, no request
parameter, and no change to `GET /api/v1/auth/schools`.

The existing request handling is unchanged:

- session-cookie authentication (`requireAuthentication`);
- `schoolId` validated as a UUID path selector;
- `requireSchoolMembership`;
- errors stay as they are: `401 UNAUTHENTICATED`, `400` for an invalid
  selector, and the non-disclosing `404 SCHOOL_NOT_FOUND` when there is no
  active membership, user or school.

No new permission key is required. Like today, any active member of the school
may read their own access context.

#### 4.2.2 Response shape

TypeScript-compatible definition of the `200` body after the change:

```ts
type SchoolLeadershipRoleKey =
  | "school_owner_director"
  | "principal_headteacher"
  | "deputy_headteacher"; // added 2026-11-18, TD-1 scope amendment

type SchoolAccessResponse = {
  data: {
    // Unchanged from today.
    school: { id: string; name: string; permissions: string[] };
    // New. Always present after the change; may be empty.
    roles: Array<{
      key: SchoolLeadershipRoleKey;
      scope: { type: "school" };
    }>;
    // New. Always present after the change.
    presentation: {
      primaryRoleKey: SchoolLeadershipRoleKey | null;
    };
  };
};
```

Example for a user holding both leadership roles:

```json
{
  "data": {
    "school": { "id": "3f6c…", "name": "Example School", "permissions": ["reports.dashboard.read"] },
    "roles": [
      { "key": "school_owner_director", "scope": { "type": "school" } },
      { "key": "principal_headteacher", "scope": { "type": "school" } }
    ],
    "presentation": { "primaryRoleKey": "school_owner_director" }
  }
}
```

A member without a leadership role receives `"roles": []` and
`"presentation": { "primaryRoleKey": null }`.

#### 4.2.3 Field rules and nullability

| Field | Required | Null allowed | Rule |
|---|---|---|---|
| `data.school` | Yes | No | Unchanged: `id`, `name` and `permissions`, exactly as today. |
| `data.roles` | Yes | No | An array, possibly empty. It contains **only** the reserved leadership keys, at most one entry per key, in the order `school_owner_director`, `principal_headteacher`, `deputy_headteacher`. |
| `data.roles[].key` | Yes | No | Exactly `school_owner_director`, `principal_headteacher` or `deputy_headteacher`. No other role keys are disclosed. |
| `data.roles[].scope` | Yes | No | Always `{ "type": "school" }` in this version. Branch-limited grants are **not emitted**. |
| `data.presentation` | Yes | No | An object. |
| `data.presentation.primaryRoleKey` | Yes | **Yes** | `null` when `roles` is empty. Otherwise the first held key in the precedence order `school_owner_director`, then `principal_headteacher`, then `deputy_headteacher`. It is always one of the keys present in `roles`. |

Why `roles` is limited to the reserved keys: the frontend only needs
leadership identity, and returning a school's custom role keys would disclose
data no current screen uses. The frontend parser already ignores any other
key, so widening the list later is additive.

#### 4.2.4 Server guarantees

The implementation must guarantee each of the following and cover it with
tests:

1. **Trusted source.** `roles` is derived on the server from the
   authenticated user's **active** `SchoolMembership` in the selected school
   (with an active user and an ACTIVE school, as `getSchoolAccess` requires
   today), and its `MembershipRoleGrant` rows whose `SchoolRole` is active.
   Nothing in the request body, headers, query or cookies other than the
   session influences it.
2. **Same user, same school.** Every grant must belong to that membership,
   which belongs to the authenticated user and to the `schoolId` in the path.
   The existing composite foreign keys enforce same-school grants. A grant
   from another membership or school is never included.
3. **Same grant set as permissions.** Roles are read in the same lookup, and
   from the same school-wide grants (`branch_id IS NULL`), as
   `data.school.permissions`. A role cannot appear without the grant that
   supplies its permissions.
4. **Reserved, distinct keys.** `school_owner_director`,
   `principal_headteacher` and `deputy_headteacher` are separate keys.
   Holding one never implies another.
5. **School-wide only.** A grant with a non-null `branch_id` never produces a
   `roles` entry and never qualifies a user for a school-wide leadership
   dashboard. Branch authorization (`getBranchAccess`) is unchanged (M7).
6. **Additive permissions.** `data.school.permissions` stays the union of all
   active school-wide grants, whatever `roles` or `primaryRoleKey` contain
   (M4). Including role context adds no permission.
7. **Landing role is presentation only.** `primaryRoleKey` is computed only
   from `roles` and the fixed precedence. No authorization check reads it.
   There is no request field for choosing it, and any client-supplied role
   value is ignored (M6).
8. **Client role claims are never trusted.** No API route accepts a role key
   from the client as evidence of authority. Authorization remains
   permission-based on every request.
9. **Duplicates collapse.** Duplicate school-wide grants of the same role
   produce one `roles` entry. Existing grants are not modified (M10).
10. **Fail closed.** If role context cannot be computed, the request fails
    with the existing error envelope, and the server does not return partial
    `roles`.

Known dependency: until reserved roles are provisioned under T4 and T7, no
school has rows with these keys, so every user receives `"roles": []`. The
contract adds no schema, migration, seed, role or permission. T4 must also
make sure only the approved provisioning path can create rows with reserved
keys.

#### 4.2.5 Backward compatibility

- **Existing clients** read only `data.school`, which is unchanged. The new
  fields are additive.
- **Old server, new client.** If `data.roles` is absent, the frontend treats
  role context as **unavailable** and opens no leadership dashboard. This is
  today's behaviour and is already covered by
  `apps/web/src/lib/auth/school-role-context.test.ts`.
- **Forward compatibility.** The frontend must tolerate unknown role keys and
  a `{ "type": "branch", "branchId": string }` scope, without granting
  anything for them. The current parser does this. A later contract version
  may add either; doing so is additive.
- `GET /api/v1/auth/schools` is unchanged.

#### 4.2.6 What the frontend consumes

The existing parser (`apps/web/src/lib/auth/school-role-context.ts`) reads
only:

- `data.school.id`: must equal the selected school, otherwise the context is
  **invalid**;
- `data.roles[].key` and `data.roles[].scope.type` (plus `scope.branchId` if a
  future version sends branch scope);
- `data.presentation.primaryRoleKey`: honoured only when it names a leadership
  role present in `roles` at school scope.

It treats a missing `roles` as **unavailable**, and any malformed field, or a
mismatched `school.id`, as **invalid**. Both open no leadership dashboard. A
failed request to the endpoint must also be treated as unavailable or invalid,
never as resolved.

#### 4.2.7 Approval required

| Item | Who | Basis |
|---|---|---|
| This response shape and its guarantees (§4.2.1–§4.2.6) as a shared API contract | **Developer A and Developer B jointly** | `AGENTS.md`: never modify shared contracts without approval from both developers. `collaboration.md`: API shapes and cross-application contracts need agreement from both. |
| The reserved keys `school_owner_director` and `principal_headteacher` (part of T4) | Developer A and Developer B jointly | They become part of the shared contract. |
| Backend implementation in `apps/api` and `packages/database` | Developer A as initial owner, coordinating with Developer B | `collaboration.md` ownership table. |

**Delegated route (TD-1).** Under delegation TD-1 in
`docs/workflows/collaboration.md`, the system owner, as delegated
maintainer, may approve or reject this contract (§4.2.1–§4.2.6), the
reserved key names and the landing precedence. The same delegation allows
them to authorize the implementation in §4.2.8. An approval under TD-1:

- must be recorded here and in §8 with its date, citing TD-1;
- is **not** joint approval;
- is reviewed by Developer A when Developer A becomes available.

TD-1 requires security, API and frontend tests, and documentation updates,
before the implementation is treated as complete.

Status:

- Delegation TD-1: **recorded** (2026-11-06).
- **Approval under TD-1: given on 2026-11-06** by the Elimara system owner,
  as delegated maintainer. It explicitly approves §4.2.1–§4.2.6 as written:
  - the additive `roles` and `presentation.primaryRoleKey` fields on
    `GET /api/v1/schools/{schoolId}/access`;
  - the reserved keys `school_owner_director` and `principal_headteacher`;
  - Owner-first ordering and landing precedence;
  - the §4.2.4 server guarantees;
  - the backward-compatibility rules.

  It also authorizes the §4.2.8 implementation, subject to TD-1's
  conditions: no migration, schema change, seed, new permission, role
  creation, role grant, provisioning or credential flow.
- Developer A: **unavailable; has not reviewed or approved this contract**.
  Developer A reviews it, and the work done under it, when Developer A
  becomes available (TD-1 review condition).
- This contract: **approved under TD-1, not jointly approved**.
- **Amendment (2026-11-18):** `deputy_headteacher` added as a third
  leadership key, last in the landing precedence, under the TD-1 scope
  amendment recorded by the system owner in `collaboration.md`. The key had
  been implemented in commit `bd44563` (2026-11-12) without a recorded
  approval; this approves it after the fact. Branch-limited Deputy grants are
  never emitted. Not joint approval; Developer A reviews it under TD-1.

#### 4.2.8 Work that can start immediately after approval

- **Backend (Developer A's area; no migration needed):**
  - In the identity store, read active school-wide grants' `role.key` in the
    same `getSchoolAccess` query, filtered to the reserved keys, deduplicated
    and ordered.
  - Return them alongside the unchanged `SchoolAccessRecord`, without
    changing what `/auth/schools` or the permission middleware receive.
  - Add `roles` and `presentation` in the `/schools/{schoolId}/access`
    handler, and update `docs/api/authentication.md`.
  - Tests: fake-store unit and router tests covering every §4.2.4 guarantee,
    and a disposable CI PostgreSQL integration test (M12).
- **Frontend (Developer B's area):**
  - Fetch `/schools/{schoolId}/access` for the selected school, scoped to it
    and refetched when the school changes, and pass the body to the existing
    `SchoolRoleContextProvider`.
  - Mount the existing `leadershipDashboardRoutes`.
  - Replace the "Not available as an authorized role dashboard" banner for
    verified roles.
  - Add a landing link using `getLeadershipLandingPath`.
- **Still separate after approval:**
  - Reserved-role provisioning and the first Owner (T4, T7, credential
    bootstrap). Until these exist, every response has `"roles": []`.
  - The confirmed permission baseline (T1).
  - Dashboard finance separation (T3).

#### 4.2.9 Implementation status (under TD-1)

Implemented on 2026-11-06 in the working tree, within TD-1's scope. It is
**uncommitted and not yet reviewed by Developer A**.

- **Backend:**
  - `packages/database`:
    - `SCHOOL_LEADERSHIP_ROLE_KEYS`;
    - `IdentityStore.getSchoolAccessContext`;
    - `mapSchoolAccessContext`, which derives permissions and roles from one
      set of active school-wide grants;
    - shared membership and grant filters, now also used by
      `getSchoolAccess`.
  - `apps/api`:
    - `AuthService.getSchoolAccessContext`, which returns the same 404 as
      before;
    - `toSchoolAccessResponse`;
    - the `/schools/{schoolId}/access` handler. It keeps its existing
      authentication, validation and membership middleware.
  - `/auth/schools`, the permission middleware, branch access and the error
    responses are unchanged.
- **Frontend:**
  - `SchoolRoleContextLoader` fetches the access response for the selected
    school and passes it through the existing parser.
  - The Owner/Director and Principal/Headteacher routes are mounted under the
    school shell.
  - Verified dashboards show a "Verified role" banner.
  - A "Leadership" sidebar section lists the verified dashboards, landing
    role first.
  - A failed, missing or malformed response keeps both dashboards closed.
- **Tests:**
  - Router and fake-store tests cover each §4.2.4 guarantee.
  - Unit tests cover the mapper and the response builder.
  - Frontend tests cover the parser, the route gate, the loader and the
    shell navigation.
  - `apps/api/test/integration/school-role-context.integration.test.ts` is
    added to the disposable CI PostgreSQL step. It **has not run yet**: it
    runs only in GitHub Actions, and no push has been made.
- **No** schema, migration, seed, role, grant, permission or provisioning
  change. Until reserved roles are provisioned (T4, T7), every user receives
  `"roles": []`, so no leadership dashboard opens in a real environment.
- **Developer A must review on return:** this contract, the store and router
  changes, the CI workflow change and the tests (TD-1 review condition).

**Default landing role: presentation and navigation only (M6).**

- It only decides which dashboard or navigation layout the frontend shows
  first.
- It never narrows, widens, selects or replaces the permissions the server
  computes. Effective permissions stay the union of all active school-wide
  grants.
- The server never reads it when deciding whether to allow a request. It is
  not a request parameter, header, cookie or session value a client can set,
  and any client-supplied value is ignored.
- Changing the precedence order, or a user's landing role, must not change
  any authorization outcome. Implementation tests must show that a
  multi-role user gets the same allow/deny results whichever role lands first.
- The frontend still shows each action by server-returned permissions and
  handles `403` responses, including inside the landing role's own
  dashboard.

### 4.3 Users with more than one role (M4)

**Maintainer decision M4:** permissions are additive. All active school-wide
grants combine into one permission set, which matches today's behaviour.

- No role-switching or "active role" mechanism is added. Navigating to
  another role's dashboard changes presentation only.
- No navigation, landing role, URL or client state can bypass a server
  permission check.
- Consequence: a user who holds both leadership roles has the combined
  access of both. Separation of duties within a single account is not
  provided; it would need separate accounts or a future approval design.

### 4.4 Branch scope (M7)

**Maintainer decision M7:** keep current branch authorization behaviour.

- School-wide grants **do not** authorize branch-scoped routes. That is
  today's `getBranchAccess` behaviour, and it is not to be changed silently.
  Any future inheritance rule needs its own decision, design and tests.
- **Both leadership roles are school-wide initially.** This was recorded in
  Developer B's preliminary review and is consistent with M7. A
  branch-limited leadership grant would open no school route today
  (branch-limited grants add nothing to school scope), so the future grant
  mechanism should refuse to create one.
- Branch-scoped leadership, such as a campus head, is deferred until domain
  records carry `branch_id` and routes enforce branch scope.
- Consequence: if branch-scoped routes are added later, school-wide leaders
  are **denied** on them until an inheritance decision is made.

### 4.5 Dashboard separation (M8, T3)

**Maintainer decision M8:** general dashboard information and
finance-report information are separate. A Principal must not need
`finance.reports.read` to see ordinary dashboard information.

Today `GET /reports/dashboard` requires `reports.dashboard.read`,
`attendance.register.read`, `assessments.read` **and**
`finance.reports.read`, and returns attendance counts, assessment
completeness and the finance summary together.

Design options (no new permission keys):

- **(i) Conditional finance section.** The dashboard requires
  `reports.dashboard.read`, `attendance.register.read` and
  `assessments.read`. It includes the finance summary only when the caller
  also holds `finance.reports.read`, and returns no finance data otherwise.
  Callers that hold all four keys see the same response as today.
- **(ii) Split.** The dashboard returns only general information. Finance
  comes from the existing `GET /reports/finance` route, which requires
  `reports.finance.read` and `finance.reports.read`. This changes the
  response for current callers.

**Decision (2026-11-18): frontend-only; neither (i) nor (ii) is selected.**
The endpoint and its contract are unchanged. The dashboard page keeps loading
independent sections from `/reports/attendance`, `/reports/academics` and
`/reports/finance` for users who lack any of the four keys, each authorized
by the server. Options (i) and (ii) are deferred. See §0.6.

**Earlier recommendation (not selected): (i).** It is compatible with existing callers and needs no
new key. Required tests: a caller without `finance.reports.read` receives no
finance field or value; a caller with it receives exactly today's finance
summary; the other three requirements are still enforced.

Both options change an existing API (a shared contract, §0.5). The frontend
dashboard page's gate, which currently requires all four keys, must change to
match.

### 4.6 Duplicate school-wide grants (M10, T6)

**Maintainer decision M10:**

- **Read-only audit first.** Count school-wide duplicates with a read-only
  query, for example grouping `membership_role_grants` rows where
  `branch_id IS NULL` by `(school_id, membership_id, role_id)` and selecting
  groups with more than one row. Run it only in environments explicitly
  approved for it; never against production as part of development.
- **No changes to existing grants.** Do not delete, merge or reinterpret
  existing grants, and do not change how existing grants resolve.
- **Not a prerequisite.** Duplicate cleanup does not block the leadership
  portals. Under the union rule duplicates do not change effective
  permissions.
- **Known effect.** While duplicates exist, revoking one row can leave the
  same access in place through the other. Any revocation design must revoke
  every matching school-wide grant.
- **Later options** (separate decisions): rejecting new duplicates at the
  application layer, and a reviewed migration adding a partial unique index.
  Any migration must follow the audit, an approved and audited plan for
  existing rows that keeps every user's effective permissions the same, and
  tests showing resolution is unchanged.

## 5. First Owner provisioning (M11, T7)

### 5.1 Requirements (maintainer decision M11)

- **Controlled:** only an explicitly authorized operator can provision an
  Owner, through a reviewed procedure.
- **Auditable:** every attempt, successful or not, records actor, target
  user, school, role, outcome and request or run ID in `SecurityAuditEvent`,
  in the same transaction as the change.
- **School-specific:** one procedure run grants the reserved Owner role in
  exactly one named school. It never grants platform authority, and never
  grants a role in any other school.
- **No self-assignment:** the operator cannot provision their own user
  account.
- **No privilege escalation:** the procedure grants only the reserved Owner
  role, only with the confirmed baseline (§2.3), and only school-wide. It
  refuses if the role's stored permissions differ from the baseline. School
  users have no path to create or widen grants.

### 5.2 What does not exist (§1.5)

There is no invitation, user-creation, membership-creation or grant-creation
mechanism; no credential delivery; and no platform permission for Owner
provisioning. Platform endpoints are not yet enabled for any data operation.
**No onboarding mechanism exists today.**

### 5.3 Options

- **(A) Reviewed out-of-band operator procedure.** This follows the
  platform-admin precedent (D-05): a reviewed script and runbook, run by an
  authorized operator against an explicitly authorized environment, in one
  transaction. It needs no new API and no new permission key.
- **(B) Platform-issued invitation (in-app).** A platform operator with
  recent MFA issues a single-use, hashed, expiring invitation bound to one
  school and one email address; accepting it creates the membership and
  grant. This needs **a new platform permission** (none of the existing keys
  fits; reusing `platform.schools.*` would widen those keys' meaning), an
  invitation table (migration), a delivery channel (none is configured), and
  the platform policy rollout. Each is a separate decision.
- **(C) Direct database insert.** **Rejected.** It is not reviewed,
  audited or protected against escalation.

### 5.4 Recommended path

**(A) first; (B) only after its separate decisions.** Proposed controls for
(A):

1. Inputs: the target school ID, the target user (an existing user or one
   created by the procedure), and the operator's own identity.
2. Refuse if the target user is the operator, or if the target user holds an
   active platform assignment, so the platform and school planes stay
   separate. The latter is the least-privileged default; allowing it would be
   a separate decision.
3. Refuse if the school does not exist or is CLOSED. Provisioning may happen
   while the school is SUSPENDED; activation stays a separate, audited
   platform action.
4. Create or verify the reserved Owner role with exactly the confirmed
   baseline. Refuse on drift.
5. Create or reuse the membership and add one school-wide Owner grant. Refuse
   if an active Owner grant already exists for that membership, and never
   delete or merge existing grants (M10).
6. Write `SecurityAuditEvent` records for the attempt and its outcome in the
   same transaction.
7. Second-person review of each production run, recorded in the runbook.

**Unresolved blocker: credential bootstrap.** A new Owner needs a way to set
a password. No delivery channel exists. Options include a single-use recovery
token handed over through a secure out-of-band channel, or configuring the
recovery adapter. This needs its own design and security review.

Nothing in this section is implemented. The script, runbook and any
migration need review under §0.5, and running against any non-disposable
environment needs explicit authorization.

## 6. End-to-end testing (M12, T8)

**Maintainer decision M12:** end-to-end tests use approved disposable CI
PostgreSQL fixtures, never hosted Neon.

Existing support: the `database-safety.ts` guard and the GitHub Actions
disposable PostgreSQL service (§1.6). Needed:

1. **Fixtures**, created only inside the disposable database: an ACTIVE test
   school (and a second school for isolation tests), the two reserved roles
   with the confirmed baseline, and these users:
   - an Owner;
   - a Principal;
   - one user holding both roles;
   - a user with no grant;
   - an inactive-membership user;
   - a user with a branch-limited grant only.

   The existing `permissions-and-roles.integration.test.ts` fixture does not
   match the current schema and must not be relied on as is.
2. **API integration tests** for each role:
   - permitted and denied requests for every granted key and a sample of
     denied keys;
   - cross-school denial;
   - branch non-inheritance (M7);
   - union behaviour (M4);
   - the dashboard without finance access (M8);
   - landing-role independence (M6).
3. **CI scope.** The integration step is temporarily limited to the
   Superadmin files. Adding the leadership tests is a CI change requiring
   review.
4. **Browser end-to-end tests.** No tool is installed. Choosing one adds a
   dependency and a CI job, which is a separate decision. Until then,
   end-to-end coverage means API integration tests plus frontend component
   tests.
5. **Never** point any of these at Neon or another hosted database. The guard
   refuses such hosts, and it must not be loosened.

## 7. Earlier numbered decisions: current status

| Earlier # | Topic | Status |
|---|---|---|
| 1.1 | Distinct roles | **Maintainer decision M1.** |
| 1.2 | Permission matrix | **Derived baseline (§2.3)** under M3. Headteacher column confirmed 2026-11-18 (§0.6); Owner column not confirmed. ★ items are separate decisions (T2). |
| 1.3 | Dashboard finance dependency | **Maintainer decision M8.** T3 decided 2026-11-18: frontend-only; no API change (§0.6, §4.5). |
| 1.4 | Owner operator finance keys | **Denied** under M3/M9; separate decision if ever proposed. |
| 1.5 | Approvals and announcements out of scope | **Maintainer decision M9.** |
| 2.1 | Fixed or template roles | **Maintainer decision M2** (fixed, reserved, per school; no custom role administration). |
| 2.2 | Read-only mechanism | Technical design (T4). |
| 2.3 | First Owner provisioning | **Maintainer decision M11** sets the requirements; implementation design pending (T7), with the credential-bootstrap blocker. |
| 2.4 | Reserved role keys | Technical design (T4); keys proposed in §3.2. |
| 3.1 | Expose role identity for presentation | **Maintainer decision M5.** |
| 3.2 | Union or active role | **Maintainer decision M4** (union). |
| 3.3 | Branch inheritance | **Maintainer decision M7** (keep: no inheritance). Any change is a separate decision. |
| 3.4 | School-wide initially | Developer B preliminary review; consistent with M7 (§4.4). |
| 3.5 | Where context is served | Proposed in §4.2.1: additive extension of `GET /schools/{schoolId}/access`. Approved under TD-1 on 2026-11-06; Developer A review pending. |
| 3.6 | Landing-role precedence | Proposed in §4.2.3: Owner/Director, then Principal/Headteacher. Constrained by **M6**. Approved under TD-1 on 2026-11-06; Developer A review pending. |
| 3.7 | Duplicate grants | **Maintainer decision M10.** Audit design pending (T6). |

## 8. Approval record

| Party | Status | Date | Scope |
|---|---|---|---|
| Project maintainer | **Decisions recorded (M1–M12)** | 2026-11-06 | §0.1. Acting while Developer A is unavailable. These decisions can be acted on for design work, subject to §0.5. They are not joint approval. |
| Developer B | Preliminary support for direction | 2026-11-06 | §0.2. Superseded in scope by the maintainer decisions; kept for history. |
| Developer A | **Unavailable — review pending** | — | No approval, rejection or comment recorded. |
| Joint approval (Developer A and Developer B) | **Not given** | — | Required by `collaboration.md` for treating this as an approved architecture decision, and by `AGENTS.md` for shared-contract changes, except where delegation TD-1 applies. |
| Delegation TD-1 | **Recorded; temporary** | 2026-11-06 | Authorized by the system owner, not jointly approved. Covers only the §4.2 contract and its §4.2.8 implementation. Reviewed when Developer A becomes available. See `docs/workflows/collaboration.md`. |
| §4.2 amendment: `deputy_headteacher` | **Approved under the TD-1 scope amendment** | 2026-11-18 | Third leadership key, landing last. Approved after the fact (implemented in `bd44563`). Not joint approval; Developer A has not reviewed it. |
| T1 Headteacher column and T3 | **Decided by the project owner as delegated maintainer** (T1 under TD-3) | 2026-11-18 | §0.6. Not joint approval. Developer A has not reviewed it. Activates nothing. |
| §4.2 contract under TD-1 | **Approved under TD-1** | 2026-11-06 | Approved by the Elimara system owner as delegated maintainer: §4.2.1–§4.2.6 as written, with the §4.2.8 implementation authorized within TD-1's conditions. Not joint approval. Developer A has not reviewed or approved it. |

Still open after this document:

- T1 for the Owner column, T2, and T4–T8 (§0.4); only T5 and the T4 key
  names fall under TD-1. T1 for the Headteacher column and T3 were decided on
  2026-11-18 (§0.6);
- every ★ separate decision (§2.6);
- the credential-bootstrap blocker (§5.4);
- Developer A's review of §4.2 and of the work done under TD-1 (TD-1 review
  condition).
