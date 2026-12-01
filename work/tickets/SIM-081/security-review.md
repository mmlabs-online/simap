# SIM-081 — security review (security-ai-generated-code-auditor)

## Attempt 1

## Security review: SIM-081 slice .1, attempt 1

No Bash was available, so I could not run `git diff`. I reviewed the files listed in plan.md "Files to create / modify" and found them on disk:
- /home/user/simap/db/migrations/20261201120000_room_chat.sql
- /home/user/simap/src/server/chat/chat.ts and /home/user/simap/src/server/chat/sql.ts
- /home/user/simap/src/lib/validate/chat.ts and /home/user/simap/src/lib/validate/chat-query.ts
- /home/user/simap/src/lib/chat/rate.ts and /home/user/simap/src/lib/chat/types.ts
- /home/user/simap/src/app/api/rooms/[id]/chat/route.ts
- the lock-order comment in /home/user/simap/src/server/rooms/rooms.ts:222-223

I did not read the test files in detail and did not run any checks.

**Verdict: no blockers.** There is one should-fix item in the validator and a few notes.

### Findings

🟡 **Bodies made only of invisible characters pass the "empty" rule.** `/home/user/simap/src/lib/validate/chat.ts:19,23-26`
- **Problem:** `REFUSED` explicitly allows ZWJ (U+200D) and the tag characters U+E0020–U+E007F anywhere in the body, not only inside an emoji sequence. `trim()` does not remove either.
- **What gets through:** a body of `"‍"` or `"\u{E0041}\u{E0042}…"` is accepted and shows as an empty bubble. The spec says an empty body is refused (PRE-08).
- **Hidden text:** tag characters can carry a whole invisible ASCII message ("ASCII smuggling"). Other org members cannot see it, but it will be there if the text is ever copied or processed later.
- **Hangul fillers:** U+3164 and U+115F are letters (`Lo`), so they also pass and render blank.
- **Fix:** after normalising, refuse with `empty` when nothing visible is left:
  ```ts
  s.replace(/[\p{Cf}\p{Mn}\p{Me}\sᅟᅠㅤﾠ]/gu, "") === ""
  ```
  Optionally, allow tag characters only after U+1F3F4 and ending with U+E007F (the subdivision-flag form), and ZWJ only between two `\p{Extended_Pictographic}`.
- **Tests to add:** `"‍"`, a tag-only string and `"ㅤ"` → `empty`.

💭 **`created_at` is read from the clock before the transaction waits for its locks.** `/home/user/simap/src/server/chat/chat.ts:96,121-143`
- `now` defaults to `new Date()` when the call starts. A post that waits on the per-room advisory lock can get a higher id but an earlier `created_at` than a post from another member that committed first.
- The rate limit is still safe. One member's posts are serialised by the member-row `for no key update` lock (L102), and a "future" `created_at` gives `t - last < 0`, which is refused (rate.ts:21).
- The only effect is a slight mismatch between id order and time order near the 7-day boundary. Not exploitable; I'd just add a comment.

💭 **The 4096-byte request cap can reject a valid 500-code-point message.** `/home/user/simap/src/app/api/rooms/[id]/chat/route.ts:33`
- If a client sends emoji as `😀` JSON escapes, each one takes 12 bytes, so 500 of them is about 6 KB → 400 `invalid_request`.
- `JSON.stringify` writes raw UTF-8 (at most about 2 KB here), so this is a correctness edge, not a security hole. Raising the cap to about 8192 is harmless.

💭 **Room advisory-lock key is a 64-bit hash.** `/home/user/simap/src/server/chat/chat.ts:117`
- `hashtextextended('simap.chat:' || id)` collisions between rooms (also across orgs) would only serialise unrelated posts. No data crosses orgs. Acceptable.

💭 **Global identity id (A1).** It shows roughly how many messages exist in total across orgs. Ming accepted this; noting it for the record.

### Checks that passed
- **R6, org scoping:** every statement goes through `orgQuery` with `org_id = $1` (chat.ts:99-158, 174-201).
  - The join in `MESSAGE_FROM` repeats `a.org_id = m.org_id` (sql.ts:5).
  - The insert takes `org_id` only from the scope (chat.ts:140-142).
  - The FKs `(org_id, room_id)` and `(org_id, author_id)` in the migration (L17-18, 36-37) block cross-org rows at the DB level.
  - Another org's room → 404 before anything else, including for a super-admin.
- **R7, auth codes:** the handlers return only 400/404/422/429/503 (route.ts). 401/403 come only from `withAuth` (with-auth.ts:67-98). Every refusal is thrown inside `inTx`, so it rolls back before any write.
- **Super-admin:** `access === "super_admin"` gets `memberId = null`, so it always gets 422 and cannot post (chat.ts:105, 113). `canPost` is false (L202).
- **Rate-limit races:** the member row lock is taken first and held to commit, so two concurrent posts by the same member are serialised and the second sees the first row. A post with no member row is refused before the rate query. Deleted messages count.
- **SQL injection:** the only text built into SQL is constants (`CHAT_LIMITS`, `PRESENCE_FROM`, `activeWhere("$4")`, `windowWhere("$3")`, `asc`/`desc`). Every value is a bound parameter. Cursor ids are checked with `^[1-9][0-9]{0,18}$` plus a BigInt upper bound (chat-query.ts:6-11). `limit` is a number from 1 to 50.
- **Control characters:** C0/C1 (except `\n`), lone surrogates (`\p{Cs}` with the `u` flag), U+2028/2029, bidi overrides and isolates (U+202E, U+2066, U+061C), U+200B and an inner U+FEFF are all refused. NUL never reaches Postgres. I confirmed the literal ZWJ in the regex at chat.ts:19.
- **Secrets and PII:** no new env vars or secrets. The `withAuth` logs carry only an event and an error code, never the request body. The DTO has no email or sub (types.ts). `deleted_by` (the sub) is stored but not returned. `src/lib/chat/types.ts` imports types only.
- **Lock order:** member → room `for share` → advisory lock matches step 0/1 in rooms.ts:215-223. `deleteRoom` takes the room `for update` (rooms.ts:121), so it waits for in-flight posts and then cascades. No deadlock cycle found.
- **Safe defaults:** responses are `no-store`, the route is `force-dynamic`, retention is enforced on every read (`windowWhere`), and the cleanup is capped at 500 rows with `skip locked`.

### Follow-ups (outside this ticket)
- SIM-082 UI: render bodies as text only (no HTML or markdown), and cap rendered height or clip overflow, because up to 500 combining marks are allowed (Zalgo text).
- SIM-081.2: in the deletion audit `meta`, don't write `deleted_by`/sub values beyond what SYS-03 lists; keep the body out, as the plan says.
