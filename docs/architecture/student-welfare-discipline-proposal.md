# Student welfare and conduct records — proposal

> **STATUS: PROPOSAL ONLY. NOT APPROVED. NOTHING HERE IS IMPLEMENTED.**
>
> Prepared 2026-11-19 for review by both developers and the project owner.
> No temporary delegation in
> [`collaboration.md`](../workflows/collaboration.md) covers this work, so it
> needs joint approval. Developer A has not reviewed it.
>
> It proposes new tables, permissions, API routes and access rules. None of
> them may be built until the decisions in §10 are recorded as approved.

Sources: [`database-design.md`](database-design.md) (planned entities);
[`authorization-model.md`](authorization-model.md);
[`school-leadership-roles-proposal.md`](school-leadership-roles-proposal.md)
§4.4 (M7, branch scope); [`rbac-redesign-design.md`](rbac-redesign-design.md);
[`../api/attendance.md`](../api/attendance.md);
[`../api/admissions-students.md`](../api/admissions-students.md);
[`../decisions/2026-11-06-registrar-student-transfers.md`](../decisions/2026-11-06-registrar-student-transfers.md).

Labels: **Existing** means present in the repository on 2026-11-19.
**Proposed** means not built and needing approval.

## 1. Goal

Let the Deputy Headteacher support the Headteacher on student welfare,
attendance and conduct:

1. monitor attendance and absenteeism;
2. identify repeated absence;
3. review welfare matters within an authorized scope;
4. record routine conduct incidents where the school allows it;
5. track follow-up actions;
6. escalate serious incidents to the Headteacher;
7. see the status of reported matters;
8. keep a record of decisions and actions.

Items 1 and 2 are served by existing data (§3). Items 3–8 need new records
and are the subject of this proposal.

## 2. Existing capabilities

| Area | Existing | Where |
|---|---|---|
| Student attendance | Daily and lesson registers; per-student records with status `PRESENT`, `ABSENT`, `LATE`, `EARLY_DEPARTURE` and an optional school-configured absence reason. Corrections are revisioned and audited. | `attendance.md` |
| Attendance rules | **None.** The API states there are no repeated-absence rules, alerts or notifications. | `attendance.md` "Not included" |
| Student records | Profile, placements (with nullable `branchId`), guardians, transfers. | `admissions-students.md` |
| Branch on records | Only placements and transfers carry a branch. Attendance registers and records do not. | `school-leadership-roles-proposal.md` §1 |
| Conduct, discipline, welfare, safeguarding | **None.** No table, permission, route or screen. | `schema.prisma`, `permissions-catalog.ts` |
| Health and boarding welfare | Listed as planned entities only: "Highly sensitive; separate permissions, minimum data, retention, and access audit are required before implementation." | `database-design.md` |
| Transfers | Disciplinary records are not copied to a receiving school. | Registrar transfer decision |

## 3. Built now, without new records (frontend only)

> **Update 2026-11-19 (TD-9 Stage 3a).** The server-side repeated-absence
> report in §7.3 is implemented, along with a school-set threshold (default
> 3 absent school days within 20). The Deputy section now uses it instead of
> reading registers in the browser. Contract: the "Repeated-absence follow-up"
> section of [`../api/attendance.md`](../api/attendance.md). No welfare,
> conduct or safeguarding record exists yet.

The Deputy dashboard has a read-only **Student attendance follow-up**
section, built only from existing endpoints and permissions:

- **Daily totals** from `GET /attendance/summary?type=STUDENT_DAILY`
  (`attendance.register.read`). Counts only; no student is identified.
- **Repeated absences**, run only when the user asks. It reads student daily
  registers and their records in the chosen period (`attendance.register.read`)
  and lists students absent on at least the chosen number of days. It needs
  `students.profile.read` as well. Without it, no record-level request is
  made.
- **Minimum data.** Only students absent on two or more days are looked up,
  and only their name and admission number are shown. Absence reason names
  are never requested or shown, since a reason such as "Medical" reveals
  health information. The view shows only whether a reason was recorded.
- **No writes and no sanctions.** Links to the Attendance and Students pages
  show "You can act" only when the matching manage permission is present.

**Limits of the frontend view.** These limits are why the server-side
query in §7.3 is proposed:

- It reads at most 300 registers and identifies at most 100 students, and it
  says so when a limit is reached.
