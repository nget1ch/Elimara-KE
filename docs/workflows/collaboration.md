# Collaboration workflow

## Initial ownership

| Area | Initial owner | Coordination |
| --- | --- | --- |
| `apps/api` and backend architecture | Developer A | Coordinate API or contract changes with Developer B |
| `packages/database` and database security | Developer A | Coordinate data-model changes that affect shared contracts |
| `apps/web` and frontend architecture/UI | Developer B | Coordinate API or contract changes with Developer A |
| `packages/shared` and shared contracts | Both developers | Obtain agreement from both before changing a contract |
| `docs/architecture` and decisions | Both developers | Get agreement before treating a new decision as approved |

These are initial boundaries. Developers may agree to feature-level ownership
later; record such changes before work crosses the existing boundaries.

## Coordinating changes

- Keep work scoped to the owned area and avoid editing unrelated modules.
- Discuss API shapes, shared types, and other cross-application contracts with
  both developers before changing them.
- Do not treat a unilateral code change as approval of a shared contract.
- When design choices are unresolved, document the options and obtain agreement
  before implementation rather than choosing silently.
- Keep changes reviewable and include relevant tests.

## Temporary delegations

A temporary delegation covers only the scope written in its record. Every
other rule in this document, and in `AGENTS.md`, continues to apply. A
delegation does not count as joint approval, and work done under it must say
which delegation it relies on.

### TD-1: School Leadership Role Context contract

| Field | Record |
| --- | --- |
| Status | **Active, temporary.** Recorded 2026-11-06. |
| Authorized by | The Elimara system owner, acting under their project-level governance authority as project maintainer. This is the same maintainer who recorded decisions M1–M12 in [`school-leadership-roles-proposal.md`](../architecture/school-leadership-roles-proposal.md). |
| Delegated to | The same system owner, as the delegated maintainer. |
| Basis | Authorized by the system owner alone. **Not jointly approved.** Developer A has not reviewed or approved this delegation, or anything decided under it. |
| Reason | Developer A is unavailable. The table above requires agreement from both developers for shared contracts and architecture decisions. The School Leadership Role Context contract blocks secure Owner/Director and Principal/Headteacher dashboard routing. |

**Decisions covered.** Under TD-1, the delegated maintainer may:

1. Review, and approve or reject, the School Leadership Role Context contract
   in §4.2 of the leadership proposal (§4.2.1–§4.2.6). It covers:
   - the additive `roles` and `presentation` fields on
     `GET /api/v1/schools/{schoolId}/access`;
   - their server guarantees;
   - the reserved keys `school_owner_director` and `principal_headteacher`
     as used in that response;
   - the landing-role precedence.

   These are proposal items T5, 3.5 and 3.6, and the key names from T4.
2. Approve corrections to §4.2 that narrow it, or that fix a defect found
   while implementing it. Each correction is recorded with its date in the
   proposal.
3. Authorize implementation of the approved contract, limited to the work
   listed in §4.2.8:
   - the identity store and `/schools/{schoolId}/access` handler changes in
     `apps/api` and `packages/database`, with no schema change;
   - the frontend integration in `apps/web`;
   - the matching update to `docs/api/authentication.md`;
   - adding the role-context integration test to the existing disposable CI
     PostgreSQL step.

**Conditions:**

- Approval of §4.2 must be recorded explicitly, with its date, in the
  proposal's §4.2.7 and approval record, citing TD-1. Until then §4.2 stays
  **proposed**.
- **Before implementation is treated as complete, it must include:**
  - **Security tests** for every §4.2.4 guarantee. These include:
    - another school's grants are excluded;
    - inactive memberships, users, schools and roles are excluded;
    - branch-limited grants are excluded;
    - non-reserved keys are not disclosed;
    - duplicate grants appear once;
    - client-supplied role values are ignored;
    - permissions are identical with or without roles and whatever the
      landing role;
    - the request fails closed when role context cannot be computed.
  - **API tests:** router and fake-store tests, plus an integration test
    against disposable CI PostgreSQL only, never hosted Neon.
  - **Frontend tests** for fetching, the provider, the mounted routes and
    the fail-closed states.
  - **Documentation updates:** `docs/api/authentication.md` and the
    proposal's status.
