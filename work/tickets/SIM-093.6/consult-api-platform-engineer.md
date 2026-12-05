## Findings

**Existing code, as read**
- `src/lib/auth/tier.ts`: `tierFromOrgRoles(roles)` already maps exact keys `simap:admin`, `simap:manager` and `simap:user` to a tier (highest wins, anything else ignored, `Object.hasOwn` guard). `accessFromToken` returns `via: "super_admin"` only on the D86 path, where `org_roles` must be `[]`. The sync parser can reuse `tierFromOrgRoles` as is. A second mapping would drift.
- `src/lib/validate/org-members.ts`: `UpstreamMember` has `sub`, `email`, `displayName` and `status`, with no roles. `parseOrgMembersPage` rejects the whole page on any structural fault. It drops email and name for disabled users.
- `src/lib/members/sync-diff.ts`: `diffMembers` is a pure function. `update` is built only when email or name changes. Disabled upstream users never change a row. A tier change therefore needs its own diff field. It cannot ride on `MemberUpdate`, which is empty for a tier-only change.
- `src/server/identity/sync.ts`:
  - Creates go through `insert ... unnest(...) on conflict do nothing`.
  - Updates go through a separate `unnest` update that uses `coalesce`.
  - `counts.updated` is `diff.update.length`.
  - Each update writes a `member.update` audit row.
- `src/app/api/me/route.ts` GET:
  - It calls `getOrCreateMember` and returns 403 `forbidden` only when there is no email and no row. That happens before any write.
  - `ctx.tier` and `ctx.access` come from `accessFromToken` in `with-auth.ts`.
  - The super-admin branch returns early with `getMember` and never creates a row.
  - A deactivated member is stopped earlier by the member gate.
- `src/server/members/members.ts`: `find` and `ensure` select `COLS = "id, display_name, status, profile_confirmed_at"`. The `Row` shape does not include tier. `members.status` is `active` or `deactivated`.
- Removal-pending is `removal_requested_at is not null and left_org_at is null` (`db/migrations/20261202120000_member_removal.sql`).
- `writeNotifications` already drops rows where `m.sub = actor`. It joins through `members` of the scope org and fans out `pg_notify` per recipient. It runs last in the tx, after the audit rows.
- Wiring points in `src/server/requests/requests.ts` and `src/server/devices/handoffs.ts`:
  - `createRequest`: `ins.length > 0` marks a real insert. The audit is written inside `if (id)`. The duplicate path does a re-select. A notification call placed right after that audit therefore fires only on a new insert.
  - `startReturn`: no notification call yet. The audit is followed directly by `loadOne`.
  - `startExtension`: same shape as `startReturn`.
  - `startTransfer` (line 202) already shows the pattern: `writeNotifications` after the audit, before the load.
- USR-29 returns `org_roles` (role keys held in that org) on every item, disabled users included. Per the request doc, listed users hold at least one org-scoped simap role.

## Recommendations

**1. Where to stamp tier (R7)**
- Stamp in `GET /api/me`, after `getOrCreateMember` has succeeded and only on the member path. The super-admin branch returns before it, so the D86 grant is never stamped.
- Do the stamp as one idempotent statement: `update members set tier = $3 where org_id = $1 and sub = $2 and tier is distinct from $3`. It does no audit and does not touch `updated_at`. That keeps the common case a no-op.
- It must be best-effort. Wrap it in try/catch, log a generic event and still return the member. Never turn a stamp failure into 401/403 or 503. `/api/me` then stays a read in effect, with no late 401/403 (R7). The existing 403 paths all fire before any write.
- Put the stamp in a small `stampTier(db, scope, sub, tier)` in `members.ts`. For a first visit, include `tier` in the `ensure` insert, or stamp right after it. Don't add tier to `COLS` or `MeMemberDto`, because it is not an API field.
- Do not stamp in `PATCH /api/me`. The ticket scopes the stamp to GET. The AuthGate calls GET on every sign-in anyway.
- The stamped value is `ctx.tier` (from `org_roles` via `accessFromToken`, `via == "member"`). Tier and `access` are both frozen in ctx.
- A deactivated member never reaches the handler (gate 403 first), so it is never stamped. That is correct, since recipient filtering also checks `status`.

**2. org_roles to tier mapping**
- In `parseOrgMembersPage`, add `tier?: Tier | null` to `UpstreamMember`, computed with `tierFromOrgRoles` (import from `@/lib/auth/tier`; lib to lib is allowed). Do not invent a mapping, and do not call `accessFromToken` here.
- Exact keys only: `simap:admin` gives admin, `simap:manager` gives manager, `simap:user` gives user. Everything else is ignored, matching the token path.
- The D86 super-admin grant is excluded by construction. It exists only in tokens (`org_access == "super_admin"`, `roles` key, `org_roles == []`). The members read never reports it, and `/api/me` skips the branch. Add a unit test that `orgAccess: "super_admin"` never reaches `stampTier`.
- Add a fixture test with real USR-29 role keys (confirm the format in the request doc, line 34 vs `tier.ts` keys). A mismatch would silently produce null tiers.

