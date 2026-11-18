# Headteacher role provisioning and revocation (TD-3) — proposal

> **STATUS: PROPOSAL ONLY. NOT APPROVED. NOTHING HERE IS IMPLEMENTED.**
>
> Prepared 2026-11-18 for maintainer review, as work under delegation
> [TD-3](../workflows/collaboration.md#td-3-nine-role-rbac-redesign). It is
> not joint approval. Developer A is unavailable and has not reviewed it.
>
> It proposes schema, migration, store, API, script and test changes. None of
> them may be made until the approval gates in §9 are met.

Sources: [`rbac-redesign-design.md`](rbac-redesign-design.md) §2, §7, §9–§11;
[`school-leadership-roles-proposal.md`](school-leadership-roles-proposal.md)
§1, §3, §4, §5; the T1/T3 decision record
[`2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md`](../decisions/2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md);
[`authorization-model.md`](authorization-model.md);
[`decisions.md`](decisions.md) D-05, D-07, D-08;
[`../api/authentication.md`](../api/authentication.md);
[`../workflows/collaboration.md`](../workflows/collaboration.md) TD-1, TD-3.

Labels: **Existing** means present in the repository on 2026-11-18.
**Proposed** means not built and needing approval.

## 1. Goal

A School Administrator of one school can give one identified user account the
Headteacher role in that school, and later end it. The role carries exactly
the T1-approved permissions, school-wide only. Every assignment and ending is
authorized on the server, recorded and audited. No client input can create or
widen access.

## 2. Existing capabilities

| Area | Existing behaviour | Where |
|---|---|---|
| Role model | `SchoolRole` per school: `key`, `display_name`, `active`; `(school_id, key)` unique. | `schema.prisma` |
| Role permissions | `SchoolRolePermission` maps a role to catalog keys; composite key `(school_id, role_id, permission_key)`. | `schema.prisma` |
| Grants | `MembershipRoleGrant`: `school_id`, `membership_id`, `role_id`, optional `branch_id`, `created_at`. Composite foreign keys force the membership, role and branch into the same school. **No end date, active flag or granting actor.** Unique index `(school_id, membership_id, role_id, branch_id)` does not stop duplicate school-wide grants (NULLs are distinct). | `schema.prisma` |
| Membership | `SchoolMembership` with status `INVITED`, `ACTIVE`, `SUSPENDED`, `ENDED`; `(school_id, user_id)` unique. | `schema.prisma` |
| User | Status `PENDING`, `ACTIVE`, `DEACTIVATED`, `SUSPENDED`. | `schema.prisma` |
| Branch | `Branch.active`. | `schema.prisma` |
| School access | Requires an active membership, an active user and an ACTIVE school. Permissions are the union of grants with no branch and an active role (`activeSchoolWideGrantWhere`). Read from the database on every request. | `packages/database/src/identity-store.ts` |
| Branch access | `getBranchAccess` unions only grants for that exact branch, with an active branch and role. School-wide grants are not inherited. | `identity-store.ts` |
| Enforcement | `requireSchoolPermission` and `requireBranchPermission` check exact keys server-side. The school ID in the path is only a selector; an inaccessible school returns a non-disclosing `404`. | `apps/api/src/modules/identity/auth-middleware.ts` |
| Role context | `GET /schools/:schoolId/access` returns `roles` and `presentation.primaryRoleKey`, derived from the same school-wide grants as `permissions`. Approved under TD-1. | `identity-store.ts`, `school-access-response.ts` |
| Sessions | Opaque, hashed `UserSession` rows with `expires_at` and `revoked_at`; CSRF protection on writes. | `schema.prisma`, D-07 |
| Account tokens | `AccountActionToken` with purposes `PASSWORD_RESET` and `ACCOUNT_ACTIVATION`. | `schema.prisma` |
| Audit | `SecurityAuditEvent` (actor, school, event type, outcome, request ID, time, JSON metadata). Stores already write it inside transactions. | `schema.prisma`, `identity-store.ts` and others |
| Catalog | 69 keys. All 12 T1 keys exist. `school.accounts.manage`, `portal.self.read` and `portal.children.read` do **not** exist. | `permissions-catalog.ts` |
| Integration safety | `database-safety.ts` refuses any database unless `ELIMARA_INTEGRATION_DB=disposable`, a local host (or a CI container host inside GitHub Actions) and an approved name (`elimara_test`, `elimara_ci`, …). Hosted providers are refused. | `apps/api/test/integration/database-safety.ts` |
| CI database | GitHub Actions runs a disposable `postgres:16-alpine` service, migrates as `elimara_migrator` and tests as `elimara_app`. Only four integration files run there. | `.github/workflows/backend.yml` |

### 2.1 What does not exist

- No `principal_headteacher` (or any reserved) role row, role-permission rows
  or grants, and no script that creates them.
  `packages/database/scripts/provision-roles.cjs` provisions **PostgreSQL
  database roles**, not school roles.
- No role-assignment or account API, no `school.accounts.manage` key, no way
  to end one person's grant (only deleting the row, which TD-3 and M10
  forbid, or deactivating the whole role).