- TD-1 authorizes no migration, schema change, seed, new permission key,
  role creation, role grant, provisioning mechanism, credential flow or
  production data access. The §4.2 contract needs none of these.
- Changes stay reviewable and are reported as described in this document.
  Nothing is pushed or merged automatically.

**Outside TD-1.** These still need agreement from both developers, or a
separate delegation recorded here:

- the per-key permission baseline and the separate permission decisions
  (proposal T1, T2);
- any other effect of decisions M1–M12 as approved architecture;
- the dashboard finance-separation API change (T3);
- reserved-role creation, read-only enforcement and sync, beyond the key
  names (T4);
- first Owner provisioning and credential bootstrap (T7);
- end-to-end fixtures, tooling and CI changes other than the single
  role-context integration test (T8);
- any other API contract, `packages/shared`, database design, permission,
  role, platform authorization or security policy;
- changes to this collaboration policy, other than ending TD-1.

**Review condition.**

- TD-1 is temporary. It has no fixed end date and is reviewed when
  Developer A becomes available to work on the project again.
- From then on, no new approval may be given under TD-1.
- Developer A reviews the delegation and everything approved or implemented
  under it. Developer A may confirm it, or raise objections, which are
  resolved as normal changes by agreement between both developers.
- The system owner may revoke TD-1 earlier by recording that here.

**Consistency note.** `AGENTS.md` keeps approval from both developers as the
normal rule for shared contracts and architecture decisions. It now
recognizes an active, temporary delegation recorded here by the Elimara
system owner as the only exception, within that delegation's recorded scope.
It requires agents to check the delegation's status, authorization, scope
and conditions before relying on it. TD-1 is such a delegation, and this
note does not change TD-1's authorization, scope, conditions or review
condition.

### TD-2: Registrar Automatic Class Progression milestone

| Field | Record |
| --- | --- |
| Status | **Active, temporary.** Recorded 2026-11-08. |
| Authorized by | The Elimara project owner, acting under project-level governance authority. |
| Delegated to | The project owner, as the delegated maintainer. |
| Basis | Approved by the project owner alone because Developer A is unavailable. **Not jointly approved.** Developer A has not reviewed or agreed to this milestone or delegation. |
| Reason | The Registrar Automatic Class Progression milestone requires coordinated database, API, authorization, and frontend changes across the existing developer ownership boundary. |

**Scope.** Under TD-2, the delegated maintainer may make and record only the
minimum design decisions and implementation changes required for this
Automatic Class Progression milestone:

- School-owned mappings from a source class to its destination class in the
  next academic year. Progression runs automatically at the configured
  academic-year transition; class names, IDs, or assumed sequences must never
  be used to infer the mapping.
- System-driven progression of eligible active students, with no manual
  review or approval of each batch as the normal execution path. Preserve
  placement history and make each run idempotent. Exclude students with
  approved repeat or hold records, withdrawn, graduated, or transferred
  status, or unresolved placement exceptions.
- Audited repeat and hold exception records. An authorized user may record a
  student repeating the same class or, when justified, changing class.
  Records retain the previous and new placement, reason, actor, and effective
  academic period. Exception actions must be school- and branch-scoped.
- Outgoing inter-school transfers through the existing student transfer
  workflow only. A completed transfer removes the student from the source
  school's active population by the existing terminal status transition; it
  must not delete the student, academic history, placements, or audit records.
  This scope grants no authority to enrol a student at another school or
  review or approve incoming transfers.
