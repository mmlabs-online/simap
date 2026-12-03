Status: READY

# Plan — SIM-093.6: Notifications: Manager+ work waiting (members.tier snapshot, D126/D127)

## Scope summary
- `docs/spec-v1.md` NTF-01 *Events* (lines 955-957): "**Work waiting for Manager+:** a new seat request (REG-01), a
  device return (DEV-09) or an extension request (DEV-10) is waiting for a decision. Every Manager and Admin of the org
  is notified, including for a return, which only an Admin can confirm (D126)."
- NTF-01 *Events* header (line 947): "one notification per recipient, written in the same transaction as the domain
  change, SYS-02". NTF-01 *Rules* (960-964): "Every row is org-scoped (R6)"; "kept 30 days ... each write deletes the
  recipient's expired rows (bounded)".
- D126: "a waiting device return notifies every Manager and Admin of the org, although only an Admin confirms it".
- D127: "Manager+ recipients for D126 come from a role snapshot: nullable `members.tier` (`user`/`manager`/`admin`),
  stamped from the member's own verified token on `GET /api/me` (not the D86 super-admin grant) and refreshed from
  Identity `org_roles` on member sync (USR-29). Used only to choose notification recipients, never to authorize;
  authorization still comes only from the token (R6). Lags like token role changes (D7). Amends spec §2 *Member* / §4
  (simap now stores this one Identity-derived field)."
- Ticket scope: expand-only migration + schema-check section; stamp on `GET /api/me` (members only); parse `org_roles`
  in the members read and refresh on sync; recipient helper "active, same-org Manager+ members (not left, not pending
  removal), read-only query in the writing transaction; the actor is dropped by `writeNotifications`"; wire
  `work_seat_request` (`createRequest`, only on a new insert), `work_device_return` (`startReturn`),
  `work_device_extension` (`startExtension`); spec §2 / §4 and R6 wording per D127.
- Ticket out of scope: "Using `tier` for any authorization; backfill; retracting work rows when the request is cancelled
  or decided."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A new seat request, return or extension creates one notification per active Manager and Admin of the org (D126), never for the actor, a User, or a deactivated / left / removal-requested member. | `src/server/notifications/notifications.db.test.ts` › describe "work waiting (SIM-093.6)": fixture org with Admin A, Managers M1/M2, User U, and Managers that are deactivated / `left_org_at` set / `removal_requested_at` set / `tier` null. `createRequest` by U → exactly one `work_seat_request` row each for A, M1, M2 (entity `seat_request` + request id, payload `{seat, room}`), none for others; `startReturn` by U (owner) → one `work_device_return` each for A, M1, M2 (entity `device` + device id); `startReturn` by M1 on U's device → rows for A and M2 only (actor dropped); `startExtension` by the owner → one `work_device_extension` each. Unit: `src/server/notifications/recipients.test.ts` (SQL shape), `src/lib/notifications/notifications.test.ts` (builders). `pnpm test`, `pnpm test:db` (CI). |
| 2 | A re-sent duplicate seat request creates no second set; another org is untouched; rows follow 30-day retention. | Same describe: a second `createRequest` for the same seat and member (`created: false`) adds no row; a Manager+ of org B with `tier = 'admin'` gets nothing and B's rows are unchanged; a 31-day-old row of M1 is deleted by the next work notification to M1; a forced failure after the fan-out (pool wrapper throwing on the post-write load query) leaves no work rows. |
| 3 | `members.tier` is stamped on `/api/me` and refreshed on member sync; it is never read for authorization. | `src/server/members/members.db.test.ts` › "stampTier ..." cases; `src/app/api/me/route.test.ts` › stamp cases (member path stamps `ctx.tier`, super-admin path never stamps, stamp failure still 200); `src/server/identity/sync.db.test.ts` › "tier refresh ..." cases; unit `src/lib/validate/org-members.test.ts` and `src/lib/members/sync-diff.test.ts`. No-authorization guard: `src/server/members/tier-usage.test.ts` (source scan: SQL literals naming `members` + `tier` appear only in `members.ts`, `sync.ts`, `recipients.ts`); reviewer also greps `src/server/http/**` and `src/app/api/**` for `tier` reads from the DB (only `ctx.tier` from the token is allowed). `MeMemberDto` unchanged. |
| 4 | The migration is expand-only; `pnpm schema:check` covers it. | Migration file is two `alter table members add ...` statements, no default, no backfill, no drop/rename. `scripts/schema-check.mjs` new section 21 passes locally (`docker compose -f compose.dev.yml up -d && pnpm migrate && pnpm schema:check`): column exists, `text`, nullable; `'owner'` refused 23514 `members_tier_check`; `user`/`manager`/`admin`/null accepted; previous-image member insert (no `tier`) succeeds with `tier` null. `pnpm migrate:smoke` still green. |