- No first-School-Admin procedure.
- **Seed is unsafe.** `packages/database/prisma/seed.mjs` uses
  `DATABASE_URL` with no disposable-target guard, writes a fixed
  `school_admin` role and grants it every catalog permission. It is not wired
  to a package script.
- No designated disposable database for local integration testing.

### 2.2 Inconsistencies found

| # | Finding | Effect on this proposal |
|---|---|---|
| P1 | `SCHOOL_LEADERSHIP_ROLE_KEYS` in `packages/database/src/contracts.ts` (commit `bd44563`) contains `deputy_headteacher` as well as the two keys in the TD-1 contract. `/access` can therefore emit a key that the TD-1 contract (§4.2.3) and `docs/api/authentication.md` do not document. | **Resolved 2026-11-18:** documented as a third leadership key under a TD-1 scope amendment (Option A); the code is unchanged. |
| P2 | The TD-3 design describes "an end date on `membership_role_grants`" but not who ended it or why. | The proposal keeps actor and reason in the audit event (§4.1). Adding columns is an open question. |
| P3 | `platform-store.ts` reads `school_admin` grants for platform views (school list, users directory). | Those reads must also exclude ended grants once end-dating exists (§4.2). |

## 3. Who may do what

| Actor | Can | Cannot |
|---|---|---|
| **Authorized operator** (designated by the system owner; reviewed runbook) | Run the per-school provisioning script (§4.3) and the first-School-Admin script (§7) against an explicitly authorized target. | Use an API for this; provision their own account; grant platform authority; act on any school other than the named one. |
| **School Admin** (`school_admin` grant, school-wide, holding `school.accounts.manage`) | Assign or end `principal_headteacher` for an active member of their own school, through the API in §4.4. | Assign to themselves; assign in another school; assign a branch-limited leadership grant; assign `school_admin`; widen a role's permissions. |
| **Headteacher** | Use the 12 T1 read keys. | Assign or end any role. |
| **Platform Super Admin** | Platform-plane operations only. | Assign school roles. Platform authority is never granted by a school operation, and no school role grants platform authority (D-05). |
| **School Owner** | Not involved. TD-3 does not provision `school_owner_director` (2026-11-17 decision). | — |

## 4. Proposed design

### 4.1 Schema and migration (one additive forward migration)

TD-3 allows one additive migration. The parts this workstream needs:

| Change | Purpose | Notes |
|---|---|---|
| `membership_role_grants.ended_at TIMESTAMPTZ NULL` | Revocation by end date; rows are never deleted. | Named in the TD-3 design. Existing rows stay `NULL` (active), so current access is unchanged. |
| Insert `school.accounts.manage` into `permissions` | Authorizes account and role assignment. | Named in TD-3. Description proposed: "Create school accounts and assign school roles under the fixed assignment matrix". |
| Index `(school_id, membership_id, role_id) WHERE branch_id IS NULL AND ended_at IS NULL` — **not unique** | Fast active-grant lookup. | A **unique** partial index is not proposed: under M10 it needs the duplicate-grant audit first. Duplicates are refused in application code instead. |

Other TD-3 migration items (Class Teacher table, account links on students and
guardians, `student_guardians.ended_at`, case-insensitive email uniqueness,
`portal.*` keys) are not needed for the Headteacher. Whether to ship them in
the same migration, as the TD-3 design says, or in a narrower first migration
is an open question (§10, Q1).

The migration must be explained and reviewed before it is applied
(`AGENTS.md`), and applied only to a designated disposable database until a
separate decision authorizes any other environment.

### 4.2 Grant filters

- Add `endedAt: null` to `activeSchoolWideGrantWhere` and to the branch-access
  grant filter in `identity-store.ts`. Every school-access, branch-access,
  school-list and role-context read then ignores ended grants on the next
  request. Nothing is cached, so no session needs revoking for access to stop.
