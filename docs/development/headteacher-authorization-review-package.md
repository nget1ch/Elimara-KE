# Headteacher authorization: review package for Developer A

> **Prepared 2026-11-18 for Developer A's review. Nothing in this package has
> been reviewed or approved by Developer A.**
>
> It summarizes decisions and proposals made while you were unavailable, and
> points to the full records. It changes nothing by itself.

## How to read this

**Status labels used throughout:**

| Label | Meaning |
|---|---|
| **Implemented** | Code exists in the repository. "Uncommitted" means it is only in the working tree. |
| **Documented** | Recorded in documentation; no code. |
| **Proposed** | Not built; awaiting approval. |
| **Not run** | Tests exist but have never executed. |

**Maintainer approval is not joint approval.** `AGENTS.md` and
[`collaboration.md`](../workflows/collaboration.md) require both developers
to agree on architecture decisions and shared contracts. The only exception is
a temporary delegation recorded by the system owner, within its written scope.
Everything below marked "approved" was approved by the project owner (system
owner) as delegated maintainer under TD-1 or TD-3, or as a frontend-only
decision. **None of it is joint approval.** TD-1 and TD-3 both require your
review when you are available, and you may confirm or object through the
normal process.

## Summary

| # | Item | Implemented | Documentation or proposal only | Needs your review | Needs further maintainer authorization |
|--:|---|---|---|---|---|
| 1 | Headteacher permission matrix (T1) | No runtime change: no role, role permissions or grants exist | Approved intended scope (TD-3) | Yes: the 12 keys, and the C1 resolution | Activation, through item 4 |
| 2 | Maintainer versus joint approval | — | Governance records | Yes: TD-1, TD-3 and everything done under them | — |
| 3 | Dashboard finance (T3) | Frontend separate sections (uncommitted); backend unchanged | Decision recorded | Yes, briefly: confirms no API change | Only if the server-side option is reopened |
| 4 | TD-3 provisioning proposal | Nothing | Proposal | Yes: the whole design | Gates G1–G6 |
| 5 | P1 role context (`deputy_headteacher`) | Code (committed, `bd44563`); 3 unit tests passing and 3 integration tests not run (uncommitted) | Contract amended under a TD-1 scope amendment | Yes: contract change approved after the fact | — |
| 6 | Migration and grant revocation | Nothing | Proposal | Yes: schema, migration and store changes | Migration approval (G2) |
| 7 | Assignment API routes | Nothing | Proposal | Yes: routes, checks and contract | Contract approval (G3) |
| 8 | First School Administrator | Nothing | Proposal | Yes | Runbook and credential handover (G5) |
| 9 | Seed safety and disposable PostgreSQL | Nothing; the seed is currently unsafe | Proposal | Yes | Designating the database (G1) |
| 10 | Risks, dependencies, gates | — | This package | Yes | See §10 |

## 1. Headteacher permission matrix (T1)

**Record:** [`2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md`](../decisions/2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md) §2.

- **Approved intended scope** (project owner under TD-3, 2026-11-18): 12
  existing, read-only, school-wide keys.

  | Area | Keys |
  |---|---|
  | Configuration | `academics.configuration.read` |
  | Students | `students.profile.read` |
  | Staff | `staff.profile.read`, `staff.assignment.read` |
  | Attendance and timetable | `attendance.register.read`, `timetable.read` |
  | Assessments | `assessments.read` |
  | Reports | `reports.dashboard.read`, `reports.students.read`, `reports.attendance.read`, `reports.academics.read`, `reports.staff.read` |

- **Verified by inspection:**
  - every key exists in `permissions-catalog.ts` and the migrations;
  - none guards a `POST`, `PATCH`, `PUT` or `DELETE` route;
  - all are checked by `requireSchoolPermission`, so a branch-limited grant opens nothing.
- **Excluded:** every management, finance, Owner-only, export, guardian,
  admissions, transfer and platform key.
- **C1, contradiction resolved for now:** the 2026-11-17 Owner decision says
  the Headteacher must be able to perform operations. That is kept as
  direction for a separate, deferred assessment. Until it is approved, the
  Headteacher is read-only.
