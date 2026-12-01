# Deputy Headteacher reporting and coordination — proposal

> **STATUS: APPROVED IN PRINCIPLE AND IMPLEMENTED AS TD-9 STAGE 1 (2026-11-19).**
>
> - **Authority.** Approved in principle by the Elimara system owner and
>   implemented under delegation
>   [TD-9](../workflows/collaboration.md#td-9-deputy-headteacher-portal-delegation),
>   active from 2026-11-19. This is not joint approval. Developer A has not
>   reviewed it, and TD-9's review condition applies.
> - **Decisions.** §8 was decided with its recommended options.
> - **Implementation.** Recorded in
>   [`../api/leadership-coordination.md`](../api/leadership-coordination.md),
>   including the clarifications made during implementation (§8 of that
>   document). The migration was applied to the disposable database only.
> - **Not granted.** No permission is granted to any role, and no user is
>   provisioned.
>
> The proposal text below is kept as written.

Related proposals:

- [`student-welfare-discipline-proposal.md`](student-welfare-discipline-proposal.md)
- [`school-calendar-activities-proposal.md`](school-calendar-activities-proposal.md)

Related records:

- Management Reports v1 decisions:
  [`2026-11-13-management-reports-v1-owner-decisions.md`](../decisions/2026-11-13-management-reports-v1-owner-decisions.md)
- Management Reports v1 contract proposal:
  [`2026-11-17-management-reports-v1-api-contract-proposal.md`](../decisions/2026-11-17-management-reports-v1-api-contract-proposal.md)

## 1. Goal

1. **Deputy reports.** The Deputy Headteacher prepares and submits reports to
   the Headteacher, covering:
   - academic progress;
   - teacher coordination;
   - attendance and student welfare;
   - discipline matters;
   - timetable and school activities;
   - outstanding delegated tasks;
   - operational concerns and recommendations.
2. **Headteacher review.** The Headteacher reviews each report, responds and
   requests follow-up.
3. **Delegated tasks and matters.** The Headteacher delegates tasks to the
   Deputy and tracks them, and either side can raise a matter for the other.

## 2. Existing capabilities

| Area | Existing |
|---|---|
| Management Reports v1 | A **Headteacher → Owner** report. Its policy, schemas and audit exist but are unmounted, and implementation is paused under TD-6. It has no Deputy author and no Headteacher reviewer. |
| Tasks, matters, messaging | **None.** Notifications are system notices and must not be used as messaging. |
| Data a report would summarize | Existing Deputy dashboard sections (all read-only, frontend only): <ul><li>academic supervision;</li><li>staff follow-up;</li><li>student attendance follow-up;</li><li>timetable and examination coordination.</li></ul> Discipline, events and delegated tasks have no records yet. |

**Not built.** Nothing in §1 was built. A report that cannot be submitted or
answered would be misleading, and every part of §1 needs new records and
permissions.

## 3. Principles

- **R1. Reports are authored, not generated.**
  - The server may attach a snapshot of the read-only figures that the
    author's permissions already allow them to see.
  - The text is the Deputy's own.
  - Figures are captured at submission and never recomputed.
- **R2. Immutable once submitted.** This matches Management Reports v1.
  Corrections are a new report that references the earlier one.
- **R3. Drafts are private to their author.** A draft's existence is never
  disclosed. This also matches Management Reports v1.
- **R4. No sensitive detail in reports.** No student names, no
  safeguarding or disciplinary detail, and no staff HR detail.
  - Discipline and welfare appear only as counts from
    `reports.welfare.summary.read`, defined in the welfare proposal.
  - Free text is bounded by length, and the UI warns against including
    personal detail.
- **R5. Responses and follow-up are entries, not edits.** All history is
  append-only.
- **R6. Separate from Management Reports v1.** This is a different flow
  between different roles. It must not reuse or widen
  `reports.management.*` keys.

## 4. Proposed data model

All tables carry `school_id`, with composite foreign keys so that
memberships and referenced records share the school. Reports are
school-wide; branch-scoped reporting is out of scope for v1 (§7).

| Table | Purpose | Key columns |
|---|---|---|
| `leadership_reports` | One Deputy report. | <ul><li>`id`, `school_id`</li><li>`academic_year_id`, `term_id` (nullable)</li><li>`period_from`, `period_to`</li><li>`status` (`DRAFT`, `SUBMITTED`, `FOLLOW_UP_REQUESTED`, `CLOSED`)</li><li>`author_membership_id`, `submitted_at`</li><li>`supersedes_report_id` (nullable)</li><li>`figures` (JSONB snapshot, server-built, counts only)</li><li>timestamps</li></ul> |
| `leadership_report_sections` | Authored text per section. | `id`, `school_id`, `report_id`, `section` (`ACADEMIC`, `STAFF`, `ATTENDANCE_WELFARE`, `DISCIPLINE`, `TIMETABLE_ACTIVITIES`, `DELEGATED_TASKS`, `CONCERNS_RECOMMENDATIONS`), `body` (≤ 4,000 chars). Unique `(report_id, section)`. |
| `leadership_report_entries` | Append-only review history. | `id`, `school_id`, `report_id`, `kind` (`RESPONSE`, `FOLLOW_UP_REQUESTED`, `FOLLOW_UP_PROVIDED`, `CLOSED`), `body` (≤ 2,000), `author_membership_id`, `created_at`. |
| `leadership_tasks` | A task the Headteacher delegates. | <ul><li>`id`, `school_id`, `title` (≤ 160), `detail` (≤ 2,000)</li><li>`assigned_by_membership_id`, `assignee_membership_id`</li><li>`due_on`, `status` (`OPEN`, `IN_PROGRESS`, `DONE`, `CANCELLED`)</li><li>timestamps</li></ul> |
| `leadership_task_entries` | Append-only task history. | `id`, `school_id`, `task_id`, `kind`, `note` (≤ 1,000), `author_membership_id`, `created_at`. |
| `leadership_matters` | A matter raised between the Deputy and the Headteacher. | `id`, `school_id`, `subject` (≤ 160), `raised_by_membership_id`, `status` (`OPEN`, `RESPONDED`, `CLOSED`), timestamps. |
| `leadership_matter_entries` | Append-only matter history. | `id`, `school_id`, `matter_id`, `body` (≤ 2,000), `author_membership_id`, `created_at`. |

**Delegated tasks section.** The "Outstanding delegated tasks" section of a
report links to the author's open `leadership_tasks`. The server lists them
from the task table; the Deputy does not retype them.

## 5. Workflow

```text
Report:  DRAFT ──submit──▶ SUBMITTED ──respond──▶ SUBMITTED
                          SUBMITTED ──request follow-up──▶ FOLLOW_UP_REQUESTED
         FOLLOW_UP_REQUESTED ──provide follow-up──▶ SUBMITTED
         SUBMITTED ──close──▶ CLOSED
Task:    OPEN ──start──▶ IN_PROGRESS ──complete──▶ DONE;  OPEN/IN_PROGRESS ──cancel──▶ CANCELLED
```

**Who may act on a report:**

- Only the author may edit or submit a draft.
- Only the author may provide follow-up.
- A holder of the review key may respond, request follow-up and close.

**Who may act on a task:**

- Only the assigner, or a holder of the assign key, may cancel.
- The assignee starts and completes.
- Nobody may assign a task to themselves.
- An assignee must hold an active school-wide grant in the same school.

## 6. Proposed permissions (none registered or granted)

| Key | Allows | Headteacher | Deputy |
|---|---|---|---|
| `leadership.reports.submit` | Create, edit and submit own drafts; read own reports; provide follow-up. | No | Yes |
| `leadership.reports.review` | Read submitted reports; respond, request follow-up, close. | Yes | No |
| `leadership.tasks.assign` | Assign, edit and cancel tasks. | Yes | No |
| `leadership.tasks.work` | Read assigned tasks; start, add notes, complete. | No | Yes |
| `leadership.matters.raise` | Raise a matter and read own matters. | Yes | Yes |
| `leadership.matters.respond` | Respond to and close matters addressed to them. | Yes | Yes |

**Authorization is by permission, never by the presentation role key.**
TD-1 role context remains presentation only.

**Effect on the Headteacher baseline.** The Headteacher's T1 baseline is 12
read-only keys. Adding the review, assign, raise and respond keys amends T1,
which needs the owner's confirmation.

### Routes (sketch, under `/api/v1/schools/{schoolId}`)

| Method and path | Permission |
|---|---|
| `GET/POST /leadership/reports`, `PATCH /leadership/reports/{id}` (draft only), `POST /leadership/reports/{id}/submit` | `leadership.reports.submit` (own reports only) |
| `GET /leadership/reports?status=` (submitted only), `POST /leadership/reports/{id}/entries` | `leadership.reports.review`; `FOLLOW_UP_PROVIDED` requires the author |
| `GET/POST /leadership/tasks`, `POST /leadership/tasks/{id}/entries` | per §6 |
| `GET/POST /leadership/matters`, `POST /leadership/matters/{id}/entries` | per §6 |

## 7. Security requirements

- **School isolation.** Composite foreign keys on every reference, and
  `schoolId` treated as a selector only.
- **School-wide grants only.** Branch-only grants never authorize these
  routes (M7). Branch reporting is not in v1.
- **No disclosure.** Out-of-scope or other authors' drafts return `404`.
  `409` responses carry no IDs or content.
- **Audit.** Every create, submit, entry, task change and matter entry is
  audited. Audit metadata never includes body text.
- **Separation from other surfaces.** No notifications in v1. No Owner
  access to Deputy reports unless the owner decides otherwise. No exports.
- **Prerequisite.** None of this is usable until the Deputy and Headteacher
  roles can be provisioned (TD-3 gates G1–G3).

## 8. Decisions needed

| # | Decision | Recommended |
|---|---|---|
| D1 | Authority: joint approval, or a recorded delegation | Joint approval |
| D2 | The seven tables in §4 and their migration | Approve after Developer A review |
| D3 | The six keys in §6 (exception to M3), and amending the Headteacher's T1 baseline | Approve; no grants until TD-3 gates G1–G3 |
| D4 | Authorization by permission (as proposed), not by role key | Yes |
| D5 | Whether the School Owner may read Deputy reports | No in v1 |
| D6 | Text limits and the figures snapshot content | As in §4; counts only |
| D7 | Notifications for submissions and follow-up | Not in v1 |

## 9. Tests required when implemented

**Authorization**

- Each route denies without its key.
- The Deputy cannot review, assign or close reports.
- The Headteacher cannot edit a Deputy draft or provide follow-up.
- Self-assignment of a task is rejected.
- Branch-only grants are denied.
- Out-of-scope reads return `404`.

**Workflow**

- Allowed and forbidden transitions.
- Submitted reports are immutable.
- History is append-only.
- Idempotent submission, and concurrent submit or close is serialized.

**Privacy**

- The figures snapshot contains counts only.
- Audit metadata contains no body text.

**Isolation**

Database-backed tests with two schools and branch grants. This is
Developer A's area.
