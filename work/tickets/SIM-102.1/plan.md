Status: READY

# Plan — SIM-102.1: Web Push for chat mentions: subscriptions, VAPID config and sending

> Gate: plan-approval. This plan touches **High paths**: `db/migrations/**` (new migration), `.env.example`
> (three new names) and server config (`src/server/push/config.ts`, which matches `**/config.*`). It may also touch
> `next.config.ts`, but only under the fallback in Approach step 9. Ming approves the plan before IMPLEMENT.

## Scope summary
- `docs/spec-v1.md` PRE-08 *Mentions and push* (lines 974-978): "A mentioned member (not the author) gets a Web Push
  notification on every browser where they turned push on (My Portal → Profile, with a one-time hint in the chat
  panel): room name, sender, first ~80 characters; clicking opens that room's Chat tab. No notification when a visible
  simap tab already shows that room's chat. Subscriptions are org-scoped, kept until unsubscribed, expired (404/410) or
  the member is deactivated. VAPID keys come from env. Sending happens after the post commits and never fails the
  post. No push for any other event (§9)."
- `work/decisions.md` D105: "real Web Push: a service worker, per-browser opt-in, push subscriptions stored per member
  (org-scoped), VAPID keys from env, and the `web-push` library (stack addition approved by this decision). Only a
  mention in room chat triggers a push."
- `work/decisions.md` D106: "SIM-102 splits into SIM-102.1 (server: subscriptions, VAPID config, send, cleanup) and
  SIM-102.2 (client: service worker, opt-in, click to open) … subscriptions kept until unsubscribed, expired (404/410)
  or the member is deactivated/removed."
- `work/ming-todo.md` M-123: Ming generates the VAPID key pair and stores the public key, private key and subject "under
  the env names SIM-102 adds to `.env.example`". Production outbound HTTPS must reach "fcm.googleapis.com,
  updates.push.services.mozilla.com, web.push.apple.com, *.notify.windows.com".

This ticket covers only the server half: the table, the subscribe, unsubscribe and key API, VAPID config, sending and
cleanup. The service worker, opt-in UI, click-to-open, manifest and the "chat visible" suppression belong to SIM-102.2
(ticket *Out of scope*, *Technical notes*).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Migration adds `push_subscriptions` with `org_id`, a unique endpoint and an index by (org_id, member); `pnpm schema:check` and `pnpm test:db` cover it. | Read `db/migrations/20261202160000_push_subscriptions.sql`. Locally, run `docker compose -f compose.dev.yml up -d && pnpm migrate && pnpm schema:check`: the new section `16c` passes, and check "2 every table has org_id not null" still passes. CI runs `pnpm test:db` (`push.db.test.ts`). |
| 2 | Subscribe stores or updates the caller's subscription; unsubscribe deletes it; another member's or org's subscription cannot be read or changed (R6). | `src/server/push/push.db.test.ts`: tests "subscribe inserts then upserts…", "unsubscribe deletes own row only, idempotent", "member B cannot unsubscribe A's endpoint", "org isolation…". `src/app/api/me/push/push-routes.test.ts` covers status codes. No route returns stored subscriptions. |
| 3 | A post mentioning members sends one push per subscription of each mentioned member, after commit; the author and unmentioned members get none; a push failure never fails or delays the post response beyond a short bound. | `src/lib/push/recipients.test.ts`, `src/server/push/send.test.ts` (fake `send`: one call per subscription; hung or rejecting sends resolve within the deadline; nothing throws), `push.db.test.ts` "sender: one push per subscription of mentioned members…". `src/app/api/rooms/[id]/chat/route.test.ts`: the push is scheduled through `after()` only on a 201 with mentions, and the 201 does not wait for it. |
| 4 | A 404/410 from the push service deletes that subscription; deactivating a member deletes theirs. | `push.db.test.ts` "410/404 deletes the row; 500, 413 and a timeout keep it"; `manage.db.test.ts` "deactivate deletes the member's push subscriptions; reactivate does not restore them"; `sync.db.test.ts` "sync leave deletes push subscriptions". |
| 5 | Payloads never carry another org's data; the private key never reaches a client bundle or logs; env names are in `.env.example` without values. | `src/lib/push/payload.test.ts` (only the passed fields, recipient-independent); `push.db.test.ts` "sender is org-scoped: an other-org member id gets nothing"; `send.test.ts` "logs carry no endpoint, keys, body or VAPID values"; `pnpm check:layers` passes; after `pnpm build`, `grep -rl "VAPID_PRIVATE_KEY" .next/static` finds nothing. Diff of `.env.example` shows three name-only lines. |
| 6 | With VAPID env unset the app runs, nothing is sent and subscribe answers a 409/422 domain refusal (not 401/403, R7). | `src/server/push/config.test.ts` (all unset gives off; partial or malformed throws, naming variables only); `push-routes.test.ts` "PUT subscription with push off gives 409 push_disabled; GET key gives {enabled:false, publicKey:null}"; `send.test.ts` "config off: no query, no send"; chat `route.test.ts` "post with mentions and push off: 201, nothing scheduled". `pnpm build` passes with no VAPID env. |

