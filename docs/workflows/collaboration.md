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

**Scope amendment (2026-11-18): `deputy_headteacher` in role context.**
Recorded by the Elimara system owner, acting under the same project-level
governance authority that recorded TD-1. TD-1's original scope did not cover
this: item 1 names only `school_owner_director` and
`principal_headteacher`, and item 2 allows only corrections that narrow
§4.2 or fix an implementation defect.

- **Added to "Decisions covered", item 1:** the reserved key
  `deputy_headteacher` (reserved as a school role under TD-3) as a third
  leadership key in the `roles` and `presentation.primaryRoleKey` fields of
  `GET /api/v1/schools/{schoolId}/access`, with the landing precedence
  `school_owner_director`, then `principal_headteacher`, then
  `deputy_headteacher`.
- **Added to item 3:** the matching updates to the proposal's §4.2,
  `docs/api/authentication.md`, and the role-context unit and
  disposable-PostgreSQL integration tests.
- **Background:** the key was already implemented, in `packages/database`,
  `apps/api` and `apps/web`, in commit `bd44563` (2026-11-12) without a
  recorded approval. This amendment approves it after the fact; it does not
  treat the earlier change as having been approved.
- **Unchanged:** every TD-1 condition and the review condition; the
  "Outside TD-1" list; no new permission, role, grant, schema change,
  migration or provisioning. Role context remains presentation only.
- Not joint approval. Developer A reviews this amendment with the rest of
  TD-1.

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

**Role and permission boundary.** *(Superseded in part: TD-3 later
reserved the school role key `deputy_headteacher` on 2026-11-09, and the
TD-1 scope amendment of 2026-11-18 adds it to the leadership role context.
The text below is kept as recorded.)* The current repository has no exact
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

**Reassessment (2026-11-17).** The project owner recorded a separate
architectural decision that School Owner is a distinct school-level role,
absent from TD-3's nine roles:
[`2026-11-17-school-owner-role-and-summary-oversight.md`](../decisions/2026-11-17-school-owner-role-and-summary-oversight.md).
Until it is reviewed, TD-3's School Owner/Director legacy mapping and the
retirement of `school_owner_director` must not be applied, and no Owner
holder is reassigned automatically. The original TD-3 record above is
unchanged. This is not Developer A's review or approval, and it does not
extend TD-3's scope or authorize any implementation; see the
[RBAC design §12](../architecture/rbac-redesign-design.md#12-reassessment-2026-11-17-school-owner-role).

**Headteacher baseline confirmation (2026-11-18).** Under TD-3's
"per-role permission baseline" scope, the project owner confirmed the
Headteacher's 12 read-only keys key by key (proposal T1, Headteacher column
only), and recorded a frontend-only decision on the dashboard finance
dependency (T3), which needs no API change:
[`2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md`](../decisions/2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md).
This is TD-3 delegated work, not joint approval, and is subject to TD-3's
review condition. It activates no permission and creates no role or grant.
The provisioning proposal
[`headteacher-role-provisioning-proposal.md`](../architecture/headteacher-role-provisioning-proposal.md)
is **not approved** and authorizes nothing.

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

### TD-5: Superadmin completion

| Field | Record |
| --- | --- |
| Status | **Active, temporary.** Recorded 2026-11-13. Re-recorded the same day at the project owner's instruction after the record was removed from the working tree. |
| Authorized by | The Elimara project owner, acting under project-level governance authority, by instruction to Developer B on 2026-11-13. |
| Delegated to | Developer B, as the implementer. |
| Basis | Authorized by the project owner alone while Developer A is unavailable. **Not jointly approved.** Developer A has not reviewed or agreed to this delegation or any design or implementation under it. |
| Reason | Completing the Superadmin workspace spans platform authorization, backend/API, database, notification and frontend ownership boundaries. |

**Scope.** Under TD-5, Developer B may design, record and implement only the
minimum changes needed for the following Superadmin features, within the
existing platform modules:

1. School management: a `PAUSED` school lifecycle status and its valid
   transitions; per-school aggregate staff and student counts and school
   administrator display names for platform Schools readers; subscription
   expiry dates and countdowns.