- Attendance records carry no branch, so the view is school-wide only.
- The threshold is chosen by the user, because Elimara has no school-set
  attendance policy.

## 4. Principles

- **P1. Conduct and welfare are separate record types.** A conduct incident
  concerns what a student did. A welfare concern concerns the student's
  safety or wellbeing. Safeguarding details must never appear on a conduct
  record, and conduct permissions must never reveal welfare records.
- **P2. Routine versus serious is decided by school-configured categories,
  not by the person recording.** Each category has a fixed severity:
  `ROUTINE` or `SERIOUS`. A `SERIOUS` incident cannot be resolved by the
  recorder; it must be escalated.
- **P3. Elimara records decisions; it does not take them.** No outcome
  changes a student's status, placement, attendance or portal access. A
  suspension or expulsion is recorded as the decision made by the authority
  the school's policy and applicable law designate. It is not executed by
  the system and is not available to the Deputy.
- **P4. Append-only history.** Records are never edited in place or deleted
  in v1. Follow-ups, escalations, decisions and corrections are new entries.
- **P5. Server-enforced, school- and branch-scoped, fail-closed.** Every
  read and write is authorized on the server. The frontend only hides what
  the server would refuse.
- **P6. Minimum data and audited reads.** Short bounded text only, no
  attachments in v1. Every read of a welfare record is audited.

## 5. Proposed data model

All tables carry `school_id` and use composite foreign keys so that every
referenced student, membership, category and branch shares the school.
`branch_id` is copied from the student's current placement when the record
is created and does not change afterwards.

### 5.1 Conduct

| Table | Purpose | Key columns |
|---|---|---|
| `student_conduct_categories` | School-configured categories. | `id`, `school_id`, `name`, `severity` (`ROUTINE`/`SERIOUS`), `active`. Unique `(school_id, name)`. Deactivated, never deleted. |
| `student_conduct_incidents` | One incident about one student. | `id`, `school_id`, `branch_id` (nullable), `student_id`, `category_id`, `severity` (copied from the category at creation), `occurred_on`, `summary` (≤ 500 chars), `status`, `recorded_by_membership_id`, `assigned_to_membership_id` (nullable), `created_at`, `updated_at`. |
| `student_conduct_incident_entries` | Append-only history. | `id`, `school_id`, `incident_id`, `kind` (see §6.1), `note` (≤ 1,000 chars), `routine_action` (nullable enum; see §6.1), `decision_outcome` (nullable enum; Headteacher only), `author_membership_id`, `created_at`. |

### 5.2 Welfare

| Table | Purpose | Key columns |
|---|---|---|
| `student_welfare_concerns` | One concern about one student. | `id`, `school_id`, `branch_id` (nullable), `student_id`, `concern_type` (`ATTENDANCE`, `WELLBEING`, `SAFEGUARDING`), `summary` (≤ 500 chars), `status`, `raised_by_membership_id`, `handler_membership_id` (nullable), `created_at`, `updated_at`. |
| `student_welfare_concern_entries` | Append-only history. | `id`, `school_id`, `concern_id`, `kind`, `note` (≤ 1,000 chars), `author_membership_id`, `created_at`. |

An `ATTENDANCE` concern may reference the dates found by the repeated-absence
check (§3). It is the only link between attendance and welfare.

**Retention.** Retention periods for both record types must be set before
production use. That is a policy decision (§10, D9).

## 6. Proposed workflow

### 6.1 Conduct incidents

```text
OPEN ──follow-up──▶ OPEN
OPEN ──resolve (ROUTINE only)──▶ RESOLVED
OPEN ──escalate──▶ ESCALATED ──decide (Headteacher)──▶ DECIDED ──close──▶ CLOSED
RESOLVED / DECIDED ──correction note──▶ (same status; entry added)
```

Entry kinds are:

- `NOTE`
- `FOLLOW_UP` (an action taken, with an optional `due_on`)
- `GUARDIAN_CONTACTED`
- `RESOLVED`
- `ESCALATED` (requires a note)
- `DECISION` (Headteacher only)
- `CLOSED`
- `CORRECTION`

**Routine actions** are a closed list the recorder may choose when
resolving a `ROUTINE` incident:

- `VERBAL_GUIDANCE`
- `WRITTEN_WARNING`
- `GUARDIAN_MEETING`
- `RESTORATIVE_ACTION`
- `REFERRED_TO_COUNSELLING` (a referral only: it raises nothing visible to
  conduct readers)

