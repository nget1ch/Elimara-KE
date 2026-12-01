# School calendar API (TD-9 Stage 4)

**Status.** Implemented under delegation
[TD-9](../workflows/collaboration.md#td-9-deputy-headteacher-portal-delegation),
active from 2026-11-19 on the system owner's authorization. This is not joint
approval. **Developer A's independent review is pending**, and TD-9's review
condition applies.

- **Design:** [`../architecture/school-calendar-activities-proposal.md`](../architecture/school-calendar-activities-proposal.md).
- **Record:** the TD-9 record, §8 (database), §9 (backend), §10 (history
  retention) and §11 (branch discovery).
- **Migrations:** `20261119190000_school_calendar_foundation` and
  `20261119210000_school_calendar_history_retention`, applied to the
  disposable database only.
- **Permissions:** `calendar.read`, `calendar.manage` and `calendar.confirm`
  are registered and granted to no role. No user is provisioned.

This document is partial. It records the scope rules and the Stage 4d branch
discovery endpoint in full. The full contract for the event and checklist
routes is still to be written (Stage 4e); until then the route summary in §2
and the TD-9 record §9 describe them.

## 1. Scope rules

- **Two exact scopes.** Every event and checklist route exists twice:
  - `/api/v1/schools/{schoolId}/calendar/…` uses the caller's **school-wide**
    grants and reaches only events with **no branch**;
  - `/api/v1/schools/{schoolId}/branches/{branchId}/calendar/…` uses the
    caller's grants on **that exact branch** and reaches only that branch's
    events.
- **No crossover.** A school-wide grant never opens a branch scope, and a
  branch grant never opens the school scope or another branch.
- **Errors:**
  - a record outside the caller's scope returns 404;
  - a branch route without a grant on that branch returns 403;
  - a school the caller has no active membership in returns 404.
- **Writes** require the existing CSRF header. There is no delete route, and
  event history is never deleted.

## 2. Event and checklist routes (summary)

| Method and path (under either scope prefix) | Permission |
| --- | --- |
| `GET /calendar/events` | `calendar.read` |
| `POST /calendar/events` | `calendar.manage` |
| `PATCH /calendar/events/{eventId}` | `calendar.manage` or `calendar.confirm` |
| `POST /calendar/events/{eventId}/confirm`, `…/cancel` | `calendar.confirm` |
| `GET /calendar/events/{eventId}/checklist` | `calendar.read` |
| `POST /calendar/events/{eventId}/checklist`, `PATCH …/checklist/{itemId}` | `calendar.manage` |

A `calendar.manage` edit of a confirmed event returns it to draft; a
`calendar.confirm` edit keeps it confirmed. Cancelled events are final.

**Frontend (Stage 4d):** `apps/web/src/lib/api/calendar.ts` is the client
for these routes. How the page and dashboards use it is recorded in the TD-9
record, §12. The client's permission checks only decide which controls to
show; every route authorizes again. A 409 `INVALID_STATE` means the status
changed underneath, and the client refetches the scope.

## 3. Branch discovery

`GET /api/v1/schools/{schoolId}/calendar/branches`

Lists the branches of this school on which the caller may use the branch
calendar. It is the only way the frontend learns which branch scopes to offer.
It is read-only.

**Access:**

- Requires authentication.
- Requires an active membership of the school, with no particular school-wide
  permission. Without that membership: 404 `SCHOOL_NOT_FOUND`, the same as
  the school routes.
- `schoolId` must be a UUID (400 otherwise).

**Which branches are returned.** A branch is listed only when all of these
hold:

- it belongs to the requested school and is active;
- the caller holds an **exact branch-level grant on that branch** that
  includes `calendar.read`. The existing server-side branch lookup
  (`getBranchAccess`) decides this, and its answer must name that same school
  and branch.

**What never qualifies:**

- school-wide `calendar.read` (it never implies branch access);
- a grant on another branch;
- branch grants without `calendar.read`, including `calendar.manage` or
  `calendar.confirm` alone, and non-calendar permissions such as transfer
  keys;
- branches of another school.

**Response (200):**

```json
{
  "data": [
    {
      "id": "6f1c…",
      "name": "North",
      "permissions": ["calendar.manage", "calendar.read"]
    }
  ]
}
```

- Ordered by name, then id.
- `permissions` holds only the calendar keys granted on that branch, sorted.
  This lets the scope selector show branch-level controls. It is presentation
  only: every branch route authorizes again.
- No branch qualifies: `{ "data": [] }`. It is not an error.
- No pagination: a school's branch list is small.

**Frontend use (Stage 4d):** the shared `/calendar` page offers the
whole-school scope only with a school-wide `calendar.read`. It offers each
branch only as returned here, with that branch's own permissions. School-wide
permissions are never applied to a branch.

**Unchanged:** the transfers endpoint
`GET /schools/{schoolId}/student-transfers/branches` keeps its own rules and
returns transfer keys only.