- Add the same condition to the `school_admin` grant reads in
  `platform-store.ts` (P3).
- Existing effective permissions are unchanged, because every existing row
  has `ended_at = NULL`.

### 4.3 Reserved role provisioning script

Proposed file: `packages/database/scripts/provision-school-roles.cjs`, with
role definitions in one source file (proposed
`packages/database/src/reserved-school-roles.ts`).

- **Definitions.** `principal_headteacher` (display name "Headteacher") with
  exactly the 12 T1 keys. Other TD-3 roles use their TD-3 baselines.
  `school_owner_director` is excluded and never touched.
- **Per school, one transaction:** create each missing reserved role with its
  exact permission set. If a reserved key already exists with a different
  permission set or display name, **refuse** and report; never adopt or
  overwrite it.
- **Idempotent:** a re-run with no drift changes nothing.
- **Audited:** one `SecurityAuditEvent` per school and outcome.
- **Target:** an explicit connection variable, no `.env` fallback (as
  `provision-roles.cjs` does). Disposable database only, until a separate
  decision authorizes another environment.
- Creates **no grants**.

### 4.4 Assignment API (proposed contract)

The paths and shapes below are new API contract. They must be recorded in
`docs/api/` and approved under TD-3 before implementation.

| Route | Purpose |
|---|---|
| `GET /api/v1/schools/:schoolId/role-grants` | List active and ended grants in the school (IDs, role key, branch, created and ended times). |
| `POST /api/v1/schools/:schoolId/memberships/:membershipId/role-grants` with `{ "roleKey": "principal_headteacher" }` | Assign. |
| `POST /api/v1/schools/:schoolId/role-grants/:grantId/end` with `{ "reason": string }` | End (revoke). |

All three require an authenticated session, `requireSchoolPermission(school.accounts.manage)`
(school-wide grants only), strict body and parameter schemas, and, for the
two writes, CSRF protection.

**Assignment checks**, inside one transaction that locks the membership row:

1. The actor holds `school.accounts.manage` school-wide in the path school.
2. A fixed server-side matrix allows the actor's role to assign `roleKey`.
   `roleKey` must be a reserved key; any other value is rejected.
3. The target membership belongs to the path school (query by
   `(school_id, id)`; composite keys also enforce this). Otherwise `404`.
4. The target membership is `ACTIVE` and its user is `ACTIVE`.
5. The target user is not the actor (no self-assignment).
6. No `branchId` is accepted for leadership roles; the grant is school-wide.
7. The reserved role exists, is active, and its permission set equals the
   approved definition. Otherwise refuse (drift).
8. No active school-wide grant of the same role exists for the membership.
9. *(Open, Q4)* the target user holds no platform assignment.

Then insert the grant and write `school.role_grant.created` in the same
transaction. Every refusal writes `school.role_grant.denied` with the reason
code. Audit metadata holds IDs and codes only, never names or emails.

**Ending checks:** same authorization and school checks; the grant belongs to
the path school and is active. End **every** matching active school-wide
grant of that role for that membership (M10 duplicates), set `ended_at`, and
write `school.role_grant.ended` with the reason. Rows are never deleted or
edited back; reinstatement is a new grant.

**Suspension.** Per-grant suspension is not in the TD-3 design and is not
proposed. Temporary suspension uses the existing membership status
`SUSPENDED`, which removes all of that person's school access. A
membership-status route is part of TD-3's account work, not this proposal.

### 4.5 Inactive users, memberships, roles and grants

| State | Effect (existing unless marked) |
|---|---|
| User `PENDING`, `DEACTIVATED` or `SUSPENDED` | No school access; no role context. Cannot be assigned. |
| Membership `INVITED`, `SUSPENDED` or `ENDED` | No school access; no role context. Cannot be assigned. |
| School not `ACTIVE` | No school access. |
| Role `active = false` | Contributes no permissions or role context for any holder. |
| Grant ended (**proposed**) | Contributes nothing from the next request. |
| Branch inactive | Branch grants for it contribute nothing; school-wide grants unaffected. |

### 4.6 Applying the T1 matrix

- The Headteacher's permissions come only from its reserved role's
  `SchoolRolePermission` rows, written by the provisioning script from the
  single definition file. The definition holds exactly the 12 T1 keys.