## Ming verification after merge
- M-123 before release: generate the VAPID key pair, set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` in
  the production secrets, and open outbound HTTPS to the four push hosts if egress is restricted. Without the keys,
  production simply runs with push off (AC6).
- End-to-end delivery to a real browser (Chrome, Firefox, iOS Home Screen) needs the SIM-102.2 service worker and
  opt-in. Ming checks it once SIM-102.2 is merged. This ticket verifies sending with a fake transport only. The
  ticket's "Manual: real VAPID keys locally, a mention reaches a subscribed Chrome profile" moves to SIM-102.2, because
  nothing can subscribe a browser until the service worker exists.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261202160000_push_subscriptions.sql` | create | New table `push_subscriptions` (R2, forward-only, expand-only) | **High** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | modify (after the chat mentions bullet, around line 101) | Schema list bullet for the new table, following the existing convention | no |
| `scripts/schema-check.mjs` | modify (new section `16c` after 16b, around line 1520) | AC1: constraint names, global endpoint key, cross-org FK | no |
| `.env.example` | modify (append 3 names, no values) | R3, AC5, M-123 | **High** |
| `package.json`, `pnpm-lock.yaml` | add `web-push` (exact pin) and devDep `@types/web-push` | D105 approved dependency | no |
| `src/server/push/config.ts` | create | `loadPushConfig(env)` and lazy `getPushConfig()`, modelled on `src/server/drive/config.ts` and `drive.ts:61-73` | **High** (`**/config.*`) |
| `src/server/push/config.test.ts` | create | AC6 unit tests | **High** (`**/config.*` glob matches `config.test.ts`) |
| `src/lib/validate/push.ts` | create | Pure validator for the subscribe and unsubscribe bodies, including the host allow-list | no |
| `src/lib/validate/push.test.ts` | create | Validator unit tests | no |
| `src/lib/push/payload.ts` | create | Pure payload builder (truncation, shape) | no |
| `src/lib/push/payload.test.ts` | create | Unit tests | no |
| `src/lib/push/recipients.ts` | create | Pure recipient selection (distinct, minus the author) | no |
| `src/lib/push/recipients.test.ts` | create | Unit tests | no |
| `src/server/push/subscriptions.ts` | create | `subscribeOwn`, `unsubscribeOwn` (org- and member-scoped SQL, cap) | no |
| `src/server/push/send.ts` | create | `sendMentionPushes` (after-commit sender, bounded, cleanup, logging) plus the default `web-push` transport | no |
| `src/server/push/send.test.ts` | create | Unit tests with a fake db and a fake transport | no |
| `src/server/push/push.db.test.ts` | create | DB integration tests (AC2-AC5) | no |
| `src/app/api/me/push/key/route.ts` | create | `GET` VAPID public key | no |
| `src/app/api/me/push/subscription/route.ts` | create | `PUT` subscribe, `DELETE` unsubscribe | no |
| `src/app/api/me/push/push-routes.test.ts` | create | Route tests (codes, 409 when off, validation) | no |
| `src/app/api/rooms/[id]/chat/route.ts` | modify (POST, lines 43-58) | Schedule `sendMentionPushes` with `after()` after a successful post | no |
| `src/app/api/rooms/[id]/chat/route.test.ts` | modify | Mock `next/server` `after` and `@/server/push/send`; scheduling tests | no |
| `src/server/members/manage.ts` | modify (`deactivateLocked`, right after `endPresenceForMember` at line 451) | Delete the member's subscriptions in the deactivation tx (AC4, D106) | no |
| `src/server/members/manage.db.test.ts` | modify | Deactivation cleanup test | no |
| `src/server/identity/sync.ts` | modify (`mark`, lines 189-199, only when `left === true`) | Delete subscriptions of members the sync marks as left (D106 "removed") | **High** (`src/server/identity/**`) |
| `src/server/identity/sync.db.test.ts` | modify | Sync-leave cleanup test | **High** (`src/server/identity/**`) |
| `next.config.ts` | modify **only if** `pnpm build` fails to bundle `web-push` (Approach step 9) | Add `serverExternalPackages: ["web-push"]` | **High** (`next.config.*`) |