2. Plans and subscriptions: configurable subscription duration, grace period
   and payment notification timelines, extending the existing `SaasPlan` and
   `SchoolSubscription` models (no duplicate subscription system); expiry and
   grace-period processing; scheduled notification delivery and recipient
   rules.
3. Overview: revenue reporting only from authoritative recorded financial
   records, and complete lifecycle KPIs including `PAUSED`.
4. Profile and platform settings: a platform user's own email and phone
   update, platform-wide support contacts, and account-level theme
   preference.
5. Audit logs: server-side search and filtering that preserve role-scoped
   visibility and pagination.
6. Security and quality: reconciling the runtime `PLATFORM_OWNER` and
   `PLATFORM_ADMINISTRATOR` plan and subscription mappings with the approved
   Superadmin Milestone 1 target policy, and fixing outstanding test
   failures.

**Explicit exclusions.** TD-5 does not authorize:

- claiming or implying Developer A's agreement or joint approval;
- widening any role beyond the approved Milestone 1 target policy, or any
  permission change not listed in the scope;
- exposing tenant records beyond aggregate counts and administrator display
  names, or weakening tenant isolation, MFA, CSRF or audit controls;
- treating plan details or subscription assignments as collected payments, or
  fabricating revenue;
- payment-provider integrations, production notification providers or
  production credentials;
- applying a database migration without separate explicit approval;
- production deployment, production database access or production data
  changes; or
- commits, pushes or merges without separate instruction.

**Conditions and review.**

- Record each design decision made under TD-5 in the relevant architecture or
  API document as a project-owner delegated decision, not a joint approval.
- Add focused tests for authorization boundaries, tenant isolation, lifecycle
  transitions, audit behaviour and any processing jobs.
- Create and validate migrations, but do not apply them anywhere without
  separate explicit approval.
- When Developer A becomes available, they review this delegation and all
  work performed under TD-5, as for TD-4. The project owner may revoke TD-5
  earlier by recording that here.

### TD-6: Management Reports v1 interim delegation

| Field | Record |
| --- | --- |
| Status | **Active, temporary; amended 2026-11-17 (twice); direction revised 2026-11-17.** The original preparation-only delegation was recorded 2026-11-13. See the amendment log below. |
| Authorized by | The Elimara project owner, acting under project-level governance authority, by explicit instruction on 2026-11-17. |
| Delegated to | The project owner as interim coordinator and delegated maintainer; Developer B may implement the explicitly scoped frontend and backend work below. |
| Basis | Authorized by the project owner alone while Developer A is unavailable. **Not jointly approved.** Developer A has not reviewed, consented to, or approved this delegation. |
| Reason | Keep Management Reports v1 preparation and a narrowly bounded implementation path moving while preserving Developer A's ownership review, shared-contract safeguards, and security controls. |

**Owner decisions.** The project-owner-approved policy decisions are recorded
in [`2026-11-13-management-reports-v1-owner-decisions.md`](../decisions/2026-11-13-management-reports-v1-owner-decisions.md)
and summarized in
[`management-reports-proposal.md`](../api/management-reports-proposal.md).
They may be treated as approved product/policy requirements, not as approved
API, architecture, authorization, data-model, or implementation decisions.
Developer A is unavailable; this record does not imply their agreement.

**Scope.** Under TD-6, the delegated coordinator may:

- refine the Management Reports proposal to reflect only the recorded
  project-owner decisions and clearly label remaining technical approvals;
- prepare and record itemized interim technical decisions for the Management
  Reports v1 API and implementation, including the minimum API/DTO/error,
  authorization-enforcement, persistence, transaction, audit, privacy, and
  recovery design needed to satisfy the approved policy requirements;
- prepare focused test plans covering permission enforcement, school and
  branch isolation, dual-role draft visibility, self-acknowledgement,
  idempotency/concurrency, recovery, audit, and fail-closed behavior; and
- run documentation-only checks for the scoped records and proposal.

The project owner may approve only the specific technical choices that are
individually recorded in the proposal or a directly related decision record as
**interim project-owner-delegated decisions**. Those records must identify the
decision, rationale, scope, required tests, and remaining reviews. This
delegation itself approves no API shape, DTO, permission mapping, data model,
transaction design, or implementation detail.

