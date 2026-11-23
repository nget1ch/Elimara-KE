# TD-9: Deputy Headteacher portal delegation, with approval in principle

> **STATUS: ACTIVE, TEMPORARY — EFFECTIVE 2026-11-19.**
>
> - **Activation.** On 2026-11-19 the person directing this work confirmed
>   that they act as the Elimara system owner and authorized TD-9 to become
>   active, effective that day. It is recorded in
>   [`collaboration.md`](../workflows/collaboration.md#td-9-deputy-headteacher-portal-delegation).
> - **Stages.** Stage S1 (reporting, tasks and matters) was authorized to
>   begin the same day. Later stages start only on the system owner's
>   instruction.
> - **Not joint approval.** Developer A has not reviewed, consented to or
>   approved anything here, and this record does not imply their consent.
>
> Sections 2 to 5 were written as the proposed delegation. They now describe
> the active delegation, unchanged.

## 1. Approval in principle (2026-11-19)

The person directing the Deputy Headteacher portal work approved "all" of the
items below on 2026-11-19, using the **recommended option** wherever a
proposal gave one. They also chose to record that approval here, as a proposed
delegation, rather than treat it as authority to implement.

On 2026-11-19 the approver confirmed that they act as the Elimara system owner
and activated TD-9.

| # | Item approved in principle | Source |
|---|---|---|
| A1 | Deputy reporting to the Headteacher, review, responses and follow-up requests; delegated tasks and matters. Covers seven tables, six permission keys, authorization by permission, no notifications in v1, and no Owner access in v1. | [Reporting proposal](../architecture/deputy-headteacher-reporting-proposal.md) §8 |
| A2 | Student welfare and conduct records: separate record types; routine versus serious severity by category; recommendations-only outcomes in v1; restricted safeguarding; ten permission keys; branch snapshot. | [Welfare and discipline proposal](../architecture/student-welfare-discipline-proposal.md) §10 |
| A3 | School calendar, events and preparation tasks: three permission keys, with confirmation kept from the Deputy. Use publication as timetable approval in v1. Sittings design later. | [Calendar proposal](../architecture/school-calendar-activities-proposal.md) §6 |
| A4 | Address the authority gaps found in the 2026-11-19 audit, listed below. | Final Deputy report, 2026-11-19 |
| A5 | Proceed toward provisioning leadership roles. | TD-3; [provisioning proposal](../architecture/headteacher-role-provisioning-proposal.md) |

**A4 authority gaps:**

- who holds `timetable.publish`, `results.finalize` and `results.publish`;
- separation of duties for outgoing transfers;
- whether to split `timetable.manage` and `assessments.manage`;
- whether to confirm that the Deputy has broader write access than the
  Headteacher.

**A5 provisioning.** TD-3 gates G1–G3 keep their own conditions; this record
does not satisfy them.

### Still open despite the approval

These proposal items had no single recommendation, or need a fact the
approval cannot supply. They must be decided before the stage that needs
them:

| Item | Needed before |
|---|---|
| **Who holds** `timetable.publish`, `results.finalize` and `results.publish`. The approval keeps publishing with the Headteacher, so the likely answer is the Headteacher, but that changes the T1 baseline and needs explicit confirmation. | Authority-gap stage |
| Whether `timetable.manage` (school setup) and `assessments.manage` (grading scales) are split | Authority-gap stage |
| The routine conduct action list, against school policy (welfare D5) | Welfare stage |
| Who the designated safeguarding lead is, and whether a Deputy may hold it (welfare D7) | Welfare stage |
| Retention periods and the sensitive-read audit policy (welfare D9; calendar §4.1) | Before production use |
| Calendar categories (calendar D4) | Calendar stage |
| A named privacy and security reviewer for safeguarding records | Welfare stage |

## 2. Proposed TD-9 record

| Field | Proposed record |
|---|---|
| Status | **Active, temporary.** Effective 2026-11-19. |
| Authorized by | The Elimara system owner, on 2026-11-19. |
| Delegated to | Developer B, as implementer. |
| Basis | An interim, bounded delegation **because Developer A is unavailable**. **Not jointly approved.** |
| Reason | The approved proposals touch `apps/api`, `packages/database`, the permission catalog and role baselines. These are owned by Developer A or shared. TD-1 to TD-8 do not cover them. |

## 3. Proposed scope

Each stage is a separate unit. Every stage ends with a stop and a report of
changed files, commands, test results and open issues. No stage starts the
next one automatically.

| Stage | Scope | Order |
|---|---|---|
| S1 | Reporting, delegated tasks and matters, as in the reporting proposal. That covers: <ul><li>one additive migration;</li><li>the six keys, added to the catalog with no grants;</li><li>the API routes;</li><li>the frontend Deputy and Headteacher views;</li><li>tests.</li></ul> | **First** (chosen 2026-11-19) |
| S2 | Authority gaps, once the open items above are decided. That covers: <ul><li>role-baseline amendments, recorded only;</li><li>a server-side separation-of-duties check on outgoing transfers;</li><li>any permission split;</li><li>tests.</li></ul> | After S1 |
| S3 | Welfare and conduct records, after the safeguarding reviewer is named. | After S2 |
| S4 | Calendar, events and preparation tasks. | After S2 |

## 4. Boundaries (proposed)

TD-9 would **not** authorize:

- **Databases:** any production, hosted or shared database access.
  Migrations are applied only to the designated disposable database
  (PostgreSQL 16, `127.0.0.1:5433`, `elimara_test`).
- **Real environments:** granting or activating any permission there,
  provisioning real users, or satisfying TD-3 gates G1–G3.
- **Notifications:** using notifications as messaging, or enabling
  notifications for these records.
- **Other changes:** changes to Management Reports v1, TD-6 or the
  `reports.management.*` keys; platform-plane changes.
- **Git:** commits, pushes or merges without separate instruction.

## 5. Proposed conditions

- Mark all work under TD-9 as delegated, not joint approval.
- Security-sensitive work stays blocked until its named reviewer exists.
  That covers safeguarding visibility (S3) and the authorization model for
  every stage.
- Every stage passes its required tests on the disposable database,
  including school and branch isolation tests.
- When Developer A becomes available, they review TD-9 and all work under
  it, and may confirm or object through the normal process.
- The system owner may revoke TD-9 at any time by recording that in the
  collaboration workflow.

## 6. Stage 2 authority decisions (2026-11-19)

The system owner approved these on 2026-11-19 and authorized Stage 2. This is
delegated work under TD-9, not joint approval.

### 6.1 Decisions

1. Timetable publishing belongs to the Headteacher.
2. The Deputy and the Headteacher may prepare and manage timetable drafts
   within their permissions.
3. Assessment and grading configuration belongs to the Headteacher.
4. Results finalization and publication belong to the Headteacher.
5. A user must not both initiate and approve the same outgoing student
   transfer.

### 6.2 Implementation

| Decision | Change | Why |
| --- | --- | --- |
| 1, 2 | None to code. `timetable.publish` already guarded publish and unpublish separately from `timetable.manage`, and published timetables are immutable. Tests added. | The existing split already matches the decision. |
| 2 | `timetable.manage` was **not** split (proposal G1). | Periods, rooms and availability support draft preparation, are create-only and audited, and do not change a published timetable. A separate setup key would overlap with draft preparation without adding protection. |
| 3 | New key `assessments.grading.manage` (migration `20261119150000_assessment_grading_permission`) guards grading-scale creation and retirement. `assessments.manage` keeps assessment scheduling. | `assessments.manage` is in the Deputy baseline for examination scheduling, so grading had to move to its own key (proposal G4). |
| 4 | None to code. `results.finalize` and `results.publish` are already separate, per-route keys. Tests added. | Already separate from `results.moderate` and `assessments.manage`. |
| 5 | The admissions store refuses approval of an outgoing transfer by its creator (`403 SELF_APPROVAL_NOT_ALLOWED`), in both the Prisma store and the test fake. The transfer page no longer offers "Approve" to the initiator. | Server-side separation of duties, regardless of permissions. |

### 6.3 Interpretation to confirm

Decision 3 is read as grading configuration (grading scales). Creating,
scheduling and opening draft assessments stays under `assessments.manage`,
which both the Deputy and the Headteacher hold. That is examination
coordination already approved for the Deputy.

If "assessment configuration" was meant to include scheduling, the Deputy
would lose `assessments.manage`. That needs the system owner's confirmation.

### 6.4 Recorded mapping

These are mappings only. Nothing is granted, no user is provisioned, and TD-3
gates G1–G3 still apply.

| Key | Headteacher | Deputy Headteacher |
| --- | --- | --- |
| `timetable.manage` | Yes (added) | Yes |
| `timetable.publish` | Yes (added) | No |
| `assessments.manage` | Yes (added) | Yes |
| `assessments.grading.manage` | Yes (new key) | No |
| `results.finalize` | Yes (added) | No |
| `results.publish` | Yes (added) | No |

This amends the Headteacher's T1 baseline of 12 read-only keys, as approved
in principle under A4.

### 6.5 Consequences and handoff

- **Existing holders of `assessments.manage`.** Any real environment's role
  holding it loses grading-scale management until `assessments.grading.manage`
  is explicitly granted. This fails closed by design: the migration copies no
  grant.
- **Handoff to Developer A**, for review, not done here:
  1. Review the self-approval rule in `packages/database/src/admissions-store.ts`
     (`transitionStudentTransfer`).
  2. Decide whether to add a database constraint as well. It would be a CHECK
     that `approved_by_user_id` differs from `created_by_user_id` for
     `INTER_SCHOOL` transfers, added `NOT VALID` and validated only after
     auditing existing rows.
  3. Decide whether internal transfers need the same rule.
  4. Review the new migration and add the two new integration suites to CI.
- **Not covered:** the same person may still complete a transfer they
  initiated. Decision 5 covers approval only.

## 7. Stage 3a: repeated-absence follow-up (2026-11-19)

The system owner approved the default threshold (3 absent school days within
20 school days, configurable per school) and authorized Stage 3a. This is
delegated work under TD-9, not joint approval. The contract is in the
"Repeated-absence follow-up" section of
[`../api/attendance.md`](../api/attendance.md).

### 7.1 Implementation

- **Setting table.** `attendance_follow_up_settings` holds one optional row
  per school, with CHECK bounds: a 5–60 school-day window, and a threshold of
  1 up to the window. Migration
  `20261119170000_attendance_follow_up_settings` was applied to the
  disposable database only.
- **Routes.** A server-side report, school-wide and per branch, plus routes to
  read and change the setting. The pure counting rules are shared by the
  Prisma store and the test fake.
- **Frontend.** The Deputy section now uses the server report; the
  browser-side register reading and its threshold menu were removed. The
  Settings page shows the setting and lets `school.profile.update` holders
  change it.
- **Permissions and data.** No permission was added and nothing is granted.
  Absence reasons are never returned, and no welfare, conduct or safeguarding
  record exists.

### 7.2 Choices to confirm

1. **School day.** A Monday-to-Friday date with at least one student daily
   register, inside an active term when terms exist. Holidays drop out only
   because no register is taken; a register taken on a holiday would count.
   A school calendar would make this exact.
2. **Who changes the setting.** `school.profile.update`, the existing key
   for school operational settings, rather than a new key.
3. **"Today".** The report date defaults to the server's UTC date, because
   schools have no configured timezone.
4. **Who is listed.** Only students with `ACTIVE` status, by their current
   placement.

### 7.3 Developer A handoff

- Review the migration and the store.
- Add `test/integration/attendance-follow-up.integration.test.ts` to CI.

## 8. Stage 4a: school calendar database foundation (2026-11-19)

The system owner approved the Stage 4 scope and decisions, and authorized
Stage 4a (database only). This is delegated work under TD-9, not joint
approval.

**Approved scope:**

- Categories: academic, examination, sports, cultural, meeting, holiday,
  other.
- Text: a short title and an optional location only, with no description.
- Preparation: a checklist owned by each event, plus an optional event link on
  the existing Stage 1 delegated tasks, instead of a separate event task
  system.
- Holidays are not connected to attendance school days.

### 8.1 Migration

`20261119190000_school_calendar_foundation` is additive. It was applied to
the disposable database only (`elimara_test` at 127.0.0.1:5433), through the
guarded scripts.

During testing, the history action CHECK was found to accept NULL statuses,
because a NULL comparison passes a CHECK. The file was corrected with
`COALESCE(…, false)` before any release. The unreleased migration was then
reversed on the disposable database (refused unless every new table was
empty and nothing was granted) and re-applied. Afterwards: 26 of 26 migrations
applied, and no schema drift.

### 8.2 Schema

| Object | Purpose and integrity |
| --- | --- |
| `school_calendar_events` | See the event integrity list below the table. |
| `school_calendar_checklist_items` | Title (≤ 120, non-blank) and due date. `completed_at` and `completed_by_membership_id` are set together. `(school_id, event_id)` references the event, with `ON DELETE CASCADE`. Unique `(school_id, event_id, id)` lets history references stay within one event. |
| `school_calendar_event_history` | Action, `from_status` and `to_status`, an optional `checklist_item_id`, the actor and `occurred_at`. **No free-text column.** A CHECK fixes which statuses and checklist reference each action carries. `(school_id, event_id, checklist_item_id)` references a checklist item of the **same** event. **Append-only:** a trigger rejects UPDATE, DELETE and TRUNCATE. In Stage 4a, rows could still disappear in a cascade from deleting their event; Stage 4c removed that path (§10). |
| `leadership_tasks.calendar_event_id` | Nullable. `(school_id, calendar_event_id)` references the event, with `ON DELETE RESTRICT`. Existing tasks keep NULL. Indexed. |
| Enums | `SchoolCalendarEventCategory`, `SchoolCalendarEventStatus` (`DRAFT`, `CONFIRMED`, `CANCELLED`) and `SchoolCalendarEventHistoryAction`. |

**`school_calendar_events` integrity:**

- **Ownership:** belongs to one school. An optional branch is referenced
  through `(school_id, branch_id)`, so it must belong to the same school.
- **Fields:** the category; a title (≤ 120 characters, non-blank); start and
  end dates (end on or after start); optional local `HH:mm` times
  (`VARCHAR(5)` plus a format CHECK, with no timezone conversion); an
  optional non-blank location; a status (default `DRAFT`).
- **Time rules:** an end time requires a start time. On a single-day event,
  the end time must be later than the start time.
- **Actors:** creator and last updater are memberships of the same school,
  referenced through composite keys.
- **Indexes:** by dates, branch and status.

### 8.3 Permissions

`calendar.read`, `calendar.manage` and `calendar.confirm` are registered in
the catalogue and the `permissions` table. Verification confirmed they are
**granted to no role**. No permission was activated and no account was
provisioned.

### 8.4 Not in Stage 4a

There is no store, service, router, API endpoint or frontend; those are
Stages 4b–4e. Timetable, attendance and assessment behaviour is unchanged.

### 8.5 Developer A handoff

- Review the migration, including the use of `ON DELETE CASCADE` only for the
  history and checklist children of an event, and the append-only trigger.
- Add `test/integration/school-calendar-schema.integration.test.ts` to CI.

## 9. Stage 4b: school calendar backend (2026-11-19)

The system owner authorized Stage 4b: the store, pure rules, service, router
and focused tests. This is delegated work under TD-9, not joint approval. The
Stage 4a migration is unchanged.

### 9.1 What was built

- **Rules** (`packages/database/src/calendar-rules.ts`): field validation that
  mirrors the Stage 4a CHECKs, plus the lifecycle:
  - new events are drafts;
  - `calendar.manage` creates and edits drafts;
  - only `calendar.confirm` confirms or cancels;
  - cancelled events are final;
  - a `calendar.manage` edit of a confirmed event returns it to draft, while a
    `calendar.confirm` edit keeps it confirmed;
  - checklists change only with `calendar.manage`, and never on a cancelled
    event.
- **Store** (`calendar-store.ts`): every query is filtered by school and by
  exact scope. State changes lock the event row (`FOR UPDATE`) before the
  rule runs, and every change writes Stage 4a history rows holding
  identifiers, actions and statuses only.
- **Service and router** (`apps/api/src/modules/calendar/`): the eight
  approved routes, each in two exact scopes:
  - `/schools/{schoolId}/calendar/events…` for school-wide grants, reaching
    events with no branch;
  - `/schools/{schoolId}/branches/{branchId}/calendar/events…` for grants on
    that exact branch, reaching that branch's events.

  A school-wide grant never opens a branch scope, and a branch grant never
  opens the school scope. Out-of-scope records return 404. Mutations need
  CSRF. There is no delete route.
- **Stage 1 tasks:** an optional `calendarEventId` on create and edit. It
  must be a non-cancelled event in the same school, and the task exposes only
  the identifier. No second task system was built.

**Not built:** the full API contract document (Stage 4e), the integration
suite against the real calendar store (Stage 4c), and the frontend
(Stage 4d). No route reads event history yet.

### 9.2 Delete cascade and append-only history (decided: Option B)

> **Update (Stage 4c).** The system owner chose **Option B**, implemented in
> §10. The analysis below is kept as written in Stage 4b.

In the Stage 4a migration, deleting an event cascades to its checklist items
and history. The history trigger allows a delete only inside that cascade.

**What this means:**

- Through the application, history is append-only: no route deletes events,
  and direct UPDATE, DELETE and TRUNCATE of history are refused.
- Anyone with direct SQL DELETE rights on `school_calendar_events` can erase
  an event together with its history. The runtime role `elimara_app` has
  that right under the project's standard grants.

**Options:**

| Option | Effect |
| --- | --- |
| **A. Keep as is** (current) | Accepts the residual risk above. Test cleanup works without special privileges. |
| **B.** Change the history-to-event reference to `ON DELETE RESTRICT`, and make the trigger refuse every DELETE | An event with history could never be deleted. Test cleanup would need a privileged or migrator-only path. |
| **C.** A dedicated database role, revoking DELETE on `school_calendar_events` from `elimara_app` | Changes the standard runtime grants, which is Developer A's area. |

**Recommendation:** A for now, B or C to be decided with Developer A. No
change was made: any change needs approval and a new migration.

### 9.3 Developer A handoff

- Review the calendar store's locking, and the leadership store's event-link
  validation.
- Decide §9.2. (Since decided by the system owner: Option B, §10.)

## 10. Stage 4c: event history retention and database integration tests (2026-11-19)

The system owner authorized Stage 4c and chose Option B from §9.2. This is
delegated work under TD-9, not joint approval. Stage 4d (frontend) has not
started.

### 10.1 Decision: event history is never deleted

Event history is append-only and is never deleted, including when someone
tries to delete the event.

The change is the smallest one that achieves this. No role, grant or
privilege changed.

- Migration `20261119210000_school_calendar_history_retention` changes the
  history-to-event reference
  (`school_calendar_event_history_school_id_event_id_fkey`) from
  `ON DELETE CASCADE` to `ON DELETE RESTRICT`.
- The same migration replaces the trigger function
  `prevent_school_calendar_event_history_change`. It now rejects every
  UPDATE, DELETE and TRUNCATE unconditionally. The Stage 4a cascade exception
  (`pg_trigger_depth() > 1`) is gone.
- The Prisma schema matches: the history `event` relation is
  `onDelete: Restrict`.

**Consequences:**

- An event that has history cannot be deleted by anyone working through the
  normal roles. Every event created through the store has a `CREATED` row,
  so in practice events are never deleted. Cancellation retires them.
- A checklist item that history refers to cannot be deleted either (the Stage
  4a `NO ACTION` reference, unchanged).
- There is still no delete route, and no store method deletes events or
  history.
- Only a superuser who disables triggers and foreign-key checks for a session
  could remove such rows. The test purge below does that on the disposable
  database only.

**Migration status:** applied to the disposable database only
(`elimara_test` at 127.0.0.1:5433), through the guarded scripts.

- 27 of 27 migrations applied; `migrate status` reports the schema is up to
  date; no drift.
- Verified: the reference's delete rule is `RESTRICT`, the function has no
  cascade exception, and the three calendar keys exist with 0 grants.
- The migration has not been applied to any other database.

### 10.2 Test fixtures under Option B

Integration suites can no longer remove calendar fixtures in `afterAll`.
The calendar suites therefore remove only what the application role may
remove:

- leadership tasks and their audit rows;
- in `calendar-store`, its fixture grants and roles, so no calendar grant
  outlives the suite.

The rest stays in the test database:

- **Locally:** the runner purges it after each suite, as the disposable
  instance's superuser. The purge refuses unless:
  - the database is `elimara_test`;
  - every affected school has a `createTestSchool` name;
  - every affected user has an `@example.test` email.

  The purge script is not part of the repository.
- **In CI:** the rows stay until the ephemeral database is discarded.
  - Fixture identifiers are random.
  - Where another suite counts calendar grants, it excludes the fixture
    role keys (`calendar-it-`).

### 10.3 Database integration coverage

`test/integration/calendar-store.integration.test.ts` is new, with 10 tests
against the real `PrismaCalendarStore`, `PrismaLeadershipStore` and
`PrismaIdentityStore`. It covers:

- **Event lifecycle:** create, edit, confirm, return to draft (a
  `calendar.manage` edit of a confirmed event) and cancel.
  - Every change writes the expected history rows, with the right statuses
    and actors.
  - Cancelled events are final.
  - Refused changes write no history.
- **Missing permissions and invalid fields:** refused with `FORBIDDEN` or
  `INVALID_EVENT`, writing nothing.
- **Checklists:**
  - Items can be created, completed, reopened and edited, each with history.
  - Changes that change nothing write no history.
  - Same-event ownership: an item cannot be read or changed through another
    event.
  - `calendar.manage` is required, and a cancelled event's checklist cannot
    change.
- **Exact scope:**
  - Branch-only grants give no school-wide permission, and school-wide grants
    open no branch.
  - School, branch and other-branch scopes see only their own events.
  - Out-of-scope access returns not found and changes nothing.
- **Cross-school:** every operation returns not found. A forged scope with no
  membership is refused.
- **Stage 1 task links:**
  - Allowed: a valid link, and no link.
  - Refused: cancelled, cross-school and nonexistent events.
  - A link can be removed and re-added.
- **Concurrency:**
  - Two simultaneous confirmations: exactly one succeeds, and one
    `CONFIRMED` history row is written.
  - Confirmation racing cancellation (three rounds): always ends
    `CANCELLED`, with a consistent status chain.
  - A transition waits while another transaction holds the event row lock,
    then succeeds.
- **Retention:**
  - Deleting an event, or all of a school's events, is refused by the
    foreign key.
  - UPDATE and DELETE of history are refused by the trigger.
  - TRUNCATE of history, and TRUNCATE of events with CASCADE, are refused.
  - The history rows are unchanged afterwards.

`test/integration/school-calendar-schema.integration.test.ts` (Stage 4a) was
updated and now has 11 tests:

- deleting an event is refused, and its history and checklist remain;
- TRUNCATE of history is refused;
- a new test reads the delete rule and the trigger function from the
  database catalogue.

**Results on the disposable database:** nine suites, run one at a time.
Each suite left the table counts unchanged.

| Suite | Tests |
| --- | --- |
| school-calendar-schema | 11 |
| calendar-store | 10 |
| attendance-follow-up | 3 |
| transfer-separation-of-duties | 1 |
| leadership-coordination | 7 |
| school-role-context | 10 |
| platform-school-search | 1 |
| platform-users-directory | 1 |
| migration-history-privileges | 4 |
| **Total** | **48, all passing** |

The API unit suite passes: 561 tests in 44 files.

### 10.4 Developer A handoff

- Review both calendar migrations: `20261119190000_school_calendar_foundation`
  and `20261119210000_school_calendar_history_retention`.
- Review the store's row locking and the concurrency tests.
- Decide how CI handles retained calendar fixtures. Options:
  - accept them in the ephemeral database (current);
  - a privileged purge step;
  - per-run databases.
- Add both calendar integration suites to CI. CI runs integration files in
  parallel; neither suite depends on another suite's data.
- Whether any future retention or erasure duty (for example, closing a
  school) needs a reviewed, privileged process for calendar history. None
  exists, and none was built.

## 11. Stage 4d: calendar branch discovery (2026-11-19)

The Stage 4d inspection found that the frontend cannot learn which branches
a user may use the calendar in. The system owner chose decision B1(b): a
small backend endpoint, built before any frontend work. This is delegated
work under TD-9, not joint approval. **Developer A's independent review is
pending.**

### 11.1 Endpoint

`GET /api/v1/schools/{schoolId}/calendar/branches`, read-only. The contract
is in [`docs/api/calendar.md`](../api/calendar.md#3-branch-discovery).

- It requires authentication and an active membership of the school (404
  otherwise). No school-wide permission is needed or consulted.
- For each active branch of that school, it asks the existing server-side
  branch lookup (`getBranchAccess`) for the caller's grants on that exact
  branch. The answer must name the same school and branch.
- A branch is listed only if those grants include `calendar.read`.
- Each entry returns `id`, `name` and the calendar keys granted on that
  branch, nothing else.

**Exact branch isolation:**

- School-wide `calendar.read` never lists a branch, and the branch routes stay
  403 for it.
- A grant on one branch never lists another.
- Branch grants without `calendar.read`, and non-calendar permissions, never
  qualify.
- Branches of another school are never listed. A caller with no membership in
  the school gets 404.

### 11.2 Implementation

- **Database package (no schema change):**
  - `CalendarStore.listBranches(schoolId)` returns the school's active
    branches;
  - it is implemented in `PrismaCalendarStore` and in the test fake;
  - `CalendarBranchRecord` is exported.
- **API:** `CalendarService.listBranches`, and the route in
  `calendar-router.ts`. The existing event and checklist routes are
  unchanged.
- Nothing was granted, and no migration or database operation was run.

### 11.3 Tests

`apps/api/src/modules/calendar/calendar-branches.test.ts`, 8 tests:

- a single branch grant;
- several exact grants, with calendar keys only;
- school-wide `calendar.read` alone, which lists nothing and keeps the branch
  routes at 403;
- other permissions, or calendar keys without `calendar.read`;
- an inactive branch, and a lookup answered for another branch;
- cross-school: 404 without membership, and each school lists only its own
  branches;
- fail-closed: 401, no grants, unknown school, invalid id;
- the transfers branch endpoint unchanged.

Results:

- The API unit suite passes: 569 tests in 45 files.
- As a check, replacing the `calendar.read` filter with "list everything"
  made all 8 new tests fail.

### 11.4 Developer A handoff

- An independent review of the endpoint and of `CalendarStore.listBranches`
  is pending.
- The endpoint makes one branch lookup per active branch, as the transfers
  endpoint does. Consider a single query if schools have many branches.
- A database integration test for the endpoint is not yet written.

## 12. Stage 4d: shared calendar frontend (2026-11-19)

The system owner approved the remaining Stage 4d decisions:

- **B2:** build and test with mocked responses only; no calendar permission
  is activated.
- **B3:** no event-history view yet.
- **B4:** a link to an event the viewer cannot read shows only "Linked to a
  calendar event".
- **B5:** dashboard calendar cards are read-only; confirm and cancel are only
  on the shared calendar page, with `calendar.confirm`.

This is delegated work under TD-9, not joint approval. **Developer A's
independent review is pending.** No backend, schema or permission change was
made in this step.

### 12.1 What was built

- **API client** (`apps/web/src/lib/api/calendar.ts`):
  - types matching the router's serializers;
  - URL builders for school scope and exact branch scope;
  - branch discovery, event list and checklist queries;
  - create, edit, confirm, cancel and checklist mutations;
  - cache keys separated by school and by scope. Every mutation refetches
    only its own scope, including after a refusal, so a 409 shows the latest
    status;
  - `calendarControls(status, permissions)`, which mirrors the backend rules
    for presentation only;
  - `availableCalendarScopes`: the whole-school scope only with a school-wide
    `calendar.read`, and branch scopes only as returned by branch discovery,
    each with its own permissions.
- **Shared page** `/calendar` (`pages/calendar-page.tsx`), the same page for
  the Headteacher, the Deputy and any other `calendar.read` holder:
  - the scope selector;
  - date, category and status filters;
  - events grouped by month, with paging;
  - details in a sheet;
  - loading, empty, error and retry states.
- **Drafts and editing:**
  - fields are checked against the server's rules before sending;
  - a PATCH sends only the changed fields;
  - a `calendar.manage` holder without `calendar.confirm` is warned that
    saving a confirmed event returns it to Draft;
  - cancelled events cannot be edited.
- **Confirm and cancel:**
  - shown only with `calendar.confirm` in the selected scope, each behind a
    confirmation dialog;
  - 403, 404 and 409 each get their own explanation;
  - after a 409, the refetched status is shown.
- **Checklists:** add, edit, complete and reopen, with `calendar.manage`
  only. They are read-only on cancelled events, and server validation issues
  are shown.
- **Term overview** (read-only), with three independent lanes, each with its
  own permission and its own loading and error state:
  - term dates (`academics.configuration.read`);
  - assessment dates (`assessments.read`, reusing the existing term
    assessment read);
  - calendar events in the selected scope (`calendar.read`).

  Term, assessment, timetable and attendance behaviour is unchanged.
- **Dashboards:**
  - A read-only "Upcoming school events" card on both the Headteacher and the
    Deputy dashboards. It uses school scope only, needs school-wide
    `calendar.read`, hides cancelled events and has no actions.
  - A "School calendar" module link on both dashboards.
  - The Deputy schedule card no longer lists events and checklists as not
    built, and links to the calendar.
- **Navigation:** a "Calendar" item, shown with school-wide `calendar.read`.
- **Stage 1 tasks:**
  - optional `calendarEventId` on the frontend `Task` type and in the assign
    and edit forms;
  - the selector is shown only with `calendar.read`, and lists accessible,
    non-cancelled, upcoming whole-school events;
  - links can be removed;
  - an unchanged link is not sent, and without `calendar.read` an existing
    link is left untouched;
  - a link the viewer cannot read shows only "Linked to a calendar event";
  - tasks without a link send and show exactly what they did before.

### 12.2 Tests (mocked responses only)

| File | Tests |
| --- | --- |
| `lib/api/calendar.test.tsx` | 19 |
| `pages/calendar-page.test.tsx` | 25 |
| `components/calendar/upcoming-events-card.test.tsx` | 7 |
| `pages/leadership-coordination-page.test.tsx` | 7 added (18 in all) |

- **`calendar.test.tsx`:** URLs, cache keys, scope-limited invalidation
  (including after a 409), the permission truth table, scope selection and
  field validation.
- **`calendar-page.test.tsx`:**
  - access, and school, branch-only and mixed scopes;
  - school permissions not applied to a branch;
  - branch discovery failure;
  - listing, filters and details;
  - create and edit, the return-to-Draft warning, cancelled events as final,
    and server validation issues;
  - confirm and cancel dialogs, and 403, 404 and 409;
  - the checklist;
  - independent timeline lanes.
- **`upcoming-events-card.test.tsx`:** the card on both dashboards, read-only,
  and absent without `calendar.read`.
- **`leadership-coordination-page.test.tsx`:** task links, unlinking, the
  neutral label, and the unchanged Stage 1 behaviour.

**Results:**

- The web suite passes: 1178 tests in 111 files.
- `tsc -b` passes.
- Biome is clean on every new or changed file. The import-order findings in
  `navigation.ts` and `role-dashboards.tsx` were already present in the
  committed versions.

### 12.3 Known limitations

- **Navigation:** the "Calendar" item is shown only with school-wide
  `calendar.read`. A branch-only user can use `/calendar`, but the shell
  does not request branch discovery for every user, so the item is not shown
  to them.
- **Task links:** a linked event's title is looked up among the first 100
  whole-school events. A branch event, or one outside that list, shows the
  neutral label. There is no single-event read route.
- **Dashboard card:** whole-school events only. There is no dashboard summary
  of overdue checklist items, because no endpoint lists checklist items across
  events.
- **Dates:** "today" is the device's date (the school has no configured
  timezone), as elsewhere in the portal.
- **No real data yet:** no role holds a calendar key, so the feature is
  invisible to real users until grants are decided under the TD-3 gates.

### 12.4 Developer A handoff

- An independent review of the Stage 4d frontend, and of the branch discovery
  endpoint (§11), is pending.
- Decide whether the shell should request calendar branch discovery, so the
  nav item appears for branch-only users.
- Consider a single-event read route, so task links can resolve any readable
  event.
- Consider a read-only route for event history (decision B3 deferred it).
- The existing Stage 4b and 4c review items remain open (§9.3, §10.4).