`src/server/chat/chat.ts` is **not** modified: `postMessage` keeps its signature and DTO. Its 23 callers in tests stay
untouched.

## Data model / migration
`db/migrations/20261202160000_push_subscriptions.sql`. The header comment says: SIM-102.1 (PRE-08, D105/D106),
expand-only, the previous image ignores the table, and why the endpoint key is global (see Assumptions A1).

```sql
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text null,                  -- optional label from the client, trimmed, <= 120 code points
  created_at timestamptz not null default now(),
  last_success_at timestamptz null,      -- refreshed at most once a day per row
  constraint push_subscriptions_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint push_subscriptions_endpoint_key unique (endpoint),
  constraint push_subscriptions_endpoint_check check (endpoint like 'https://%' and char_length(endpoint) <= 2048),
  constraint push_subscriptions_keys_check check (
    char_length(p256dh) between 1 and 128 and char_length(auth) between 1 and 64),
  constraint push_subscriptions_user_agent_check check (user_agent is null or char_length(user_agent) <= 120)
);
create index push_subscriptions_member_idx on push_subscriptions (org_id, member_id);
```

- The FK has no cascade, because members are never deleted. This matches `chat_message_mention_member_fkey` and
  `chat_read_member_fkey`. Cleanup is service code (see Approach).
- There is no `unique (org_id, id)`, because nothing references this table.
- Downgrade: none (forward-only, R2). Rolling back to the previous image is safe, because it never reads the table.
  Rows written in the meantime stay and are harmless.
- `schema-check.mjs` new section `16c push subscriptions (SIM-102.1)`, in the 16b style (`tx`, `refused`):
  - cross-org `member_id` refused: 23503 `push_subscriptions_member_fkey`;
  - the same endpoint inserted twice, including once in another org, refused: 23505 `push_subscriptions_endpoint_key`;
  - `http://` endpoint or empty keys refused: 23514 `push_subscriptions_endpoint_check` / `_keys_check`;
  - index `push_subscriptions_member_idx` exists on `(org_id, member_id)` (query `pg_indexes`).
- README bullet: table purpose, global endpoint key (exception to the org-leading key convention, reason A1), no
  cascade, cleanup in service code, forward-only.

