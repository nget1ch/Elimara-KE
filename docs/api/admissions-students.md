# Admissions and student records API

**Phase:** Existing admissions/student records implementation plus the
approved Registrar transfer workflow. The transfer migration is new and
unapplied; no interfaces have been added to `packages/shared`.

## Security and permissions

Every route requires an authenticated user and active membership in the
requested school. `schoolId` is an untrusted selector, never proof of access.
The API checks the permission named in the route table for each request. The
Phase 04 migration does not seed role grants; an active membership without the
exact grant remains denied. Mutations require the session's CSRF cookie to
match the `X-CSRF-Token` header.

| Permission | Use |
| --- | --- |
| `admissions.application.read` | List or read applications and their potential-duplicate flag. |
| `admissions.application.create` | Create/edit drafts, submit, or withdraw applications. |
| `admissions.application.review` | Start review, accept, or reject applications. |
| `admissions.application.admit` | Convert an accepted application to student/guardian/placement records. |
| `students.profile.read` | List/read students, placement history, linked guardians, and profile history. |
| `students.profile.update` | Correct a student profile; the old profile is retained. |
| `students.profile.status` | Move an active student to a terminal status. |
| `guardians.profile.read` | List/read guardians and profile history. |
| `guardians.profile.manage` | Create or correct guardian profiles; the old profile is retained. |
| `students.guardian.manage` | Manage a student-guardian link. For a placed student, this permission is required on the exact current branch; when no branch is assigned, it is required at school scope. |
| `students.placement.manage` | Reserved for future placement operations; initial placement is created only through admission and requires `admissions.application.admit`. |
| `students.transfer.read` | Read transfer records and history at the explicitly granted school or branch scope. |
| `students.transfer.internal.initiate` | Initiate internal branch/class/stream/year transfers; source and destination branch grants are checked independently. |
| `students.transfer.internal.review` | Review internal transfer requests at the source branch. |
| `students.transfer.outgoing.initiate` | Initiate an inter-school outgoing transfer at the source branch. |
| `students.transfer.outgoing.review` | Approve or reject an outgoing transfer at the source branch. The user who initiated the transfer cannot approve it (TD-9 Stage 2). |
| `students.transfer.incoming.review` | Accept or reject an incoming transfer at the destination branch. |
| `students.transfer.complete` | Complete an approved transfer at the source branch; internal completion also checks the destination branch. |
| `students.transfer.cancel` | Cancel an eligible transfer at the source branch. |

Transfer permission definitions are present in the permission catalog but are
not granted to any role by this change. There is no Platform Super Admin
bypass for these school-level operations.
Guardian links do not create accounts or portal access. Public intake,
documents, exports, deletion, and public lookups are not implemented.

## Routes

`{schoolId}`, `{id}`, and `{guardianId}` are UUIDs. Lists accept `limit`
(default 25, 1–100), `offset` (default 0, maximum 1,000,000), and allowlisted
`sortBy` / `sortOrder` values. `q` is an optional case-insensitive substring
search. Responses use `{ "data": ... }`; paginated responses include
`meta: { limit, offset, total }`.