The list is a proposal. Its final contents are decision D5.

**Decision outcomes** may be recorded only by a holder of
`conduct.decisions.record`:

- `NO_FURTHER_ACTION`
- `ROUTINE_ACTION_CONFIRMED`
- `SUSPENSION_RECOMMENDED`
- `SUSPENSION_DECIDED`
- `EXCLUSION_RECOMMENDED`
- `REFERRED_TO_BOARD`

They are records only (P3). Whether "decided" outcomes are allowed at all,
and who may record them, is decision D6.

**Serious incidents.** For a `SERIOUS` incident, the server rejects `RESOLVED`
and requires `ESCALATED` before any `DECISION`.

**Recording and resolving.** The recorder cannot be the only person to
resolve a `SERIOUS` incident. A Deputy may resolve a `ROUTINE` incident that
they recorded.

### 6.2 Welfare concerns

```text
RAISED ──assign handler──▶ IN_PROGRESS ──follow-up──▶ IN_PROGRESS
IN_PROGRESS ──escalate──▶ ESCALATED ──▶ IN_PROGRESS
IN_PROGRESS ──close (handler or lead)──▶ CLOSED
```

**`SAFEGUARDING` concerns are restricted.** They are visible only to:

- the person who raised the concern (their own summary and the current
  status, but not later entries);
- the assigned handler;
- holders of `welfare.safeguarding.manage` (the designated safeguarding lead).

Holding `welfare.concerns.read` does **not** reveal them.

## 7. Proposed permissions and API

### 7.1 Permission keys (proposed; none registered or granted)

| Key | Allows |
|---|---|
| `conduct.categories.manage` | Create and deactivate conduct categories. |
| `conduct.incidents.read` | Read conduct incidents and entries within the granted scope. |
| `conduct.incidents.record` | Record an incident; add `NOTE`, `FOLLOW_UP`, `GUARDIAN_CONTACTED`, `CORRECTION`; resolve a `ROUTINE` incident. |
| `conduct.incidents.escalate` | Escalate an incident to the Headteacher. |
| `conduct.decisions.record` | Record a `DECISION` and close an escalated incident. |
| `welfare.concerns.raise` | Raise a welfare concern and see its own concerns' status. |
| `welfare.concerns.read` | Read non-safeguarding concerns within scope. |
| `welfare.concerns.manage` | Handle, follow up, escalate and close non-safeguarding concerns. |
| `welfare.safeguarding.manage` | Read and handle `SAFEGUARDING` concerns. |
| `reports.welfare.summary.read` | Aggregate counts only, with no identities; for dashboards. |

### 7.2 Proposed role mapping (for decision D3)

| Key | Headteacher | Deputy Headteacher | Class Teacher (future) |
|---|---|---|---|
| `conduct.categories.manage` | Yes | No | No |
| `conduct.incidents.read` | Yes | Yes | Own classes only (needs TD-3 Class Teacher) |
| `conduct.incidents.record` | Yes | Yes | Yes |
| `conduct.incidents.escalate` | Yes | Yes | Yes |
| `conduct.decisions.record` | Yes | **No** | No |
| `welfare.concerns.raise` | Yes | Yes | Yes |
| `welfare.concerns.read` | Yes | Yes | No |
| `welfare.concerns.manage` | Yes | Yes | No |
| `welfare.safeguarding.manage` | Only if designated | Only if designated | No |
| `reports.welfare.summary.read` | Yes | Yes | No |

The Deputy never holds `conduct.decisions.record`, so cannot record
suspension, exclusion or any other decided outcome.

### 7.3 Routes (sketch, under `/api/v1/schools/{schoolId}`)

| Method and path | Permission |
|---|---|
| `GET/POST /conduct/categories`, `POST /conduct/categories/{id}/deactivate` | read: `conduct.incidents.read`; write: `conduct.categories.manage` |
| `GET /conduct/incidents?status&severity&studentId&from&to` | `conduct.incidents.read` |
| `POST /conduct/incidents` | `conduct.incidents.record` (Idempotency-Key) |
| `GET /conduct/incidents/{id}` | `conduct.incidents.read` |
| `POST /conduct/incidents/{id}/entries` | by kind, per §7.1 |
| `GET/POST /welfare/concerns`, `GET /welfare/concerns/{id}`, `POST /welfare/concerns/{id}/entries` | per §7.1; `SAFEGUARDING` filtered per §6.2 |
| `GET /reports/attendance/repeated-absence?from&to&minDays&classId` | `attendance.register.read` and `students.profile.read`; replaces the client-side check in §3 |
| `GET /reports/welfare/summary?from&to` | `reports.welfare.summary.read`; counts by status and severity only |