## API contract
All routes use `withAuth(handler, { tier: "user" })`, `export const dynamic = "force-dynamic"` and
`Cache-Control: no-store`. 401/403 come only from the wrapper (R7). The member is always resolved from the token's
`sub` within `ctx.scope`. A member id is never taken from the client (R6).

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/me/push/key` | none | `{ enabled: boolean, publicKey: string \| null }` | 200 (also when push is off or misconfigured: `{enabled:false, publicKey:null}`) | any tier |
| PUT | `/api/me/push/subscription` | `{ endpoint: string, keys: { p256dh: string, auth: string }, userAgent?: string }`. Extra fields such as `expirationTime` are ignored. Body cap 4096 bytes (`readJson(req, 4096)`). | `{ ok: true }` | 200 (insert, update, takeover or same data); 400 `invalid_request` (not JSON or wrong shape); 409 `push_disabled` (VAPID off or misconfigured, checked first after auth, before reading the body); 422 `invalid_subscription` (bad URL, keys or length); 422 `push_service_not_allowed` (host not on the allow-list); 422 `not_allowed` (no member row, or member not active / left the org); 503 `unavailable` (no pool) | any tier, own member only |
| DELETE | `/api/me/push/subscription` | `{ endpoint: string }` (body cap 4096) | `{ ok: true }` | 200 (deleted or already absent, idempotent); 400 `invalid_request` (shape, or endpoint not a string of 1-2048 characters); 422 `not_allowed` (no member row); 503 `unavailable`. Works even when push is off, so stale rows can be cleared. | any tier, own member only |

The chat `POST /api/rooms/[id]/chat` contract is unchanged: same body, same 201 `{message}`, same codes.

**Validation** (`src/lib/validate/push.ts`, pure):
- `endpoint`: a string of at most 2048 characters that `new URL()` can parse, with protocol `https:`, no
  username/password and no explicit port (or port 443). The hostname must be on the allow-list in A5: an exact match
  for `fcm.googleapis.com`, `updates.push.services.mozilla.com` or `web.push.apple.com`, or a suffix match for
  `.notify.windows.com`. Otherwise `push_service_not_allowed`.
- `p256dh`: strip trailing `=`, then the value must match `^[A-Za-z0-9_-]{87}$` (65 bytes, base64url).
- `auth`: strip trailing `=`, then the value must match `^[A-Za-z0-9_-]{22}$` (16 bytes).
- `userAgent`: optional. NFC, trimmed, control characters removed, cut to 120 code points; empty becomes null.

**Push payload** (JSON, built once per message, the same for every recipient):
`{ "v": 1, "type": "chat_mention", "org": <scope org id>, "roomId", "roomName", "messageId", "sender": <author display name>, "body": <excerpt> }`.

There is no `url` field. SIM-102.2 builds the Chat-tab URL from `roomId` (A7). The excerpt is the body with every run
of whitespace, including newlines, collapsed to one space, then trimmed. If the result is longer than 80 code points,
it is cut at the last grapheme boundary (`Intl.Segmenter`, granularity `grapheme`) at or below 79 code points, and
`…` is appended, so the result stays at or under 80. This never splits a surrogate pair or a ZWJ/VS16 sequence.
`web-push` options: `{ TTL: 3600, urgency: "normal", timeout: 5000, vapidDetails: { subject, publicKey, privateKey } }`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/push/config.test.ts` › all three unset or empty → `{mode:"off"}` | AC6 |
| › all set and valid → on with values | config |
| › partial (one or two missing) throws `PushConfigError` naming only the missing variables; message contains no values | AC5, AC6 |
| › malformed public key (not 87 base64url characters), private key (not 43), or subject not `mailto:`/`https:` throws, naming only the bad variable | AC6 |
| `src/lib/validate/push.test.ts` › valid FCM, Mozilla, Apple and `wns2-xx.notify.windows.com` endpoints accepted | allow-list |
| › `http:`, IP literal, `localhost`, `evil.com`, `fcm.googleapis.com.evil.com`, userinfo, port 8443, > 2048 characters → refused with the right code | SSRF guard |
| › padded and unpadded keys accepted; wrong length or characters → `invalid_subscription` | keys |
| › userAgent trimmed, capped at 120, controls stripped, empty → null; non-object body → shape error | edge cases |
| › unsubscribe body: endpoint only, no allow-list check | DELETE |
| `src/lib/push/payload.test.ts` › body ≤ 80 code points unchanged; 81+ cut to ≤ 80 with `…` | truncation |
| › emoji ZWJ sequence and VS16 at the cut point not split; Vietnamese diacritics (NFC "Nguyễn Thị Ánh") kept intact | Domain focus |
| › newlines and tabs collapsed to single spaces | excerpt |
| › output keys are exactly `v,type,org,roomId,roomName,messageId,sender,body`; serialized size < 1 KB for a 500-character body and a long room or sender name | AC5, size |
| `src/lib/push/recipients.test.ts` › author excluded; duplicates (the same member mentioned 3 times) collapsed; empty mentions → `[]`; only-self mention → `[]` | AC3 |
| `src/server/push/send.test.ts` › config off → no db query, no send | AC6 |
| › no recipients → no query | AC3 |
| › message deleted or room disabled (lookup row missing) → no send | unsend race |
| › one send per subscription row, all with the same payload and the configured vapidDetails | AC3 |
| › 410 and 404 → delete by `(org_id, id)`; 500, 413 and 401 → kept; transport throws a non-HTTP error → kept | AC4 |
| › a send that never resolves: `sendMentionPushes` resolves by the overall deadline (fake timers); concurrency never exceeds 5 | AC3 bound |
| › a db error or a thrown config error is caught and logged once; the promise never rejects | AC3 |
| › captured log entries contain none of: the endpoint, p256dh, auth, the message body, the room name or any VAPID value | AC5 |
| `src/server/push/push.db.test.ts` › subscribe inserts, then a second subscribe with new keys upserts (one row, keys updated) | AC2 |
| › the same endpoint subscribed by member B (same org) and then by a member of org 2 moves the row (takeover); member A or org 1 has none left | AC2, A1 |
| › unsubscribe deletes own row only; unsubscribing an absent endpoint is 200 with nothing changed; member B unsubscribing A's endpoint changes nothing | AC2, R6 |
| › an 11th distinct endpoint evicts the oldest; the count stays 10 | A3 |
| › deactivated or left member → 422 `not_allowed`; no member row → 422 `not_allowed` | AC2 |
| › sender: A mentions B and C, B has 2 subscriptions, C has 1, D (unmentioned) has 1, A has 1 → exactly 3 sends, to B's and C's endpoints | AC3 |
| › sender is org-scoped: a mentioned id that belongs to org 2 (forced past validation) gets nothing; payload `org` is the scope org | AC5, R6 |
| › sender skips a member with `left_org_at` set or `status='deactivated'` | cleanup gap |
| › fake 410 deletes that row; fake 500 keeps it; a success sets `last_success_at`, and a second success within a day does not rewrite it | AC4 |
| `src/server/members/manage.db.test.ts` › deactivate deletes the member's push subscriptions and leaves other members' rows; reactivate does not restore them | AC4 |
| `src/server/identity/sync.db.test.ts` › sync leave deletes that member's push subscriptions; returned members are unaffected | D106 removed |
| `src/app/api/me/push/push-routes.test.ts` › GET key: on → `{enabled:true, publicKey}`; off → `{enabled:false, publicKey:null}`; misconfigured → off and logged; `no-store` | AC6 |
| › PUT with push off → 409 `push_disabled`, service not called | AC6, R7 |
| › PUT bad JSON → 400; bad keys → 422 `invalid_subscription`; bad host → 422 `push_service_not_allowed`; ok → 200 `{ok:true}` | API |
| › DELETE works with push off; bad shape → 400; ok → 200 | API |
| `src/app/api/rooms/[id]/chat/route.test.ts` › 201 with mentions → `after` called once with a function that calls `sendMentionPushes` with scope, message id, room id, author id, sender name, body and mentioned ids | AC3 |
| › 201 without mentions → `after` not called; refusal (422/429) → `after` not called | AC3 |
| › the response resolves even if the scheduled callback is never run or rejects | AC3 |
| `src/app/api/routes-guarded.test.ts` (existing, unchanged) automatically covers the two new `route.ts` files | R7 |

