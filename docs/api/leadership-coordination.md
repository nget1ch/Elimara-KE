# Leadership coordination API (TD-9 Stage 1)

**Status.** Implemented under delegation
[TD-9](../workflows/collaboration.md#td-9-deputy-headteacher-portal-delegation),
active from 2026-11-19 on the system owner's authorization. This is not joint
approval: Developer A has not reviewed it, and TD-9's review condition applies.

- **Design:** [`../architecture/deputy-headteacher-reporting-proposal.md`](../architecture/deputy-headteacher-reporting-proposal.md).
- **Migration:** `20261119120000_leadership_reporting_tasks_matters`, applied to
  the disposable database only.
- **Permissions:** no permission is granted to any role, and no user is
  provisioned.

This API covers:

- **Reports.** The Deputy Headteacher reports to the Headteacher, who reviews
  them, responds and requests follow-up.
- **Delegated tasks.** The Headteacher delegates tasks, and the assignee works
  them.
- **Matters.** Either party raises a matter with the other.

## 1. Security

- **Common route checks.** Every route is under
  `/api/v1/schools/{schoolId}/leadership`. Each route:
  - requires authentication and an active school membership;
  - requires at least one permission listed for it;
  - requires the existing CSRF header on mutations.
- **School-wide grants only.** Permissions come from the caller's school-wide
  grants only, so a branch-only grant authorizes nothing here.
- **Record-level rules.** The store enforces these with the caller's
  permissions (`packages/database/src/leadership-rules.ts`):
  - only the author sees or edits their drafts;
  - reviewers see submitted reports only;
  - nobody reviews their own report;
  - only the assignee starts or completes a task, and only an assigner
    cancels or edits it;
  - only the two parties see a matter, and only the person it is addressed to
    can close it.
- **Non-disclosure.** A record that is missing, in another school, or not
  visible to the caller returns `404 RECORD_NOT_FOUND`. A visible record with
  a forbidden action returns `403 FORBIDDEN`.
- **School isolation.** Every reference is a composite `(school_id, …)`
  foreign key. CHECK constraints reject self-assignment, a matter addressed to
  its raiser, reversed periods, blank text, and a submitted report without a
  submission time.
- **Concurrency.** Changes lock the record row (`SELECT … FOR UPDATE`), so
  concurrent submits, reviews and task actions are serialized. A second
  submission returns `409 INVALID_STATE`.
- **Audit.** Every create, update, submission and entry writes a security
  audit event. Its metadata holds the resource ID, entry kind and resulting
  status, never free text.
- **Notifications.** None are sent. Nothing here appears in management
  reports, exports, or the student and parent portals.

## 2. Permissions

| Key | Allows | Proposed holder (not granted) |
| --- | --- | --- |
| `leadership.reports.submit` | Create, edit and submit own drafts; read own reports; provide follow-up. | Deputy Headteacher |
| `leadership.reports.review` | Read submitted reports; respond, request follow-up, close. | Headteacher |
| `leadership.tasks.assign` | Assign, edit and cancel tasks; read all tasks. | Headteacher |
| `leadership.tasks.work` | Read own tasks; start, note, complete. | Deputy Headteacher |
| `leadership.matters.raise` | Raise matters; read and add to own matters. | Both |
| `leadership.matters.respond` | Respond to and close matters addressed to oneself. | Both |

## 3. Reports

| Method and path | Permission | Behaviour |
| --- | --- | --- |
| `GET /reports?scope=mine&status&limit&offset` | `leadership.reports.submit` | The caller's own reports, drafts included. |
| `GET /reports?scope=submitted&status&limit&offset` | `leadership.reports.review` | Non-draft reports in the school. |
| `POST /reports` | `leadership.reports.submit` | Create a draft. |
| `GET /reports/{reportId}` | submit or review | Read one report, subject to the visibility rules. |
| `PATCH /reports/{reportId}` | `leadership.reports.submit` | Replace a draft. Author only. A submitted report returns `409 INVALID_STATE`. |
| `POST /reports/{reportId}/submit` | `leadership.reports.submit` | Submit a draft and capture its figures. Author only. |
| `POST /reports/{reportId}/entries` | submit or review | Add a review entry (see the lifecycle below). |

**Report body** (`POST` and `PATCH`):

```json
{
  "academicYearId": null,
  "termId": null,
  "periodFrom": "2026-11-09",
  "periodTo": "2026-11-13",
  "supersedesReportId": null,
  "sections": {
    "ACADEMIC": "…",
    "STAFF": "…",
    "ATTENDANCE_WELFARE": "…",
    "DISCIPLINE": "…",
    "TIMETABLE_ACTIVITIES": "…",
    "DELEGATED_TASKS": "…",
    "CONCERNS_RECOMMENDATIONS": "…"
  }
}
```

**Body rules:**

- **Sections.** Each section is optional, at most 4,000 characters; blank
  sections are not stored.
- **Period.** `periodFrom ≤ periodTo`, spanning at most 366 days.
- **Term.** A term needs its academic year, and both must be in the school.
- **Superseding.** `supersedesReportId` must be one of the author's own
  submitted reports.
- **No other fields.** Unknown fields are rejected, including `figures`.

**Entry body:** `{ "kind": "RESPONSE" | "FOLLOW_UP_REQUESTED" | "FOLLOW_UP_PROVIDED" | "CLOSED", "body": "…" | null }`.
Text is at most 2,000 characters and is required except for `CLOSED`.

**Lifecycle:**

```text
DRAFT ─submit (author)─▶ SUBMITTED ─RESPONSE (reviewer)─▶ SUBMITTED
SUBMITTED ─FOLLOW_UP_REQUESTED (reviewer)─▶ FOLLOW_UP_REQUESTED ─FOLLOW_UP_PROVIDED (author)─▶ SUBMITTED
SUBMITTED | FOLLOW_UP_REQUESTED ─CLOSED (reviewer)─▶ CLOSED
```

**Figures.** These are server-built at submission and never accepted from the
client. They contain counts only:

- **Always:** the author's open delegated tasks, as counts plus the task id,
  title, status and due date.
- **With `attendance.register.read`:** student and staff daily attendance
  counts for the period.
- **With `assessments.read` and a linked term:** assessment counts by status
  for that term.

Figures are never recomputed. Report responses include `figures` and
`outstandingTasks`: live tasks for drafts, and the submission snapshot
afterwards.

## 4. Delegated tasks

| Method and path | Permission | Behaviour |
| --- | --- | --- |
| `GET /tasks?scope=mine&status` | `leadership.tasks.work` | Tasks assigned to the caller. |
| `GET /tasks?scope=all&status` | `leadership.tasks.assign` | All tasks in the school. |
| `GET /tasks/assignees` | `leadership.tasks.assign` | Active members, other than the caller, holding `leadership.tasks.work` through a school-wide grant. |
| `POST /tasks` | `leadership.tasks.assign` | `{ title ≤160, detail ≤2000?, assigneeMembershipId, dueOn? }`. Self-assignment returns `400 SELF_ASSIGNMENT`; an ineligible assignee returns `400 INVALID_RELATIONSHIP`. |
| `GET /tasks/{taskId}` | assign or work | Read one task with its history. |
| `PATCH /tasks/{taskId}` | `leadership.tasks.assign` | Edit the title, detail or due date of an open task. |
| `POST /tasks/{taskId}/entries` | assign or work | `{ action: START \| NOTE \| COMPLETE \| CANCEL, note ≤1000? }`. |

**Task actions:**

- `START` and `COMPLETE` are for the assignee only.
- `CANCEL` is for assigners only.
- `NOTE` is for either, and needs text.
- Finished or cancelled tasks return `409 INVALID_STATE`.

History entries are `ASSIGNED`, `EDITED`, `STARTED`, `NOTE`, `COMPLETED` and
`CANCELLED`.

## 5. Matters

| Method and path | Permission | Behaviour |
| --- | --- | --- |
| `GET /matters?status` | raise or respond | Matters the caller raised (with raise) or receives (with respond). |
| `GET /matters/recipients` | `leadership.matters.raise` | Active members, other than the caller, holding `leadership.matters.respond` through a school-wide grant. |
| `POST /matters` | `leadership.matters.raise` | `{ subject ≤160, body ≤2000, addressedToMembershipId }`. |
| `GET /matters/{matterId}` | raise or respond | The two parties only. |
| `POST /matters/{matterId}/entries` | raise or respond | `{ body ≤2000, close?: boolean }`. |

**Matter entries:**

- **Addressee:** a reply sets `RESPONDED`, or `CLOSED` when `close` is true.
- **Raiser:** a reply sets `OPEN` again. The raiser cannot close.
- **Closed matters:** further entries return `409 INVALID_STATE`.

## 6. Responses

- **Envelope.** The existing `{ "data": … }` envelope; lists add
  `meta: { limit, offset, total }`.
- **Formats.** Dates are `YYYY-MM-DD`; timestamps are ISO 8601.
- **People.** Members appear as `{ membershipId, name }`. The name comes from
  the staff profile when one exists, otherwise the account email.
- **Viewer flags.** Records carry presentation-only flags (`viewerIsAuthor`,
  `viewerIsAssignee`, `viewerIsRaiser`, `viewerIsAddressee`). They decide which
  controls to show; they authorize nothing.

## 7. Frontend

`/leadership-coordination` (navigation item "Leadership coordination") shows
each tab only with its permissions. A privacy note asks users not to include
student names, safeguarding, disciplinary or staff HR details.

The Deputy and Headteacher dashboards link to it:

- **Delegated tasks card:** links to it when `leadership.tasks.work` is held.
- **Headteacher briefing card:** links to it when
  `leadership.reports.submit` or `leadership.matters.raise` is held.

## 8. Clarifications made during implementation

1. **`addressed_to_membership_id` on matters.** Proposal §6 says matters are
   "addressed to" a person, so the table records the addressee. Matter
   entries carry `closes_matter`.
2. **Task history kinds.** These were left open in the proposal. They are
   `ASSIGNED`, `EDITED`, `STARTED`, `NOTE`, `COMPLETED` and `CANCELLED`.
3. **Delegated tasks section.** It is snapshotted into `figures` at
   submission, so a submitted report stays immutable.
4. **Eligibility of assignees and recipients.** An assignee or recipient must
   hold the matching key through an active, school-wide grant. Proposal §5
   asked only for "an active school-wide grant"; this is narrower.
5. **Viewer flags.** These were added for presentation only.

## 9. Not included

- Notifications.
- Owner access to Deputy reports.
- Exports.
- Attachments.
- Branch-scoped reporting.
- Deleting any record.
- Role grants or provisioning (TD-3 gates G1–G3 still apply).
- The CI integration test list was not changed. The new database suite is
  `test/integration/leadership-coordination.integration.test.ts`.
