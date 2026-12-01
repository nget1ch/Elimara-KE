# TD-8 (proposed): interim delegation for Automatic School Oversight

> **STATUS: PROPOSED — AWAITING PROJECT-OWNER APPROVAL. NOT ACTIVE, NOT
> APPROVED, NOT IN EFFECT.** Prepared 2026-11-17 at the Elimara project
> owner's instruction. The owner authorized preparing this proposal only.
> Nothing here authorizes implementation until the project owner records
> explicit approval in
> [`collaboration.md`](../workflows/collaboration.md#td-8-proposed-automatic-school-oversight-interim-delegation).
> Developer A has not reviewed, consented to, or approved this proposal.
>
> **Clarified 2026-11-17** after the project owner's review: migration
> readiness (§2, M3), M2 authorization boundaries (§2, M2), and the blocking
> effect of unappointed reviewers (§5.1). The proposal remains **proposed /
> awaiting approval**.

## 1. Proposed record

| Field | Proposed record |
| --- | --- |
| Status | **Proposed — awaiting approval.** Becomes active only when the project owner records approval, with the date, in the collaboration workflow. |
| Authorized by | The Elimara project owner, acting under project-level governance authority (on approval). |
| Delegated to | Developer B, as implementer. The project owner acts as interim coordinator. |
| Basis | An interim, bounded delegation **because Developer A is unavailable**. **Not jointly approved.** It does not constitute Developer A's approval and does not imply their consent. |
| Reason | M2–M4 of the [implementation plan](../architecture/automatic-school-oversight-implementation-plan.md) touch `apps/api`, `packages/database`, the permission catalog, and the TD-1 role-context contract, all owned by Developer A or shared. Neither TD-6 (Management Reports only) nor TD-7 (expired; inspection only) covers this work. |
| Source decisions | [School Owner role and summary-only oversight](2026-11-17-school-owner-role-and-summary-oversight.md) (direction only; reviews pending); the [inspection findings](../architecture/automatic-school-oversight-inspection.md); the [implementation plan](../architecture/automatic-school-oversight-implementation-plan.md). |

## 2. Proposed scope

Under TD-8, once approved, Developer B may design, record, and implement
**only** the following. Each milestone and each M4 domain is a separate unit
with its own gate (§5).

### M2 — School Owner role definition

- Formalize `school_owner_director` as the distinct School Owner school-level
  role, separate from School Admin (`school_admin`) and Headteacher
  (`principal_headteacher`), in the shared role contract and the RBAC design.
- Define the server-issued role context: the existing
  `GET /schools/{schoolId}/access` (TD-1) continues to return the reserved key
  and the presentation-only `primaryRoleKey`. Role keys are never
  authorization.
- Enforce the Owner's summary-only oversight boundary through **explicit
  server-side endpoint permissions and authorization**. Each summary endpoint
  requires its own summary key; each record-level endpoint keeps its own
  record-level key. The Owner is limited to summary-only data because it is
  granted only summary keys (granting is M5), not because of a role-name check.
- Do **not** introduce a blanket, role-based restriction. Holding
  `school_owner_director` must not break legitimate authentication, sessions,
  identity (`/auth/me`, `/auth/schools`), password flows, or the TD-1 role
  context (`/schools/{schoolId}/access`).
- Keep **role identity and role-context presentation distinct from endpoint
  authorization**. The reserved key and `primaryRoleKey` select presentation
  only; no endpoint authorizes or denies on them.
- Require **negative tests** showing that Owner summary permissions, alone or
  combined, cannot access record-level endpoints (for example marks, report
  cards, attendance registers and records, student, applicant, staff
  directory, account, and payment routes). They must return `403`, or a
  non-disclosing `404` where that is the established convention.
- Preserve existing school and branch isolation unchanged. School-wide checks
  still count only active school-wide grants, and branch-limited grants never
  confer school-wide access.
- Record, and enforce in code where it exists, that no provisioning or
  retirement logic may deactivate or adopt `school_owner_director` with
  differing permissions.
- **Not included:** role grants, account assignment, or reassignment of any
  existing account.

### M3 — Summary-only permission definitions

- Define per-domain summary permission keys. Final names are a
  **permission-owner decision**. Candidates:

  | Domain | Candidate key |
  |---|---|
  | Attendance | `attendance.summary.read` |
  | Assessment completeness | `assessments.summary.read` |
  | Students, admissions, transfers | `students.summary.read` (admissions may receive its own key) |
  | Staff | `staff.summary.read` |
  | Finance and library | Reuse of the existing aggregate-only `finance.reports.read` and `library.reports.read`, subject to permission-owner confirmation; otherwise new keys |

- Add the reviewed catalog entries to
  `packages/database/src/permissions-catalog.ts`, and prepare the seeding
  migration. Its changes are explained and reviewed before it is applied,
  per `AGENTS.md`.
- **Migration readiness.** Migration preparation and testing may begin only
  after **both**:
  1. the pending migration and schema baseline in the working tree has been
     reviewed (§5.3); and
  2. a designated disposable PostgreSQL database is available.
- Applying the migration to **that designated disposable database** is
  within the proposed scope. Preparing a migration is **not** permission to
  apply it anywhere else.
- Tests prove that no summary key authorizes any record-level endpoint, and
  that no record-level key substitutes for a summary key on summary
  endpoints.
- **Not included:** permission grants, activation for any existing user or
  role, or applying the migration to any shared, staging, hosted, or
  production database. Each of those needs separate explicit approval.

### M4a–f — Read-only summary APIs

One domain per sub-milestone, each with its own implementation and review
gate:

| Sub | Domain | Source module (owner: Developer A) |
|---|---|---|
| M4a | Finance summary (existing aggregate; add `lastRecordedAt`) | finance |
| M4b | Library loan summary (existing aggregate; add `lastRecordedAt`) | library |
| M4c | Attendance: term and class summaries, register completion (finalized ÷ total recorded sessions), typed student and staff summaries | attendance |
| M4d | Assessment completeness summaries **only** (no marks, grades, averages, or distributions) | assessments |
| M4e | Student enrolment by status, admissions pipeline by status, transfers by status | admissions and students |
| M4f | Staff summaries by status and department, and teaching-coverage counts | staff |

Every M4 API must:

1. Return only the approved aggregate DTO: counts, totals, rates, the window
   used, and source timestamps. No names, identifiers, or per-person rows.
2. Enforce school scope on the server through explicit, active, school-wide
   grants. Branch-limited grants never authorize school-wide figures.
3. Exclude student-level marks, attendance records, staff directories, and
   other record-level data.
4. Fail closed: deny by default, with a non-disclosing `404` for inaccessible
   schools and `403` for missing permission.
5. Compute from real source records, with honest data-state semantics.
   Distinguish no records, incomplete, module not in use, and genuine zero
   where the data establishes them. `lastRecordedAt` comes only from
   persisted record timestamps.
6. Include tests for:
   - cross-school access;
   - branch-only grants refused;
   - permission denial;
   - record-level keys not substituting;
   - the summary key not opening record-level routes;
   - DTO contents free of identifiers or rows;
   - data-state and timestamp semantics;
   - database queries on disposable PostgreSQL.

**Interim bounds within M4, pending decisions D6, D9, and D11 of the M0
register:**

- Until small-count suppression (D9) is approved, M4 endpoints return
  **school-wide totals only**, with no per-class or per-branch breakdowns.
- Until branch scope (D6) is approved, nothing is broken down by branch.
- Windows use existing academic-year and term identifiers, or explicit
  server-validated date parameters as the module already accepts. No
  school-timezone assumption is introduced.

### Narrow shared-contract exception

As with TD-6, TD-8 would permit Developer B to change shared contracts only
where an approved M2–M4 item directly requires it. That covers the role
contract in `packages/database/src/contracts.ts` and the new summary DTOs. It
is not joint approval and does not extend to any other contract.

## 3. Explicit exclusions

TD-8 does **not** authorize:

- **M4g:** academic performance summaries, grade distributions, averages, or
  outcome comparisons;
- **M5:** School Owner permission grants, account provisioning, first-Owner
  setup, credential bootstrap, or any role assignment;
- any existing Owner account inventory, permission change, narrowing, or
  reassignment;
- applying any migration to a shared, hosted, or production database;
- school calendar or timezone schema changes;
- branch attribution changes to existing operational records;
- Headteacher permission expansion or any change to Headteacher operational
  authority;
- changes to unrelated portals or modules, including the Owner dashboard
  frontend beyond what is separately authorized;
- Management Reports implementation, or any change to the frozen Slice 1
  code in `apps/api/src/modules/management-reports/`;
- production deployment or production data access;
- claiming or implying Developer A's consent, review, or approval; or
- commits, pushes, or merges without separate instruction.

**These exclusions cannot be relaxed informally.** Each requires separate,
written project-owner authorization recorded in the collaboration workflow.

## 4. Security and technical boundaries

Work under TD-8 must not:

- bypass or weaken authentication, sessions, CSRF, MFA, or authorization;
- use frontend hiding as an authorization mechanism;
- infer school-wide access from branch grants or branch membership;
- use record-level permissions (`assessments.read`,
  `attendance.register.read`, `students.profile.read`,
  `admissions.application.read`, `staff.profile.read`, and similar) as
  shortcuts for summary access;
- fabricate data, timestamps, or freshness claims;
- perform destructive or irreversible database operations; or
- make any production change without separate approval.

## 5. Governance and review requirements

### 5.1 Reviewers (unresolved placeholders)

| Role | Required for | Appointed |
|---|---|---|
| Independent security reviewer | Every security-sensitive item: M2 boundary, M3 keys and migration, and each M4 domain's authorization and DTO | **UNRESOLVED — not appointed.** Must be identified by the project owner **before** security-sensitive implementation begins. |
| Permission owner(s) | M3 key names, the per-domain model, reuse of `finance.reports.read` and `library.reports.read` | **UNRESOLVED — not appointed.** Must be identified **before** M3 permission decisions are implemented. |
| Developer A | Later review of all TD-8 work (backend, database, migration, shared contracts) | Unavailable. Receives this proposal and retains the right to review all work afterwards. |
| Interim coordinator | Approving each gate on the project owner's behalf | The project owner. |

No name is recorded for any reviewer. None is implied to have been appointed.

**Blocking effect while reviewers are unappointed.** These blocks apply even
after TD-8 is approved:

- **No security-sensitive implementation** may proceed under TD-8 while the
  independent security reviewer remains unnamed.
- **M3** permission decisions and implementation, including key names,
  catalog entries, and the migration, remain **blocked** until the
  permission owner(s) are identified.
- **M2** and every **M4** domain that requires security review remain
  **blocked** until the security reviewer is appointed. In practice that
  covers all of M2 and M4a–f, since each changes authorization, isolation,
  or DTO exposure.
- Until then, only non-implementation preparation is permitted: design notes
  and test plans for project-owner review, with no code, catalog, migration,
  or database change.

### 5.2 Gate for each unit (M2, M3, M4a … M4f)

1. **Design note** recording the DTO, permission key, query, and tests,
   approved by the project owner as an interim TD-8 decision.
2. **Implementation** with focused tests, run on designated disposable
   resources only.
3. **Independent security review** of authorization, isolation, and DTO
   exposure, recorded with its outcome.
4. **Permission-owner confirmation** for any key the unit uses.
5. **Collaboration log entry** recording files, tests, review outcomes, and
   outstanding items.

A unit is **not complete** until steps 3–5 are recorded. Developer A's later
review remains outstanding for every unit.

### 5.3 Entry conditions before any backend work

Carried from the [RBAC design §11](../architecture/rbac-redesign-design.md):

- the pending migrations and schema changes in the working tree are reviewed
  and committed to a reviewed base (a precondition for M3 migration work);
- the known API test failures are fixed or explained; and
- a disposable PostgreSQL environment is designated.

### 5.4 Scope changes and transparency

- Any scope expansion requires separate written project-owner authorization
  recorded in the collaboration workflow.
- All decisions, implementation, reviews, suspensions, and expiry are
  recorded in the TD-8 amendment log in the collaboration workflow.
- When Developer A becomes available, new TD-8 approvals pause. Developer A
  receives this proposal and all resulting work for review, and the project
  owner records the outcome before work resumes or extends.

## 6. Proposed expiry and review checkpoint

- **Review checkpoint:** 2026-12-17, 30 days after approval if approved on
  2026-11-17, or 30 days after the actual approval date. The project owner
  reviews progress, open reviews, and risks, and records whether to continue,
  narrow, or end TD-8.
- **Expiry:** at the earliest of:
  - completion and review of M4f;
  - the checkpoint, unless renewed in writing;
  - Developer A's return and review;
  - revocation by the project owner.

## 7. Suspension procedure

If anyone (the project owner, Developer B, or a reviewer) discovers a security
issue, a tenant- or branch-isolation weakness, record-level data leakage, or a
conflict with an approved contract or decision:

1. Stop work on the affected unit immediately, and on dependent units.
2. Record the issue, affected units, and evidence in the TD-8 amendment log
   without exposing secrets or personal data.
3. Do not merge, deploy, or apply migrations for the affected units.
4. The project owner decides in writing whether to resume, amend, or revoke.
   A security issue additionally requires the independent security reviewer's
   recorded sign-off before resuming.
5. If the conflict involves a Developer A-owned contract, it is held for
   Developer A's review.

## 8. Approval

**Not approved.** To activate TD-8, the project owner records in the
collaboration workflow:

- explicit approval and its date;
- the appointed independent security reviewer and permission owner(s), or a
  statement that security-sensitive and M3 work stays blocked until they are
  appointed; and
- any change to the scope or exclusions above.