## Approach
1. **Dependency.** `pnpm add web-push@<latest 3.x, exact>` and `pnpm add -D @types/web-push`. Commit the lockfile.
   D105 approves this stack addition.
2. **Migration and schema-check** as in *Data model*. Add the README bullet. Run `pnpm migrate:smoke` and
   `pnpm schema:check` locally (R2).
3. **Config (High).** `src/server/push/config.ts` starts with `import "server-only"` and contains:
   - `PushConfigError`;
   - `loadPushConfig(env)` → `{mode:"off"} | {mode:"on", publicKey, privateKey, subject}`. Empty counts as unset. All
     three unset gives off. Partial or malformed throws, naming variables only (the `loadDriveConfig` pattern);
   - `getPushConfig()`, which reads `process.env` lazily at call time, never at import, so `next build` needs no env.
     It catches `PushConfigError`, logs `{event:"push_config", code:"invalid"}` once per process (a globalThis flag),
     and returns off.

   Variable names: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Do not use `NEXT_PUBLIC_*` (R3). Append
   the names to `.env.example` with no values, in its existing comment style (High). The implementer must not read
   other values. If the permission settings deny reading `.env.example`, record that in the impl log and stop on that
   file only.
4. **Pure lib**: `src/lib/validate/push.ts`, `src/lib/push/payload.ts` and `src/lib/push/recipients.ts`, with their
   tests (R5, Domain focus: diacritics, empty or null fields, emoji).