After each required contract and design item has been explicitly approved or
recorded under this delegation, Developer B may:

- implement the corresponding Management Reports v1 UI in `apps/web`, only
  against those approved contract items;
- implement only the corresponding Management Reports v1 API, server-side
  rules, persistence, audit, and focused tests in `apps/api` and
  `packages/database`; and
- run local development checks and validation against designated
  non-production resources only.

Changes must stay within the Management Reports v1 scope in the proposal.
Backend implementation must fail closed and use authenticated actor identity,
active school membership, explicit authorized school-wide scope, and the
approved permission checks. A branch-limited grant or branch membership must
never confer school-wide access. Do not infer access from role names or
membership.

**Narrow shared-contract exception.** Normal collaboration policy requires
both developers' agreement for shared contracts. TD-6 is an interim exception
only for Management Reports v1 API/shared-contract items that the project
owner individually records as approved under this delegation. It permits
Developer B to implement those exact recorded items, including a directly
required `packages/shared` contract change. It is not joint approval, does not
approve the proposal wholesale, and does not extend to another feature,
module, or contract. Unrecorded contract details remain proposed and blocked.

**Explicit exclusions.** TD-6 does not authorize:

- claiming or implying Developer A's consent, review, or joint approval;
- treating M4 or M7 as jointly approved;
- adding or activating any of the seven `reports.management.*` permissions,
  changing the permission catalog, or granting permissions to roles. These
  require a separate explicit implementation authorization after the
  permission matrix and role grants are reviewed; verification must cover
  role grants, server authorization middleware, and focused tests;
- any schema change or migration not justified by an explicitly approved
  data-model decision. A proposed migration must be reviewed and documented;
  applying any migration requires separate explicit approval. Destructive or
  irreversible database operations, and unreviewed migrations affecting
  existing data, require separate explicit approval and are not authorized
  by TD-6;
- implementing clarification recovery or unanswered closure until its exact
  actor and permission are separately authorized and its backend, audit, and
  transaction behavior reviewed. Preserve reports and history; do not
  fabricate responses, transfer authorship silently, or enable automatic
  reassignment;
- enabling notifications or an Owner decision/approval workflow.
  `reports.management.decide` remains deferred, and acknowledgement does not
  authorize an Owner decision;
- platform-wide permission changes, security-sensitive changes outside this
  scope, or changes to unrelated modules/contracts. Each requires separate
  explicit approval; none is granted by TD-6;
- production deployment, which requires separate explicit approval and is
  not authorized by TD-6;
- weakening school/branch isolation, authentication, MFA, audit, or
  fail-closed behavior;
- production access or access to production data/services; or
- commits, pushes, or merges without separate instruction.

The owner-approved 30-day idempotency retention is a policy decision only.
Technical storage and transaction guarantees remain subject to focused
authorization, concurrency, and transaction review, and to Developer A's
backend/database review when available. The project-owner decision does not
activate any permission or authorize role grants.

**Required controls and review.**

- Preserve all pre-existing worktree changes; keep work scoped to the
  Management Reports feature and do not change unrelated work or modules.
- Record every consequential decision and implementation change with its
  owner, delegated status, rationale, and outstanding review. Recommendations
  are proposals unless individually approved and recorded as described above.
- Each behavior change requires focused tests. Before scoped implementation
  is treated as complete, require a review (by someone other than its author)
  of server-side authorization, school/branch isolation, audit coverage,
  transaction/concurrency safety, and fail-closed behavior. The project owner
  must identify that interim reviewer; if no reviewer is available, record
  the review as outstanding and do not treat the work as complete.
- Database-backed validation must use a designated disposable
  non-production database. Never access production services or data.
- The project owner will provide Developer A the decision, delegation, and
  resulting design, code, tests, and proposal changes when Developer A
  becomes available, and give them an opportunity to review. No notice or
  consent is claimed now. Developer A's backend/database review remains
  required; the interim exception is not a substitute for that review.
