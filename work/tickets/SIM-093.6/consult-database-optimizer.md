## Findings

**Existing state (verified in code)**
- `members` history is all expand-only `alter table members add column ... null` (`20261130120000_member_sync.sql` left_org_at, `20261202120000_member_removal.sql` removal_requested_at, plus photo/pixel_look with named check constraints `members_photo_check`, `members_pixel_look_check`). schema-check.mjs has one numbered section per migration (section 15 left_org_at, 18 removal_requested_at, both asserting "exists and is nullable"; sections 12/13 assert named check refusals with SQLSTATE 23514). Newest sections are around 18-19, so the new one is likely 20+.
- `src/lib/auth/tier.ts` already has `Tier = "user"|"manager"|"admin"` and `tierFromOrgRoles(roles)`. Reuse it. The `/api/me` stamp and the sync parse should NOT invent a second parser. `accessFromToken` returns `via: "member" | "super_admin"`; `ctx.access === "super_admin"` is already the branch in `GET /api/me`.
- `GET /api/me` (`src/app/api/me/route.ts`): the super_admin branch calls read-only `getMember`; the member branch calls `getOrCreateMember`, which does a plain `find` (no lock) and only opens a tx on first insert. So today `/api/me` is a lock-free read in the hot path (called on every page load).
- Sync (`src/server/identity/sync.ts`): `runMemberSync` does the Identity read OUTSIDE any tx, then one tx that starts with `select ... from members where org_id = $1 for update`. That locks ALL org member rows in unspecified (scan) order, then updates. `UpstreamMember` (`src/lib/validate/org-members.ts`) has no roles field yet; `parseOrgMembersPage` and `diffMembers` (`src/lib/members/sync-diff.ts`) need extending. I could not confirm what field the Identity members read returns for roles (USR-29); that is an open question.
- Lock order in the writing paths: `createRequest` takes `lockMembers` (`for share`, `order by id`) -> room (share) -> seat (share) -> insert. `handoffs.ts` start paths take the member `for share` (lines ~152, ~499) then the device `for update`. Other writers lock members `for update` first (manage.ts, pixel-look, setOwnDisplayName). So the convention is "member rows first". `writeNotifications` is documented as taking no locks and is called last, after audit.
- `writeNotifications` takes explicit `memberId`s, joins `members` for org + `m.sub <> actor` and drops the actor. It does not itself filter status/left/removal; the recipient helper must.

## Recommendations

**Migration** (`db/migrations/20261203xxxxxx_members_tier.sql`, forward-only, expand-only):
```sql
alter table members add column tier text null;
alter table members add constraint members_tier_check
  check (tier is null or tier in ('user','manager','admin'));
create index members_org_manager_plus_idx on members (org_id, id)
  where tier in ('manager','admin') and status = 'active'
    and left_org_at is null and removal_requested_at is null;
```
- Type: `text` plus a named check, same style as other members checks (no enum: enum changes are not expand-friendly). Nullable, no default, no backfill (ticket says no backfill): the add is catalog-only, no rewrite. `NOT VALID` is unnecessary since all rows are null. A plain `alter ... add constraint` takes a brief ACCESS EXCLUSIVE lock plus a scan of `members` (small table); if you want zero scan, add `NOT VALID` then `VALIDATE` in the same migration; optional.
- Index: the recipient query is org-scoped over a small set of Manager/Admin rows. Partial index is cheap and the table is small, so it is optional; if added, key on `(org_id)` and make it partial on `tier in ('manager','admin')` only. Avoid baking `status`/`left_org_at`/`removal_requested_at` predicates in the index unless the query repeats them exactly (the planner needs predicate implication). Simpler: partial on `tier in ('manager','admin')`, filter rest in the query. Check the migrator handles `create index` (non-CONCURRENTLY) inside its transaction; on a small table a plain create is acceptable, but note the rule "never lock in production" in the migrations README before choosing.
- Old image keeps working: it never references `tier`, so expand-only is safe (R2).