- The database/schema and migration work, API contracts and handlers, and
  server-side authorization required for explicit mappings, exceptions,
  scheduled progression runs, outcomes, and the authorized outgoing-transfer
  actions.
- Registrar UI integration, focused API/database/frontend tests, and directly
  related API and workflow documentation.
- Strict school and branch isolation, transactional placement updates that
  preserve prior placement history, actor and audit attribution, eligibility
  revalidation, and protection from duplicate execution or stale placement
  state.

**Role and permission boundary.** The current repository has no exact
Deputy Headteacher role representation. `SchoolRole` has school-owned generic
keys and display names, and membership role grants may be school- or
branch-scoped. The reserved `principal_headteacher` leadership key means
Principal / Headteacher, not Deputy Headteacher; it must not be treated as an
alias. TD-2 does not authorize creating a role, key, alias, or role grant.

The existing permission keys required for the human actions in this scope are:

- `students.profile.read` to find/read students and placements;
- `students.placement.manage` for repeat and justified class-change
  operations. This key is currently documented as reserved and has no
  standalone placement-reassignment route;
- `academics.configuration.read` and `academics.configuration.manage` to
  inspect and manage school-owned progression mappings;
- `students.transfer.read`, `students.transfer.outgoing.initiate`,
  `students.transfer.outgoing.review`, and `students.transfer.complete` for
  the corresponding source-side outgoing-transfer steps. Require
  `students.transfer.cancel` only where cancellation is offered.

Every action must enforce the existing permission at the applicable school
or exact branch scope; branch scope must not be widened. Do not require or
grant `students.transfer.incoming.review` for this Deputy Headteacher scope.
Automatic progression is a system-driven operation, not a human batch
approval. Do not add `students.progression.prepare` or
`students.progression.approve`; use no human role grant to trigger a run.
The repository has no existing hold-approval contract or scheduled
progression/system-actor contract. The approver for hold exceptions and the
authorization mechanism for the scheduled runner therefore remain unresolved.
Before implementing those paths, obtain a separate decision if they cannot be
secured using existing approved authorization and execution contracts. Do not
invent a role, permission, service identity, or bypass.

Work must stay within the existing admissions/student-record, academic
configuration, and Registrar surfaces needed for this milestone. It may not
modify unrelated modules, add or widen permissions, grant permissions to any
role or user, change unrelated role access, or perform destination-school
enrolment or incoming-transfer review. No migration may be run against a
configured or production database; any database-backed validation must use a
designated disposable non-production database. TD-2 does not authorize
production configuration or service changes, commits, pushes, or merges.

**Conditions and review.**

- Identify implementation and decisions made under TD-2 as project-owner
  delegated work, not joint approval.
- Preserve existing data and placement history. Revalidate eligibility and
  current placement state immediately before execution, and fail safely on
  concurrent changes or partial failure.
- Add and run focused tests for eligibility/exclusions, explicit mappings,
  school/branch isolation, action authorization, idempotency, transaction
  rollback, and placement-history preservation before treating the milestone
  as complete.
- When Developer A becomes available, they review this delegation and all
  work performed under it. Developer A may confirm it or raise objections to
  be resolved through the normal collaboration process. The project owner may
  revoke TD-2 earlier by recording that here.

**Outside TD-2.** All other architecture, API contracts, schemas, permissions,
role grants, role administration, authorization policies, modules, and
production operations remain subject to the normal collaboration and approval
requirements. TD-2 grants no authority outside the Automatic Class Progression
milestone described above.

### TD-3: Nine-role RBAC redesign

| Field | Record |
| --- | --- |
| Status | **Active, temporary.** Recorded 2026-11-09. |
| Authorized by | The Elimara system owner, acting under project-level governance authority. |
| Delegated to | The project owner, as the delegated maintainer. |
| Basis | Project owner alone because Developer A is unavailable. **Not jointly approved.** Developer A has not reviewed or agreed to this delegation or anything decided under it. |
| Reason | The redesign crosses the developer ownership boundary and changes roles, permissions, schema, and API authorization. |

