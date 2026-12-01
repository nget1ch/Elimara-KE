# Subscription Policy Proposal: Period, Grace Period and Payment Notifications

> **STATUS: IMPLEMENTED UNDER TD-5 (project-owner delegation, 2026-11-13). NOT
> JOINTLY APPROVED; MIGRATION NOT APPLIED.** The implemented contract is in
> `docs/api/platform-admin.md` (Subscription terms, grace and reminders). Where
> it differs from this proposal, the API document governs: the policy reuses
> existing permissions instead of the new ones proposed in §3.5, reminders go
> in-app to School administrators, and renewal is manual.
>
> **ORIGINAL STATUS: PROPOSAL. NOT APPROVED.**
>
> Prepared 2026-11-12 by Developer B for review by both developers and the
> Elimara system owner. It does not amend the Superadmin Milestone 1 contract
> or `docs/api/platform-admin.md`. It does not authorize schema changes,
> migrations, new endpoints, runtime permission changes or notification
> delivery. No active delegation (TD-1 to TD-4) covers this work: TD-4 is
> limited to school registration and excludes lifecycle changes, School Owner
> provisioning and runtime permission rollout.

## 1. Request

Plans & subscriptions should become the place where a platform administrator
configures:

1. the subscription period;
2. a grace period after a subscription expires;
3. payment notification timelines: before expiry, on the expiry date, during
   the grace period, and before the grace period ends.

The system must distinguish an active subscription, a grace period, an expired
subscription, a suspended (or paused) school and a closed school. A grace
period must never override a school's suspension or closure.

## 2. What exists today

| Area | Current state | Source |
| --- | --- | --- |
| Plan catalogue | `SaasPlan`: code, name, description, JSON entitlements, active flag. No price, billing interval or duration. | `packages/database/prisma/schema.prisma`, `docs/architecture/database-design.md` |
| Subscription | `SchoolSubscription`: plan snapshot, `assignedAt`, optional `endedAt`, one current assignment per school. No start/end term, expiry or grace dates. | same |
| Contract | The platform API explicitly does not model "billing intervals, trials, invoices, payments, payment providers, grace periods, subscription expiry, or entitlement enforcement". Ending an assignment changes metadata only. | `docs/api/platform-admin.md` |
| School lifecycle | `SchoolStatus` is `ACTIVE`, `SUSPENDED` or `CLOSED`. There is no `PAUSED`. Only ACTIVE↔SUSPENDED transitions are implemented. | `platform-store.ts` |
| Notifications | `Notification` rows are school-scoped: each requires `schoolId` and a recipient who is a member of that school. A worker delivers queued rows. There is no platform-level recipient, scheduler for time-based events, or payment template. | `apps/api/src/modules/communication/*` |
| Payments | No platform billing, invoice or payment record exists. | — |

Therefore none of the three settings can be implemented, displayed as saved,
or used to send notifications without new approved contracts.

## 3. Proposed design (for decision)

### 3.1 Subscription period

- Add to `SaasPlan`: `termLengthDays` (integer, 1–1 095), or alternatively
  `termUnit` (`MONTH` | `YEAR`) plus `termCount`. **Decision needed: days or
  calendar units.** Calendar units match billing practice; days are simpler to
  compute in UTC.
- Add to `SchoolSubscription`: `termStartsAt` and `termEndsAt`
  (`timestamptz`), snapshotted at assignment from the plan, like the existing
  plan code/name/entitlement snapshot. Later plan edits must not rewrite
  existing terms.
- Renewal (extending `termEndsAt`) is a separate, audited operation.
  **Decision needed:** whether renewal is manual only in the first release.

### 3.2 Grace period

- One platform-wide setting, `gracePeriodDays` (0–90), in a new single-row
  `PlatformSubscriptionPolicy` table with `updatedAt` and `updatedByUserId`.
  **Decision needed:** platform-wide only, or a per-plan override.
- `graceEndsAt` is snapshotted on the subscription when the term is set, so a
  later policy change does not silently shorten or extend an existing grace
  period. **Decision needed:** whether policy changes apply to subscriptions
  already in grace.

### 3.3 Derived subscription state (server-computed, UTC)

| State | Rule |
| --- | --- |
| No subscription | No current assignment. |
| Active | `now < termEndsAt`. |
| Grace period | `termEndsAt ≤ now < graceEndsAt`. |
| Expired | `now ≥ graceEndsAt`, or the assignment has ended. |

The API returns the state and the authoritative dates; the client never
derives state from its own clock for decisions.

School lifecycle is reported **separately** and takes precedence for access:
a `SUSPENDED` or `CLOSED` school stays suspended or closed whatever its
subscription state. Expiry or grace never changes `School.status`
automatically, and renewal never reactivates a school. **Decision needed:**
whether expiry should ever suspend a school automatically; this proposal
recommends no automatic lifecycle change in the first release. A `PAUSED`
lifecycle status would itself be a separate schema and transition decision.

### 3.4 Payment notification timelines

- Policy fields: `reminderOffsetsBeforeExpiryDays` (for example `[30, 7, 1]`),
  `notifyOnExpiryDate` (boolean), `graceReminderIntervalDays`, and
  `reminderOffsetsBeforeGraceEndDays`. Bounded lists, no duplicates, each
  0–365.
- **Blocker:** notifications today need a school member as recipient. Payment
  reminders need a defined recipient (School Owner or billing contact). School
  Owner provisioning is excluded by TD-4 and is not designed. **Decision
  needed:** recipient model and channels (in-app, email, SMS).
- **Blocker:** no scheduler exists for time-based events. One is needed that
  computes due reminders idempotently (event key per subscription, term and
  offset), skips suspended and closed schools, and records delivery through
  the existing notification queue.
- Until both exist, the UI must say reminders are **not sent**.

### 3.5 Permissions and audit

- Proposed new permissions: `platform.subscriptions.policy.read` (Owner,
  Administrator) and `platform.subscriptions.policy.update` (Administrator
  only, recent MFA). **Requires approval by both developers**; no runtime
  permission is to be activated under this proposal.
- Every policy update and renewal writes a `SecurityAuditEvent` in the same
  transaction, recording the previous and new values.

### 3.6 API sketch

- `GET /platform/subscription-policy` → current policy.
- `PUT /platform/subscription-policy` → validated full replacement with an
  optimistic-concurrency `updatedAt` check.
- `GET /platform/schools/:id/subscriptions` and the schools list gain
  `termStartsAt`, `termEndsAt`, `graceEndsAt` and `subscriptionState`.

### 3.7 Migration

Additive only: new nullable columns on `saas_plans` and
`school_subscriptions`, and a new policy table. Existing assignments keep null
terms and are reported as "No term recorded", never as expired. The migration
must be reviewed and must not be applied without separate approval.

## 4. Out of scope

Prices, currencies, invoices, payment collection, payment providers, revenue
reporting and entitlement enforcement. Plan details and assignments must not
be presented as collected payments.

## 5. Decisions requested

1. Approve or amend the term model (§3.1) and renewal behaviour.
2. Approve or amend the grace policy scope and the rule for existing
   subscriptions (§3.2).
3. Confirm that subscription state never changes school lifecycle
   automatically (§3.3).
4. Choose the notification recipient model, channels and scheduler approach
   (§3.4).
5. Approve the permissions (§3.5) and the additive migration (§3.7).
6. Decide whether this work is a new delegation or a joint decision by both
   developers.