## Ming verification after merge
- After deploy: open Members → **Sync now** once (no backfill: until a sync or each Manager/Admin's next sign-in, every
  `tier` is null and nobody gets work notifications).
- Then, as a User, request a free seat and start a return of an owned device; each Manager and Admin of the org (not
  the User) sees "A seat request is waiting for your decision." (link → Approvals) and "A device return is waiting for
  your confirmation." (link → the device) in the bell.
- Approve the CLAUDE.md R6 wording change below (or reject it; then it becomes a follow-up).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261203180000_members_tier.sql` | new: `members.tier` + `members_tier_check` (see Data model) | D127, R2 | **yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | one bullet after "Notifications" (:130-137): column, check, no backfill, never authorizes, rollback note | migration docs convention | no |
| `scripts/schema-check.mjs` | section `// 21 members tier (SIM-093.6)` after section 20 (:1810-1872), before `// extras` (:1874) | AC4 | no |
| `src/lib/validate/org-members.ts` | `UpstreamMember.tier?: Tier \| null` (:4-9); parse `org_roles` in both branches (:41-51) via `tierFromOrgRoles` from `@/lib/auth/tier`; absent or not an array of strings → `undefined` (never rejects the page) | USR-29 parse | no |
| `src/lib/validate/org-members.test.ts` | parse cases | R5 | no |
| `src/lib/members/sync-diff.ts` | `LocalMember.tier`, `MemberCreate.tier`, new `MemberDiff.tier: {id, tier}[]` (:4-22); fill in `diffMembers` (:31-65); doc comment update | sync refresh, pure | no |
| `src/lib/members/sync-diff.test.ts` | tier diff cases | R5 | no |
| `src/server/identity/sync.ts` | select `tier` in the locked read (:121-131); insert `tier` for creates (:148-158, `$5::text[]`); one guarded tier update for `diff.tier` after the update block (:164-187); no audit row, counts unchanged | sync refresh | **yes** (`src/server/identity/**`) |
| `src/server/identity/sync.db.test.ts` | `Up` gets optional `org_roles` (:28-39); tier refresh cases | AC3 | **yes** (`src/server/identity/**`) |
| `src/server/members/members.ts` | new `stampTier(db, scope, sub, tier)` (one guarded `update`); `COLS`/`Row`/`toDto` unchanged | stamp | no |
| `src/server/members/members.db.test.ts` | stamp cases | AC3 | no |
| `src/app/api/me/route.ts` | GET member branch (:23-25): after `r.ok`, best-effort `stampTier(pool, ctx.scope, ctx.sub, ctx.tier)` in try/catch; super-admin branch (:22) and PATCH unchanged | stamp | no |
| `src/app/api/me/route.test.ts` | mock `stampTier` in the members mock (:8-10); stamp cases | AC3, R7 | no |
| `src/server/notifications/recipients.ts` | new, `import "server-only"`; `managerRecipientIds(c, scope): Promise<string[]>` | recipient helper | no |
| `src/server/notifications/recipients.test.ts` | new fake-db test of the SQL | R5 | no |
| `src/lib/notifications/build.ts` | `workSeatRequest(ids, requestId, ref)`, `workDeviceReturn(ids, deviceId)`, `workDeviceExtension(ids, deviceId)` after `extensionDecided` (:85-97) | pure event shapes | no |
| `src/lib/notifications/notifications.test.ts` | builder cases | R5 | no |
| `src/lib/notifications/types.ts` | header comment only (:1, "SIM-093.3 the rest" → name SIM-093.6 for the work kinds) | accuracy | no |
| `src/server/requests/requests.ts` | in `createRequest`, inside `if (id) {` after `writeAudit` (:149-156): fan-out | NTF-01 event | no |
| `src/server/devices/handoffs.ts` | `startReturn` after `writeAudit` (:248-259) before `loadOne` (:260); `startExtension` after `writeAudit` (:305-317) before `loadOne` (:318) | NTF-01 events | no |
| `src/server/devices/handoffs.test.ts` | start return/extension: recipient select and one notifications insert after the audit | R5 | no |
| `src/server/notifications/notifications.db.test.ts` | new describe "work waiting (SIM-093.6)" after "device events (SIM-093.3)" (:504) | AC1, AC2 | no |
| `src/server/members/tier-usage.test.ts` | new source-scan guard | AC3 | no |
| `docs/spec-v1.md` | §2 *Member* (:89-90), §4 Member row (:137), NTF-01 work-waiting bullet (:955-957), §12 Change log row (top of table, :1565) | D127 amendments | no |
| `CLAUDE.md` | R6 sentence — **only if Ming approves it at the plan gate** (see Approach step 9) | D127 R6 wording | no (Ming's file) |

Expected risk tier: High (migration + `src/server/identity/**`); Gate plan-approval.

## Data model / migration
`db/migrations/20261203180000_members_tier.sql` (forward-only, expand-only, one transaction by the runner):
```sql
-- SIM-093.6 (D127): role snapshot used only to choose notification recipients (NTF-01 work waiting, D126); never read
-- for authorization (R6). Stamped from the member's own token on GET /api/me, refreshed from Identity org_roles on
-- member sync. Nullable, no default, no backfill (null = not a recipient). Expand-only: the previous image never reads it.
alter table members add column tier text null;
alter table members add constraint members_tier_check check (tier in ('user', 'manager', 'admin'));
```
- `text` + named check, the README convention ("Enums are `text` plus a named check", README :27). A null passes the
  check. Adding a nullable column without default is catalog-only; the check validation scans `members` once (small
  table, all null) inside the migrator's transaction — acceptable, no `NOT VALID` needed.
- No index (see Specialist input). No backfill (ticket out of scope). Downgrade: none (forward-only); rollback = previous
  image, which ignores the column.
- README bullet: "Member tier snapshot (SIM-093.6, `20261203180000_members_tier.sql`, D127): `members.tier` nullable
  `user`/`manager`/`admin` (`members_tier_check`). Only chooses Manager+ notification recipients; never authorizes.
  No backfill. Forward-only. Rollback note: the previous image ignores the column."

schema-check section 21 (follow the section 18 / 20 style: `rows`, `check`, `refused`, `tx`):
1. `21 members.tier exists, text, nullable` (information_schema: `data_type = 'text'`, `is_nullable = 'YES'`).
2. `21 unknown tier refused (23514 members_tier_check)`: `update members set tier = 'owner' where id = $1` in `tx`.
3. `21 user/manager/admin/null accepted`: in one rolled-back `tx`, set each value on `m1`.
4. `21 previous-image member insert (no tier) succeeds with tier null` (rolled-back `tx`, `returning tier`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/me` | unchanged | unchanged (`tier` field is still `ctx.tier` from the token; `member` DTO unchanged) | unchanged (no new code; the stamp never changes the status) | unchanged (`user`) |

Side effect only: the member branch stamps `members.tier`. No other endpoint changes; seat request / handoff start
responses are unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/org-members.test.ts` › "org_roles → tier: simap:admin / simap:manager / simap:user; several keys take the highest; unknown keys and simap:member ignored" | parse, D15 |
| `org-members.test.ts` › "org_roles [] or only unknown keys → tier null; absent, null, non-array, or array with a non-string → tier undefined and the page still parses" | tolerant parse |
| `org-members.test.ts` › "disabled item keeps its parsed tier (diff decides); email and name still dropped" | parse |
| `src/lib/members/sync-diff.test.ts` › "create carries the upstream tier (undefined → null)" | sync create |
| `sync-diff.test.ts` › "tier list: changed tier listed; equal tier not listed; undefined tier never listed; tier-only change adds nothing to update" | sync refresh |
| `sync-diff.test.ts` › "disabled upstream member with a non-null local tier → tier null listed; with null → nothing" | disabled rule |
| `sync-diff.test.ts` › "left member listed again gets returned and its tier refreshed" | returned |
| `src/lib/notifications/notifications.test.ts` › "workSeatRequest: one event per id, seat_request entity, {seat, room} payload; empty ids → []" | builders |
| `notifications.test.ts` › "workDeviceReturn / workDeviceExtension: one event per id, device entity, empty payload" | builders |
| `src/server/notifications/recipients.test.ts` › "managerRecipientIds: org_id = $1 scope, tier in ('manager','admin'), status 'active', left_org_at is null, removal_requested_at is null, order by id, no for share/for update; returns ids" | recipient selection (unit) |
| `src/server/devices/handoffs.test.ts` › "startReturn / startExtension: recipient select and one notifications insert after the audit; a refused start issues neither" | wiring order, R7 |
| `src/app/api/me/route.test.ts` › "member GET stamps ctx.tier after getOrCreateMember (args pool, scope, sub, tier)" | stamp |
| `route.test.ts` › "super_admin GET never stamps; a refusal never stamps" | D86 excluded |
| `route.test.ts` › "stampTier rejects → still 200 with the same body; one log line with event only (no sub, no email)" | R7, no PII |
| `src/server/members/members.db.test.ts` › "stampTier sets the tier; the same tier again writes nothing (xmin unchanged); updated_at untouched; other sub and other org untouched" | stamp |
| `src/server/identity/sync.db.test.ts` › "tier refresh: created rows get the upstream tier; promote and demote existing rows; org_roles absent leaves tier; [] clears it; disabled clears it" | sync |
| `sync.db.test.ts` › "tier refresh writes no audit row and leaves counts.updated unchanged; a second identical sync changes no tier (xmin)" | silent, idempotent |
| `src/server/notifications/notifications.db.test.ts` › "work waiting: new seat request notifies every active Manager and Admin once; never the actor, a User, tier null, deactivated, left, removal-pending, or another org" | AC1 |
| `notifications.db.test.ts` › "work waiting: return started by the owner and by a Manager (actor dropped); extension started by the owner" | AC1 |
| `notifications.db.test.ts` › "work waiting: duplicate seat request adds no row; failure after the fan-out rolls back every row; 31-day-old row deleted on next write" | AC2 |
| `src/server/members/tier-usage.test.ts` › "members.tier is named in SQL only by members.ts, sync.ts and recipients.ts" (scan non-test `src/**/*.ts`; string/template literals containing both `members` and `\btier\b`) | AC3 guard |
| `scripts/schema-check.mjs` section 21 (run by `pnpm schema:check`) | AC4 |

## Approach
1. **Migration + docs** as above; add schema-check section 21; README bullet. (R2.)
2. **Parse (lib)**: in `parseOrgMembersPage`, compute `tier` from `raw.org_roles`: if
   `Array.isArray(raw.org_roles) && raw.org_roles.every((r) => typeof r === "string")` → `tierFromOrgRoles(raw.org_roles)`
   (reuse; no second mapping), else `undefined`. Set it on both active and disabled items. A malformed `org_roles`
   never rejects the page (the field is optional and non-authoritative). Update the doc comment.
3. **Diff (lib)**: `LocalMember.tier: Tier | null`; `MemberCreate.tier: Tier | null` (`u.tier ?? null`);
   `MemberDiff.tier: { id: string; tier: Tier | null }[]` for existing rows (left or not): target = `null` when
   `u.status === "disabled"`, else `u.tier`; skip when target is `undefined` or equals `m.tier`. Tier-only changes never
   enter `update`. Doc comment: "Disabled upstream users never change a row, except that their tier snapshot is cleared
   (D127)".
4. **Sync (server, High)**: add `tier` to the `for update` select and to `LocalMember`; insert `tier` with `$5::text[]`;
   after the update block, if `diff.tier.length`:
   `update members m set tier = x.tier from unnest($2::uuid[], $3::text[]) as x(id, tier) where m.org_id = $1 and
   m.id = x.id and m.tier is distinct from x.tier` via `orgQuery`. No `updated_at`, no audit, `counts` unchanged. It runs
   inside the existing transaction, which already holds every org member row `for update`: no new lock edge.
5. **Stamp**: `stampTier` in `members.ts`:
   `update members set tier = $3 where org_id = $1 and sub = $2 and tier is distinct from $3` via `orgQuery`
   (autocommit, single statement, no tx, no `updated_at`, no audit). In `GET /api/me`, member branch only, after
   `getOrCreateMember` returned ok:
   `try { await stampTier(pool, ctx.scope, ctx.sub, ctx.tier); } catch { console.error(JSON.stringify({ event: "member_tier_stamp_failed" })); }`
   then return the same body. The super-admin branch returns before it (D86 never stamped); refusals return before it.
   R7: all 401/403 come from `withAuth` or `getOrCreateMember` before this write; the stamp can never produce
   401/403/503. Steady state stays write-free (`is distinct from` in SQL).
6. **Recipients (server)**: `src/server/notifications/recipients.ts`:
   ```sql
   select id from members
   where org_id = $1 and tier in ('manager', 'admin') and status = 'active'
     and left_org_at is null and removal_requested_at is null
   order by id
   ```
   via `orgQuery`, on the writing tx client, no row lock. Does not drop the actor (`writeNotifications` does it by
   `sub`, `write.ts:34`, single place). Doc comment: recipient choice only, never authorization (D127).
7. **Builders (lib)**: `workSeatRequest(ids, requestId, ref: SeatRef)` → kind `work_seat_request`, entity
   `seat_request` + request id, payload `payloadOf(ref)`; `workDeviceReturn(ids, deviceId)` and
   `workDeviceExtension(ids, deviceId)` → entity `device` + device id, payload `{}` (Manager+ can open any device,
   DEV-11; `notificationHref` already routes these kinds, `notifications-state.ts:38-42`; copy exists,
   `src/ui/copy/notifications.ts:52-54`). Kinds and entity types already pass `notifications_kind_check` /
   `notifications_entity_type_check` (`20261203150000_notifications.sql:18-23`) and `types.ts:11-13`: no migration and
   no UI change.
8. **Wiring**: each call is `await writeNotifications(c, scope, actorSub, workX(await managerRecipientIds(c, scope),
   ...))`, last before the load/return, after `writeAudit`, success path only:
   - `createRequest`: inside `if (id) { ... }` after the audit (only a real insert; the duplicate branch adds nothing),
     ref `{ seat: seat.code, room: seat.roomCode }`.
   - `startReturn`: `workDeviceReturn(ids, deviceId)`; `startExtension`: `workDeviceExtension(ids, deviceId)`.
   Lock order unchanged: the recipient select and `writeNotifications` take no member/room/seat lock.
9. **Spec + R6** (docs):
   - §2 *Member* (:89-90): replace "simap never stores passwords or Identity data beyond these." with "simap never stores
     passwords or Identity data beyond these, except one role snapshot per member (`tier`), used only to choose who
     receives Manager+ notifications (NTF-01) and never to authorize (D127)."
   - §4 Member row (:137): add to fields "role snapshot `tier` (optional: user / manager / admin)"; add to notes
     "`tier` is stamped from the member's own token on `GET /api/me` (never from the D86 grant) and refreshed from
     Identity `org_roles` on member sync; it lags like token roles (D7), is not sent to clients and never authorizes
     (D127)."
   - NTF-01 work-waiting bullet (:955-957): append "Recipients are the org's active members whose role snapshot is
     Manager or Admin (§4, D127), except the actor and members who left or whose removal is pending; a promotion counts
     after the member's next sign-in or member sync. A re-sent duplicate seat request notifies nobody; cancelling or
     deciding the work does not remove these rows."
   - §12 Change log, new top row: "| 2026-12-03 | D127 (M-135): Manager+ work-waiting recipients come from a role
     snapshot `members.tier`, stamped on `GET /api/me` and refreshed on member sync; recipient choice only, never
     authorization. §2 *Member*, §4 Member row and NTF-01 amended (SIM-093.6). |"
   - **Proposed CLAUDE.md change (needs Ming's approval at this plan gate; do not edit otherwise):** at the end of R6
     add: "`members.tier` is a role snapshot used only to choose notification recipients; it is never read for
     authorization (D127)." If not approved, the implementer records it as a follow-up instead.
10. Checks: `pnpm format:check && pnpm typecheck && pnpm check:layers && pnpm test && pnpm build`; locally with Postgres:
    `pnpm migrate && pnpm schema:check && pnpm migrate:smoke && pnpm test:db` (CI runs `test:db`).

Rules: R1 (parse/diff/builders in lib, SQL in server, route only calls server); R2 (expand-only reviewed migration);
R3 (no config); R5 (tests above); R6 (every query via `orgQuery` with `org_id = $1`; `tier` never read for access, guard
test); R7 (stamp after auth and after every refusal, best-effort, never 401/403; notifications only on success inside
the domain tx); R4 (no backfill, no retraction, no UI, no lock-order hardening — follow-ups).

## Specialist input used
`consult-database-optimizer.md`:
- Adopted: `text` + named check, nullable, no default, no backfill; conditional `is distinct from` stamp as one
  standalone autocommit statement, no `updated_at`; sync tier update inside the existing locked tx with the guard;
  lock-free recipient select on the tx client after the audit; `createRequest` fan-out only inside `if (id)`; tier kept
  out of DTOs; schema-check items; rollback and stamp-idempotence tests.
- Rejected: partial index `members_org_manager_plus_idx` — `members` is small, the query is org-scoped and the
  `(org_id, sub)` unique index already gives the `org_id` prefix; an index on `status`/`left_org_at` predicates only
  helps if the query repeats them exactly, and it adds schema-check surface for no measured need (the db consult itself
  marks it optional; the api consult recommends none). Follow-up if profiling shows a need.
- Rejected: recipient cap (`maxRecipients`, truncate) — AC1 requires every Manager and Admin; truncation would silently
  break it. Fan-out is bounded by the org's member count and the cleanup is already bounded (`cleanupBatch`, write.ts:54).
- Rejected (follow-up, R4): `order by id` on the sync `for update` select — a pre-existing latent lock-order issue this
  ticket does not widen (no new lock edge).
- Not adopted: concurrency smoke test (stamp vs a held share lock) — the stamp is a single statement holding no other
  lock, so it can only wait, not deadlock; reviewer verifies statically.
- OQ "tier for left members": adopted — left rows keep their tier; the recipient filter excludes them.

`consult-api-platform-engineer.md`:
- Adopted: reuse `tierFromOrgRoles`; tolerant `org_roles` parsing (absent/malformed → unchanged, never rejects the
  page; `[]` or unknown keys → null); separate diff list for tier; `$5::text[]` on create; best-effort stamp in try/catch
  after `getOrCreateMember`, member path only, not in PATCH; helper in `src/server/notifications/`, actor dropped only
  by `writeNotifications`; three wiring points and payload/entity choices; spec §2/§4/NTF-01/changelog and R6 wording.
- Adopted (where the consults differ): **disabled upstream users get `tier = null`** — a disabled Identity account
  cannot sign in, so work rows for it are dead weight and could mask that the org has no active Manager; the column is
  non-authoritative and re-enabling restores it on the next sync or sign-in. The db consult's "leave as-is" was about
  left members, which stay excluded by `left_org_at`.
- Adopted: tier-only sync changes are silent (no audit row, no `counts.updated` change) — role changes are audited in
  Identity, the snapshot grants nothing, and changing counts would touch the sync-result UI (out of scope).
- Rejected: including `tier` in the first-visit `ensure` insert — `stampTier` right after `getOrCreateMember` covers the
  first visit with one extra guarded statement and leaves `ensure` unchanged.

## Assumptions
- A1 Role key format verified: USR-29 returns `org_roles` = "role keys of {key} held in that org"
  (`docs/requests/org-admin-api-org-members.md:33-34`, :91-92), i.e. `simap:admin` / `simap:manager` / `simap:user`
  (spec §2 Roles :56-58), exactly the keys in `src/lib/auth/tier.ts:5-9`. App-scope `simap:member` is never org-scoped
  and is ignored anyway. Disabled users also carry `org_roles`.
- A2 Work kinds verified: `work_seat_request`, `work_device_return`, `work_device_extension` are already in
  `notifications_kind_check` (`db/migrations/20261203150000_notifications.sql:21`), `NOTIFICATION_KINDS`
  (`types.ts:11-13`), the copy and `notificationHref`; `build.ts` has no work builders yet (added here). No
  notifications migration needed.
- A3 Existing sync fixtures send no `org_roles` (`sync.db.test.ts:28-39`), so they exercise the "absent → unchanged"
  path; existing request/handoff/notification DB tests create members with `tier` null, so they see no new rows.
- A4 Rollout lag (D7/D127 accepted): with no backfill, nobody receives work notifications until a sync or their next
  `GET /api/me`; a demoted Manager keeps receiving until then. Stated in Ming verification.
- A5 A Manager+ who starts a return on the owner's behalf: the other Managers/Admins are notified (D126); the owner gets
  nothing (093.3 A3). A D86 super-admin actor has no member row, so every Manager+ is notified.
- A6 Left members who return to the org (`diff.returned`) get their tier refreshed in the same sync.
- A7 Hotspots: no other open ticket (IN_PROGRESS / REVIEW / DONE) edits these files. SIM-107 (DONE) is UI-only;
  SIM-093.3 (which touched `handoffs.ts`, `build.ts`, `notifications.db.test.ts`) is MERGED. SIM-093.5 (BACKLOG) is UI.
- A8 Size: ~250 changed lines of product code + docs, ~350 of tests; kept as one ticket (see Split proposal).

## Blocking questions
None. (The CLAUDE.md R6 wording is a yes/no for Ming at this plan gate with a non-blocking default: not edited, recorded
as a follow-up.)

## Split proposal
None. The ticket is already slice 2 of SIM-093.3 (D127). Total diff is above ~400 lines mainly because of tests; a
further split (snapshot only / fan-out only) would ship either an unused column or a fan-out with no recipients.
