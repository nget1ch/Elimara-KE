# TD-9: consolidated review handoff for Developer A

> **Prepared 2026-11-19 for Developer A's independent review. Developer A has
> not reviewed or approved anything in this handoff, or any work under TD-9.**
>
> This document consolidates the TD-9 work from Stage 1 to Stage 4d, with the
> evidence for each stage. It changes nothing by itself, and it authorizes no
> further stage.

## How to read this

**Status labels:**

| Label | Meaning |
| --- | --- |
| **Implemented** | The code exists in the working tree. **None of the TD-9 work is committed** (see §2.3). |
| **Not started** | No code, schema or route exists. |
| **Rerun 2026-11-19** | Run again while preparing this handoff, with the result shown. |
| **Previously reported** | Reported when the stage was delivered, and not rerun for this handoff. |

**Where the full records are:**

- **Delegation record:**
  [`2026-11-19-td-9-deputy-headteacher-portal-delegation-proposal.md`](../decisions/2026-11-19-td-9-deputy-headteacher-portal-delegation-proposal.md)
  (cited below as "TD-9 §n").
- **Delegation entry and amendment log:**
  [`collaboration.md`](../workflows/collaboration.md#td-9-deputy-headteacher-portal-delegation).
- **API contracts:**
  [`leadership-coordination.md`](../api/leadership-coordination.md),
  [`attendance.md`](../api/attendance.md) ("Repeated-absence follow-up") and
  [`calendar.md`](../api/calendar.md).
- **Permission catalogue:**
  [`authorization-model.md`](../architecture/authorization-model.md), in the
  "TD-9 …" sections.

## 1. Purpose and scope of TD-9

TD-9 delegates the Deputy Headteacher portal work to Developer B while you
were unavailable. That work touches `apps/api`, `packages/database`, the
permission catalogue and role baselines, which you own or share.

It covers four stages, each delivered separately and ending in a stop and a
report (TD-9 §3):

1. **S1:** Deputy-to-Headteacher reports, delegated tasks and matters.
2. **S2:** authority gaps (timetable, grading, results, transfers).
3. **S3:** welfare and conduct. Only S3a (repeated-absence follow-up) was
   done; S3b is **not started**.
4. **S4:** the school calendar, in parts 4a to 4d.

## 2. Authorization and boundaries

### 2.1 Authorization

- **Authorized by:** the Elimara system owner, on 2026-11-19, as a temporary
  and scoped delegation (TD-9 header; `collaboration.md`).
- **Delegated to:** Developer B, as implementer.
- **Basis:** authorized by the system owner alone, because you were
  unavailable. **It is not joint approval**, and **your independent review is
  pending**.
- **Stage authorizations:** each stage was authorized separately by the
  system owner, as the amendment log records:
  - S1;
  - S2 (decisions in TD-9 §6);
  - S3a (default threshold);
  - S4a;
  - S4b;
  - S4c (Option B);
  - S4d (branch discovery, decision B1(b));
  - S4d frontend (decisions B2–B5).

### 2.2 Boundaries kept, and what TD-9 does not do

- **TD-3:** TD-9 does **not** satisfy or replace TD-3's independent review
  gates G1–G3.
- **Grants:** no real role permission or grant was activated. Every new key
  is catalogue-only (§4).
- **Accounts:** no real leadership account was provisioned. Users, roles and
  grants existed only as fixtures in the disposable database and in in-memory
  tests.
- **Databases:**
  - no production, hosted or shared database was accessed or modified;
  - migrations were applied only to the disposable database (`elimara_test`
    at `127.0.0.1:5433`, PostgreSQL 16.16, data directory
    `E:/pg16-disposable/data`), through guarded scripts.
- **S3b safeguarding and welfare:** not started (§3.4).
- **Notifications, Management Reports v1, TD-6 and the platform plane:**
  unchanged by TD-9.
- **This handoff authorizes no further implementation stage.**

### 2.3 Repository state

- **Branch:** `feat/platform-and-rbac-updates`. The latest commit, `56f5f0a`,
  predates TD-9.
- **Nothing committed:** none of the five TD-9 migrations is tracked by git,
  and neither are the new modules (`apps/api/src/modules/leadership`,
  `attendance-follow-up` and `calendar`). Everything is in the working tree.
- **Mixed working tree:** it also holds other uncommitted changes. Separating
  the TD-9 changes into reviewable commits is outstanding (§8, item X1).
- `stash@{0}`, from before TD-9, is preserved and untouched.

## 3. Stage-by-stage summary

### 3.1 Stage 1: leadership reports, delegated tasks and matters (Implemented)

- **What was built:**
  - the Deputy submits reports to the Headteacher, who reviews them,
    responds, requests follow-up and closes them;
  - the Headteacher delegates tasks, which the assignee works;
  - either party raises matters with the other;
  - nothing can be deleted, and no notifications are sent.
- **Migration:** `20261119120000_leadership_reporting_tasks_matters` adds
  seven tables and six enums.
- **Files:**
  - Database: `packages/database/src/leadership-contracts.ts`,
    `leadership-rules.ts` and `leadership-store.ts`.
  - API: `apps/api/src/modules/leadership/`.
  - Web:
    - `apps/web/src/pages/leadership-coordination-page.tsx`;
    - `apps/web/src/components/leadership-coordination/`;
    - `apps/web/src/lib/api/leadership.ts`;
    - the Deputy dashboard sections in `apps/web/src/components/dashboard/deputy-*`.
- **Permissions:** six keys, `leadership.reports.submit`, `.reports.review`,
  `.tasks.assign`, `.tasks.work`, `.matters.raise` and `.matters.respond`.
  They are in the catalogue and **granted to no role**.
- **Authorization and isolation** (`leadership-coordination.md` §1):
  - **Route checks:** authentication, an active membership, at least one
    listed key, and CSRF on writes.
  - **School-wide grants only:** a branch grant authorizes nothing.
  - **Record-level rules:**
    - only the author sees their own drafts;
    - nobody reviews their own report;
    - only the assignee starts or completes a task;
    - only an assigner edits or cancels it;
    - only the two parties see a matter.
  - **Non-disclosure:** a record the caller can't see returns 404.
  - **Database:** composite `(school_id, …)` foreign keys and CHECK
    constraints. Changes lock the row with `FOR UPDATE`.
- **Audit:** every create, update, submission and entry writes a
  `security_audit_events` row, with metadata holding only identifiers, the
  kind and the status. The event types are:
  - `LEADERSHIP_REPORT_CREATED`, `_UPDATED`, `_SUBMITTED` and `_ENTRY_ADDED`;
  - `LEADERSHIP_TASK_CREATED`, `_UPDATED` and `_ENTRY_ADDED`;
  - `LEADERSHIP_MATTER_CREATED` and `_ENTRY_ADDED`.
- **Tests:**
  - API: `leadership-router.test.ts` (18) and `leadership-rules.test.ts` (5).
    **Rerun: passed.**
  - Integration: `test/integration/leadership-coordination.integration.test.ts`
    (7). **Previously reported** passing; most recently in the Stage 4c run
    (§6.2).
  - Web: `leadership-coordination-page.test.tsx` (18 in all, 7 of them added
    in Stage 4d) and `deputy-authorization-boundaries.test.tsx`. **Rerun:
    passed.**
- **Limitations and risks:**
  - Report sections, task details, notes and matter entries are **free
    text**. Only a UI note asks users not to include student names,
    safeguarding, disciplinary or HR details; nothing on the server enforces
    it (Q1.3).
  - No Owner access, exports, attachments or branch-scoped reporting.
  - The eligibility of assignees and recipients is narrower than the proposal
    (an active school-wide grant of the matching key; API doc §8.4).

### 3.2 Stage 2: authority boundaries (Implemented)

**Decisions** (TD-9 §6.1):

- Timetable publishing belongs to the Headteacher.
- The Deputy and the Headteacher manage drafts.
- Grading configuration, and results finalization and publication, belong to
  the Headteacher.
- No user may both initiate and approve the same outgoing transfer.

**What was implemented** (TD-9 §6.2):

- **Grading:** a new key, `assessments.grading.manage`, guards creating and
  retiring grading scales (`assessment-router.ts`). `assessments.manage` keeps
  scheduling.
  - Migration `20261119150000_assessment_grading_permission` adds the key and
    narrows the description of `assessments.manage`.
  - It **copies no grant**, so any real role holding `assessments.manage`
    loses grading-scale management (fails closed).
- **Transfers:** the admissions store refuses approval by the transfer's
  creator with `403 SELF_APPROVAL_NOT_ALLOWED`
  (`packages/database/src/admissions-store.ts`, `transitionStudentTransfer`;
  mapped in `admissions-service.ts`). The transfers page no longer offers
  "Approve" to the initiator.
- **Timetable and results:** no code change. The existing per-route keys
  (`timetable.publish`, `results.finalize`, `results.publish`) already
  matched. Tests were added.
- **Role baseline:** the Headteacher and Deputy mapping is recorded in TD-9
  §6.4 as a **mapping only**. Nothing is granted.

**Permissions:** one key, `assessments.grading.manage`, **granted to no
role**.

**Tests:**

- `transfer-separation-of-duties.test.ts` (3), `assessment-authority.test.ts`
  (6) and `timetable-authority.test.ts` (3). **Rerun: passed.**
- `student-transfers-page.test.tsx`. **Rerun: passed.**
- Integration: `transfer-separation-of-duties.integration.test.ts` (1).
  **Previously reported** passing.

**Limitations and risks:**

- An initiator may still **complete** a transfer they initiated; decision 5
  covers approval only.
- Internal transfers are not covered.
- There is no database CHECK backing the self-approval rule (TD-9 §6.5).
- TD-9 §6.3 reads "assessment configuration" as grading scales only. That
  interpretation is unconfirmed.

### 3.3 Stage 3a: repeated-absence follow-up (Implemented)

- **What was built:** a server-side report of students with at least *N*
  absent school days within the last *W* school days. The default is 3 within
  20, configurable per school.
  - It is available school-wide and for each branch.
  - The setting can be read and changed.
  - The Deputy dashboard uses the server report; the old browser-side
    calculation was removed.
  - The Settings page shows the setting.
- **Migration:** `20261119170000_attendance_follow_up_settings` adds one
  table. CHECKs: the window is 5–60 school days, and the threshold is between
  1 and the window.
- **Files:**
  - Database: `packages/database/src/attendance-follow-up-contracts.ts`,
    `attendance-follow-up-rules.ts` and `attendance-follow-up-store.ts`.
  - API: `apps/api/src/modules/attendance-follow-up/`.
  - Web: `components/dashboard/deputy-student-welfare.tsx` and
    `components/settings/attendance-follow-up-setting.tsx`.
- **Permissions:** no new key.
  - Reading the report or setting: `attendance.register.read`, or
    `school.profile.read` for the setting.
  - Changing the setting: `school.profile.update`.
  - The branch report uses the exact branch grant.
- **Rules** (`attendance-follow-up-rules.ts`):
  - A school day is a Monday-to-Friday date with at least one student daily
    register, inside an active term when terms exist.
  - Only `ABSENT` counts, once per distinct date.
  - Only `ACTIVE` students are listed, by their current placement.
  - "Today" is the server's UTC date.
  - Absence reasons are never returned.
- **Tests:**
  - `attendance-follow-up-router.test.ts` (10) and
    `attendance-follow-up-rules.test.ts` (6). **Rerun: passed.**
  - Web: `deputy-student-welfare.test.tsx` and
    `attendance-follow-up-setting.test.tsx`. **Rerun: passed.**
  - Integration: `attendance-follow-up.integration.test.ts` (3). **Previously
    reported** passing.
- **Limitations and risks** (TD-9 §7.2):
  - Holidays drop out only because no register is taken; a register taken on
    a holiday would count.
  - The calendar's `HOLIDAY` events are **not** connected to the school-day
    calculation (Stage 4 scope decision).
  - The UTC "today" may be off by a day for schools far from UTC.

### 3.4 Stage 3b: welfare, conduct and safeguarding (NOT STARTED)

**Not started.** Nothing in this stage has been built:

- no welfare, conduct or safeguarding table, store, route or UI;
- the only matches for "welfare" or "discipline" in `schema.prisma` are the
  Stage 1 report section enum values `ATTENDANCE_WELFARE` and `DISCIPLINE`.

TD-9 §5 keeps this stage blocked until a privacy and security reviewer is
named. Its open items, still undecided, are in TD-9 §1:

- the conduct action list;
- the designated safeguarding lead;
- retention and sensitive-read audit.

### 3.5 Stage 4a: calendar database foundation (Implemented)

- **Migration:** `20261119190000_school_calendar_foundation`. It adds:
  - three enums;
  - `school_calendar_events`, with an optional branch through a composite
    foreign key, title and location limits, and `HH:mm` times with a CHECK;
  - `school_calendar_checklist_items`, which cascade with their event;
  - `school_calendar_event_history`, which has no text columns and an
    action/status CHECK wrapped in `COALESCE`;
  - an append-only trigger;
  - `leadership_tasks.calendar_event_id`, with a composite foreign key using
    RESTRICT;
  - three permission keys.
- **Important for review:** the migration file was **edited after its first
  application on the disposable database**:
  - **Why:** the history action CHECK let NULL statuses through, because a
    NULL comparison passes a CHECK; the fix was `COALESCE(…, false)`.
  - **How:** the unreleased migration was reversed by a guarded rollback,
    which refused unless the new tables were empty and nothing was granted,
    and then re-applied.
  - **Where recorded:** TD-9 §8.1.
  - It was never applied anywhere else.
- **Permissions:** `calendar.read`, `calendar.manage` and `calendar.confirm`.
  They are in the catalogue and **granted to no role** (verified on the
  disposable database at Stage 4a and again at Stage 4c).
- **Tests:** `test/integration/school-calendar-schema.integration.test.ts`,
  updated in Stage 4c to 11 tests. **Previously reported** passing.

### 3.6 Stage 4b: calendar backend (Implemented)

- **Files:**
  - Database: `packages/database/src/calendar-contracts.ts`,
    `calendar-rules.ts` and `calendar-store.ts`.
  - API: `apps/api/src/modules/calendar/`.
  - Leadership: the optional `calendarEventId` on tasks in the store and
    router.
- **Routes:** eight routes, each in two **exact** scopes:
  - school scope, for school-wide grants, reaching events with no branch only;
  - branch scope, for grants on that exact branch, reaching that branch's
    events only.
  - Neither kind of grant opens the other scope.
  - A record outside the scope returns 404, and a branch route without a
    grant returns 403.
  - Writes need CSRF.
  - There is no delete route.
- **Lifecycle** (`calendar-rules.ts`):
  - New events are drafts.
  - `calendar.manage` creates and edits drafts.
  - Only `calendar.confirm` confirms or cancels.
  - Cancelled events are final.
  - A `calendar.manage` edit of a confirmed event returns it to draft; a
    `calendar.confirm` edit keeps it confirmed.
  - Checklists change only with `manage`, and never on a cancelled event.
- **Concurrency:** state changes lock the event row with `FOR UPDATE`
  (`lockEvent`) before the rule runs.
- **Audit:** calendar changes write **history rows only** (identifiers,
  action and statuses). They write **no** `security_audit_events` row, unlike
  Stage 1 (Q4.6).
- **Task links:** a link must be to a non-cancelled event in the same school
  (`requireLinkableEvent`). Only the event's id is exposed.
- **Tests:** `calendar-router.test.ts` (15) and `calendar-rules.test.ts` (6).
  **Rerun: passed.**

### 3.7 Stage 4c: immutable history and database integration tests (Implemented)

- **Decision (Option B):** event history is never deleted, even when the
  event is.
- **Migration:** `20261119210000_school_calendar_history_retention`:
  - changes the history-to-event foreign key to `ON DELETE RESTRICT`;
  - replaces the trigger function so it rejects every UPDATE, DELETE and
    TRUNCATE (the Stage 4a `pg_trigger_depth()` cascade exception is gone);
  - changes no privilege, role or data.
- **Consequences:**
  - An event that has history can't be deleted. Every event has a `CREATED`
    row, so in practice no event is ever deleted.
  - Fixture cleanup now needs a superuser.
- **Privileged fixture cleanup:**
  - **Local:** the integration runner purges calendar fixture graphs after
    each suite as the disposable instance's superuser, with
    `session_replication_role = replica` for that transaction only.
  - **Safeguards:** the purge refuses unless:
    - the database is `elimara_test`;
    - every affected school has a `createTestSchool` name;
    - every affected user has an `@example.test` email.
  - **Not in the repository:** the purge script and the runner live only in
    the implementer's local scratch directory (Q4.3).
  - **In CI:** the rows would stay until the ephemeral database is discarded.
- **Tests:** `test/integration/calendar-store.integration.test.ts` (10),
  against the real Prisma stores. It covers:
  - the lifecycle and history for each change;
  - permission refusals;
  - the checklist, with same-event ownership;
  - school and exact-branch isolation, and cross-school isolation;
  - Stage 1 task links;
  - concurrent confirmations, confirmation racing cancellation, and blocking
    on the row lock;
  - deletion refused, and UPDATE, DELETE and TRUNCATE refused.

  **Previously reported** passing (§6.2).

### 3.8 Stage 4d: branch discovery endpoint (Implemented)

- **Route:** `GET /api/v1/schools/{schoolId}/calendar/branches` (read-only;
  `calendar.md` §3).
- **Access:** an active membership is required (404 otherwise). No
  school-wide permission is consulted.
- **What it returns:**
  - for each active branch of the school, it calls the existing
    `getBranchAccess` and requires the answer to name that same school and
    branch;
  - it lists the branch only if the grants include `calendar.read`;
  - each entry holds `id`, `name`, and the calendar keys on that branch.
- **Files:**
  - `CalendarStore.listBranches` (`calendar-contracts.ts` and
    `calendar-store.ts`), plus the fake store;
  - `CalendarService.listBranches`;
  - the route in `calendar-router.ts`.
- **No schema change.**
- **Tests:** `calendar-branches.test.ts` (8), which includes the transfers
  branch endpoint as a regression. **Rerun: passed.** At delivery, replacing
  the filter with "list everything" made all 8 fail.
- **Limitations:**
  - It makes one branch lookup per active branch, as the transfers endpoint
    does (N+1; Q4.7).
  - **No database integration test exists for this endpoint.**

### 3.9 Stage 4d: shared calendar frontend (Implemented)

- **Decisions:**
  - **B2:** mocked tests only, with no permission activated.
  - **B3:** no history view.
  - **B4:** a link to an event the viewer can't read shows the neutral label
    "Linked to a calendar event".
  - **B5:** dashboard cards are read-only; confirm and cancel are on the
    calendar page only.
- **Files:**
  - `apps/web/src/lib/api/calendar.ts`;
  - `apps/web/src/pages/calendar-page.tsx`;
  - `apps/web/src/components/calendar/`;
  - `task-event-link.tsx` and changes to `tasks-panel.tsx`;
  - the dashboard card in `role-dashboards.tsx`;
  - the Deputy schedule card;
  - the `/calendar` route and nav item.
- **Permission handling:**
  - The whole-school scope is offered only with school-wide `calendar.read`.
  - Branch scopes are offered only from branch discovery, each with its own
    keys. School keys are never applied to a branch.
  - `calendarControls` decides which controls to show; the server decides
    again.
- **What the page does:**
  - Mutations refetch only their own scope, including after a 409.
  - A manage-only user is warned that editing a confirmed event returns it to
    Draft.
  - Confirm and cancel are behind dialogs.
  - The term overview's three lanes are independent of one another.
  - The dashboard card is read-only.
- **Tests:**
  - `calendar.test.tsx` (19), `calendar-page.test.tsx` (25) and
    `upcoming-events-card.test.tsx` (7);
  - task links in `leadership-coordination-page.test.tsx`.

  **Rerun: passed.**
- **Limitations** (TD-9 §12.3):
  - The nav item needs school-wide `calendar.read`, so branch-only users have
    no nav link (Q4.9).
  - A task link's title resolves only among the first 100 whole-school events.
  - There is no single-event or history read route.
  - The card shows no summary of overdue checklist items.
  - "Today" is the device's date.

## 4. Permission catalogue changes

| Key | Stage | Migration | Granted to any role? |
| --- | --- | --- | --- |
| `leadership.reports.submit` | 1 | `20261119120000_…` | **No** |
| `leadership.reports.review` | 1 | `20261119120000_…` | **No** |
| `leadership.tasks.assign` | 1 | `20261119120000_…` | **No** |
| `leadership.tasks.work` | 1 | `20261119120000_…` | **No** |
| `leadership.matters.raise` | 1 | `20261119120000_…` | **No** |
| `leadership.matters.respond` | 1 | `20261119120000_…` | **No** |
| `assessments.grading.manage` | 2 | `20261119150000_…` | **No** |
| `calendar.read` | 4a | `20261119190000_…` | **No** |
| `calendar.manage` | 4a | `20261119190000_…` | **No** |
| `calendar.confirm` | 4a | `20261119190000_…` | **No** |

**Checked on 2026-11-19 for this handoff:**

- **Migrations:** none of the five TD-9 migrations inserts into
  `school_role_permissions` or `membership_role_grants`, or contains
  `GRANT`/`REVOKE`. The only `UPDATE` changes the description of
  `assessments.manage`.
- **Catalogue size:** `permissions-catalog.test.ts` expects 79 keys. The
  integration runner recorded 69 before TD-9, which accounts for the 10 new
  keys.
- **Seed:** `packages/database/prisma/seed.mjs` is unchanged by TD-9 (last
  commit `083231e`). Its `ALL_PERMISSIONS` list includes **none** of the 10
  keys, so a seeded `school_admin` gets none of them.
- **Role mappings:** the Headteacher and Deputy mappings (TD-9 §6.4;
  `school-calendar-activities-proposal.md` §4.2) are **recorded only**.

**Consequence:** without grants, no real user can reach any TD-9 feature.
Granting stays subject to TD-3 gates G1–G3.

## 5. Migration inventory

| Migration | Stage | Change | Applied to |
| --- | --- | --- | --- |
| `20261119120000_leadership_reporting_tasks_matters` | 1 | 7 tables, 6 enums, 6 keys | Disposable database only |
| `20261119150000_assessment_grading_permission` | 2 | 1 key, 1 description update | Disposable database only |
| `20261119170000_attendance_follow_up_settings` | 3a | 1 table | Disposable database only |
| `20261119190000_school_calendar_foundation` | 4a | 3 tables, 1 column, 3 enums, trigger, 3 keys. **Edited and re-applied once** (§3.5). | Disposable database only |
| `20261119210000_school_calendar_history_retention` | 4c | Foreign key RESTRICT; the trigger has no exception | Disposable database only |

**Disposable database state** (previously reported at Stage 4c):

- 27 of 27 migrations applied;
- `prisma migrate status` reports the schema is up to date, with no drift;
- the history foreign key's delete rule is `r` (RESTRICT);
- 3 calendar keys, with 0 grants;
- the application role has no privileges on `_prisma_migrations`.

No database was touched for this handoff. All five migrations are
**untracked** in git.

## 6. Test and validation evidence

### 6.1 Rerun 2026-11-19, for this handoff (no database involved)

| Check | Result |
| --- | --- |
| `packages/database`: `tsc --noEmit` | Passed (exit 0) |
| `apps/api`: `tsc --noEmit` (test files excluded by config) | Passed (exit 0) |
| `apps/web`: `tsc -b` | Passed (exit 0) |
| `apps/api` unit suite (`vitest run`) | **569 passed, 45 files** |
| `apps/web` suite (`vitest run`) | **1178 passed, 111 files** |
| TD-9 API test files, run on their own | All passed. Per file: leadership-router 18, leadership-rules 5, attendance-follow-up-router 10, attendance-follow-up-rules 6, calendar-router 15, calendar-rules 6, calendar-branches 8, transfer-separation-of-duties 3, assessment-authority 6, timetable-authority 3, permissions-catalog 3, database-integrity-and-tenant-isolation 14 |
| TD-9 web test files, run on their own | 134 passed, 10 files |

### 6.2 Previously reported (not rerun: these suites write to the disposable database)

The most recent recorded run was in Stage 4c, on 2026-11-19, against the
disposable database:

- nine suites, run one at a time;
- target checks before each suite;
- table counts unchanged after each suite (with the privileged calendar
  purge).

| Suite | Tests | Reported |
| --- | --- | --- |
| school-calendar-schema | 11 | Passed |
| calendar-store | 10 | Passed |
| attendance-follow-up | 3 | Passed |
| transfer-separation-of-duties | 1 | Passed |
| leadership-coordination | 7 | Passed |
| school-role-context | 10 | Passed |
| platform-school-search | 1 | Passed |
| platform-users-directory | 1 | Passed |
| migration-history-privileges | 4 | Passed |

**None of the five TD-9 integration suites runs in CI.**
`.github/workflows/backend.yml` runs only:

- `platform-users-directory`;
- `platform-school-search`;
- `school-role-context`;
- `migration-history-privileges`.

### 6.3 Discrepancies found while verifying

| # | Finding | Severity (suggested) |
| --- | --- | --- |
| D1 | **Test-file type errors not fully reported.** Earlier reports mentioned 3 type errors in `calendar-router.test.ts` only. A temporary typecheck of all TD-9 API test files finds the same kind of error (a supertest `set-cookie` cast, TS2352/TS2345) in six TD-9 files: `leadership-router`, `attendance-follow-up-router`, `calendar-router`, `transfer-separation-of-duties`, `assessment-authority` and `timetable-authority`. Older test files such as `admissions-router.test.ts` and `auth-router.test.ts` have 9 errors of the same kind, so it is a repository-wide pattern. The project typecheck excludes test files, and the tests run. `calendar-branches.test.ts` and both calendar integration suites have none. `test/integration/setup.ts` has 6 errors that predate TD-9. | Low |
| D2 | **A test count was misreported.** An earlier progress report said `calendar-rules.test.ts` had 8 tests; it runs 6. No repository document states 8. | Informational |
| D3 | **The permission description promises history.** `authorization-model.md` describes `calendar.read` as "Read calendar events, history and checklists", but no route reads history (decision B3). | Low (doc wording) |
| D4 | **Stale wording in the Stage 4a description.** The Stage 4a migration's own comment, and `schema.prisma` before Stage 4c, describe a cascade exception that Stage 4c removed. The migration file is kept as applied; TD-9 §8.2 and §10 describe the current behaviour. | Informational |
| D5 | **Seed versus the catalogue.** `seed.mjs` `ALL_PERMISSIONS` (61 keys) has not been updated for the 10 TD-9 keys. This matches "no grants", but it may be unintended. | Informational |

I found no discrepancy in what was granted, provisioned, or which databases
were touched.

## 7. Outstanding review questions, by stage

**Stage 1:**

- **Q1.1** Is the leadership authorization design right? It uses
  school-wide grants only, record-level visibility, 404 for invisible
  records, and a narrower eligibility for assignees and recipients.
- **Q1.2** Is the audit design sufficient? It uses `security_audit_events`
  with identifiers, kind and status only, and has no audit of reads.
- **Q1.3** Free-text fields may receive student or HR details despite the UI
  note. Is server-side mitigation, or a retention policy, needed before
  production?

**Stage 2:**

- **Q2.1** Confirm the reading of "assessment configuration" as grading
  scales only (TD-9 §6.3).
- **Q2.2** Should there be a database CHECK for transfer self-approval
  (`NOT VALID`, then validated after an audit)? Should the rule extend to
  completing a transfer, and to internal transfers?
- **Q2.3** Is it acceptable that roles holding `assessments.manage` lose
  grading-scale management until the new key is granted?
- **Q2.4** Do you accept the recorded Headteacher and Deputy mapping (TD-9
  §6.4) as the baseline for TD-3?

**Stage 3a:**

- **Q3.1** Is the school-day definition right: weekdays with a student daily
  register, inside an active term? What about holidays on which a register
  was taken?
- **Q3.2** Should calendar `HOLIDAY` events feed the school-day calculation
  later?
- **Q3.3** Is "today" as the server's UTC date acceptable? Is using
  `school.profile.update` to change the setting acceptable?

**Stage 4a–4c:**

- **Q4.1** Review both calendar migrations, including the Stage 4a edit and
  re-apply on the disposable database.
- **Q4.2** Review immutable history: RESTRICT plus an unconditional trigger.
  Does any erasure or retention duty (for example, closing a school) need a
  reviewed privileged process?
- **Q4.3** Review the privileged fixture purge
  (`session_replication_role = replica`, with name and email guards). Should
  it live in the repository? How should CI handle retained fixtures: accept
  them, add a privileged purge step, or use a database per run?
- **Q4.4** Review the row locking (`lockEvent`) and the concurrency tests.
- **Q4.5** Add `school-calendar-schema`, `calendar-store`,
  `leadership-coordination`, `transfer-separation-of-duties` and
  `attendance-follow-up` to CI.
- **Q4.6** Should calendar changes also write `security_audit_events`, as
  Stage 1 does?

**Stage 4d:**

- **Q4.7** Is the N+1 branch lookup in branch discovery acceptable, or should
  it be one query?
- **Q4.8** Add a database integration test for branch discovery.
- **Q4.9** Should the shell run calendar branch discovery, so branch-only
  users get the nav item?
- **Q4.10** Should a single-event read route and a read-only history route be
  added? They would remove the task-link title limit and allow a history view.
- **Q4.11** Review the frontend's permission handling: the scope derivation
  in `availableCalendarScopes`, `calendarControls`, and the task-link
  fallback.

**Cross-cutting:**

- **X1** Separate the TD-9 changes from the other uncommitted work, and
  commit them for review. **Nothing is committed yet.**
- **X2** Any further security, privacy, data-integrity or authorization
  concerns.

## 8. Known limitations and follow-up work

- **Repository:** all TD-9 work is uncommitted, in a working tree mixed with
  other changes (X1).
- **CI:** no TD-9 integration suite runs in CI, and there is no
  branch-discovery integration test.
- **Not built:** S3b safeguarding, welfare and conduct (blocked on a named
  reviewer); calendar history viewing; single-event reads; overdue-checklist
  summaries.
- **Calendar:** branch-only users have no nav link; task-link titles resolve
  only among the first 100 whole-school events.
- **Dates:** the server's UTC date (Stage 3a) and the device's date
  (Stage 4d) are used as "today".
- **Test typing:** the supertest cookie type errors (D1), repository-wide.
- **Grants:** none exist, so no real user can use any of this until roles are
  granted under the TD-3 gates.

## 9. Developer A review checklist

**Severity:** Critical, High, Medium, Low, or None.

**Approval:** Approved, Approved with corrections, Changes required, or
Rejected.

| # | Area to review independently | Evidence | Findings | Severity | Required corrections | Approval |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Leadership workflow authorization and audit design | §3.1; `leadership-coordination.md`; `leadership-rules.ts`, `leadership-store.ts` | | | | |
| R2 | Timetable, grading, results and transfer authority boundaries | §3.2; TD-9 §6; `assessment-router.ts`, `admissions-store.ts` | | | | |
| R3 | Attendance threshold calculation and school-day assumptions | §3.3; TD-9 §7; `attendance-follow-up-rules.ts` | | | | |
| R4 | Calendar migrations, including the Stage 4a edit and re-apply | §3.5, §3.7, §5 | | | | |
| R5 | Immutable history and foreign-key retention behaviour | §3.7; TD-9 §10 | | | | |
| R6 | Privileged test-fixture cleanup | §3.7; Q4.3 | | | | |
| R7 | Calendar store locking and concurrency | `calendar-store.ts`; `calendar-store.integration.test.ts` | | | | |
| R8 | Branch discovery: authorization and query performance | §3.8; `calendar-router.ts` | | | | |
| R9 | Branch discovery integration tests, and CI coverage of all TD-9 suites | §6.2; Q4.5, Q4.8 | | | | |
| R10 | Frontend permission handling, the branch-only navigation limit, task-event linking, and the missing single-event and history routes | §3.9; TD-9 §12 | | | | |
| R11 | Permission catalogue: 10 keys, no grants, and the recorded mappings | §4 | | | | |
| R12 | Security, privacy, data-integrity or authorization concerns not listed above | | | | | |
| R13 | Splitting the uncommitted TD-9 work into reviewable commits | §2.3; X1 | | | | |

**Overall review outcome:**

| Field | Entry |
| --- | --- |
| Reviewer | Developer A |
| Date | |
| Outcome (confirm or object, per TD-9 §5) | |
| Conditions before any grant or provisioning (TD-3 G1–G3 still apply) | |
| Notes | |

## 10. Boundaries restated

- TD-9 is a **temporary, scoped delegation by the system owner**. It is not
  joint approval.
- TD-9 **does not satisfy or replace** TD-3's independent review gates G1–G3.
- **Developer A's independent review is pending.**
- **No real role permissions or grants have been activated.**
- **No real leadership accounts have been provisioned.**
- **No production, hosted or shared database has been modified.**
- **Stage 3b (safeguarding, welfare and conduct) has not started.**
- **This handoff authorizes no further implementation stage.**
