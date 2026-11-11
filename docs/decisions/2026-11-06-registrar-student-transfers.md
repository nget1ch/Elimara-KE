# Registrar student transfer management

**Status:** Approved for implementation.  
**Approval record:** The project owner confirmed joint frontend/backend approval
of the API contract, data model, and cross-module implementation on
2026-11-06.  
**Scope:** Internal same-school branch/class/stream/year transfers and
inter-school outgoing/incoming transfers. This does not authorize role grants,
historical record handover, or public endpoints.

## Decisions

- Internal transfers retain the original placement, close it on the effective
  date, and add a new placement. A partial unique database index enforces at
  most one current placement per student and academic year while allowing
  same-year history.
- Existing placements have no branch assignment. Preserve them with
  `branchId = NULL`; do not infer or backfill branches. The source branch is
  derived from the source placement, not duplicated on the transfer. A transfer
  may assign an explicit destination branch. Source and destination branch
  permissions are checked independently; an unassigned placement requires the
  corresponding school-scoped permission.
- Inter-school requests are source-created and source-approved. The destination
  reviews the incoming request and chooses the receiving branch, academic year,
  class, and optional stream when accepting. No cross-school branch/class
  directory is exposed to the source.
- The source supplies a destination school UUID. The API validates the school
  without providing a school directory; errors do not disclose target-school
  data.
- Inter-school source completion is allowed only after destination acceptance.
  The source may cancel while pending or source-approved, but not after
  destination acceptance. Completion is not allowed before the effective date.
- Only completed outgoing transfers mark the source student `TRANSFERRED`.
  The destination record receives a new local admission number and links to the
  completed transfer. Its admission-application relation is nullable only for
  transfer-origin students; the database enforces exactly one of application
  origin or transfer origin.
- Destination views contain the transferred student's name, optional date of
  birth, source school name, reason, request status, and receiving placement.
  They do not contain source student, admission number, source placement, or
  source branch identifiers. Guardian links and prior finance, attendance,
  disciplinary, and academic records are not copied.
- Transfer transitions, student status changes, placement changes, receiving
  record creation, and audit events are committed transactionally. A locked
  transfer row and a partial unique index prevent duplicate completion and
  conflicting active requests.
- Transfer events belong to the transfer, which is independently related to
  its source and destination schools. Each event records whether it occurred
  on the source or destination side; it is not tenant-owned by either school.
  Authorized source- and destination-school transfer views can therefore read
  the same history without making destination events depend on source-school
  ownership.
- The permission catalog defines the dedicated transfer permission keys, but
  this change grants none of them to any role. Role assignment requires a
  separate approved decision.

## Migration and deployment

The additive migrations are
`20261104120000_registrar_student_transfers`,
`20261108120000_registrar_transfer_event_scope`,
`20261108140000_registrar_transfer_permissions`, and
`20261109120000_registrar_transfer_source_branch`. They must be reviewed and
applied only through the approved non-production deployment workflow before
enabling the feature. They preserve existing students and placements, leave
legacy placement branches NULL, make the admission-application link nullable
for transfer-origin records, and replace the placement-per-year unique index
with a partial unique index for current placements. The event migration
backfills source/destination event attribution before removing the generic
school owner column. The source-branch migration removes the duplicate transfer
field; source branch ownership remains on the source placement. No placement
backfill is required. The permission migration registers only the dedicated
permission definitions; it does not add rows to `school_role_permissions` or
grant access to any role.

Validate the new migration against a disposable PostgreSQL database before
deployment. Do not apply it to production as part of this implementation.
Transfer permissions remain ungranted; the workflow is unavailable until an
independent role-grant review is completed.