- **Known issues:**
  - `reports.dashboard.read` has no effect for this role (see item 3);
  - two catalog descriptions understate or overstate what the routes return: `assessments.read` opens marks and report cards, and `reports.academics.read` returns completeness counts only;
  - the Deputy Headteacher baseline is operationally broader than the Headteacher's.

| Implemented | Documentation only | Your review | Further maintainer authorization |
|---|---|---|---|
| Nothing at runtime | Decision record; §2.3 and §0.6 of [`school-leadership-roles-proposal.md`](../architecture/school-leadership-roles-proposal.md); §13 of [`rbac-redesign-design.md`](../architecture/rbac-redesign-design.md) | The 12 keys; C1; whether record-level reads are acceptable for this role | Activation happens only through the provisioning work (item 4) |

## 2. Maintainer versus joint approval

| Delegation | Scope relevant here | Status |
|---|---|---|
| TD-1 (2026-11-06) | The `/access` role-context contract and its implementation | Active; **scope amended 2026-11-18** to add `deputy_headteacher` (item 5) |
| TD-3 (2026-11-09) | Nine-role RBAC: reserved roles, baselines, provisioning, assignment, migration, seed safety | Active; the T1 Headteacher baseline was confirmed under it |
| T3 decision | Frontend only; no shared contract touched | Recorded 2026-11-18 |

All three were made by the project owner alone. **Your review is pending for
each.** TD-1's review condition also says no new approval may be given under
TD-1 once you are available. TD-3 says you review it and all work under it,
and you may confirm or object.

## 3. Dashboard finance dependency (T3)

- **Decision (2026-11-18): frontend-only.**
  - `GET /reports/dashboard` is **unchanged** and still requires `finance.reports.read` along with its other three keys.
  - The dashboard page loads independent sections from `/reports/attendance`, `/reports/academics` and `/reports/finance` for users without all four keys.
- **Not selected (deferred):** the server-side conditional-finance option and
  the split option. Both would change a shared contract.

| Implemented | Documentation only | Your review | Further maintainer authorization |
|---|---|---|---|
| Frontend separate sections in `apps/web/src/pages/dashboard-page.tsx` (uncommitted, tested with mocks). Backend untouched. | §4.5 of the leadership proposal; decision record §3 | Confirm you accept no backend change for now | Needed only to reopen the server-side option (joint approval or a delegation) |

## 4. TD-3 role-provisioning proposal

**Record:** [`headteacher-role-provisioning-proposal.md`](../architecture/headteacher-role-provisioning-proposal.md).
Items 6–9 below are its main parts.

- **Goal:** a School Administrator gives one identified account the
  Headteacher role in one school, and can end it. Every grant and ending is
  authorized on the server and audited.
- **Already in place and reused:**
  - same-school composite foreign keys;
  - the school-wide grant filter;
  - branch non-inheritance;
  - the TD-1 role context;
  - `SecurityAuditEvent`;
  - `ACCOUNT_ACTIVATION` tokens.
- **Missing today:**
  - any reserved role row or grant;
  - an assignment mechanism;
  - grant end-dating;
  - the `school.accounts.manage` key;
  - a first-School-Admin procedure;
  - a safe seed.

| Implemented | Proposal only | Your review | Further maintainer authorization |
|---|---|---|---|
| Nothing | The whole document | Design, store changes, contract, tests (most of it is in your area) | Gates G1–G6 (§10) |

## 5. P1: `deputy_headteacher` in the role context

- **Finding:**
  - `SCHOOL_LEADERSHIP_ROLE_KEYS` (`packages/database/src/contracts.ts`) and the frontend parser both list `deputy_headteacher` after the two original keys.
  - This arrived in commit `bd44563` (2026-11-12) without a recorded approval.
  - The TD-1 contract and `docs/api/authentication.md` named only two keys.
- **Resolution (2026-11-18), Option A:** document the key rather than remove
  it. TD-1's original scope did not allow widening the contract, so the
  system owner recorded a **TD-1 scope amendment** in
  [`collaboration.md`](../workflows/collaboration.md). It approves the key
  after the fact and leaves every TD-1 condition unchanged.
- **Contract now:**
  - roles are `school_owner_director`, `principal_headteacher`, `deputy_headteacher`, landing in that order;
  - branch-limited grants are never emitted;
  - role context remains presentation only.