5. **Subscriptions service** `src/server/push/subscriptions.ts` (`server-only`, `orgQuery`, `withTx`; the `Result`
   shape follows `src/server/members/pixel-look.ts`). Every domain refusal is 422; there are no 401/403 (R7).
   - `subscribeOwn(db, scope, sub, input)` runs in one tx:
     1. Read `select id, status, left_org_at from members where org_id=$1 and sub=$2 for no key update`. If there is no
        row, or the member is not active, or `left_org_at` is set: 422 `not_allowed`.
     2. Upsert:
        ```sql
        insert into push_subscriptions (org_id, member_id, endpoint, p256dh, auth, user_agent) values (…)
        on conflict (endpoint) do update set
          org_id = excluded.org_id, member_id = excluded.member_id,
          p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent,
          created_at = case when (push_subscriptions.org_id, push_subscriptions.member_id)
                                 = (excluded.org_id, excluded.member_id)
                            then push_subscriptions.created_at else now() end,
          last_success_at = case when (push_subscriptions.org_id, push_subscriptions.member_id)
                                      = (excluded.org_id, excluded.member_id)
                                 then push_subscriptions.last_success_at else null end
        ```
        Nothing is returned or read from the previous owner's row (A1).
     3. Enforce the cap with an org- and member-scoped delete of rows ordered by `created_at desc, id desc`, offset 10
        (A3).
   - `unsubscribeOwn(db, scope, sub, endpoint)`: resolve the member (no row: 422 `not_allowed`), then
     `delete from push_subscriptions where org_id=$1 and member_id=$2 and endpoint=$3`. Always `ok`, so the call is
     idempotent (`apiFetch` re-sends).
   - Nothing is audited. A push subscription is device state, not an org change, in the same spirit as chat posts not
     being audited (D92). Recorded as A8.
6. **Routes** `src/app/api/me/push/key/route.ts` and `src/app/api/me/push/subscription/route.ts`, following
   `src/app/api/me/pixel-look/route.ts` (contract above). They import only `@/server/push/*`, `@/server/db/pool`,
   `@/server/http/*`, `@/server/request/read-json` and `@/lib/validate/push`, which is allowed by R1.
7. **Sender** `src/server/push/send.ts`:
   - Signature:
     `sendMentionPushes(input, deps?)`, where
     `input = { scope, messageId, roomId, authorMemberId, senderName, body, mentionedMemberIds }` and
     `deps = { db, config: getPushConfig, send: webPushSend, log, deadlineMs: 15000, concurrency: 5 }`.
     The default `webPushSend` wraps `webpush.sendNotification`.
   - The whole function is inside `try/catch`, never rejects, and logs `{event:"push_error"}` only.
   - Steps:
     1. If the config is off, return.
     2. `recipients = selectRecipients(mentionedMemberIds, authorMemberId)`. If it is empty, return.
     3. Room lookup, org-scoped. This also skips a message that was unsent or a room that was disabled in between:
        ```sql
        select r.name from chat_message m
        join rooms r on r.org_id = m.org_id and r.id = m.room_id
        where m.org_id = $1 and m.id = $2::bigint and m.deleted_at is null and r.disabled_at is null
        ```
        If there is no row, return.
     4. Subscription query: the consult-database-optimizer §4 query, filtered on `m.status = 'active' and
        m.left_org_at is null`, with `org_id = $1` from `scope`.
     5. Build the payload once with `buildMentionPayload`.
     6. Send through a small inline pool with concurrency 5. Each send gets the `web-push` `timeout: 5000`. The whole
        fan-out races a `deadlineMs` timer, and sends that have not finished by then are abandoned (not awaited).
     7. After the race, delete gone rows (`statusCode` 404 or 410) with
        `delete … where org_id=$1 and id = any($2::uuid[])`. Successful rows get
        `update … set last_success_at = now() where org_id=$1 and id = any($2) and (last_success_at is null or last_success_at < now() - interval '1 day')`.
     8. Log one line: `{event:"push_sent", sent, gone, failed, timedOut, statuses:[distinct status codes]}`.
   - The log never includes endpoints, keys, the payload or the error object, which contains the endpoint and the
     response body. Only `err.statusCode` is read (AC5).