**3. Sync refresh semantics**
- `org_roles` absent (older Identity): `tier` is `undefined`, meaning no change. The page is not rejected. The tier is not authoritative, so it is tolerated.
- `org_roles` present but not an array of strings: treat as absent (leave the tier). Do not fail the whole page, because the tier must not be able to block member sync.
- `org_roles` is an array but holds no simap tier key (`[]` or only unknown keys): set `tier = null`. A member who has lost the role stops being a recipient. It never grants anything.
- Disabled upstream users: set their tier to `null` if a row exists. This is a small, defensible exception to "disabled never changes a row". Otherwise a stale manager tier would stay recipient-eligible if the local `status` is still `active`. See Open question 1.
- Members missing upstream get `left_org_at`, and the recipient filter excludes them, so no tier clearing is needed.
- Create path: include the tier in the `insert ... unnest` (an added `$5::text[]`).
- Update path: add a separate diff list `tier: {id, tier}[]`. Add one `update members m set tier = x.tier from unnest($2::uuid[], $3::text[]) ... where m.org_id = $1 and m.id = x.id and m.tier is distinct from x.tier`, run inside the same tx.
- Do not add tier changes to `counts.updated` or to the `member.update` audit `fields`. Both are keyed on the email and name semantics, and changing them touches the sync-result UI. Add `tier` to the existing audit only as a decision for Ming, or keep it silent (Open question 2).
- Lag is like D7: a promotion or demotion shows only after the next sync (daily full read) or the member's next `/api/me`.
- A member with `tier = null` (never stamped, no backfill) is not notified until their first `/api/me` or sync. That is accepted, and the plan should say so.

**4. Manager+ recipient helper**
- Suggested `managerRecipients(c, scope): Promise<string[]>` in `src/server/notifications/` (server-only). Use `orgQuery`:
  `select id from members where org_id = $1 and status = 'active' and left_org_at is null and removal_requested_at is null and tier in ('manager','admin') order by id`
- It is read-only and takes no lock. It runs on the writing tx client, and the same query runs on both the DB test path and the production path.
- It does not exclude the actor. `writeNotifications` drops the actor by `sub`. Do the actor drop in one place only.
- The helper returns an id list. Event builders in `build.ts` then map ids to `NotificationEvent[]`. Check whether `build.ts` already defines `work_seat_request`, `work_device_return` and `work_device_extension` kinds (the 093.3 plan A5 says 093.6 edits `build.ts`). If not, add the kinds and payloads, and update the `NotificationEvent` types and UI copy, which are in the ticket's "wire" scope.
- Keep a pure selection function so it is unit-testable (the test plan asks for unit coverage of "recipient selection").