Conventions: the existing `{ data }` / `{ data, meta }` envelope, CSRF on
mutations, bounded pagination, `403 FORBIDDEN` and `404 RECORD_NOT_FOUND`.
A record outside the caller's scope returns `404`, so its existence is not
revealed.

## 8. Security and privacy requirements

- **S1. School isolation.** `schoolId` is a selector, never proof of
  access. Composite foreign keys apply to every reference.
- **S2. Branch isolation.** This follows M7: a branch grant authorizes only
  records whose `branch_id` is that branch, and a school-wide grant does not
  silently authorize branch-scoped routes. Records with a `null` branch need
  a school-scope grant.
- **S3. Restricted safeguarding.** `SAFEGUARDING` visibility follows §6.2
  and is enforced in the query, not by filtering afterwards.
- **S4. Audit.** Audit events record every create, entry, escalation,
  decision and category change, and every read of a welfare concern. Audit
  metadata carries IDs and kinds, never summary or note text.
- **S5. Excluded surfaces.** Notifications, management reports, exports,
  the student portal and the parent portal must not include conduct or
  welfare content. Only `reports.welfare.summary.read` aggregates may reach
  dashboards. Guardian visibility is out of scope for v1.
- **S6. No automatic consequences.** No record changes student status,
  placement, attendance, fees or access (P3).
- **S7. Transfers.** Records are not copied on transfer, as the transfer
  decision already requires.
- **S8. Bounded text.** Text is limited by length, stored as plain text and
  rendered escaped. There are no attachments in v1.

## 9. Required tests (when implemented)

**Authorization**

- every route denies without its key;
- the Deputy is denied `DECISION` entries;
- `RESOLVED` on a `SERIOUS` incident is rejected;
- a decision without escalation is rejected;
- a branch grant cannot read another branch's records;
- a school-wide grant does not authorize branch routes (M7);
- a school-wide grant without any branch permission cannot read
  branch-scoped records.

**Privacy**

- `SAFEGUARDING` concerns are invisible to `welfare.concerns.read` holders;
- the person who raised a concern sees status only;
- out-of-scope reads return `404`;
- audit metadata contains no free text;
- portals, reports and exports exclude these records.

**Workflow**

- allowed and forbidden transitions;
- history is append-only (no update or delete routes);
- idempotent creation;
- concurrent escalation and decision are serialized.

**School isolation**

A database-backed integration test with two schools. This is Developer A's
area.

**Frontend**

- action labels follow permissions;
- safeguarding is never shown without the key;
- no sanction controls appear for the Deputy.

## 10. Decisions needed

| # | Decision | Recommended |
|---|---|---|
| D1 | Authority: joint approval of both developers, or a new recorded delegation | Joint approval; touches database, permissions and privacy |
| D2 | Approve the five tables in §5 and their migration | Approve after Developer A review |
| D3 | Register the ten keys in §7.1 (exception to rule M3) and the role mapping in §7.2, including amending the T1 Headteacher baseline | Approve; no grants until TD-3 provisioning gates G1–G3 |
| D4 | Conduct and welfare kept as separate record types (P1) | Yes |
| D5 | The routine action list in §6.1 | Owner to confirm against school policy |
| D6 | Whether "decided" suspension or exclusion outcomes may be recorded at all, and by whom | Record recommendations only in v1; decided outcomes later |
| D7 | Who is the designated safeguarding lead, and whether the Deputy may hold it | School-designated, per membership |
| D8 | Branch snapshot on creation (S2) | Yes |
| D9 | Retention periods and the sensitive-read audit policy | Owner and privacy review before production |
| D10 | A server-side repeated-absence report (§7.3), and a school-configured threshold | Approve with Management Reports work |
| D11 | Relationship to the proposed Headteacher coordination "matters" | Keep separate; conduct and welfare need stricter access |

## 11. Not proposed

The following are not part of this proposal:

- automatic sanctions;
- penalties derived from attendance;
- alerts or notifications;
- guardian or student access;
- attachments;
- health records (already a separate planned entity);
- boarding welfare;
- counselling case notes;
- any AI classification.
