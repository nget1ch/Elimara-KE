# Role dashboard integration requirements

**For joint Developer A / Developer B review.** This document records the
current frontend integration needs; it does not approve role grants, API DTOs,
or routes. No role-specific dashboard is authorized by a URL, a page component,
or client-side permission filtering.

## Current integration boundary

- `GET /api/v1/auth/me` returns the minimal authenticated user.
- `GET /api/v1/auth/schools` returns the user's active school memberships as
  `{ id, name, permissions }`. It does not return school role identities,
  active-role selection, branch scope, or dashboard context. The frontend's
  `SchoolAccess` matches that shape.
- `GET /api/v1/schools/{schoolId}/access` returns the School Leadership Role
  Context: the reserved `school_owner_director` and `principal_headteacher`
  roles, held school-wide, plus a presentation-only `primaryRoleKey`. The
  contract is in
  [`school-leadership-roles-proposal.md`](../architecture/school-leadership-roles-proposal.md)
  §4.2. It was approved under temporary delegation TD-1 on 2026-11-06, which
  is not joint approval. The frontend uses it only to route the Owner/Director
  and Principal/Headteacher dashboards
  (`/leadership/owner-director`, `/leadership/principal-headteacher`). No
  other role dashboard is routed.
- `GET /api/v1/platform/access` verifies the separate Platform Super Admin
  control-plane assignment. Platform access does not imply school access.
- Existing school feature routes require their own server-side permission and
  membership checks. Permission visibility in the UI is not authorization.
- The school-role page components are internal integration points, except
  that the Owner/Director and Principal/Headteacher dashboards are routed
  behind verified server role context (see the `/schools/{schoolId}/access`
  bullet above). The router
  otherwise exposes the shared school workspace. The Platform Super Admin
  routes remain separate.

Role names below are requested dashboard labels, not an approved role
catalogue. The authorization model calls its listed roles blueprint roles,
not seeded grants. In particular, it lists `Bursar/Finance`, `Accountant/Auditor`,
and `HR/Admin`; it does not settle whether those correspond to the requested
`Accountant / Bursar` or `Registrar / Administrator` dashboards.

## Dashboard data and API status

“Implemented handler” means a backend route handler exists in the repository.
API documentation explicitly marked proposal/pending joint review is not
thereby an approved shared frontend contract. Listed permission keys are
backend-defined operations only; none imply a role grant.

| Dashboard | Existing data the frontend can reuse | Missing role context or data |
|---|---|---|
| **Platform Super Admin** | Separate platform access check at `GET /api/v1/platform/access`; platform overview, school, plan/subscription metadata, audit, and security views remain in the existing control plane. | No school-role mapping applies. Do not add school-data access or impersonation through this dashboard. |
| **School Owner / Director** | School student and admissions list totals; `GET /schools/{schoolId}/reports/dashboard` (attendance counts, assessment-completeness counts, finance summary); `GET /schools/{schoolId}/reports/staff`; existing Finance summary, fee structure, and account-list capabilities. Report routes have handlers; report DTO documentation is a Phase 10 proposal. Finance handler and Phase 08 contract proposal exist. | No Owner/Director role context or grants. The composite report does not return academic marks, grades, or performance averages. Recent activity is not a documented school-wide feed. |
| **Principal / Headteacher** | The same permission-gated school overview and report data; existing school academic configuration and assessment modules. Attendance, assessment, academic configuration, and reports have backend handlers and documented endpoint contracts/proposals. | No Principal/Headteacher role context or grants. Existing lists are school scoped, not a distinct principal scope. No supported performance-outcome summary or operational alert feed is documented. |
| **Registrar / Administrator** | `GET /schools/{schoolId}/admission-applications` supports status filters and list metadata; `GET /schools/{schoolId}/students` returns paginated school student records; `GET /schools/{schoolId}/guardians` and student-to-guardian reads exist behind their documented permissions. Admissions/student handlers exist; the Phase 04 document remains an implementation proposal pending database validation and joint frontend review. | No approved Registrar role/name or grants. Guardian directory and linked-guardian endpoints are school staff capabilities, not guardian portal access. |
| **Teacher** | Staff assignment history is documented at `GET /schools/{schoolId}/staff/{staffId}/assignments`; timetable APIs expose school/year timetable lessons; assessments enforce active staff assignment for `results.enter`; attendance supports class-filtered summary and registers. Backend handlers/contracts exist, with proposals requiring joint review. | No server-derived current teacher-to-staff identity and authorized assignment context for dashboard reads. Do not use a browser-selected `staffId` or school-wide class/lesson/student lists as the teacher's assignments. No approved teacher-scoped attendance roster/progress read. |
| **Accountant / Bursar** | Existing Finance page can use `GET /schools/{schoolId}/finance/reports/summary`, fee-structure list, and school account list, each under its exact finance permission. Finance handlers exist; Phase 08 API DTOs remain a proposal for joint review. | No approved role mapping. The current page does not provide payment/receipt listing or record, allocate, refund, adjust, or reconcile workflows. Backend finance routes for these operations exist, but each is separately permissioned and requires its defined verification, CSRF, and idempotency controls. |
| **Student** | A report-card endpoint exists at `GET /schools/{schoolId}/students/{studentId}/report-card`; school timetable and attendance APIs exist. The report-card and attendance/timetable contracts are proposals and are school-permission based. | No authenticated student's own profile identity or self-service authorization context. The report-card endpoint's client path `studentId` is not proof of self-ownership. No approved personal timetable, attendance, or student-targeted announcement contract. |
| **Parent / Guardian** | School staff APIs expose guardian records and student-guardian links, including a relationship access flag; these require school permissions. Generic in-app notifications are scoped to the authenticated user's own inbox. | No server-derived guardian identity-to-child list, guardian-scoped child reads, or approved linked-child access contract for attendance, results, finance, or announcements. School staff guardian APIs must not be repurposed as portal authorization. |
| **Librarian** | The existing school Library page supports catalog search/details, copy inventory and registration, active and returned loan history, issue/return/renew actions, and a bounded loan-summary report. Each request is school-context scoped and the UI gates capabilities on server-returned permission keys. The Library API remains pending joint frontend/backend contract review. | No approved Librarian-to-Library permission grants. The frontend has no borrower directory/identity lookup, circulation-policy or reservation UI, overdue-loan list/filter, lost/damaged workflow, or export. The documented report returns an overdue count only; the API defines no lost/damaged or export operation. Fine/payment integration and borrower self-service are explicitly deferred in the Library API. |