The reviewed design is
[`rbac-redesign-design.md`](../architecture/rbac-redesign-design.md).

**Scope.** Only the minimum design and implementation for:

- Reserved per-school role keys: `school_admin`, `principal_headteacher`
  (Headteacher), `deputy_headteacher`, `teacher`, `finance_officer`,
  `librarian`, `parent`, `student`. SUPER_ADMIN remains the separate platform
  plane and is never a school role.
- The per-role permission baseline in the reviewed design, using existing keys
  plus only `portal.self.read`, `portal.children.read`, and
  `school.accounts.manage`.
- Class Teacher as an audited, class- or stream-scoped responsibility of an
  active staff member holding `teacher`. Never a role.
- Optional account links on `students` and `guardians`, end-dating of
  student-guardian links, and server-derived teacher, student, and guardian
  context.
- A scoped authorization check within the existing permission system, and the
  personal read endpoints listed in the reviewed design.
- An idempotent, audited, drift-refusing script that provisions reserved roles
  and retires legacy roles through `school_roles.active`, run per school.
- School account creation, activation, and deactivation, and role assignment
  for the eight school roles, under the key `school.accounts.manage` and a
  fixed server-side matrix of which role may assign which. No self-assignment,
  no assignment outside the actor's school, and the last active School Admin
  cannot be deactivated. Every change is audited; nothing is deleted.
- An audited, per-school operator script for creating School Admin accounts,
  including the first School Admin of each school.
- Case-insensitive email uniqueness, after a read-only duplicate check.
- End-dating of role grants.
- Making the development seed safe: disposable targets only, shell environment
  takes precedence, create-only for credentials and status, catalog-derived
  keys, and no platform-plane writes.
- Legacy handling as recorded in the reviewed design. Unresolved holders are
  preserved and listed for individual review.
- One additive forward migration, tests, CI test-list changes, and directly
  related API and decision documentation.

**Recorded decisions this delegation changes.** Each is changed only as written
in the reviewed design, and each change is recorded where the decision lives:

- M1 and M3 (maintainer decisions).
- Phase 04 "guardian portal accounts out of scope" and the "no student login"
  status (Developer A approved).
- Phase 05 "linking does not grant access" is preserved: a link alone still
  grants nothing.

Developer A has not agreed to any of these changes.

**Boundaries.** TD-3 does not authorize:

- changes to `apps/web`, the platform plane, platform role names, or SR-1;
- first Owner provisioning;
- a role-administration API beyond the assignment routes in the reviewed
  design, custom roles, or approval workflows (M9);
- deleting, merging, or reinterpreting existing grants or records (M10);
- production or hosted database access, or running any migration or script
  outside a designated disposable database;
- commits, pushes, or merges without separate instruction.

TD-1 and TD-2 keep their own scopes.

**Conditions and review.**

- Mark all work under TD-3 as project-owner delegated work, not joint approval.
- The owner confirmed the design's listed decisions on 2026-11-09. They are
  recorded in the reviewed design.
- Before any retirement in a real environment, run a separately authorized
  read-only inventory of roles and grants, and obtain owner approval of each
  holder's mapping.
- Tests in the reviewed design must pass on a disposable PostgreSQL 16 database.
- When Developer A becomes available, they review this delegation and all work
  under it, and may confirm or object through the normal process. The project
  owner may revoke TD-3 earlier by recording that here.

**Outside TD-3.** All other architecture, contracts, schemas, permissions,
grants, modules, and production operations remain under normal approval.

### TD-4: Superadmin School Registration foundation

