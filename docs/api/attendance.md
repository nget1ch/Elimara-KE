# Attendance API

**Phase 06 API proposal.** Review with the frontend developer before treating
the DTOs as a shared contract. The matching OpenAPI paths and schemas are in
[`attendance-timetable.openapi.yaml`](attendance-timetable.openapi.yaml).
No frontend or `packages/shared` code is changed.

All routes are under `/api/v1/schools/{schoolId}`. The school selector is
checked against the authenticated user's active membership; records and
relationships are additionally scoped by `schoolId` in the persistence layer
and by composite database foreign keys.

## Permissions

These permission keys are definitions only. The Phase 06 migration does not
grant them to any role.

| Permission | Allowed operations |
| --- | --- |
| `attendance.register.read` | List reasons, registers and records; read summary aggregates. |
| `attendance.register.manage` | Configure absence reasons; create registers and records; finalize registers. |
| `attendance.register.correct` | Correct an existing record in an open or finalized register. Every correction records before/after values and an audit event. |

Mutations require the existing CSRF header. Denial is server-enforced.

## Statuses and register rules

- Supported statuses are exactly `PRESENT`, `ABSENT`, `LATE`, and
  `EARLY_DEPARTURE`. Other values fail request validation.
- An `ABSENT` record may include a school-configured `reasonId`; a reason is
  optional and cannot be attached to another status. Reasons are deactivated,
  not deleted, so prior records remain attributable.
- `LATE` requires an `arrivalAt` local time (`HH:mm`); other statuses reject
  that field. `EARLY_DEPARTURE` requires `departureAt`; other statuses reject
  it.
- Registers are `OPEN` on creation and transition once to `FINALIZED`.
  Finalization prevents additions. Corrections use the separate
  `attendance.register.correct` permission and remain possible after
  finalization. Every correction is transactionally written with a revision
  snapshot and security-audit event.
- A student must have an active placement in the register's school, year,
  class, and (when selected) stream. Staff attendance requires an active staff
  profile in the same school.
- A register date must be inside its active academic year. Lesson registers
  must target a published timetable lesson whose weekday, year, class, and
  stream match the register.
- Partial unique indexes prevent duplicate daily class/stream registers,
  duplicate lesson registers for the same date, and duplicate staff daily
  registers. A record is unique per attendee per register.
- Attendance summary aggregates existing marks only. It does not infer
  missing marks or calculate penalties.

## Routes

| Method and path | Permission | Behavior |
| --- | --- | --- |
| `GET /attendance/reasons` | `attendance.register.read` | List active absence reasons. |
| `POST /attendance/reasons` | `attendance.register.manage` | Create `{ "name": "Medical" }`. |
| `POST /attendance/reasons/{reasonId}/deactivate` | `attendance.register.manage` | Retain historical reason references. |
| `GET /attendance/registers?from=&to=&type=&classId=&limit=25&offset=0` | `attendance.register.read` | Bounded list; date bounds are inclusive. |
| `POST /attendance/registers` | `attendance.register.manage` | Create a student daily, student lesson, or staff daily register. |
| `GET /attendance/registers/{registerId}/records` | `attendance.register.read` | List marked records in the school-scoped register. |
| `POST /attendance/registers/{registerId}/records` | `attendance.register.manage` | Add one attendee record. Duplicate attendee keys return `409 DUPLICATE`. |
| `PATCH /attendance/registers/{registerId}/records/{recordId}` | `attendance.register.correct` | Correct status, reason, or time; attendee identity cannot be changed. |
| `POST /attendance/registers/{registerId}/finalize` | `attendance.register.manage` | Finalize an open register; finalization is terminal. |
| `GET /attendance/summary?from=YYYY-MM-DD&to=YYYY-MM-DD&type=&classId=` | `attendance.register.read` | Count records grouped by date and status; maximum range is 366 calendar days. |

Create-register request:

```json
{
  "academicYearId": "b7c03023-6909-4ca9-81d7-b7e9e66b4ca5",
  "date": "2026-10-19",
  "type": "STUDENT_DAILY",
  "classId": "c7c03023-6909-4ca9-81d7-b7e9e66b4ca5",
  "streamId": "d7c03023-6909-4ca9-81d7-b7e9e66b4ca5"
}
```

