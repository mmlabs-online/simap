## Findings

- **Migration conventions** (`db/migrations/20261120150000_init.sql` header, `20261201120000_room_chat.sql`, `20261202150000_chat_mentions.sql`):
  - Every table has `org_id uuid not null`.
  - Every FK target has `unique (org_id, id)`, and every FK is composite `(org_id, x)`.
  - Every unique key and index leads with `org_id`.
  - Enums are text plus a check constraint.
  - Migrations are forward-only and expand-only, with a header comment saying so.
  - Names follow `<table>_<what>_fkey`, `_key`, `_check` and `_idx`. `scripts/schema-check.mjs` asserts constraint names, for example `chat_message_mention_member_fkey` and `_range_check` in its section 16b.
- **Members are never deleted.**
  - `members.id` is the uuid PK, `members_org_id_key (org_id, id)` exists, and `sub` is the Identity account.
  - There are three separate "gone" signals:
    - `status = 'deactivated'` is set in `src/server/members/manage.ts` (`deactivateLocked`, around line 499). Both Admin deactivation and `requestMemberRemoval` go through it.
    - `left_org_at` is set by `markMemberRemoved` (`manage.ts`, around line 572).
    - `left_org_at` is also set by the Identity sync (`src/server/identity/sync.ts`, around line 194), which does not touch `status`. A member the sync marks as left can still have `status = 'active'`.
  - `reactivateMember` clears these.
- **The mention FK is stricter than the push FK needs to be.** `chat_message_mention` uses `(org_id, member_id) -> members(org_id, id)` with no cascade. A `push_subscriptions` table would use the same pattern.
- **The mention lookup shape.**
  - Mentions have PK `(org_id, message_id, start_cp)`. A message has at most 5 mentions, which may repeat a member.
  - After the post commits, the server reads the distinct `member_id` values for that message (the PK covers the lookup). It then needs the push subscriptions for those members.
  - The existing `chat_read_room_idx` and `chat_message_author_time_idx` are unrelated to this lookup.

## Recommendations

1. **One new migration, for example `20261202160000_push_subscriptions.sql`.** The header should say SIM-102.1, PRE-08, D105/D106, expand-only, and that the previous image ignores the table. It should create only the new table and indexes, with no changes to existing tables, which satisfies R2.

2. **Table shape.**
```sql
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text null,          -- optional label, bounded
  created_at timestamptz not null default now(),
  last_success_at timestamptz null,   -- optional
  constraint push_subscriptions_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint push_subscriptions_org_endpoint_key unique (org_id, endpoint),
  constraint push_subscriptions_endpoint_check check (btrim(endpoint) <> '' and char_length(endpoint) <= 2048),
  constraint push_subscriptions_keys_check check (btrim(p256dh) <> '' and btrim(auth) <> ''),
  constraint push_subscriptions_org_id_key unique (org_id, id)  -- only if something will reference it
);
create index push_subscriptions_member_idx on push_subscriptions (org_id, member_id);
```
   - **Keys.** Store the three fields `web-push` needs: `endpoint`, `keys.p256dh` and `keys.auth`. Don't store `expirationTime`. These keys are client-side subscription secrets, not VAPID keys. Never log them, never put them in audit meta, and never return them in a GET. A list endpoint should return only `id`, a short label and `created_at`. The VAPID private key stays in env only (R3), with names added to `.env.example`.
   - **Endpoint uniqueness.**
     - Unique on `(org_id, endpoint)` follows the repo rule that every unique key includes `org_id`. Endpoints are globally unique per browser profile, so a global `unique (endpoint)` would be tighter.
     - The same browser can switch accounts or orgs. A subscribe should therefore be an upsert on the endpoint that re-owns the row to the current `(org_id, member_id)` and refreshes the keys, so a shared browser never pushes to the previous user.
     - The simplest way to do that is to delete any row with the same endpoint in other orgs in the same transaction. The alternative is a global unique index on `endpoint`, which is acceptable because the table is org-scoped by data, not by key. Decide in the plan and cover it in schema-check.
     - Cap rows per member (for example 10 or 20) in the service, and answer a breach with a 422 domain refusal.
   - **Cascade.** Don't add `on delete cascade` from members, because members are never deleted. The no-cascade composite FK matches `chat_message_mention` and `chat_read`.