| Method and path | Required permission | Behavior |
| --- | --- | --- |
| `POST /schools/{schoolId}/admission-applications` | `admissions.application.create` | Create a staff-entered draft. Requires `Idempotency-Key` (max 100 chars), names, at least one guardian, and at least one contact method per new guardian. Same key and same request replays the original; same key and different request returns `409 IDEMPOTENCY_KEY_REUSED`. |
| `GET /schools/{schoolId}/admission-applications` | `admissions.application.read` | Paginated list; optional `status`, `q`; sort by `createdAt`, `updatedAt`, or `status`. |
| `GET /schools/{schoolId}/admission-applications/{id}` | `admissions.application.read` | Read one application and guardian snapshots. |
| `PATCH /schools/{schoolId}/admission-applications/{id}` | `admissions.application.create` | Replace draft applicant/guardian details; draft only. |
| `POST /schools/{schoolId}/admission-applications/{id}/transitions` | Depends on transition | Body `{"transition":"submit" \| "review" \| "accept" \| "reject" \| "withdraw"}`. Submit/withdraw require `admissions.application.create`; review/accept/reject require `admissions.application.review`. |
| `POST /schools/{schoolId}/admission-applications/{id}/admit` | `admissions.application.admit` | Body requires `academicYearId`, `classId`, optional `streamId`. Atomically creates the student, admission number, initial placement, guardian records/links, history, audit events, and marks the application admitted. Identical retries return the same student; conflicting placement retries return `409`. |
| `GET /schools/{schoolId}/students` | `students.profile.read` | Paginated list; optional status and search; sort by `admissionNumber`, `familyName`, or `createdAt`. |
| `GET /schools/{schoolId}/students/{id}` | `students.profile.read` | Read a school-scoped student profile. |
| `PATCH /schools/{schoolId}/students/{id}` | `students.profile.update` | Correct given/middle/family names or date of birth. At least one field is required; prior values are retained in profile history. |
| `POST /schools/{schoolId}/students/{id}/status` | `students.profile.status` | Body is `GRADUATED` or `WITHDRAWN`; `TRANSFERRED` is reserved for completed outgoing transfers. |
| `GET /schools/{schoolId}/students/{id}/profile-history` | `students.profile.read` | Read prior student profile snapshots, newest first; paginated. |
| `GET /schools/{schoolId}/students/{id}/guardians` | `students.profile.read` and `guardians.profile.read` | List linked guardians and each relationship's explicit authorized-access flag. |
| `GET /schools/{schoolId}/students/{id}/guardian-management-access` | `students.profile.read` | Return whether the caller can manage guardian links for this student's current branch, or school scope when unassigned. Used only to present authorized UI actions; mutations recheck access. |
| `POST /schools/{schoolId}/students/{id}/guardians` | `students.guardian.manage` at exact current branch, or school scope when unassigned | Link an existing same-school guardian, with relationship and access flag. Duplicate links conflict; the guardian may be linked to multiple students. |
| `PATCH /schools/{schoolId}/students/{id}/guardians/{guardianId}` | `students.guardian.manage` at exact current branch, or school scope when unassigned | Update relationship or revoke/restore authorized access. |
| `DELETE /schools/{schoolId}/students/{id}/guardians/{guardianId}` | `students.guardian.manage` at exact current branch, or school scope when unassigned | Remove only the relationship; the guardian and student records remain. The actor and request are audited. |
| `GET /schools/{schoolId}/students/{id}/placements` | `students.profile.read` | Read placement history, including nullable branch assignment. Admission creates the first placement. |
| `GET /schools/{schoolId}/student-transfers/branches` | Membership plus an applicable transfer grant | Returns active branch choices only when the caller has a transfer permission on that branch; school-level transfer read may view all branch names. Permission values are restricted to the caller's own transfer grants. |
| `GET /schools/{schoolId}/student-transfers` | `students.transfer.read` at school scope | Paginated source/target school records; optional `type`, `status`, and case-insensitive partial `q` over transfer names, source school name, or reason. Filtering applies before pagination and totals. |
| `GET /schools/{schoolId}/branches/{branchId}/student-transfers` | `students.transfer.read` on the exact branch | Same query contract, filtered to transfers involving that branch before pagination. A branch with `students.transfer.incoming.review` also sees approved incoming transfers that have not yet been assigned to a destination branch. |
| `GET /schools/{schoolId}/student-transfers/{id}` | `students.transfer.read` | Reads only records where the caller's school is source or destination. Destination responses omit source student, placement, and branch IDs. |
| `GET /schools/{schoolId}/branches/{branchId}/student-transfers/{id}` | `students.transfer.read` on the exact branch | Reads a record only if that exact branch participates; only that branch's details are returned. |
| `POST /schools/{schoolId}/student-transfers/internal` | `students.transfer.internal.initiate` | Requires an active source student/current placement and independently checks the exact source and destination branch. Body provides destination branch/year/class/optional stream, reason, and effective date. |
| `POST /schools/{schoolId}/student-transfers/outgoing` | `students.transfer.outgoing.initiate` | Starts a source-school request with destination school UUID, reason, and effective date. The UUID is validated without exposing a school directory; the destination assigns placement on acceptance. |
| `POST /schools/{schoolId}/student-transfers/{id}/internal-review` | `students.transfer.internal.review` | Source branch approves or rejects a pending internal request; rejection requires a reason. |
| `POST /schools/{schoolId}/student-transfers/{id}/outgoing-review` | `students.transfer.outgoing.review` | Source branch approves or rejects a pending outgoing request; rejection requires a reason. Approval by the user who initiated the transfer returns `403 SELF_APPROVAL_NOT_ALLOWED`, whatever permissions they hold (separation of duties, TD-9 Stage 2). |
| `POST /schools/{schoolId}/student-transfers/{id}/incoming-review` | `students.transfer.incoming.review` | Destination school independently accepts with its own branch/year/class/optional stream or rejects with a reason. |
| `POST /schools/{schoolId}/student-transfers/{id}/complete` | `students.transfer.complete` | Source completes only after approval, destination acceptance for inter-school requests, and the effective date. Placement/status/student creation is atomic. |
| `POST /schools/{schoolId}/student-transfers/{id}/cancel` | `students.transfer.cancel` | Source may cancel pending or approved transfers before destination acceptance; reason required. |
| `GET /schools/{schoolId}/guardians` | `guardians.profile.read` | Paginated school guardian search; sort by `familyName` or `createdAt`. |
| `POST /schools/{schoolId}/guardians` | `guardians.profile.manage` | Create a guardian with names and at least one contact method. |
| `GET /schools/{schoolId}/guardians/{guardianId}` | `guardians.profile.read` | Read one guardian profile. |
| `GET /schools/{schoolId}/guardians/{guardianId}/students` | `guardians.profile.read` and `students.profile.read` | List the guardian's linked students and relationship details, limited to this school. Each relationship includes whether the caller may manage it at the student's current branch. |
| `PATCH /schools/{schoolId}/guardians/{guardianId}` | `guardians.profile.manage` | Correct profile fields; at least one contact method must remain. Prior values are retained. |
| `GET /schools/{schoolId}/guardians/{guardianId}/profile-history` | `guardians.profile.read` | Read prior guardian snapshots, newest first; paginated. |