| Field | Record |
| --- | --- |
| Status | **Active, temporary.** Recorded 2026-11-12. |
| Authorized by | The Elimara project owner, acting under project-level governance authority. |
| Delegated to | Developer B, as the implementer for this milestone. |
| Basis | Authorized by the project owner alone while Developer A is unavailable. **Not jointly approved.** Developer A has not reviewed or agreed to this delegation or any design or implementation under it. |
| Reason | The School Registration foundation spans the existing Superadmin frontend, platform authorization, backend/API, database, and documentation ownership boundaries. |

**Scope.** Under TD-4, Developer B may make and record only the minimum
design and implementation changes required for the Superadmin School
Registration foundation, within the existing Schools module:

- Reconcile the existing school create, update, and lifecycle permission
  mappings with the approved Superadmin Milestone 1 target policy. For these
  school operations only, the target is read-only Schools access for
  `PLATFORM_OWNER` and managed Schools access for
  `PLATFORM_ADMINISTRATOR`, including only the existing supported
  `ACTIVE`/`SUSPENDED` lifecycle transitions. This is explicit, limited
  authorization to correct those school-operation mappings despite the
  contract's prior runtime-rollout hold. It does not authorize any other
  runtime permission rollout or lifecycle operation.
- Design and implement the School Registration profile and a configurable
  compliance checklist in the existing Superadmin Schools module. Regulatory
  requirements must remain configurable by institution category and
  applicability; use current authoritative Kenyan sources and do not present
  Elimara decisions as Ministry of Education or County Education Board
  decisions.
- Keep Elimara registration workflow status separate from official regulatory
  registration status and the existing operational school lifecycle status.
  Implement only `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`,
  `CHANGES_REQUESTED`, `APPROVED`, and `REJECTED` for the Elimara workflow.
  Record reviewer attribution, timestamps, comments, reasons, and decision
  history. Approval must not activate a school or change its operational
  lifecycle status.
- Make only the necessary frontend changes within the existing Superadmin
  Schools pages/components, and the backend/API, validation, audit, and
  focused tests required for this workflow. Preserve existing authentication,
  MFA, CSRF, audit, and tenant-isolation controls.
- Introduce database schema changes only when demonstrably necessary. Before
  adding a migration, document why it is required and assess its data,
  integrity, and operational impact. A migration may not be applied to any
  database without separate explicit approval.
- Update directly related API documentation and architecture contracts.
  Identify decisions made under TD-4 as project-owner delegated decisions,
  not joint approval.

**Explicit exclusions.** TD-4 does not authorize:

- claiming or implying Developer A's agreement or joint approval;
- activating any runtime permission other than the narrowly scoped school
  permission correction stated above, or expanding Superadmin access beyond
  the approved target policy;
- changing unrelated permissions, roles, portals, or contracts;
- document uploads, public document access, or document-storage
  infrastructure;
- School Owner account provisioning, invitations, or credential bootstrap;
- changing existing school lifecycle behavior, or making registration
  approval activate a school;
- applying a database migration without separate explicit approval;
- production deployment, production database access, or production data
  modifications; or
- commits, pushes, or merges without separate instruction.

TD-1, TD-2, and TD-3 retain their existing scopes and conditions. TD-4
authorizes no work outside the School Registration foundation described above.

**Conditions and review.**

- Before implementation is treated as complete, add focused tests for
  registration-state transitions, reviewer/history attribution, checklist
  configurability and applicability, authorization boundaries, audit
  behavior, and the invariant that approval does not activate a school.
- Do not apply a migration or access a production database or service. Any
  database-backed validation must use a designated disposable non-production
  database and follow the separate migration-approval requirement above.
- When Developer A becomes available, they review this delegation and all
  work performed under TD-4. Developer A may confirm or raise objections,
  which are resolved through the normal collaboration process. No new
  approvals may be made under TD-4 after Developer A becomes available. The
  project owner may revoke TD-4 earlier by recording that here.

## Completion and integration

For each completed change, report the files changed, commands run, test and
validation results, and outstanding decisions or risks. Do not automatically
push or merge work. Coordinate integration explicitly with the other developer.