8. **Chat route.** In `POST`, after `r.ok`, and only when `r.value.mentions` has a member other than
   `r.value.author.memberId`:
   ```ts
   after(() => sendMentionPushes({ scope: ctx.scope, messageId: r.value.id, roomId: id,
     authorMemberId: r.value.author.memberId, senderName: r.value.author.displayName, body: body.value,
     mentionedMemberIds: r.value.mentions.map((x) => x.memberId) }, { db: pool }))
   ```
   Then return the 201 as today. `postMessage` has already committed when it returns (`inTx` → `withTx`), so the push
   is after commit. `after()` runs the callback once the response has been sent, so the response is never delayed.
   Hold the config check until inside the sender, so a misconfigured env can never touch the post path (AC6).
9. **Build check.** Run `pnpm build`. If Turbopack/webpack fails to bundle `web-push` (Node built-ins, `http_ece`),
   add `serverExternalPackages: ["web-push"]` to `next.config.ts` (High; pre-approved by this plan for exactly that one
   line) and confirm the package lands in `.next/standalone/node_modules`. Then
   `grep -rl "VAPID_PRIVATE_KEY\|web-push" .next/static` must find nothing (AC5, R1).
10. **Cleanup hooks.**
    - `manage.ts` `deactivateLocked`, right after `endPresenceForMember` (line 451):
      `delete from push_subscriptions where org_id = $1 and member_id = $2` via `orgQuery`, in the same tx.
      `requestMemberRemoval` goes through this function, so removal is covered too.
    - `sync.ts` `mark`: when `left` is true, run the same delete with `member_id = any($2::uuid[])` in the sync tx.
    - The sender's active/left filter is the second guard.
    - Reactivation and a sync "returned" restore nothing; the member opts in again (D106).
11. Run all Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, plus
    `pnpm schema:check` and `pnpm test:db` locally.

**Rules.**
- R1: the server code is only under `src/server/push`, with `server-only`. The UI does not import it, and the lib files
  are pure.
- R2: one forward-only migration, expand-only.
- R3: env names only, no `NEXT_PUBLIC_`, no values or secrets in logs.
- R4: no client code, service worker or manifest.
- R5: tests are listed above.
- R6: every query has `org_id = $1` from `ctx.scope` and the member comes from `sub`. The one exception, the global
  endpoint takeover, is A1.
- R7: 409 `push_disabled` and 422 refusals; no 401/403 outside the wrapper; the push runs after the response and
  after commit.

## Specialist input used
- consult-database-optimizer:
  - **Adopted**: table shape and constraint naming; composite FK without cascade; deactivation delete in
    `deactivateLocked`; also delete on sync leave; sender filter on `status`/`left_org_at`; sender query (§4); no extra
    indexes; schema-check section and README bullet; never return or log keys.
  - **Adopted in part**: the unsend risk. The body comes from the in-memory DTO and the sender re-checks
    `deleted_at is null` before sending.
  - **Rejected**: the per-org `unique (org_id, endpoint)` (A1); a 422 on the cap (A3).
  - **Open question 5** (does 102.1 include the API and sender?): yes, per the ticket Scope and D106.
- consult-api-platform-engineer:
  - **Adopted**: `/api/me/push/*` contract; `GET key` always 200; 409 `push_disabled`; DELETE works when off;
    `not_allowed` for a missing member row; `loadPushConfig` modelled on drive config, no `NEXT_PUBLIC_`; a config
    error never breaks chat; a bounded, concurrency-limited sender with `allSettled` semantics; 404/410 deletes and
    others keep; log only counts; code-point/grapheme truncation; payload fields; global endpoint key with an atomic
    takeover; reactivation restores nothing.
  - **Changed**: `postMessage` is not changed. The route already has everything except the room name, which the
    sender reads with the unsend check. This avoids touching 23 test call sites.
  - **Rejected**: `on delete cascade` from members (A2); `url` in the payload (A7).
  - **Resolved**: `after()` instead of a detached promise (A4); host allow-list (A5); `last_success_at` refreshed at
    most daily (A6); user-agent label kept because the ticket Scope lists it, bounded and never logged or returned.

## Assumptions
Ming should confirm A1-A5 at the plan gate.