- At completion of the bounded Management Reports v1 scope, the project owner
  must review the decision log, implementation, tests, and unresolved issues
  and record that review; TD-6 expires after that review. The project owner
  may revoke TD-6 earlier. No calendar expiry date was supplied.
- When Developer A becomes available, pause new approvals under TD-6 and
  provide them the delegation and all work done under it for review. The
  project owner must consider and record the outcome of that review before
  resuming or extending the delegated work. Any extension requires a new
  explicit owner record.

**Amendment log.**

- *2026-11-17 (second amendment).* By explicit instruction, the project owner
  authorized proceeding under TD-6 without waiting for Developer A to become
  available; authorized the remaining bounded Management Reports v1 contract
  items to be finalized as individually recorded interim decisions; and
  authorized implementation of the individually specified and recorded items
  within this delegation. The finalized decisions and the implementation
  authorization table are recorded in the
  [owner decision record](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#interim-contract-decisions-under-td-6)
  (TD6-1 to TD6-16). This is project-owner authority only: it is not
  Developer A's review or approval and not blanket joint approval. It does not
  change the scope limits, explicit exclusions, required controls, or
  Developer A's mandatory later review above. In particular, permission
  catalog changes and role grants, data-model and migration work, period
  validation without an approved timezone/calendar source, clarification
  recovery, notifications, and Owner decisions remain gated exactly as
  stated, and the project owner must still identify the interim reviewer
  before delegated implementation is treated as complete.
- *2026-11-17 (direction revision).* By explicit instruction, the project
  owner revised the Management Reports direction: School Owner oversight comes
  from operational records captured in Elimara, not from mandatory
  Headteacher reports, and Headteacher commentary is optional and
  supplementary. Recorded as documentation and architecture alignment only in
  [§0 of the proposal](../api/management-reports-proposal.md#0-direction-operational-records-first-revised-2026-11-17)
  and the
  [reassessment](../decisions/2026-11-13-management-reports-v1-owner-decisions.md#reassessment-under-the-2026-11-17-direction-revision).
  The implementation authorization table is paused; existing approvals do
  not authorize the redesigned feature. Cross-module operational oversight
  falls outside this Management Reports v1 delegation and needs joint
  approval or a new explicit project-owner delegation. This is not
  Developer A's review or approval, and the scope limits, exclusions, and
  required controls above are unchanged.

**Collaboration boundary.** TD-6 records a narrow project-owner exception to
normal joint review only for individually recording Management Reports v1
technical decisions and implementing the exact approved contract items within
the feature scope above. It does not generally amend the collaboration
policy, waive joint approval for other shared API/architecture contracts, or
transfer ongoing ownership of `apps/api` and `packages/database`. It grants
no blanket authority over security, permissions, roles, or the database.
TD-1 through TD-5 retain their existing scopes and conditions; TD-6 grants no
authority outside this Management Reports v1 scope.

### TD-7: Automatic School Oversight read-only inspection

| Field | Record |
| --- | --- |
| Status | **Expired 2026-11-17** on delivery of the [findings report](../architecture/automatic-school-oversight-inspection.md) to the project owner. Recorded 2026-11-17; its expiry condition was delivery of the findings report. |
| Authorized by | The Elimara project owner, acting under project-level governance authority, by explicit instruction on 2026-11-17. |
| Delegated to | Developer B, as inspector and report author. |
| Basis | Authorized by the project owner alone. **A separate authorization, not an extension or amendment of TD-6.** Not jointly approved. Developer A has not reviewed or approved this authorization, the inspection, or its findings. |
| Reason | Establish which school operations are already digitized and what information the School Owner can currently access, before any Automatic School Oversight design, following the operational-records-first direction recorded on 2026-11-17 in [§0 of the Management Reports proposal](../api/management-reports-proposal.md#0-direction-operational-records-first-revised-2026-11-17). |

**Scope.** Read-only inspection and reporting only:

- read existing application code, tests, configuration, API documentation,
  decision records, and the Prisma schema across `apps/api`, `apps/web`,
  `packages/database`, `packages/shared`, and `docs`;
- produce a findings report in `docs/architecture` covering existing
  operational capabilities, the Owner dashboard, information available but
  not exposed, functional gaps, data-quality and freshness gaps,
  authorization and isolation considerations, candidate oversight indicators,
  and items needing approval; and
- record this authorization.

**Explicit exclusions.** TD-7 authorizes **no implementation**. In
particular it does not authorize:

- changing application code, tests, configuration, or dashboard behavior;
- creating API endpoints, services, handlers, or routes;
- changing permissions, the permission catalog, role grants, or
  authorization behavior;
- changing the Prisma schema, creating or applying migrations, or seeding;
- accessing any database or service, production or otherwise, or reading or
  modifying production data; the inspection reads source and documentation
  only;
- treating any finding or recommendation as an approved design, contract,
  permission mapping, or decision;
- claiming or implying Developer A's review or approval; or
- commits, pushes, or merges.

**Required controls.** Preserve every pre-existing uncommitted change. Label
recommendations as proposals. Any implementation that follows the findings
needs its own explicit authorization, and changes to modules owned by
Developer A or to shared contracts need joint approval or a new explicit
delegation. TD-1 through TD-6 keep their existing scopes; TD-7 grants no
authority under any of them.

### TD-8 (proposed): Automatic School Oversight interim delegation

| Field | Record |
| --- | --- |
| Status | **PROPOSED — awaiting project-owner approval. Not active, not approved, not in effect.** Prepared 2026-11-17 at the project owner's instruction. |
| Proposal | [`2026-11-17-td-8-automatic-school-oversight-delegation-proposal.md`](../decisions/2026-11-17-td-8-automatic-school-oversight-delegation-proposal.md) |
| Basis | Proposed because Developer A is unavailable. Developer A has not reviewed, consented to, or approved it. |

Until the project owner records approval here, no work under the proposed
TD-8 scope (M2, M3, M4a–f) is authorized. The reviewer placeholders in the
proposal (independent security reviewer and permission owners) are
unresolved. Even after approval:

- security-sensitive work, which covers M2 and M4a–f, stays blocked until
  the security reviewer is named;
- M3 stays blocked until the permission owners are named; and
- migrations may be applied only to a designated disposable database, after
  the pending baseline is reviewed. The proposal was clarified on 2026-11-17.

**Amendment log.** None. TD-8 is not active.

### TD-9: Deputy Headteacher portal delegation

| Field | Record |
| --- | --- |
| Status | **Active, temporary.** Effective 2026-11-19. |
| Authorized by | The Elimara system owner, who confirmed on 2026-11-19 that they act as system owner and authorized TD-9 to become active, effective that day. |
| Delegated to | Developer B, as implementer. |
| Basis | Authorized by the system owner alone, because Developer A is unavailable. **Not jointly approved.** Developer A has not reviewed, consented to, or approved TD-9 or anything done under it. |
| Reason | The approved Deputy portal proposals touch `apps/api`, `packages/database`, the permission catalog and role baselines, which are owned by Developer A or shared. TD-1 to TD-8 do not cover them. |
| Record | [`2026-11-19-td-9-deputy-headteacher-portal-delegation-proposal.md`](../decisions/2026-11-19-td-9-deputy-headteacher-portal-delegation-proposal.md): scope (§3), boundaries (§4), conditions (§5), and the items still open. |

**Scope.** Stages S1 to S4 of the record, one at a time, each ending with a
stop and a report:

1. **S1:** Deputy-to-Headteacher reporting, delegated tasks and matters.
2. **S2:** the authority gaps.
3. **S3:** welfare and conduct records.
4. **S4:** the school calendar.

The system owner authorized S1 to begin on 2026-11-19. Each later stage
starts only on the system owner's instruction.

**Boundaries.** TD-9 does not authorize:

- **Databases:** production, hosted or shared database access. Migrations
  are applied only to the designated disposable database.
- **Real environments:** granting or activating any permission there,
  provisioning real users, or satisfying TD-3 gates G1–G3.
- **Notifications:** using notifications as messaging, or enabling them for
  these records.
- **Other work:** changes to Management Reports v1, TD-6 or
  `reports.management.*`; platform-plane changes.
- **Git:** commits, pushes or merges without separate instruction.

**Conditions.**

- Mark all work under TD-9 as delegated work, not joint approval.
- Each stage needs its open items in the record decided first. Safeguarding
  work (S3) stays blocked until a privacy and security reviewer is named.
- Every stage passes its required tests on the disposable database,
  including school and branch isolation tests.
- When Developer A becomes available, they review TD-9 and all work under
  it, and may confirm or object through the normal process.
- The system owner may revoke TD-9 at any time by recording that here.

**Amendment log.**

- 2026-11-19: activated by the system owner, effective 2026-11-19. S1
  authorized to begin.
- 2026-11-19: S1 implemented and reported (contract:
  [`../api/leadership-coordination.md`](../api/leadership-coordination.md)). Migration
  applied to the disposable database only; no permission granted and no user
  provisioned. S2 has not started and waits for the system owner's instruction.
- 2026-11-19: the system owner approved the S2 authority decisions and
  authorized S2. Implemented and reported. The decisions and implementation
  are recorded in the TD-9 record, §6. One permission key was added
  (`assessments.grading.manage`), granted to no role. The migration was
  applied to the disposable database only. S3 has not started and waits for
  the system owner's instruction.
- 2026-11-19: the system owner approved the S3a repeated-absence default (3
  absent school days within 20, configurable per school) and authorized S3a.
  The S3 read-only assessment was delivered beforehand. S3a was implemented
  and reported, and is recorded in the TD-9 record, §7. One settings table was
  added; no permission was added or granted. The migration was applied to the
  disposable database only. S3b and Stage 4 have not started.
- 2026-11-19: S4 read-only inspection delivered. The system owner approved the
  S4 scope and decisions and authorized S4a (database foundation only). S4a
  was implemented and reported, and is recorded in the TD-9 record, §8.
  Migration `20261119190000_school_calendar_foundation` was applied to the
  disposable database only. Three calendar keys were registered and granted
  to no role. S4b–S4e have not started.
- 2026-11-19: the system owner authorized S4b. The calendar store, rules,
  service and routes (school and exact-branch scope) were implemented and
  reported, and are recorded in the TD-9 record, §9. The Stage 4a migration is
  unchanged, and nothing was granted. The delete-cascade question in §9.2
  awaits a decision. S4c–S4e have not started.
- 2026-11-19: the system owner authorized S4c and chose Option B for §9.2:
  event history is never deleted.
  - Migration `20261119210000_school_calendar_history_retention` makes the
    history-to-event reference RESTRICT and removes the trigger's cascade
    exception. It was applied to the disposable database only, and no
    privilege changed.
  - Database integration tests for the calendar store were added. Recorded in
    the TD-9 record, §10.
  - Nothing was granted.
  - S4d (frontend) and S4e have not started.
- 2026-11-19: S4d read-only inspection delivered. The system owner chose B1(b)
  and authorized a calendar branch discovery endpoint,
  `GET /schools/{schoolId}/calendar/branches`.
  - It was implemented and tested, and is recorded in the TD-9 record, §11
    and `docs/api/calendar.md`.
  - It lists only branches with an exact branch-level `calendar.read` grant.
  - No schema change; nothing was granted.
  - Developer A's review is pending. The S4d frontend has not started.
- 2026-11-19: the system owner approved decisions B2–B5 and authorized the S4d
  frontend.
  - Built: the shared `/calendar` page with school and exact-branch scopes,
    drafts, confirm and cancel (calendar.confirm only), checklists, a
    read-only term overview, read-only dashboard cards, and optional event
    links on Stage 1 tasks.
  - Recorded in the TD-9 record, §12. Tested with mocked responses only.
  - No permission was activated and no user was provisioned.
  - Developer A's review is pending. S4e has not started.
- 2026-11-19: a consolidated review handoff for Developer A, covering S1 to S4d,
  was prepared:
  [`td-9-developer-a-review-handoff.md`](../development/td-9-developer-a-review-handoff.md).
  It is documentation only: it authorizes no stage, and Developer A's review
  is still pending.

## Completion and integration

For each completed change, report the files changed, commands run, test and
validation results, and outstanding decisions or risks. Do not automatically
push or merge work. Coordinate integration explicitly with the other developer.