- No API can change a reserved role's permissions.
- A test compares the definition with the T1 decision record's list and fails
  on any difference.
- `reports.dashboard.read` is included as approved, but has no effect for the
  Headteacher under the T3 decision.

### 4.7 Role context

- Unchanged TD-1 contract: `roles` and `presentation.primaryRoleKey` come from
  the same active school-wide grants as `permissions`, now also excluding
  ended grants.
- A branch-limited grant never produces a `roles` entry.
- The landing role remains presentation only.
- **P1 resolved (2026-11-18):** `deputy_headteacher` is now part of the
  TD-1 contract and `authentication.md`, landing last. A user holding both
  Principal/Headteacher and Deputy Headteacher lands on the Headteacher
  dashboard.

### 4.8 School and branch isolation

- All Headteacher keys are checked school-wide; a branch-limited grant of any
  T1 key opens nothing at school scope (existing).
- School-wide grants are not inherited at branch routes (existing).
- Leadership roles cannot be assigned with a branch (proposed check 6).
- Cross-school assignment is impossible: the membership, role and grant share
  the path school by query and by composite foreign keys.

### 4.9 Client-side manipulation

- No route trusts a role key, permission or branch from the client as
  evidence of authority. `roleKey` only selects what to assign, and is checked
  against the fixed matrix.
- The school ID in the path is a selector; access is re-derived from the
  session on every request.
- Frontend state, local storage and URLs grant nothing. TD-3 excludes
  `apps/web`, so no assignment UI is proposed here.

## 5. First School Administrator

Existing: none. Proposed, following D-05 and M11 (as TD-3 §7 requires):

- **Who:** an operator designated by the system owner, using a reviewed
  script and runbook. Never an API, and never self-service.
- **Script:** proposed `packages/database/scripts/provision-first-school-admin.cjs`.
  - Inputs: school ID, target email, operator identity, explicit target
    connection variable.
  - Refuses: operator is the target; school missing or `CLOSED`; an active
    `school_admin` grant already exists for that membership; the
    `school_admin` role is missing or has drifted; *(Q4)* the target holds a
    platform assignment.
  - Creates or reuses the user (`PENDING` if new), creates or reuses the
    membership, adds one school-wide `school_admin` grant, and creates a
    single-use, expiring `ACCOUNT_ACTIVATION` token.
  - Writes `SecurityAuditEvent` records for the attempt and outcome in the
    same transaction.
- **Credential handover (blocker, Q5):** no email provider is approved. The
  token would be shown once to the operator for out-of-band handover. This
  needs its own security review.
- **Second-person review** of each run, recorded in the runbook.

## 6. Seed safety

Required before any role work (TD-3 §7 "Development seed"):

- Refuse any target that fails the same rules as `database-safety.ts`.
- Shell environment takes precedence over `.env`.
- Create-only for credentials and statuses.
- Permission keys derived from the catalog.
- Use the reserved role definitions (§4.3) instead of granting every key to
  `school_admin`.
- No platform-plane writes.

## 7. Disposable PostgreSQL environment

| Requirement | Detail |
|---|---|
| Engine | PostgreSQL 16, matching CI (`postgres:16-alpine`). |
| Location | Local host (`localhost`, `127.0.0.1`, `::1`), or the GitHub Actions service container. **Never** a hosted provider. |
| Name | An approved name such as `elimara_test` or `elimara_ci`. |
| Confirmation | `ELIMARA_INTEGRATION_DB=disposable` set in the test shell only, never in `.env`. |
| Roles | Migrate as `elimara_migrator`; run tests as `elimara_app`, as CI does. |
| Data | Created fresh from the full migration history, with drift and integrity checks, plus a run against pre-migration data to prove existing rows are unchanged (TD-3 §10). |
| Options | (a) Docker or a local PostgreSQL install on a developer machine (neither is present on this machine today); (b) the existing CI service, which needs a push you authorize. |

Designating the environment is a TD-3 §11 prerequisite and a maintainer
decision.

## 8. Tests

**Fake-store unit and router tests** (`apps/api`) and **disposable-database
integration tests** (`apps/api/test/integration/headteacher-role-grant.integration.test.ts`,
added to the CI list):

