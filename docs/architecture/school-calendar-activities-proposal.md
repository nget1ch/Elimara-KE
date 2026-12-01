# School calendar, activities and schedule coordination — proposal

> **STATUS: PROPOSAL ONLY. NOT APPROVED. NOTHING HERE IS IMPLEMENTED.**
>
> Prepared 2026-11-19 for review by both developers and the project owner.
> No temporary delegation in
> [`collaboration.md`](../workflows/collaboration.md) covers this work, so it
> needs joint approval. Developer A has not reviewed it.
>
> It proposes new tables, permissions and a timetable workflow change. None of
> them may be built until the decisions in §6 are recorded as approved.

Sources: [`../api/timetable.md`](../api/timetable.md);
[`../api/assessments-results.md`](../api/assessments-results.md);
[`../api/school-configuration.md`](../api/school-configuration.md);
[`rbac-redesign-design.md`](rbac-redesign-design.md) (TD-3 Deputy baseline);
[`student-welfare-discipline-proposal.md`](student-welfare-discipline-proposal.md).

## 1. Goal

The Deputy Headteacher prepares and coordinates school schedules. The
Headteacher keeps publishing and final approval. The Deputy needs to be able to:

- view timetables;
- prepare drafts;
- find conflicts;
- coordinate examination schedules;
- view events and activities;
- monitor preparation;
- report scheduling problems to the Headteacher.

## 2. Existing capabilities and what was built

| Need | Existing support | Built on the Deputy dashboard (frontend only) |
|---|---|---|
| View timetables | `timetable.read` | A timetable picker, drafts listed first. |
| Prepare drafts | `timetable.manage` creates draft timetables and draft lessons and edits draft lessons. Published timetables are immutable on the server. | Links to the Timetable page labelled "You can act" only with `timetable.manage`. The Timetable page now tells a preparer without `timetable.publish` that publishing is not theirs. |
| Publish | `timetable.publish`, separate from `timetable.manage`. It is denied in the TD-3 Deputy baseline. | Never offered on the dashboard. The page offers publishing only when the server grants the key. |
| Conflicts | The server rejects teacher, class and room overlaps, unavailable teachers and room capacity problems **when a lesson is written**. | An on-request check of any timetable for problems that arise after lessons were written: <ul><li>a teacher made inactive;</li><li>a subject assignment ended;</li><li>availability added later;</li><li>a class or class subject deactivated;</li><li>active class subjects with no lesson.</li></ul> It also re-checks overlaps as a safeguard. |
| Examination schedule | Assessments carry `startsOn`/`endsOn`. They can be changed only while `DRAFT` (`PATCH` is draft-only). Finalization and publication need `results.finalize` and `results.publish`. | <ul><li>Assessments under way or starting within 14 days, each marked Draft or Locked.</li><li>Preparation counts: drafts whose start date has passed, drafts starting soon, and ended assessments with missing marks.</li><li>It reuses the academic supervision request.</li></ul> |
| Events and activities | **None.** Only academic year and term dates exist. | Term dates, with the current term marked. Everything else is listed as "not available yet". |
| Report problems to the Headteacher | **None.** This depends on the pending Headteacher coordination decisions. | Not built. |

## 3. Can the permission model safely support the workflow?