3. **Cleanup on deactivation and removal (service code, not DB).**
   - `deactivateLocked` is the single choke point. `requestMemberRemoval` calls it, and `markMemberRemoved` follows it. Add `delete from push_subscriptions where org_id = $1 and member_id = $2` there, in the same transaction as the status update.
   - Cover the sync path too. `sync.ts` sets `left_org_at` without deactivating, so also delete the subscriptions in `mark(diff.leave, true, …)`.
   - Don't rely on cleanup alone. The sender query should also join `members` and filter `status = 'active' and left_org_at is null`.
   - Reactivation does not restore subscriptions. The member opts in again, which matches the spec ("kept until … the member is deactivated").

4. **Sender query** (after commit, never failing the post):
```sql
select s.id, s.endpoint, s.p256dh, s.auth
from push_subscriptions s
join members m on m.org_id = s.org_id and m.id = s.member_id
where s.org_id = $1 and s.member_id = any($2::uuid[])
  and m.status = 'active' and m.left_org_at is null
```
   - `$2` is the distinct mentioned member ids minus the author. Take them from the post handler's in-memory list, or read them from `chat_message_mention` by `(org_id, message_id)`, which the PK covers.
   - `push_subscriptions_member_idx (org_id, member_id)` serves the join. Add no other indexes. The `(org_id, endpoint)` unique key serves the 404/410 cleanup, which should be `delete … where org_id = $1 and endpoint = $2`.

5. **R6.** Scope every query by the verified token's `org`. Subscribe, unsubscribe and list act only on the caller's own `member_id`, resolved from the token. A delete by id must include both `org_id` and `member_id`. Roles don't matter, so there are no tier checks. Never accept a member id from the client. Route handlers must return 401/403 only from the auth wrapper (R7). A repeated subscribe or unsubscribe has to be idempotent (200), because `apiFetch` re-sends.

6. **schema-check additions** (a new section after 16b, in the same style):
   - a cross-org `member_id` is refused with 23503 `push_subscriptions_member_fkey`;
   - a duplicate `(org_id, endpoint)` is refused with 23505 `push_subscriptions_org_endpoint_key`;
   - an empty endpoint or empty keys are refused with 23514;
   - the same endpoint is allowed in a different org if the plan keeps the per-org key.
   - Also update `db/migrations/README.md` (the schema list near line 88) with a bullet for the new table.

7. **Payload and logging.** The payload holds only the room name, the sender and the first ~80 characters of the body. Don't log endpoints or keys. Delete the row on 404/410 and keep it on other errors.

## Risks

- **Stale subscriptions after a sync-only leave.** Without the sender-side `m.status` and `left_org_at` filter, a member who left the org via sync could still be pushed to.
- **Shared browser, account switch.** Without the endpoint re-own upsert, the old member's row stays tied to that browser and the new user's messages could reach the wrong member.
- **Endpoint length.** Push-service endpoints can be long (FCM roughly 200 to 500 characters). The 2048 limit is a safe bound. A btree unique key on text is fine at that size.
- **Retention.** Subscriptions are never deleted by time, only by the spec's rules, so a dead browser that never returns 404/410 stays as a row. The per-member cap bounds this.
- **Push after unsend.** If the sender reads the body after commit and the message was unsent in between, it must skip the push. Read it inside the post flow, not later.
- **New dependency.** `web-push` is approved by D105, but it is a stack addition. Check that it works under the Next.js standalone image (SIM-004) and add it to the lockfile.

## Open questions

1. Per-org `unique (org_id, endpoint)` plus delete-on-resubscribe, or a global `unique (endpoint)`? I recommend the former for consistency with the repo's rule.
2. What is the per-member subscription cap, and is it enforced in the service or by a trigger? I recommend the service.
3. Should the sync-leave path (`left_org_at` without deactivation) delete subscriptions, or only be filtered at send time? I recommend both.
4. Is a `last_success_at` or label column wanted now? Adding it later is expand-only, so it is optional.
5. Does SIM-102.1 include the subscribe, unsubscribe and list API, or only the table plus schema-check? SIM-102.2 probably owns the sender and service worker, so confirm the split to stay within R4.

Files reviewed:
- /home/user/simap/db/migrations/20261202150000_chat_mentions.sql
- /home/user/simap/db/migrations/20261201120000_room_chat.sql
- /home/user/simap/db/migrations/20261120150000_init.sql
- /home/user/simap/db/migrations/20261202120000_member_removal.sql
- /home/user/simap/db/migrations/20261130120000_member_sync.sql
- /home/user/simap/src/server/members/manage.ts
- /home/user/simap/src/server/identity/sync.ts
- /home/user/simap/scripts/schema-check.mjs
- /home/user/simap/docs/spec-v1.md (lines 969 to 978)