### Endpoint status notes

- Admissions, student/guardian, staff, attendance, timetable, assessment,
  reports, finance, and Library route handlers are present in `apps/api`.
  Their API documents have varying proposal/review status; see the linked
  documents below before treating DTOs as jointly approved contracts.
- Authentication documents the current memberships response and says no
  default school roles or permissions are seeded. It documents no role
  administration endpoint.
- Apart from the two leadership roles above, no documented or implemented
  endpoint returns school role identity, active
  role, teacher dashboard scope, student-self context, or guardian-linked
  child dashboard context. Do not invent paths or response fields for these.
- No permission names are proposed here. Consult each domain API document for
  its existing backend permission definitions; assignment of those permissions
  to roles remains a separate decision.

## Decisions requiring joint approval

1. **Role catalogue and grants:** settle exact role names, including Registrar /
   Administrator and Accountant / Bursar versus the blueprint names; decide
   fixed roles versus custom roles/templates; approve the action/resource
   permission matrix, grant and revocation workflow, and audit requirements.
   A permission definition is not a role grant.
2. **Multiple roles and active role:** decide whether a membership may hold
   multiple roles, whether role selection is needed, how the server resolves
   the effective context, and what the approved response exposes. The
   frontend must not infer an active role from a URL or local/browser storage.
3. **School and branch scope:** decide which roles and records are school-wide
   versus branch-limited, how scope inheritance and conflicts work, and how
   the server supplies and enforces that scope on every read and mutation.
4. **Teacher assignment scope:** define the authenticated-user-to-staff-profile
   resolution and server-authorized classes, subjects, timetable, roster,
   attendance, assessment, and student-progress reads. Decide how current and
   historical assignments are handled. Existing caller-supplied staff IDs do
   not establish authorization.
5. **Student self-service:** define how the authenticated user is securely
   linked to their student record and how personal timetable, attendance,
   results, and communication reads derive that record server-side. Do not
   treat a supplied student ID plus a school permission as a self-service
   grant.
6. **Guardian-to-child authorization:** define identity linking, eligible
   guardian relationships, access-flag semantics, revocation, multiple
   guardians/children, and server-scoped attendance, academics, finance, and
   communication reads. The existing link flag does not itself define a
   portal contract.
7. **Librarian access:** approve whether and which Library permissions map to
   Librarian, including any branch scope. Separately decide whether checkout,
   return, renewals, reservations, policy management, overdue lists, or fines
   belong in this dashboard. Do not assume all Library permissions belong to
   the role.
8. **Finance access and operations:** approve the finance role names and
   separate read, report, fee, account, payment, receipt, reconciliation,
   adjustment, refund, and charge permissions. Confirm which actions the
   frontend should expose and their review/verification requirements. Do not
   imply that a visible action is authorized or simulate successful finance
   mutations.
9. **Shared API contract and routing:** jointly approve any new dashboard
   context or personal-scope DTO, fields, endpoint semantics, errors, and
   OpenAPI/shared-type ownership. Then define how the frontend consumes that
   server-authorized context for routes and navigation. Keep Platform Super
   Admin in its separate control plane.

## Source documents

- [Authorization model](../architecture/authorization-model.md) and
  [architecture decisions](../architecture/decisions.md)
- [Authentication API](../api/authentication.md)
- [Admissions and student records API](../api/admissions-students.md)
- [Staff management API](../api/staff-management.md)
- [Attendance API](../api/attendance.md) and
  [timetable API](../api/timetable.md)
- [Assessments and results API](../api/assessments-results.md)
- [Reports API](../api/reports.md)
- [Finance API](../api/finance.md)
- [Library API](../api/library.md) and
  [notifications API](../api/notifications.md)

## Immediate review checklist

The following questions must be resolved before any role-specific dashboard UI,
URL routing, or client-side claim logic is treated as approved:

1. Confirm the final school-role catalogue, including the exact Registrar /
   Administrator and Accountant / Bursar naming decision.
2. Decide whether the system supports one active role per membership or multiple
   simultaneous roles with explicit server-side selection semantics.
3. Approve the backend contract for role-to-school and role-to-branch scope,
   including inheritance, precedence, and revocation behavior.
4. Verify the teacher identity and assignment binding model used to authorize
   class, subject, timetable, attendance, and assessment reads.
5. Approve the verified student and guardian identity-linking model for
   personal dashboard reads and delegated child access.
6. Confirm which Library permissions belong to the Librarian dashboard and which
   library workflows remain out of scope for the initial frontend.
7. Approve the finance action matrix and the server-side verification steps for
   reporting, adjustments, reconciliation, and payment events.
8. Agree on the server response contract for dashboard context and the exact
   rules for frontend navigation and access gates.

Until these items are approved, the frontend should continue using the shared
school workspace and the separate Platform Super Admin control plane only. Do
not route to a role page, infer a role from local storage, or treat a visible
UI element as proof of authorization.