- **A1 Endpoint uniqueness: global `unique (endpoint)`.**
  - Why: a push endpoint is a capability URL that belongs to exactly one browser profile. When a shared browser
    switches account or org, the row must move to the new owner atomically. Otherwise the previous member, possibly in
    another org, keeps receiving pushes on a browser now used by someone else.
  - Why not the per-org alternative: it would need a "delete the same endpoint in other orgs" query, which is a write
    that is not scoped by the token's org, and it is two statements instead of one.
  - R6 is kept: the takeover only happens when the caller presents the exact endpoint, which is unguessable and
    proves possession of that browser. It writes only the caller's own `org_id`/`member_id`, and it never reads or
    returns the old row.
  - This is a documented exception to the "unique keys lead with `org_id`" convention, recorded in the migration
    header and the README.
- **A2 No cascade on `members`.** Members are never deleted; deactivation, removal and sync leave only set flags. A
  cascade would never fire and would diverge from `chat_message_mention`/`chat_read`. Cleanup is explicit, in
  `deactivateLocked` (covering deactivation and `requestMemberRemoval`) and in the sync leave. `markMemberRemoved`
  needs no hook, because removal is always deactivated first.
- **A3 Cap: 10 subscriptions per member; the 11th evicts the oldest (by `created_at`), with no refusal.**
  - Why not refuse: there is no list or remove-other-browser UI in scope, so a member with stale browsers could never
    recover from a 422.
  - Why evict: dead browsers that never return 404/410 are the likely cause of reaching the cap.
  - The worst-case fan-out per message is 5 × 10 = 50 sends.
- **A4 `after()` from `next/server`, not a detached promise.** Next 16 supports `after()` in route handlers on the
  self-hosted Node/standalone server. It runs after the response is sent and keeps the work tied to the request
  lifecycle, so the post is never delayed. The sender also has its own 15 s deadline and never rejects. A push still
  in flight at a restart may be lost; it is best-effort.
- **A5 Host allow-list** (exactly M-123's list: `fcm.googleapis.com`, `updates.push.services.mozilla.com`,
  `web.push.apple.com`, `*.notify.windows.com`) plus https, no userinfo and port 443.
  - Why: the server POSTs to a client-supplied URL, which is an SSRF risk, and production egress is limited to these
    hosts anyway (M-123).
  - Cost: a browser using another push service cannot subscribe and gets 422 `push_service_not_allowed`. Chrome,
    Edge, Brave, Opera and Samsung Internet use FCM or WNS; Firefox uses Mozilla; Safari uses Apple.
  - Extending the list later is a code change in `src/lib/validate/push.ts` plus an M-123 egress update.
- **A6** `last_success_at` is written only when it is null or older than a day, to avoid one write per push.
- **A7** The payload has no `url`. SIM-102.2 builds the Chat-tab link from `roomId`. `org` is included (ticket Scope),
  because it is the recipient's own org, so SIM-102.2 can ignore a push after an org switch.
- **A8** Subscribe and unsubscribe are not audited. They are device state of the caller, not an org change. Ming can
  ask for an audit row later as a follow-up.
- **A9** The sender trusts the in-memory body and mentions of the committed DTO. A mention of a member deactivated
  between commit and send is filtered by the sender's `status` check.
- **A10** Hotspots: no other ticket is `IN_PROGRESS`/`REVIEW`/`DONE` (board checked 2026-12-02). SIM-102.2 (BACKLOG)
  will build on the `/api/me/push/*` contract and the payload shape above.
- **A11** The "Manual: real Chrome profile" item of the ticket's test plan moves to SIM-102.2 / Ming verification,
  because no browser can subscribe before the service worker exists.

## Blocking questions
None.

## Split proposal
None required. The estimate is about 450 lines of production code (migration 25, config 60, lib 120, service 90,
sender 130, routes 70, hooks 20, schema-check 60) plus about 600 lines of tests, which is at the upper edge of one
cycle.

Fallback if IMPLEMENT runs long: stop after slice A and open SIM-102.1b for slice B.
- Slice A: migration, config, validator, subscribe/unsubscribe/key routes, deactivation and sync cleanup (AC1, AC2,
  AC4 deactivation, AC5 env, AC6).
- Slice B: payload, recipients, sender, chat-route hook (AC3, AC4 410, AC5 payload/logs).