- **Evidence:**
  - the server and frontend lists match;
  - `apps/api/src/modules/identity/school-access-context.test.ts` passes, including 3 new Deputy tests (Deputy landing; Headteacher-plus-Deputy lands on Headteacher with combined permissions; branch-limited Deputy excluded);
  - 3 matching cases were added to `apps/api/test/integration/school-role-context.integration.test.ts`, which has **never run**.

| Implemented | Documentation | Your review | Further maintainer authorization |
|---|---|---|---|
| Code (committed in `bd44563`); new tests (uncommitted) | TD-1 amendment; §4.2 and §8 of the leadership proposal; `authentication.md` | The amendment, the after-the-fact approval, and the contract change | None |

## 6. Migration and grant revocation (proposed)

- **One additive migration** (proposal §4.1):
  - `membership_role_grants.ended_at TIMESTAMPTZ NULL`;
  - insert the `school.accounts.manage` permission;
  - a non-unique partial index for active school-wide grants.
- **No unique partial index:** under M10 it waits for the read-only
  duplicate-grant audit. Duplicates are refused in application code instead.
- **Revocation:** set `ended_at`, never delete. Ending a grant ends every
  matching active duplicate. Reinstatement is a new row.
- **Grant filters:** add `endedAt: null` to the school-wide and branch filters
  in `identity-store.ts`, and to the `school_admin` grant reads in
  `platform-store.ts`. Existing rows stay `NULL`, so current access is
  unchanged.
- **Suspension:** uses the existing membership status `SUSPENDED`; no
  per-grant suspension.
- **Open questions:**
  - Q1: a narrower first migration, or the full TD-3 migration;
  - Q2: store who ended a grant and why on the row, or only in audit events (recommended).

| Implemented | Proposal only | Your review | Further maintainer authorization |
|---|---|---|---|
| Nothing | Proposal §4.1, §4.2, §4.5 | Schema, migration, store filters, Q1, Q2 | Approving the explained migration (G2); applying it to a disposable database only |

## 7. School-admin-only assignment API (proposed)

| Route | Purpose |
|---|---|
| `GET /api/v1/schools/:schoolId/role-grants` | List active and ended grants |
| `POST /api/v1/schools/:schoolId/memberships/:membershipId/role-grants` `{ roleKey }` | Assign |
| `POST /api/v1/schools/:schoolId/role-grants/:grantId/end` `{ reason }` | End |

**Every route requires:**
- a session;
- `school.accounts.manage` on a school-wide grant;
- strict schemas;
- CSRF on the two write routes.

**Assignment is refused when:**
- the actor is assigning themselves;
- the membership or user is inactive;
- the membership is in another school (non-disclosing `404`);
- a `branchId` is supplied for a leadership role;
- the role is inactive or has drifted from its approved definition;
- an active duplicate exists;
- `roleKey` is not allowed by the fixed assignment matrix;
- (open, Q4) the target holds a platform assignment.

Every outcome, including refusals, writes `SecurityAuditEvent` with IDs and
codes only. Q3, recent re-authentication, is open.

| Implemented | Proposal only | Your review | Further maintainer authorization |
|---|---|---|---|
| Nothing | Proposal §4.4 | Routes, checks, transaction and locking, audit events | Recording the contract in `docs/api/` (G3); Q3, Q4 |

## 8. First School Administrator (proposed)

- **How:** an operator designated by the system owner runs a reviewed script
  and runbook, following the platform-admin precedent (D-05) and M11. There is
  no API for this.
- **What the script does:**
  - refuses self-provisioning, a missing or `CLOSED` school, an existing active grant, a drifted role and (Q4) platform-assigned targets;
  - creates or reuses the user and membership;
  - adds one school-wide `school_admin` grant;
  - creates a single-use `ACCOUNT_ACTIVATION` token;
  - audits the attempt and its outcome in the same transaction;
  - each run gets a second-person review.
- **Blocker, Q5:** no email provider is approved, so handing over the
  activation token needs a security-reviewed out-of-band procedure.