**Stamp on `/api/me`**
- Only in the member branch (`ctx.access !== "super_admin"`), from `ctx.tier` (already derived from the verified token). Do it as a conditional single-row write: `update members set tier = $3, updated_at = ... where org_id = $1 and sub = $2 and tier is distinct from $3`. Skip entirely when equal so steady-state `/api/me` stays write-free (no row lock, no WAL, no `updated_at` churn). Do not touch `updated_at` if it feeds ETags or sync logic (check) .
- Do the stamp after the existing find/ensure, as its own short statement; do not wrap `/api/me` in a longer tx. The row lock taken by `UPDATE` is held only to statement end under autocommit.
- Never stamp for super_admin (no member row or not the member's own role). Also do not stamp a deactivated/left member differently: tier is just a snapshot; the recipient query filters status.
- Never read `tier` for authorization (AC3); keep the column out of any `withAuth` path and out of `MeMemberDto` unless needed. Consider not returning it to the client at all.
- R7: this is after-auth work, no 401/403 after the write; failures of the stamp should not turn into an auth error (best effort: catch and log, still return the DTO; or let it be a 500, but never 401/403).

**Sync refresh**
- Extend `UpstreamMember` with `tier: Tier | null` via `tierFromOrgRoles(org_roles)`. Missing or unknown roles field: treat as "unknown" and leave the existing `tier` unchanged (do not null it), so an Identity shape change cannot wipe the snapshot.
- Apply inside the existing sync tx, which already holds `for update` on all org member rows, so there is no new lock: one extra `update members m set tier = x.tier ... from unnest(...) where m.org_id = $1 and m.id = x.id and m.tier is distinct from x.tier`. Put it before the audit rows; no audit entry needed per tier change (or fold into `member.update` fields, but that changes audit volume; recommend none).
- For members that left (`diff.leave`): leave `tier` as-is; the recipient filter excludes `left_org_at is not null`.
- Insert path: include `tier` in the `insert into members` for created rows.

**Recipient helper** (`src/server/notifications/recipients.ts` or inside `write.ts` neighbours, `import "server-only"`):
```sql
select id from members
where org_id = $1 and tier in ('manager','admin') and status = 'active'
  and left_org_at is null and removal_requested_at is null
order by id
```
- Plain read (no `for share`/`for update`), executed on the writing tx client `c`, after the domain write and audit, immediately before `writeNotifications`, consistent with "no member locks". Pass the actor-excluded behaviour to `writeNotifications` (it already drops `m.sub = actor`). Add a `limit` guard (e.g. NOTIFICATION_LIMITS.maxRecipients, 200) so a huge org cannot create an unbounded insert; log/truncate rather than fail the domain write.
- Use `orgQuery` (R6 org_id = $1 scope).

## Risks

- **Deadlock (sync vs writers):** sync `select ... for update` on all member rows is in heap order, not id order; `lockMembers` locks `for share` in `order by id`. Two txs taking overlapping member locks in different orders can deadlock. That risk already exists today; the new work must not widen it. The recipient SELECT takes no row locks, and the sync tier update runs after sync already holds every row lock, so neither adds a new lock edge. Recommendation: do not add `for update/share` to the recipient query, and (cheap hardening, optional, in scope only if desired) add `order by id` to the sync member lock query. Mention as follow-up if outside plan.
- **`/api/me` stamp vs writers:** the conditional UPDATE needs a row-exclusive lock on the member row. Writers hold `for share` on actor/subject member rows for the whole domain tx (createRequest, startReturn, startExtension); `for share` conflicts with UPDATE, so a stamp for a member mid-write waits until that tx commits. Waiting is not a deadlock because the `/api/me` request holds no other locks (single autocommit statement). Conversely `FOR UPDATE` on members by sync/manage holds against the stamp the same way. Keep the stamp one standalone statement; never stamp from inside a tx that has already locked other rows (rooms/seats/devices) because it would acquire a member lock out of order. Also set a short `lock_timeout`/accept the wait; the stamp is `is distinct from`-guarded, so contention only occurs on an actual tier change (rare).
- **Stale snapshot (D7 accepted):** a new Manager gets no "work waiting" until they open the app or sync runs; demoted Managers keep receiving until refresh. A Manager who never opens the app after promotion and with sync off is never a recipient. Document as expected; null tier = no notification. At rollout, with no backfill, all existing rows are null, so nobody is notified until each Manager visits (`/api/me`) or a sync runs. Mention to Ming in the verification steps.
- **Privilege-flag misuse:** a nullable `tier` column on members invites later use for authorization. Keep it out of DTOs, and add a code comment plus a reviewer check/grep test (R6/AC3).
- **Fan-out size inside the write tx:** N managers x N inserts plus one `pg_notify` each and bounded cleanup per recipient (the cleanup runs `for update skip locked` per recipient on `notifications`); cost is O(managers) in the user's request. Fine for expected org sizes but cap it.
- **Duplicate request:** `createRequest` must call the helper only when `ins[0]` returned a row (new insert), not on conflict; the existing structure (`let id = ins[0]?.id; if (id) {...audit...}`) is where to place it.
- **`/api/me` rate:** the conditional update keeps it read-only in steady state; make sure the equality check is in SQL so the common path does not write.

## Test coverage

- **schema-check.mjs:** new numbered section: column exists, `text`, nullable; `members_tier_check` refuses `'owner'` with 23514 and accepts `user/manager/admin/null`; if the index exists, check it exists in `pg_indexes` and is partial; confirm an old-shape insert (without tier) still works (expand-only); confirm the migration is the last applied and later runs are idempotent (follow the existing `members_photo` "later run applies" pattern at lines ~160). Add the same section to the real-schema check list.
- **test:db (new `notifications.db.test.ts` cases and requests/devices DB tests):** (a) fan-out: 1 Admin + 2 Managers + 1 User, each event creates exactly 3 rows (minus actor if actor is a Manager+); (b) filters: deactivated, `left_org_at` set, `removal_requested_at` set, tier null, and a different org Manager get nothing; (c) duplicate seat request creates no second set; (d) rollback: a failure after the fan-out (e.g. forced error) leaves no notification rows and no pg_notify; (e) stamp: `/api/me` stamps `manager`; second call causes no write (check `updated_at`/xmin unchanged); super_admin does not stamp and does not create a row; stamp does not change tier for a different member; (f) sync: tier refreshed from `org_roles`, promoted and demoted, unknown/missing roles leave tier unchanged, `left` members keep tier but are not recipients; (g) concurrency smoke: stamp while a `createRequest` tx holds the member share lock completes after commit without deadlock; (h) retention: 30-day cleanup still applies to the new recipients.
- **Unit:** `tierFromOrgRoles` cases already exist; add recipient selection query shape (lock-free, org scoped, `order by id`) and sync-diff tier handling, plus a source-scan test that no `src/server/http`/with-auth code reads `members.tier`.
- Also update `src/server/devices/devices.test.ts` / `requests.test.ts` statement-order tests (they assert query order by regex): the recipient select must sit after audit and have no `for share|for update` suffix.

## Open questions

1. Which Identity field carries roles on the members read (USR-29): `org_roles` as `string[]`, or an app-qualified list? Which shape for a member with no simap role (empty list -> tier null vs 'left')? Needs the Identity contract before parsing.
2. Should tier also be nulled (not just left) when a sync shows a member has no simap role? Recommend: set null only when the roles field is present and contains no simap role; ignore when absent.
3. Should the stamp write `updated_at`? Recommend no (tier is a snapshot, not a profile edit), unless `updated_at` is used for cache invalidation.
4. Recipient cap value, and whether to include the partial index at all (members table is small; the query is `org_id`-scoped and already uses `(org_id, sub)` unique index prefix).
5. Is adding `order by id` to the sync `for update` select (existing latent deadlock vs `lockMembers`) in scope, or a follow-up (R4)?
6. Rollout: accept "no one notified until visit/sync" with no backfill (ticket out-of-scope), and should Ming be told to run Sync now after merge?

Files consulted: /home/user/simap/work/tickets/SIM-093.6/ticket.md, /home/user/simap/work/decisions.md (D127, line 134), /home/user/simap/work/tickets/SIM-093.3/plan.md, /home/user/simap/db/migrations/20261130120000_member_sync.sql, /home/user/simap/db/migrations/20261202120000_member_removal.sql, /home/user/simap/scripts/schema-check.mjs, /home/user/simap/src/server/notifications/write.ts, /home/user/simap/src/server/identity/sync.ts, /home/user/simap/src/server/identity/org-members.ts, /home/user/simap/src/server/members/members.ts, /home/user/simap/src/server/requests/requests.ts, /home/user/simap/src/app/api/me/route.ts, /home/user/simap/src/lib/auth/tier.ts. Not read in full: schema-check.mjs body (only grep), sync-diff.ts, manage.ts, handoffs.ts start paths; verify their exact line positions during planning.