For `STUDENT_LESSON`, include the class and `timetableLessonId`; `streamId`
must exactly match the lesson. For `STAFF_DAILY`, omit class, stream, and
lesson fields. Successful mutations use `{ "data": ... }`; lists use the
existing `{ "data": [], "meta": { "limit": 25, "offset": 0, "total": 0 } }`
envelope where pagination applies. Date-only values are `YYYY-MM-DD` and
times are local school wall-clock `HH:mm`.

Relevant errors include `401 UNAUTHENTICATED`, `403 FORBIDDEN`,
`404 SCHOOL_NOT_FOUND` / `RECORD_NOT_FOUND`, `400 VALIDATION_FAILED` /
`INVALID_RELATIONSHIP`, and `409 DUPLICATE` / `REGISTER_FINALIZED`.

## Repeated-absence follow-up (TD-9 Stage 3a)

Added on 2026-11-19 under delegation TD-9, on the system owner's decision.
This is not joint approval: Developer A has not reviewed it. It is an
attendance follow-up list, **not** a welfare or disciplinary finding. It never
returns absence reasons, dates of birth or guardian details, and it creates no
records.

### Rule

A student is listed when they are marked `ABSENT` on student daily registers
on at least `absentDaysThreshold` distinct school days among the school's
most recent `windowSchoolDays` school days, up to `asOf`.

- **Default:** 3 absent school days within 20 school days. It applies until a
  school saves its own setting.
- **School day:** a Monday-to-Friday date on which the school took at least
  one student daily register, inside an active term when the school has
  active terms.
  - Weekends never count.
  - Holidays and other non-school days drop out because no register is taken
    on them; Elimara has no school calendar yet.
  - Dates are searched up to 366 days back.
- **Which marks count:** only `ABSENT`. `LATE`, `EARLY_DEPARTURE` and
  `PRESENT` never count, and neither do lesson or staff registers. Several
  daily registers on the same date count as one day.
- **Which students:** only students with `ACTIVE` status, identified by
  their current placement.

### Routes

| Method and path | Permission | Behaviour |
| --- | --- | --- |
| `GET /attendance/follow-up-setting` | `attendance.register.read` or `school.profile.read` | `{ absentDaysThreshold, windowSchoolDays, isDefault, updatedAt }`. |
| `PUT /attendance/follow-up-setting` | `school.profile.update` | Body `{ absentDaysThreshold, windowSchoolDays }`. Bounds are enforced by the API and by CHECK constraints (`400` otherwise). Writes an audit event holding the two numbers. |
| `GET /attendance/repeated-absence?asOf=&classId=&limit=&offset=` | `attendance.register.read` **and** `students.profile.read`, from school-wide grants | Listed students. Optional `classId` filters by current placement. `asOf` defaults to the server's UTC date. |
| `GET /branches/{branchId}/attendance/repeated-absence` | Both keys on that exact branch | Only students whose current placement is in the branch. A school-wide grant does not authorize this route, and a branch grant does not authorize the school-wide route. |

**Setting bounds:** the window is 5 to 60 school days, and the threshold at
least 1 and no more than the window.

**Pagination:** `limit` is 1 to 100 (default 50), plus `offset`.

**Response:** each item is:

```json
{
  "student": { "id": "…", "admissionNumber": "…", "givenName": "…", "familyName": "…" },
  "classId": "…",
  "className": "…",
  "branchId": null,
  "absentDays": 3,
  "absentDates": ["YYYY-MM-DD", "…"]
}
```

`meta` adds `setting` and `window`:

```json
{ "from": "…", "to": "…", "schoolDays": 20, "complete": true }
```

`complete` is false when fewer school days exist than the window. Items are
ordered by days absent, then family name.

**Storage:** the table `attendance_follow_up_settings` holds one optional row
per school. It was added by migration
`20261119170000_attendance_follow_up_settings`. No permission was added and
nothing is granted.

## Not included

No absence penalties, alerts, notifications, guardian
access, automatic register population, attendance-device integration, or
platform-level access is implemented. Daily staff attendance is school-wide;
staff lesson attendance is not included. Role grants, branch-specific
permissions, and record-retention rules remain unapproved.
