Status: BLOCKED

# Plan — SIM-093.3: Notifications for device handoffs and Manager+ pending work

## Scope summary
- `docs/spec-v1.md` NTF-01 *Events*: "**Devices:** a transfer to me is waiting (DEV-08); my return was confirmed by an
  Admin (DEV-09); my extension request was decided (DEV-10)." and "**Work waiting for Manager+:** a new seat request
  (REG-01), a device return (DEV-09) or an extension request (DEV-10) is waiting for a decision. Every Manager and Admin
  of the org is notified, including for a return, which only an Admin can confirm (D126)."
- NTF-01 *Events* header: "one notification per recipient, written in the same transaction as the domain change,
  SYS-02". NTF-01 Seat bullet: "A member's own action ... creates no notification for them."
- NTF-01 *Rules*: "Every row is org-scoped (R6)"; "Notifications are kept 30 days ... each write deletes the
  recipient's expired rows (bounded)"; "No email, no push (Web Push stays limited to chat mentions, D105)".
- D126: "a waiting device return notifies every Manager and Admin of the org, although only an Admin confirms it."
- Ticket out of scope: "New UI beyond the kinds' text and links in the existing list."

**Conflict that blocks AC2 (see Blocking questions).** Spec §2 *Roles*: "Roles come from the token's `org_roles`
claim"; spec §2 *Member*: "simap never stores passwords or Identity data beyond these" (email, display name, employee
code, group); R6: "roles come only from `org_roles`". Fanning out to "every Manager and Admin of the org" needs to know
the tier of members **other than the caller**, and simap has no such source today.

### Role-source claim check (consult blocker verified, one correction)
- Confirmed: `members` has no role/tier column (`db/migrations/20261120150000_init.sql:37` and every later
  `alter table members` — profile_confirmed_at, photo, pixel_look, left_org_at, removal_requested_at; none is a role).
  The only `role` columns are `devices.role` and `invitations.role`.
- Confirmed: tier exists only per request, from the caller's verified token (`src/lib/auth/tier.ts:17`
  `tierFromOrgRoles`, `:41` `accessFromToken`; `src/server/http/with-auth.ts:75-82`). Every Manager+ check
  (`/approvals`, handoff inboxes `src/server/devices/handoffs.ts:745-801`, nav badges, `src/ui/devices/DevicesPage.tsx:71`)
  checks the **caller's** `ctx.tier`; nothing lists other members by tier. D122 (Manager may not deactivate an
  Admin-tier member) is not implemented yet and needs the same missing source.
- **Correction to the consult:** the Identity members read **does** return roles. `docs/requests/org-admin-api-org-members.md:91-92`
  (USR-29): fields `user_id, email, email_verified, display_name, status, org_roles, joined_at`. simap's parser drops
  it (`src/lib/validate/org-members.ts:4-9` `UpstreamMember` has no roles; "Extra fields are ignored", `:25`). So a
  member-sync refresh of a tier snapshot is possible without any Identity change.

## Acceptance criteria → verification
Under the proposed defaults (Q1 = option A, Q2 = split): this ticket (slice 1) delivers AC1 and the AC3 part for its
rows; AC2 moves to SIM-093.6 (slice 2). Both are listed so the table is complete.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Each device event creates one notification for the affected member. | `src/server/notifications/notifications.db.test.ts` › describe "device events (SIM-093.3 AC1)": startTransfer → one `device_transfer_waiting` for the recipient (entity `device_handoff`/handoff id); confirm return → one `device_return_confirmed` for the former owner (entity `device_handoff`); approve extension → one `device_extension_approved` (entity `device`/device id); decline extension → one `device_extension_rejected`; transfer decline/confirm, any cancel, take-back, admin assign → none; a sender who is the recipient's own actor gets none. `src/server/devices/handoffs.test.ts` fake-db: refusal paths call no notification insert. `pnpm test`, `pnpm test:db` (CI). |
| 2 | A new seat request, return or extension creates one notification per Manager and Admin of the org (D126), never for the actor. | **Slice 2 (SIM-093.6).** `notifications.db.test.ts` › "Manager+ work waiting": one row per active Manager and Admin (tier snapshot), none for the actor (actor = Manager; actor with no member row → all), none for a User, a deactivated, left-org or removal-requested Manager; duplicate pending request re-sent → no second set; second org untouched. `src/lib/validate/org-members.test.ts` tier parsing; `src/server/identity/sync.db.test.ts` tier refresh; `src/server/members/members.db.test.ts` stamp on `/api/me`. |
| 3 | All rows are org-scoped and respect the 30-day retention. | All writes go through `writeNotifications` (org join + bounded cleanup, `src/server/notifications/write.ts:25-56`). `notifications.db.test.ts` › "device events": a second org's member with the same handoff shape gets nothing; one test that a device row older than 30 d is skipped by `listNotifications` and deleted by the next write to that recipient. |