| Implemented | Proposal only | Your review | Further maintainer authorization |
|---|---|---|---|
| Nothing | Proposal §5 | Script design and audit | Runbook and credential handover (G5); any run outside a disposable database (G6) |

## 9. Seed safety and disposable PostgreSQL

**Seed, current state:** `packages/database/prisma/seed.mjs`:
- uses `DATABASE_URL` with **no disposable-target guard**;
- writes a fixed `school_admin` role and grants it every permission in its list.

It is not wired to a package script. **It should not be run until fixed.**
The proposed fix (proposal §6):
- refuse any target that fails the `database-safety.ts` rules;
- let the shell environment take precedence over `.env`;
- create credentials and statuses only, never overwrite them;
- derive permission keys from the catalog;
- use the reserved role definitions;
- make no platform-plane writes.

**Disposable PostgreSQL** (proposal §7):
- PostgreSQL 16, local or the GitHub Actions service container, **never a hosted provider**;
- an approved database name such as `elimara_test` or `elimara_ci`;
- `ELIMARA_INTEGRATION_DB=disposable` set in the test shell only, never in `.env`;
- migrate as `elimara_migrator`, run tests as `elimara_app`.

Today the only configured database is hosted and is refused by the guard, and
there is no local PostgreSQL or Docker on the development machine used for
this work.

| Implemented | Proposal only | Your review | Further maintainer authorization |
|---|---|---|---|
| The `database-safety.ts` guard and the CI service (existing) | Seed fix; environment designation | Seed fix; CI integration list changes | Designating the environment (G1); any CI push |

## 10. Risks, dependencies and approval gates

**Approval gates** (proposal §9):

| Gate | Needed before | Status |
|---|---|---|
| G1. Commit the pending migrations and `schema.prisma`; designate a disposable database | Any backend work | **Open.** Three migrations are uncommitted (`20261113100000`, `…110000`, `…120000`). The two failing tests named in TD-3 §11 now pass. |
| G2. Approve the explained migration (Q1, Q2) | Writing the migration | Open |
| G3. Record the assignment API contract | API implementation | Open |
| G4. Resolve P1 | Role-context verification | **Met** 2026-11-18 (TD-1 amendment); your review pending |
| G5. First-School-Admin runbook and handover (Q5) | Running the script anywhere | Open |
| G6. Any non-disposable environment | Never implied | Requires separate explicit authorization |

**Risks:**

| Risk | Mitigation |
|---|---|
| Duplicate grants survive revocation | End every match; test it; M10 audit before any unique index |
| A School Admin grants keys it does not hold | No self-assignment, fixed matrix, audit; collusion remains possible |
| Seed run against a real database | Fix the seed before any role work |
| Migration applied to a shared or hosted database | Disposable only (G2, G6) |
| Mixed platform and school accounts | Refuse platform-assigned targets (Q4) |
| Audit metadata leaks personal data | IDs and codes only |
| Record-level reads for the Headteacher | Accepted as the narrowest existing option; your view requested |

**Dependencies:**
- the role context must be verified on a real database before any end-to-end test;
- end-to-end testing needs a browser-testing approach (T8, undecided).

## Current test evidence (2026-11-18)

| Suite | Kind | Result |
|---|---|---|
| Web (`apps/web`) | Component tests with mocked API | 99 files, 1,019 tests passed; `tsc -b` and production build pass |
| API (`apps/api`) | Router and fake-store unit tests | 35 files, 488 tests passed; typecheck passes |
| API integration | Disposable PostgreSQL | **Not run**; no disposable database is available |
| End to end | Real Headteacher account | **Not run**; no provisioned account or environment |

The API typecheck excludes test files. Typechecking them separately shows 65
existing type errors in other test files and in `test/integration/setup.ts`'s
stale cleanup helper. None are in the tests added for P1.

## What we are asking of you

1. Review TD-1 (including the 2026-11-18 amendment) and TD-3, and the work
   done under each. Confirm or raise objections.
2. Review the T1 matrix, the C1 resolution and the T3 decision.
3. Review the provisioning proposal, especially items 6–8, which fall in your
   area (`apps/api`, `packages/database`).
4. Answer Q1–Q5 or confirm the recommendations.

Nothing here will be implemented beyond what already exists until the gates
in §10 are met.
