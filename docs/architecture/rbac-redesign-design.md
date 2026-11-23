
# Nine-role RBAC redesign

> **STATUS: OWNER DECISIONS UNDER TD-3, NOT JOINT APPROVAL.**
>
> The Elimara system owner accepted this design on 2026-11-09 under delegation
> [TD-3](../workflows/collaboration.md#td-3-nine-role-rbac-redesign). Developer
> A is unavailable and has not reviewed or approved anything in this document.
> Recording it changes no code, schema, seed, grant, or runtime behaviour.
>
> **Reassessed 2026-11-17.** The project owner decided that School Owner is a
> distinct school-level role, absent from the nine roles below. The original
> text is preserved; see [§12](#12-reassessment-2026-11-17-school-owner-role)
> and the [decision record](../decisions/2026-11-17-school-owner-role-and-summary-oversight.md).
> Developer A's review is pending.
>
> **Headteacher baseline confirmed 2026-11-18.** See
> [§13](#13-2026-11-18-headteacher-baseline-t1-and-dashboard-finance-t3).

**No written role specification was available when this design was prepared.**
It is built from the owner's written requirements, the blueprint summaries in
[`authorization-model.md`](authorization-model.md), and recorded decisions. If
the original specification is later supplied, any conflict goes back to the
owner.

Labels used below:

- **Developer A**: approved by Developer A in [`decisions.md`](decisions.md).
- **Maintainer**: M1–M12 in
  [`school-leadership-roles-proposal.md`](school-leadership-roles-proposal.md).
- **Existing**: present in the repository; no approval is implied.
- **TD-3**: owner decision recorded here.

## 1. Approved roles

SUPER_ADMIN, SCHOOL_ADMIN, HEADTEACHER, DEPUTY_HEADTEACHER, TEACHER,
FINANCE_OFFICER, LIBRARIAN, PARENT, STUDENT.

SUPER_ADMIN is the product name for the existing platform plane. It is not a
school role, holds no school membership, and TD-3 does not change it. Platform
accounts stay out of band (D-05). The other eight are reserved per-school
`SchoolRole` keys (M2): `school_admin`, `principal_headteacher`,
`deputy_headteacher`, `teacher`, `finance_officer`, `librarian`, `parent`,
`student`. HEADTEACHER keeps the key `principal_headteacher` to protect the
TD-1 contract; only its display name changes. Class Teacher is never a role.

## 2. Migration and permissions

**Existing.** Roles are per school, access is the union of active school-wide
grants, and it is read from the database on each request. `SchoolRole.active`
already removes a role's permissions when false.

**TD-3.** One additive forward migration, after the latest registrar migration:

- table `staff_class_teacher_assignments` (section 4);
- nullable `user_id` on `students` and `guardians`, with a foreign key to
  `school_memberships(school_id, user_id)` and `(school_id, user_id)` unique,
  matching `Staff`;
- `student_guardians.ended_at`;
- an end date on `membership_role_grants`;
- case-insensitive uniqueness on `users.email`, after a read-only duplicate
  check;
- three new permission keys, taking the catalog from 69 to 72:
  `portal.self.read`, `portal.children.read`, `school.accounts.manage`.

Nothing is dropped or rewritten. Role rows come from the provisioning script,
not the migration. M3 is changed only to allow these three keys. The portal
keys are necessary because granting `students.profile.read` to a parent would
open every student through the staff routes; they open only the personal
endpoints.

### Permission baseline (TD-3)

| Role | School-wide keys |
|---|---|
| School Admin | `school.profile.*`, `school.accounts.manage`, `admissions.*`, `students.profile.*`, `students.guardian.manage`, `guardians.profile.*`, `students.transfer.*`, `staff.profile.*`, `staff.employment.*`, `staff.assignment.*`, `reports.students.read`, `reports.staff.read`, `finance.reports.read`, `reports.finance.read` |
| Headteacher | The 12 keys in §2.3 of the leadership proposal |
| Deputy Headteacher | `academics.configuration.*`, `timetable.read`, `timetable.manage`, `assessments.read`, `assessments.manage`, `results.moderate`, `staff.profile.read`, `staff.assignment.*`, `attendance.register.read`, `reports.attendance.read`, `reports.academics.read`, and the TD-2 student and outgoing-transfer keys, without `students.transfer.incoming.review` |
| Teacher | `academics.configuration.read`, `timetable.read`, `results.enter` (the store already requires an active subject assignment); assignment-scoped `assessments.read` |
| Finance Officer | `academics.configuration.read`, `finance.fees.*`, `finance.accounts.read`, `finance.charges.post`, `finance.payments.*`, `finance.receipts.read`, `finance.reports.read`, `reports.finance.read` |
| Librarian | `library.catalog.*`, `library.loans.*`, `library.reservations.*`, `library.reports.read` |
| Parent | `portal.children.read` only |
| Student | `portal.self.read` only |

**Denied unless the owner later decides otherwise:** `finance.adjustments.manage`,
`finance.refunds.manage`, `results.finalize`, `results.publish`,
`timetable.publish`, `library.policy.manage`. Holding an operator key never
makes the holder an approver (M9). `reports.dashboard.read` cannot work for
the Headteacher until T3 removes its finance-report dependency.

> **Amended 2026-11-19 (TD-9 Stage 2, system-owner decision; not joint
> approval).** `results.finalize`, `results.publish` and `timetable.publish`
> are now decided: the Headteacher holds them, and the Deputy Headteacher
> does not. Grading-scale management moved from `assessments.manage` to the
> new key `assessments.grading.manage`, held by the Headteacher only, so the
> Deputy baseline's `assessments.manage` no longer includes it. The
> Headteacher also gains `timetable.manage` and `assessments.manage`. These
> are recorded mappings only: no role or grant exists, and TD-3 gates
> G1–G3 still apply. See the
> [TD-9 record](../decisions/2026-11-19-td-9-deputy-headteacher-portal-delegation-proposal.md#6-stage-2-authority-decisions-2026-11-19).

> **Amended 2026-11-20 (Finance academic configuration read access, system-owner decision; not joint approval).**
> `academics.configuration.read` is added to the Finance Officer baseline so Finance
> Officers can select active academic years, terms, and classes when creating or
> editing fee structures. The approved baseline contains exactly 11 permissions:
> `finance.fees.read`, `finance.fees.manage`, `finance.accounts.read`, `finance.charges.post`,
> `finance.payments.read`, `finance.payments.record`, `finance.payments.reconcile`,
> `finance.receipts.read`, `finance.reports.read`, `reports.finance.read`, and `academics.configuration.read`.
>
> Strictly unapproved/denied permissions: `finance.refunds.manage`, `finance.waivers.apply`,
> `finance.configurations.manage`, `finance.invoices.manage`, `finance.adjustments.manage`,
> `academics.configuration.manage`, and any grading, attendance, or admissions keys.
>
> The authoritative programmatic baseline is exported from
> `packages/database/src/role-baselines.ts` as `FINANCE_OFFICER_BASELINE_PERMISSIONS`.
> Scoped synchronization inserts only `academics.configuration.read` without replacing
> or deleting existing rows, via `syncFinanceOfficerAcademicReadPermission`
> and `packages/database/scripts/sync-finance-officer-academic-read.sql`.

## 3. Class Teacher permissions and authority (TD-3)

- **Extra access:** a fixed server-side list, applied only to the assigned
  class or stream and never added to the school-wide permissions array:
  `students.profile.read`, `attendance.register.read`,
  `attendance.register.manage`, `assessments.read`.
- **Denied:** `attendance.register.correct`, `guardians.profile.read`, and any
  finance key. `results.enter` still needs a subject assignment.
- **Who can assign:** holders of `staff.assignment.manage`, which is School
  Admin and Deputy Headteacher. Self-assignment is rejected.
- **Eligibility, checked when assigned and on every use:** active staff record,
  linked active membership, active school-wide `teacher` grant, and an active
  class and stream.

## 4. Class and stream scope, and history

**Developer A.** Multiple teachers may share a class, and ended assignments are
retained. **Existing.** Unique indexes allow one active `StaffClassAssignment`
per staff member and target, and composite foreign keys block cross-school
links.

**TD-3.** Table `staff_class_teacher_assignments`:

- references the staff member's active `StaffClassAssignment`, plus school,
  staff, class, and stream through composite foreign keys;
- stores `assigned_by_user_id`, `started_at`, `ended_at`, `ended_by_user_id`,
  and `end_reason`;
- has partial unique indexes allowing one active row per class and one per
  stream, with no co-class teachers.

Rows are never edited to a new target. A change ends the row and inserts a new
one in the same transaction, audited with `SecurityAuditEvent`. Ending the
underlying teaching assignment also ends the designation. Classes belong to an
academic year, so designations do not carry into a new year. A class-wide and a
stream-level Class Teacher cannot coexist; because an index cannot express
this, the store locks the class row before checking.

## 5. Account links

**Developer A.** Students and guardians are many-to-many with a revocable
`authorizedAccess` flag. A staff profile links to a user only through a
same-school membership, and the link grants nothing. **Existing.** Unlinking a
guardian currently hard-deletes the relationship.

**TD-3.**

- A student has at most one account; a guardian has at most one per school.
- Linking is an audited staff action on an existing same-school member. It
  never relies on email matching and never allows self-linking.
- A student account cannot also be linked to a staff record.
- Unlinking sets `ended_at`. Re-linking reopens the row with an audit event.

This changes the Phase 04 "guardian portal accounts out of scope" decision and
the "no student login" status. The owner made that change alone; Developer A
has not agreed to it.

## 6. School-scoped guardian access (TD-3)

Access requires all of these on every request: an active membership in that
school; a `parent` grant with `portal.children.read`; `guardians.user_id` equal
to the session user; a link in that school with `authorizedAccess = true` and
no `ended_at`; and an `ACTIVE` student.

- A parent with children at two schools has two guardian records and two
  memberships. Access is never combined across schools.
- Existing `authorizedAccess = true` rows open nothing until an account link is
  deliberately added.
- A staff member who is also a parent keeps each kind of access separate.
- **Parents read:** attendance, published results, and fee balance.
- **Students read:** attendance and published results. Fee balance is for
  parents only.
- Personal access applies to `ACTIVE` students only.

## 7. Accounts, activation, and role assignment (TD-3)

- School Admin creates accounts and assigns the school roles except School
  Admin, under `school.accounts.manage` and a fixed server-side matrix.
- School Admin accounts, including each school's first, are created only by an
  audited per-school operator script (M11). Platform onboarding still creates
  no school access.
- No self-assignment, no assignment outside the actor's school, and the last
  active School Admin cannot be deactivated.
- Activation uses a single-use, expiring `ACCOUNT_ACTIVATION` link shown once to
  the School Admin, until an email provider is approved.
- Every account and role change writes `SecurityAuditEvent`. Grants are
  end-dated, never deleted.
- Assignment accepts only the approved keys, which removes obsolete roles from
  assignment.

### Development seed

The seed must refuse non-disposable targets, let the shell environment take
precedence over `.env`, write credentials and status on create only, derive
permission keys from the catalog, use a school-wide grant, and stop writing to
the platform plane.

## 8. Legacy role handling (TD-3)

| Legacy | Treatment |
|---|---|
| Principal/Headteacher | HEADTEACHER (`principal_headteacher` retained) |
| Deputy/Academic Admin | DEPUTY_HEADTEACHER |
| Bursar/Finance | FINANCE_OFFICER |
| Teacher, Parent/Guardian, Student, Librarian | The role of the same name |
| School Owner/Director | Review each holder, then move to School Admin or Headteacher. Never in bulk. Supersedes M1 once applied |
| HR/Admin, Registrar | Review each holder, then move to School Admin |
| Accountant/Auditor | No automatic mapping. Move only people who do finance work to Finance Officer. Pure auditors lose access at review; there is no tenth role |
| Transport Manager, Kitchen/Meal Manager | Retire with no mapping; grant rows are kept |

**Unresolved holders** keep their current access and cannot be newly assigned
until reviewed. They are listed for the owner, and nothing is deleted.

**Retirement.** In one transaction per school, add the new grants, then set
`active = false` on the old role. Old grant rows remain as history (M10). The
script refuses to adopt a reserved key whose permissions differ. Once
`school_owner_director` is inactive, `/access` omits it and the existing
dashboard shows as unavailable, with no frontend change.

Only `school_owner_director`, `principal_headteacher`, and the development
`school_admin` are used as keys in the repository. Other names are blueprint or
dashboard labels, so mapping applies only if the inventory required by TD-3
finds such rows.

## 9. API authorization and tests (TD-3)

New check: `requireScopedSchoolPermission(key, resolveResource)`. School-wide
holders pass exactly as today. Otherwise the server resolves the actor's active
assignment and checks that it covers the resource. Mutations re-check inside
the transaction. Out-of-scope resources return 404.

| Routes | Change |
|---|---|
| Student list and detail | Scoped to the current `StudentPlacement` in the class or stream |
| Attendance registers, records, create, mark, finalize | Scoped; registers with no class are denied |
| Report card, assessment reads | Scoped to class, or to subject assignment for Teacher |
| Attendance summary, academic summary, reports | Remain school-wide only |
| Staff assignments | Class Teacher assign, end, and history under `staff.assignment.*` |
| `GET /schools/:schoolId/me/teaching-context`, `/me/student`, `/me/children`, `/me/children/:studentId/...` | New. Identity comes from the session; a client-supplied ID only selects within verified links |

`/auth/schools` is unchanged, so class-scoped users receive no navigation
entries until frontend work is separately authorized.

**Required tests.**

- Access: each role allowed and denied on every changed route; another class;
  another school; ended assignment on the next request.
- Class Teacher: one active only, including concurrent assigns; class versus
  stream exclusivity; self-assignment refused; history retained; `teacher`
  grant removed.
- Accounts: creator matrix; self-assignment; cross-school attempts; duplicate
  and mixed-case email; last School Admin; activation token single use and
  expiry; parent with several children; revoked flag; ended link; guardian at
  two schools; unlinked client-supplied student ID.
- Provisioning and seed: idempotent re-run; drift refused; retirement keeps
  grant rows; deactivated accounts stay deactivated; no platform access from
  any school role.

## 10. Disposable PostgreSQL testing

**Maintainer.** M12 requires disposable CI PostgreSQL. **Existing.**
`database-safety.ts` refuses anything without `ELIMARA_INTEGRATION_DB=disposable`,
a local host, and an approved database name. CI uses `postgres:16-alpine`,
migrates as `elimara_migrator`, and tests as `elimara_app`.

**TD-3.** Use a fresh PostgreSQL 16 database. Run the full migration history and
the drift and integrity checks. Run tests as `elimara_app`, add the new suites
to the CI allowlist, and include a run against pre-migration data to prove
existing rows are unchanged.

## 11. Prerequisites before implementation

1. Commit the uncommitted migrations and `schema.prisma` changes they belong
   to, then build in a new worktree branch from that base.
2. Fix or explain the current test failures at
   `database-integrity-and-tenant-isolation.test.ts:682` and
   `admissions-router.test.ts:465`.
3. Designate the disposable PostgreSQL environment.

## 12. Reassessment 2026-11-17: School Owner role

Recorded 2026-11-17 by explicit instruction from the Elimara project owner.
This is a project-owner architectural decision recorded in
[`2026-11-17-school-owner-role-and-summary-oversight.md`](../decisions/2026-11-17-school-owner-role-and-summary-oversight.md).
It is not Developer A's review or approval, which remains pending for TD-3
and for this reassessment. Sections 1–11 are preserved unchanged as the
2026-11-09 decision history.

**Omission.** The nine approved roles (§1) have no School Owner. §8 maps
legacy School Owner/Director holders to School Admin or Headteacher, and
retirement makes the Owner dashboard unavailable. That conflicts with the
operational-records-first direction, in which Owner oversight is a core
function, and with the restored intent of M1.

**Decision (direction only).** School Owner is a distinct school-level
institutional leadership role. It is not School Admin and not Headteacher; it
provides institutional oversight and handles exceptional matters. Ownership
confers no operational management permissions; Owner access is summary-only.
Existing Owner/Director holders are **not** reassigned automatically.

**Effect on this design until reviewed.**

- The §8 row for School Owner/Director ("move to School Admin or
  Headteacher") must not be applied. Owner/Director holders stay as they are
  and remain listed for individual review.
- The retirement step in §8 must not deactivate `school_owner_director`.
- Nothing here activates the Owner role, adds a key, or changes a grant.

**Items requiring future review.**

| Item | Affected section |
|---|---|
| Add School Owner to the approved school roles; confirm the key (`school_owner_director`) and display name | §1, M2 |
| Owner permission baseline: summary-only keys replacing T1's record-level `assessments.read` and `attendance.register.read`; new summary-read catalog keys | §2, permission baseline; catalog |
| Account assignment matrix under `school.accounts.manage`: who may assign or remove School Owner; no self-assignment; first-Owner provisioning (M11, excluded from TD-3) | §7, M11 |
| Legacy handling: replace the Owner/Director mapping with per-holder review that keeps the Owner role | §8, M10 |
| Retirement script: keep `school_owner_director` active | §8 |
| Leadership role context (TD-1): Owner-first precedence and `/access` behaviour once the role is formalized | TD-1 contract |
| Headteacher operational permissions, assessed separately and reconciled with Deputy Headteacher and School Admin | §2; decision record §5 |
| Tests: Owner allowed on summary endpoints and denied on record-level routes; branch-only grants denied; no automatic reassignment | §9 |

## 13. 2026-11-18: Headteacher baseline (T1) and dashboard finance (T3)

Recorded 2026-11-18 by the project owner as delegated maintainer, in
[`2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md`](../decisions/2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md).
Not joint approval; Developer A's review is pending. Sections 1–12 are
unchanged.

- **Headteacher row of §2 confirmed.** "The 12 keys in §2.3 of the leadership
  proposal" are confirmed key by key as the Headteacher's intended, read-only,
  school-wide scope under TD-3: `academics.configuration.read`,
  `students.profile.read`, `staff.profile.read`, `staff.assignment.read`,
  `attendance.register.read`, `timetable.read`, `assessments.read`,
  `reports.dashboard.read`, `reports.students.read`,
  `reports.attendance.read`, `reports.academics.read`, `reports.staff.read`.
  No other key is in scope.
- **T3: frontend-only.** The sentence in §2 that `reports.dashboard.read`
  "cannot work for the Headteacher until T3 removes its finance-report
  dependency" now reads: T3 keeps the dependency. The key stays in the
  approved scope but has no runtime effect for the Headteacher, whose
  dashboard loads independent per-report sections.
- **C1.** Headteacher operational authority (2026-11-17 decision §5) is a
  separate, deferred assessment. The Deputy Headteacher baseline in §2, which
  includes operational keys the Headteacher lacks, is an input to it and is
  not changed here.
- **Nothing activated.** No role, role permission, grant, catalog or schema
  change. Provisioning is proposed in
  [`headteacher-role-provisioning-proposal.md`](headteacher-role-provisioning-proposal.md).