## Ming verification after merge
- After deploy, in the hosted app: a User transfers a device to a colleague; the colleague's bell shows "A device
  transfer is waiting for you." and the link opens My Portal → Devices.
- Slice 2 only: a Manager who has opened simap since the deploy (or after a member sync) sees "A seat request is
  waiting for your decision." when a User requests a seat. Managers who have not opened simap since the deploy get
  nothing until they do (no backfill, see Assumptions).

## Files to create / modify
`[S1]` = this ticket (slice 1). `[S2]` = SIM-093.6 under the default split (or this ticket if Ming rejects the split).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/notifications/build.ts` | [S1] builders `transferWaiting(memberId, handoffId)`, `returnConfirmed(memberId, handoffId)`, `extensionDecided(memberId, deviceId, "approved"\|"rejected")`; [S2] `workWaiting(recipients, kind, entityType, entityId, payload)` returning one event per recipient | pure, unit-testable event shapes (role rule 6) | no |
| `src/lib/notifications/notifications.test.ts` | [S1]/[S2] builder tests | R5 | no |
| `src/server/devices/handoffs.ts` | [S1] call `writeNotifications` last in `startTransfer` (:186-200), `confirmReturnOnce` (:542-551), `confirmExtensionOnce` (:597-611), `closeHandoff` decline of `kind === "extension"` only (:367-381); [S2] fan-out in `startReturn` (:244-257) and `startExtension` (:301-315) | NTF-01 device + work events | no |
| `src/server/devices/handoffs.test.ts` | [S1] fake db: answer the notification insert; refusal path (`handoff_pending`) issues no `insert into notifications` | R5, R7 | no |
| `src/server/notifications/notifications.db.test.ts` | [S1] describe "device events"; [S2] describe "Manager+ work waiting" | AC1-AC3 | no |
| `src/server/requests/requests.ts` | [S2] in `createRequest` (:148-156), only when `ins[0]` exists, fan-out `work_seat_request` | NTF-01 REG-01 event | no |
| `src/server/notifications/recipients.ts` (new) | [S2] `managerPlusMemberIds(c, scope): Promise<string[]>` read-only query, no lock | one shared filter (R6) | no |
| `db/migrations/2026120318xxxx_members_tier.sql` (new) | [S2] `members.tier` snapshot column | role source (Q1 option A) | **yes** |
| `src/lib/validate/org-members.ts` | [S2] `UpstreamMember.tier: Tier \| null` from `org_roles` via `tierFromOrgRoles` | sync refresh of the snapshot | no |
| `src/lib/validate/org-members.test.ts` | [S2] tier parsing cases | R5 | no |
| `src/server/identity/sync.ts` | [S2] one batched `update members set tier` inside the sync transaction (after the inserts, :162) | refresh for members who do not sign in | **yes** (`src/server/identity/**`) |
| `src/server/identity/sync.db.test.ts` | [S2] tier set, changed, unknown (null) keeps old value | R5 | **yes** |
| `src/server/members/members.ts` | [S2] `getOrCreateMember(db, scope, who, tier)` stamps `tier` when distinct (conditional update, no audit) | refresh on each app load / sign-in | no |
| `src/app/api/me/route.ts` | [S2] pass `ctx.tier` for `access === "member"` only (:23) | stamp source | no |
| `src/server/members/members.db.test.ts` | [S2] stamp tests | R5 | no |
| `docs/spec-v1.md` | [S2] amend §2 *Member* line ("no Identity data beyond these") and §4 Member row with the tier snapshot, per Ming's decision | spec wins; record the change | no |

## Data model / migration
- Slice 1: none.
- Slice 2 (option A), expand-only, previous image keeps working (it never reads the column):
  ```sql
  -- SIM-093.6: tier snapshot for notification recipients only (NTF-01, D126, D1xx). Never used to authorize (R6):
  -- authorization stays on the verified token. Set from the member's own token on GET /api/me and from the
  -- Identity members read (org_roles) on member sync. Null = not seen yet.
  alter table members add column tier text null;
  alter table members add constraint members_tier_check check (tier is null or tier in ('user', 'manager', 'admin'));
  ```
  No index (fan-out reads one org's members, already served by the `(org_id, sub)` unique index; orgs are small). No
  backfill. Downgrade: not needed (forward-only, R2); contract step would be `drop column` in a later migration.

## API contract
None (no endpoint, request or response shape changes; `GET /api/me` response unchanged, it only stamps the snapshot
in slice 2).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/notifications/notifications.test.ts` › "transferWaiting / returnConfirmed: device_handoff entity, empty payload" | AC1 shapes, link rule |
| `notifications.test.ts` › "extensionDecided: approved/rejected kinds, device entity" | AC1 |
| `notifications.test.ts` › "workWaiting: one event per recipient, deduped, empty list → []" [S2] | AC2 |
| `src/server/devices/handoffs.test.ts` › "startTransfer writes one notification insert after the audit; refusal writes none" | AC1, R7 |
| `src/server/notifications/notifications.db.test.ts` › "device events: transfer start notifies the recipient only (owner or Manager+ actor)" | AC1 |
| `notifications.db.test.ts` › "device events: return confirm notifies the former owner; take-back and transfer confirm/decline and cancels notify nobody" | AC1, non-events |
| `notifications.db.test.ts` › "device events: extension approve and decline notify the requester; Manager approving their own extension → none" | AC1, actor rule |
| `notifications.db.test.ts` › "device events: rolled-back confirm (handoff_stale) writes nothing; second org untouched; 30-day skip" | AC3 |
| `notifications.db.test.ts` › "Manager+ work waiting: request/return/extension fan-out per active Manager and Admin, never the actor, never User/deactivated/left/removal-requested/null-tier" [S2] | AC2 |
| `notifications.db.test.ts` › "Manager+ work waiting: duplicate pending request re-sent writes no second set" [S2] | AC2, R7 re-send |
| `src/lib/validate/org-members.test.ts` › "tier: highest simap role; unknown keys ignored; missing or malformed org_roles → null (page still valid); disabled → null" [S2] | snapshot source |
| `src/server/identity/sync.db.test.ts` › "sync sets and updates members.tier; null upstream tier keeps the stored value" [S2] | snapshot freshness |
| `src/server/members/members.db.test.ts` › "getOrCreateMember stamps tier on insert and on change; no write when equal" [S2] | snapshot freshness |

## Approach
Slice 1 (this ticket under the default split):
1. Add the three device builders in `src/lib/notifications/build.ts`. Entity rule (refines SIM-093.2's link table
   without touching UI): `device_transfer_waiting` and `device_return_confirmed` use `device_handoff` + handoff id,
   so `notificationHref` (`src/ui/notifications/notifications-state.ts:33-37`) falls back to My Portal → Devices (the
   transfer recipient is not the owner yet and the returned device has no owner, so device detail would 404 under
   D69); extension kinds use `device` + device id (the owner still holds it). Payload `{}` (existing copy
   `src/ui/copy/notifications.ts:48-51` needs none).
2. Wire `writeNotifications(c, scope, actorSub, [event])` as the **last** statement before the return, after
   `writeAudit`, on success paths only (refusals throw before it): `startTransfer` → `v.toMemberId`;
   `confirmReturnOnce` → `h.from_member_id`; `confirmExtensionOnce` → `h.from_member_id`; `closeHandoff` when
   `action === "decline" && h.kind === "extension"` → `h.from_member_id`. The actor filter in `write.ts:34` drops
   self-notifications. No new lock; the `placement_changed` retry re-runs a rolled-back transaction, so no duplicate.
3. Tests as listed; `pnpm format:check && pnpm typecheck && pnpm check:layers && pnpm test && pnpm build`;
   `pnpm test:db` locally if Postgres is up (CI runs it).

Slice 2 (SIM-093.6, High: migration + `src/server/identity/**`, plan-approval gate):
4. Migration above. 5. Parser: `tier = Array.isArray(raw.org_roles) && raw.org_roles.every(string) ?
   tierFromOrgRoles(raw.org_roles) : null` (lib → lib, R1). 6. Sync: after inserts, one
   `update members m set tier = x.tier, updated_at = now() from unnest($2::uuid[], $3::text[]) x(sub, tier) where
   m.org_id = $1 and m.sub = x.sub and x.tier is not null and m.tier is distinct from x.tier` (already under the
   members `for update` taken at `sync.ts:121-123`). 7. `getOrCreateMember` gets `tier` and runs the same conditional
   update for the caller's own row; `/api/me` passes `ctx.tier` only when `ctx.access === "member"` (the D86 grant
   is not membership). 8. `managerPlusMemberIds`: `select id from members where org_id = $1 and tier in
   ('manager','admin') and status = 'active' and left_org_at is null and removal_requested_at is null` — plain read,
   no `for share` (lock order in rooms.ts / write.ts unchanged). 9. Fan-out last in `startReturn`, `startExtension`
   (entity `device` + device id, payload `{}`) and in `createRequest` only when the insert returned a row (entity
   `seat_request` + id, payload `{seat, room}`).

Rules: R1 (builders in lib, SQL in server, route imports server only); R6 (every query `orgQuery` with `org_id = $1`;
snapshot never read for authorization — a comment in the migration and in `recipients.ts`); R7 (no auth code added;
notifications only on success, inside the transaction); R2 (slice 2 migration expand-only); R5 (tests above); R4.

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted: write-path table rows 1, 2, 4, 5 (slice 1) and 6, 7, 8 (slice 2); "notify only when `ins.length > 0`";
  call last after `writeAudit`, success path only, one batched call; no member locks; recipient filters (active, not
  left, not removal-requested, actor via `write.ts`); entity choice `device_handoff` for transfer-waiting and
  return-confirmed (Rec. 1, OQ2); option A for the role source (Rec. 3) as the proposed default.
- Corrected: "the Identity read carries no roles" — Identity returns `org_roles` (USR-29); simap's parser drops it.
  So option A gets a sync refresh, not only a sign-in stamp; `tier_seen_at` not added (sync + sign-in bound the lag).
- Rejected: payload extension with device label / expiry (Rec. 2, OQ4) — the copy already exists and the ticket
  excludes new UI; follow-up. Notifying on take-back (row 3, OQ3) — the spec says "my return was confirmed by an
  Admin"; take-back is not a return request; follow-up if Ming wants it.
- OQ5: stale `work_*` rows stay as history (one row per event; no retraction in NTF-01). OQ6: D86 super-admins have
  no member row, so they get no fan-out rows; accepted.

## Assumptions
- A1 Slice 1 notifies only the transfer **recipient**; the owner whose device a Manager+ transfers away gets nothing
  (no spec event).
- A2 Extension "decided" = approve (`confirmHandoff` extension) or decline (`declineHandoff` extension). A cancel of
  an extension by the owner or a Manager+ is not a decision and notifies nobody.
- A3 A Manager+ who starts a return on the owner's behalf: the owner gets nothing (no spec event); slice 2 fan-out
  still runs (actor excluded).
- A4 [S2] Tier stamp writes no audit row (derived snapshot, not a domain change); it is never shown in UI or API.
- A5 [S2] No backfill: Managers/Admins who have not loaded the app since deploy, and no sync has run, get no work
  rows until they do. Lag is the D7 kind (accepted for tokens); a demoted Manager keeps getting work rows until
  their next sign-in or the next sync.
- A6 [S2] A member sync that returns no recognised tier (missing/malformed `org_roles`) leaves the stored tier
  unchanged and does not fail the page (sync must not break on an Identity field it did not need before).
- A7 Hotspots: no other open ticket (IN_PROGRESS/REVIEW/DONE) edits these files; SIM-117 (DONE) is UI-only.
  SIM-093.5 (BACKLOG) touches the bell UI, not these files.

## Blocking questions
**Q1. Where does simap learn who is a Manager or Admin, to fan out "work waiting" (AC2, D126)?** The spec says roles
come only from the token and simap stores no Identity data beyond email/name, so every option below needs Ming.
- **A (recommended).** A `members.tier` snapshot (`user|manager|admin`, nullable), stamped from the member's own
  token on each app load (`GET /api/me`) and refreshed from the Identity members read (`org_roles`, already returned
  by USR-29) on every member sync. Used only to pick notification recipients, never to authorize (R6 unchanged).
  Cost: one expand-only migration (High path, plan gate), spec §2/§4 amendment, lag as D7. It also gives D122 the
  target member's tier it needs.
- B. Read Identity (`org_roles` via the members read) at write time. Network I/O inside or before every
  request/return/extension write, rate-limited (60/min per key), and the write fails or skips when Identity is down.
  Not recommended.
- C. Defer AC2: ship only member device events now; keep Manager+ awareness on badges until Identity offers a
  role-indexed read. Simplest, but D126 stays unimplemented.
- *Proposed default:* **A**, recorded as a new D-entry amending spec §2 *Member* ("no Identity data beyond these") and
  R6's wording ("roles for authorization come only from `org_roles`").

**Q2. Split?** *Proposed default:* yes. Slice 1 = this ticket: device member events (AC1, AC3), no migration, Medium
tier, implementable as soon as Ming says "ok" (does not depend on Q1). Slice 2 = new SIM-093.6 "Manager+ work
notifications + member tier snapshot" (AC2), High (migration, `src/server/identity/sync.ts`), plan-approval gate,
depends on Q1 = A. If Ming prefers one PR, both slices ship here as High (~450 changed lines incl. tests).

## Split proposal
- Slice 1 (SIM-093.3, this plan's implement scope under the default): builders, four device write paths, tests.
  Estimated ~250 changed lines.
- Slice 2 (SIM-093.6, new): migration `members.tier`, parser tier, sync refresh, `/api/me` stamp,
  `managerPlusMemberIds`, fan-out in `startReturn`, `startExtension`, `createRequest`, spec amendment, tests.
  Estimated ~300 changed lines. Planned in detail above so its plan can reuse this text.