**5. Three wiring points**
- `createRequest`: inside `if (id) { ... }` after `writeAudit` (this is the new-insert branch, `ins.length > 0`). Call `writeNotifications(c, scope, actorSub, managers.map((m) => workSeatRequest(m, id, ref)))`, where `ref` comes from `seat.code` and `seat.roomCode`. The duplicate path creates nothing, which satisfies the "no second set" criterion.
- `startReturn`: after the audit and before `loadOne`. Payload: `handoffId`, device inventory number.
- `startExtension`: same placement. Payload also carries `newExpiresOn`.
- All three sit after the audit, last in the tx, so a rollback drops everything (including `pg_notify`). `writeNotifications` takes no new locks, so the lock order is unchanged.
- A Manager+ who starts a return for the owner is dropped as actor. The other Managers and Admins are still notified. The owner gets nothing (093.3 A3).
- Make no notification call from cancel or decide paths (out of scope).
- Check that `notification_events` kinds are allowed by any DB check constraint or allow-list in `notifications` (a CHECK on `kind` would need an expand migration; confirm in 093.3's migration).

**6. Migration**
- Expand-only: `alter table members add column tier text null check (tier in ('user','manager','admin'))`. No default, no backfill, no index (small per-org scan; add a partial index only if profiling shows a need).
- Add the schema-check section for the column and its check (`pnpm schema:check`). Never read the column in an authorization path. A grep in review for `tier` outside the helper, stamp and sync is a cheap guard.

**7. Spec and R6 amendments D127 requires**
- `docs/spec-v1.md` §2 *Member* (line 89): "simap never stores passwords or Identity data beyond these" must say simap also stores one Identity-derived field, a role snapshot (`tier`), used only to choose notification recipients, never to authorize (D127).
- §4 Member row (line 137): add `tier` (nullable `user`/`manager`/`admin`, snapshot; stamped on `GET /api/me` from the member's own token, refreshed on member sync from `org_roles`; lags like D7). Not shown in the UI or API DTOs.
- NTF-01: state that work-waiting events (new seat request, return, extension) go to every active Manager and Admin of the org except the actor, with recipients chosen from the snapshot. Add a Changelog row (D127, M-135).
- `CLAUDE.md` R6: after "roles come only from `org_roles`", add that `members.tier` is a recipient-selection snapshot only and never authorizes (D127). Mirror the wording in `.claude/loop.config.md` if R6 appears there. `CLAUDE.md` is Ming's file, so list the change in the plan for approval.

**8. Tests (R5)**
- Unit: `org_roles` parsing (absent, malformed, empty, unknown keys, multiple keys take the highest, super-admin shape), `diffMembers` tier list, recipient selection.
- DB (`pnpm test:db`):
  - Fan-out: one row per active Manager and Admin of the org, none for the actor, a User, a deactivated, left or removal-pending member, or another org's member.
  - Duplicate request: a re-sent request creates no second set.
  - Rollback: a failed tx leaves no notification rows.
  - Stamp: `/api/me` stamps the tier. A super-admin does not stamp. A stamp failure does not fail `/api/me`.
  - Sync: refresh sets the tier, clears it for a role-less or disabled member, and leaves it for an absent `org_roles`.
  - 30-day retention: rows follow the existing retention.

## Risks
- A late 401/403 in `/api/me`: if the stamp is placed before the existing refusal checks or can throw into the response, it breaks R7. Keep it after `getOrCreateMember`, wrapped in try/catch.
- Using `tier` as authorization by accident: nothing may read `members.tier` for access. Authorization must keep coming from the token only.
- Stale snapshot: a demoted Manager is notified until the next sync (up to a day) or their next `/api/me`. A new Manager who has not signed in gets nothing. This is accepted by D127 (lags like D7).
- Fan-out cost: one row plus one `pg_notify` per Manager+ per event. Fine for expected org sizes. It is bounded by the member count.
- Sync churn: an unconditional tier update would rewrite every row daily. Use the `is distinct from` guard.
- Malformed `org_roles` rejecting a page would block all member sync because of an optional field. Keep it tolerant.
- Hotspots: `handoffs.ts` and `build.ts` must rebase on SIM-093.3 (A5). Do not start before 093.3 merges.

## Open questions
1. Disabled upstream users: clear their `tier` to null (recommended), or leave the row untouched as the sync rule says today? This changes "disabled never changes a row".
2. Should tier-only changes in sync be audited (add `tier` to `member.update` `fields`) and counted in `updated`, or stay silent? Recommended: silent, no count change.
3. Which `kind` strings and payloads are already in `build.ts` and `NotificationEvent` from SIM-093.3 versus new here (and is there a DB CHECK on `notifications.kind`)? I did not read `build.ts` or the 093.3 migration.
4. Should `PATCH /api/me` also stamp? Recommended no (ticket says GET).
5. Confirm Identity `org_roles` carries the full key (`simap:manager`) and not a bare role name. This is the main correctness assumption of the mapping.
6. Should a Manager+ who starts a return for the owner notify the other Managers and Admins (D126 reading: yes)? The plan assumes yes.

Files read: `/home/user/simap/work/tickets/SIM-093.6/ticket.md`, `/home/user/simap/work/decisions.md` (D7, D86, D126, D127), `/home/user/simap/work/tickets/SIM-093.3/plan.md` (lines 105-118), `/home/user/simap/docs/requests/org-admin-api-org-members.md`, `/home/user/simap/src/lib/auth/tier.ts`, `/home/user/simap/src/lib/validate/org-members.ts`, `/home/user/simap/src/lib/members/sync-diff.ts`, `/home/user/simap/src/server/identity/sync.ts`, `/home/user/simap/src/server/identity/org-members.ts`, `/home/user/simap/src/server/members/members.ts`, `/home/user/simap/src/server/http/with-auth.ts`, `/home/user/simap/src/app/api/me/route.ts`, `/home/user/simap/src/server/notifications/write.ts`, `/home/user/simap/src/server/requests/requests.ts`, `/home/user/simap/src/server/devices/handoffs.ts`, `/home/user/simap/docs/spec-v1.md` (lines 86-93, 137). I did not read NTF-01's full text, `build.ts`, or the `notifications` migration.