## Workflow and integrity rules

- Applications begin as `DRAFT`. Allowed progression is `SUBMITTED`,
  `UNDER_REVIEW`, `ACCEPTED`, and then separate admission to `ADMITTED`;
  `UNDER_REVIEW` may instead become `REJECTED`. Withdrawal is allowed before
  admission; rejected and withdrawn are terminal.
- Repeated equivalent transitions are idempotent. Other invalid transitions
  return `409 INVALID_TRANSITION`.
- Potential duplicates are flagged when given and family names match
  case-insensitively and, when supplied, the date of birth also matches. The
  flag is only for staff review; it does not block submission or admission.
- Admission number is `YYYY/NNN` (three-digit minimum, not a maximum), with
  `YYYY` from the academic year's start date. The school/year counter is
  locked and incremented in the same serializable transaction as admission.
  Numbers are unique within the school and selected academic year. Committed
  numbers are not reused. Exhaustion returns a conflict.
- Admission requires an active academic year and class in that year. Optional
  stream must be active and belong to that class. Existing placements retain
  `branchId = NULL`; no branch is inferred or backfilled.
- A placement change closes the old placement and adds a new one. The database
  permits at most one current placement per student/year while retaining
  same-year history. A partial unique index enforces this current-placement
  invariant.
- Internal transfers progress `PENDING -> APPROVED -> COMPLETED` or
  `REJECTED`/`CANCELLED`. Inter-school transfers progress through source
  approval, destination acceptance/rejection, then source completion. Source
  may cancel only before destination acceptance. Completion is not allowed
  before the effective date; all placement/status changes are transactional.
- Only completed outgoing transfers mark the source student `TRANSFERRED`.
  Completion creates a new destination student and admission number linked to
  the transfer; the destination does not receive the source student ID,
  admission number, guardian links, or historical finance/attendance/academic
  records. Admission application linkage is nullable only for transfer-origin
  students.
- Transfer events record actor, school side, timestamp, action, reason and
  request ID. School and branch access are independently enforced. IDs from
  another school return non-disclosing not-found errors.
- One student is created per application. Admissions do not create fee,
  attendance, or assessment records. Guardians can be linked to multiple
  students; each link's authorized-access flag is explicit and revocable.
- Student and guardian profile edits preserve the prior snapshot in a
  same-school revision table. Revision history accepts `limit` and `offset`
  using the common pagination bounds. Student status changes and application
  transitions have actor/request-linked history. Audit metadata avoids raw
  personal details.

## Example requests and responses

Create a draft:

```http
POST /api/v1/schools/4e5a10cf-542d-4299-b46c-274f4ef20629/admission-applications
Idempotency-Key: 8b12c2fe-admission-draft-2026-001
X-CSRF-Token: <session csrf token>
Content-Type: application/json
```

```json
{
  "givenName": "Amina",
  "middleName": null,
  "familyName": "Otieno",
  "dateOfBirth": "2017-03-14",
  "guardians": [
    {
      "givenName": "Grace",
      "familyName": "Otieno",
      "phone": "+254700000000",
      "relationship": "Parent",
      "authorizedAccess": true
    }
  ]
}
```

Admission returns:

```json
{
  "data": {
    "id": "d70749da-2427-4b6c-a166-1445a91c4e1f",
    "admissionNumber": "2026/001",
    "admissionYearId": "d56d6242-b5f9-45c7-81eb-0642562b01a2",
    "admissionApplicationId": "e5701583-d1c2-45b7-8629-dad0fe699e44",
    "givenName": "Amina",
    "middleName": null,
    "familyName": "Otieno",
    "dateOfBirth": "2017-03-14",
    "status": "ACTIVE",
    "createdAt": "2026-10-20T10:00:00.000Z",
    "updatedAt": "2026-10-20T10:00:00.000Z"
  },
  "meta": { "replayed": false }
}
```

Errors follow the shared API format:

```json
{
  "error": {
    "code": "INVALID_TRANSITION",
    "message": "The application cannot transition from its current status.",
    "requestId": "request-id"
  }
}
```

Other expected errors include `401 UNAUTHENTICATED`, `403 FORBIDDEN`, the
non-disclosing `404 SCHOOL_NOT_FOUND` / `404 RECORD_NOT_FOUND`,
`400 VALIDATION_FAILED`, `409 CONFIGURATION_CONFLICT`,
`409 IDEMPOTENCY_KEY_REUSED`, and `409 CONCURRENT_CHANGE`. No password,
session token, guardian contact, or student record is returned in an error.

## Integration status

The new Prisma migration is unapplied. Schema validation, package builds,
store-query tests, and fake-store HTTP tests are local checks. Applying the
migration, exercising partial indexes/foreign keys, and concurrent lifecycle
tests require an approved disposable non-production PostgreSQL database.
Transfer permission keys remain ungranted pending the separate role-assignment
decision.