> **Update 2026-11-19 (TD-9 Stage 2).** G3 and G4 were decided, and G1 was
> reviewed. G4 was split: grading scales now need `assessments.grading.manage`.
> G1 was not split: `timetable.manage` keeps periods, rooms and availability.
> G3 stays as it is: `timetable.publish` belongs to the Headteacher. See the
> [TD-9 record](../decisions/2026-11-19-td-9-deputy-headteacher-portal-delegation-proposal.md#6-stage-2-authority-decisions-2026-11-19).

**Yes, for viewing, preparing and checking.** Publishing authority is
already separated, and the server enforces locks on published timetables
and on non-draft assessments. Nothing new was needed for what was built.

These gaps should be decided before the Deputy role is provisioned. None of
them was changed.

| # | Gap | Risk | Options |
|---|---|---|---|
| G1 | `timetable.manage` also creates school-wide periods and rooms, and adds teacher availability windows. It is not limited to drafts. | A preparer can change the school's period structure. Periods are create-only, but new periods appear in every timetable. | (a) Accept, since creation is additive and audited. (b) Split out `timetable.setup.manage` for periods, rooms and availability. |
| G2 | There is no "submitted for review" or "approved" state for a timetable. | The Deputy cannot formally hand a draft to the Headteacher. Approval is only implied by publishing. | (a) Keep using publication as the approval. (b) Add a `REVIEW_REQUESTED` status and a `timetable.review.request` key. This changes the schema. |
| G3 | One key, `timetable.publish`, covers both publish and unpublish. | Any delegation of publishing also delegates unpublishing. | Accept, or split if a publish-only delegation is ever wanted. |
| G4 | `assessments.manage` also opens a draft assessment (which locks its dates) and manages grading scales. | Opening is routine, but grading-scale creation and retirement are academic policy. | (a) Accept. (b) Split out `assessments.scales.manage`. |
| G5 | The examination schedule is only each assessment's date range. There are no sittings (time, room, invigilator) and no published examination timetable. | Room and invigilator clashes cannot be detected. | A separate examination-sittings design, out of scope here. |
| G6 | There is no school calendar, event, activity or preparation-task record. | Capabilities 5–6 cannot be met. | §4. |
| G7 | There is no way to report a problem to the Headteacher. | Capability 7 cannot be met. | Use the Headteacher coordination "matters" design once it is approved. Notifications must not be used as messaging. |

## 4. Proposed school calendar (for G6)

### 4.1 Tables

> **Update 2026-11-19 (TD-9 Stage 4a).** The database foundation is
> implemented with one approved change. Preparation is a checklist owned by
> the event, and delegated work uses the existing `leadership_tasks` with an
> optional `calendar_event_id`, instead of the
> `school_calendar_event_tasks` table below. The event description field was
> left out (title and location only). See the
> [TD-9 record §8](../decisions/2026-11-19-td-9-deputy-headteacher-portal-delegation-proposal.md#8-stage-4a-school-calendar-database-foundation-2026-11-19).
> The text below is kept as proposed.
>
> **Update 2026-11-19 (TD-9 Stage 4c).** Event history is never deleted:
> deleting an event that has history is refused, and the history trigger has
> no exception. See the
> [TD-9 record §10](../decisions/2026-11-19-td-9-deputy-headteacher-portal-delegation-proposal.md#10-stage-4c-event-history-retention-and-database-integration-tests-2026-11-19).

All tables carry `school_id`, with composite foreign keys to the same school.

| Table | Purpose | Key columns |
|---|---|---|
| `school_calendar_events` | One school event or activity. | <ul><li>`id`, `school_id`</li><li>`branch_id` (nullable)</li><li>`academic_year_id`, `term_id` (nullable)</li><li>`title` (≤ 120), `category`</li><li>`starts_on`, `ends_on`; `starts_at`, `ends_at` (optional `HH:mm`)</li><li>`location` (≤ 120, optional)</li><li>`status`, `owner_membership_id`</li><li>`created_at`, `updated_at`</li></ul> |
| `school_calendar_event_tasks` | Preparation items for an event. | `id`, `school_id`, `event_id`, `title` (≤ 160), `assignee_membership_id` (nullable), `due_on`, `status` (`OPEN`, `DONE`, `CANCELLED`), timestamps. |
| `school_calendar_event_history` | Append-only record of status changes and edits. | `id`, `school_id`, `event_id`, `task_id` (nullable), `action`, `actor_membership_id`, `created_at`. It stores no copies of free text. |

**Categories** are `ACADEMIC`, `EXAMINATION`, `SPORTS`, `CULTURAL`,
`MEETING`, `HOLIDAY` and `OTHER`. Final values are decision D4.

**Event lifecycle:**

```text
DRAFT ──confirm──▶ CONFIRMED ──cancel──▶ CANCELLED
DRAFT ──cancel──▶ CANCELLED
```

Editing a `CONFIRMED` event returns it to `DRAFT` unless the editor holds
`calendar.confirm`.

### 4.2 Permissions (proposed; none registered or granted)

| Key | Allows | Headteacher | Deputy |
|---|---|---|---|
| `calendar.read` | List and read events and tasks within scope. | Yes | Yes |
| `calendar.manage` | Create and edit draft events; manage preparation tasks. | Yes | Yes |
| `calendar.confirm` | Confirm or cancel an event. | Yes | **No** |

### 4.3 Routes (sketch, under `/api/v1/schools/{schoolId}`)

| Method and path | Permission |
|---|---|
| `GET /calendar/events?from&to&termId&category&status` | `calendar.read` |
| `POST /calendar/events`, `PATCH /calendar/events/{id}` | `calendar.manage` |
| `POST /calendar/events/{id}/confirm`, `POST /calendar/events/{id}/cancel` | `calendar.confirm` |
| `GET/POST /calendar/events/{id}/tasks`, `PATCH /calendar/events/{id}/tasks/{taskId}` | read: `calendar.read`; write: `calendar.manage` |

### 4.4 Security requirements

- **School isolation.** Composite foreign keys on every reference, and
  `schoolId` treated as a selector only.
- **Branch isolation (M7).** A branch grant sees only that branch's events,
  plus events with a `null` branch only when it also holds a school-scope
  grant.
- **Audit.** Every create, edit, confirm, cancel and task change is audited.
  Audit metadata carries no free text.
- **Visibility.** No guardian, student or public visibility in v1. Events
  must not hold student-identifying or welfare information.

## 5. Tests required when implemented

- **Authorization.** Each route denies without its key. The Deputy cannot
  confirm or cancel. Editing a confirmed event without `calendar.confirm`
  returns it to draft.
- **Isolation.** Branch and school isolation tests, including the M7 rule,
  as database-backed integration tests (Developer A's area).
- **Workflow.** Allowed and forbidden transitions, append-only history, and
  task status changes.
- **Frontend.** Action labels follow permissions, confirm controls appear
  only with `calendar.confirm`, and the dashboard shows upcoming events and
  overdue preparation tasks.

## 6. Decisions needed

| # | Decision | Recommended |
|---|---|---|
| D1 | Authority: joint approval, or a recorded delegation | Joint approval |
| D2 | G1: split school-wide timetable setup from draft preparation | Decide before granting `timetable.manage` to the Deputy |
| D3 | G2: add a timetable review-request state | Defer; use publication as approval in v1 |
| D4 | §4: approve the calendar tables, categories, lifecycle and migration | Approve after Developer A review |
| D5 | §4.2: register `calendar.read`, `calendar.manage` and `calendar.confirm`, and the role mapping | Approve; no grants until TD-3 provisioning gates G1–G3 |
| D6 | G4: split grading-scale management from `assessments.manage` | Owner to decide |
| D7 | G5: commission an examination-sittings design | Later phase |
| D8 | G7: route scheduling problems through the Headteacher coordination "matters" | Yes, once that design is approved |