| Area | Cases |
|---|---|
| Valid assignment | School Admin assigns an active member; the Headteacher gets exactly the 12 keys; `/access` returns `principal_headteacher`; audit `created`. |
| Wrong school | Membership from school B with a school-A path → `404`; a school-A Headteacher gets `404` on school B; no cross-school audit leakage. |
| Revocation | End → next request `403` on each key; `roles` empty; duplicates all ended; row kept; audit `ended`; reinstatement creates a new row. |
| Inactive | Inactive role, membership `SUSPENDED`/`ENDED`/`INVITED`, user `PENDING`/`DEACTIVATED`/`SUSPENDED`, school not ACTIVE → no access and no role context; assignment refused. |
| Unauthorized attempts | No `school.accounts.manage`; key held only on a branch grant; self-assignment; Headteacher assigning; missing CSRF; unknown or non-assignable `roleKey`; `school_admin` as target role; extra body fields; drifted role. All denied and audited. |
| School-wide vs branch | Branch-only Headteacher grant → no school keys, no role context; school-wide grant → no branch-route access; assignment with `branchId` refused. |
| Role context | Every TD-1 guarantee still holds with ended grants; landing role does not change any allow/deny result; P1 resolved and tested. |
| Matrix | Reserved definition equals the T1 list; provisioning refuses drift; re-run is a no-op. |
| Existing roles unaffected | Owner, Deputy, School Admin and platform access identical before and after the migration and provisioning; `school_owner_director` untouched. |
| Seed | Refuses non-disposable targets; create-only behaviour. |

## 9. Approval gates

| Gate | Needed from | Before |
|---|---|---|
| G1. TD-3 §11 prerequisites: commit the pending migrations and `schema.prisma`; designate the disposable database. (The two named failing tests passed on 2026-11-18.) | Project owner | Any backend work |
| G2. Migration in §4.1 explained and approved, including Q1 and Q2 | Project owner under TD-3; Developer A reviews later | Writing the migration |
| G3. Assignment API contract (§4.4) recorded in `docs/api/` | Project owner under TD-3 (shared contract; not joint approval) | API implementation |
| G4. P1 resolved | **Met 2026-11-18** (TD-1 scope amendment). Developer A reviews it under TD-1. | Role-context verification |
| G5. First-School-Admin runbook and credential handover (Q5) | Project owner and security review | Running the script anywhere |
| G6. Any non-disposable environment | Separate explicit authorization | Never implied by this proposal |

## 10. Open questions

| # | Question | Recommendation |
|---|---|---|
| Q1 | One TD-3 migration, or a narrower first migration for grant end-dating and `school.accounts.manage`? | Narrower first migration, recorded as a TD-3 design change, to reduce review size. |
| Q2 | Store `ended_by_user_id` and `end_reason` on the grant, or only in audit events? | Audit events only, as the TD-3 design implies. |
| Q3 | Require recent re-authentication for assignment? | Not required by TD-3; record as a later security decision. |
| Q4 | Refuse users who hold a platform assignment? | Yes, to keep the planes separate. |
| Q5 | How the first School Admin's activation token is handed over? | Single-use, short expiry, shown once, out-of-band; security review. |
| Q6 | Resolve P1 by documenting or removing `deputy_headteacher`? | **Decided 2026-11-18: documented (Option A).** |

## 11. Risks

| Risk | Mitigation |
|---|---|
| Duplicate school-wide grants keep access after one is ended | End every matching grant; test it; M10 audit before any unique index. |
| A School Admin grants keys it does not hold itself | No self-assignment; audit every grant; fixed matrix. Two people acting together remain a residual risk. |
| Seed run against a real database | Fix the seed first (§6). Until then, no one runs it. |
| Migration applied to a shared or hosted database | Disposable-only; explained and reviewed first (G2, G6). |
| Role context emits an undocumented key (P1) | Resolved 2026-11-18 (G4). |
| Audit metadata exposes personal data | IDs and reason codes only. |
| Mixed platform and school accounts | Q4 refusal. |

## 12. Recommended sequence

1. Meet G1.
2. Fix the seed (§6).
3. ~~Resolve P1 (G4).~~ Done 2026-11-18.
4. Approve and write the migration and grant-filter change (§4.1, §4.2) with
   unit tests; apply to the disposable database only.
5. Reserved role definitions and the provisioning script (§4.3).
6. First-School-Admin script and runbook (§5, G5).
7. Assignment and ending API (§4.4) with unit and integration tests (§8).
8. Run the full integration suite on the disposable database.
9. End-to-end verification with a provisioned test Headteacher (needs a
   browser approach decision, T8).

Each step stops for review before the next. Nothing is committed or pushed
without instruction.
