## Attempt 1 — 2026-12-03
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0, "Types generated successfully".
- `pnpm check:layers` — exit 0, "1381 files, no violations".
- `pnpm test` — exit 0, Test Files 537 passed | 1 skipped (538); Tests 5374 passed | 7 skipped (5381). Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres 16, throwaway DB) — **exit 1**: Test Files 1 failed | 35 passed (36); Tests 3 failed | 586 passed (589). All 3 failures in `src/server/chat/chat.db.test.ts` › "chat (db): mention notifications" (see Issues 1-2).
- `pnpm schema:check` (local) — exit 0, "schema check ok"; section 24 passes (chat_mention with entity type room accepted; every previous kind and entity type still accepted; unknown kind and entity type still refused 23514); check 20 still refuses an unknown entity type.
- `pnpm migrate:smoke` (local) — exit 0, "migrate smoke ok".

impl-log stated the DB tests were not run (no Postgres); that is honest, not a mismatch, but they fail when run.

### Acceptance criteria
- [x] AC1 fan-out A and B, none for C, same transaction — evidence: chat.db.test.ts › "fan-out: A and B get one chat_mention each, the author none; …" passes; code: `writeNotifications` inside `postMessage`'s `inTx` after all refusals, chat.ts:180.
- [ ] AC1 "a failed post creates none" — FAILED, see Issue 1 (test errors in its fixture before reaching the assertion).
- [x] AC2 duplicate mention → one row — chat.db.test.ts › "a member mentioned twice in one message gets one notification" passes; notifications.test.ts dedupe case passes.
- [x] AC3 org scope / active members / own rows — chat.db.test.ts › "other-org or deactivated mention -> 422 invalid_mention and no notification row", "self-mention writes no notification", "the recipient lists the row; another member and another org do not see it" pass; all new SQL via `orgQuery` (chat-mention.ts:19-28, 44-51).
- [x] AC4 bell text/time/link, read on open — notifications-state.test.ts:264, :271; NotificationBellView.test.tsx:86; read-on-open is the existing provider path. Manual part is Ming's.
- [x] AC5 tab count once — tab-title.test.ts:49 (+ combined case); unread-summary/route.test.ts:79; notifications.db.test.ts:418 passes.
- [x] AC6 unit tests for text and link; DB tests for fan-out, duplicate, self, other org — present and passing.
- [ ] A1 unsend rule — FAILED, see Issue 2 (test never reaches its assertions).
- [ ] A2 read rule — FAILED, see Issue 2.
- [x] Migration expand-only and correct — schema:check section 24 and migrate:smoke green; file is constraint-only, `lock_timeout` set, matches plan.

Ming verification after merge (carry to PR): two accounts, push off, A mentions B → B's bell shows "A mentioned you in R: "…"" with time within seconds, click opens `/checkin` on R's Chat tab; with R's chat open at the bottom the item turns read by itself; tab title of B elsewhere counts the mention once.

### Issues
#### Issue 1 — 🔴 blocker — failing DB test (fixture violates a table check)
- **Where**: src/server/chat/chat.db.test.ts:841 (test "a refused post (429, room_disabled) writes no notification")
- **Expected**: the test disables R2 and asserts 422 `room_disabled` and no bell row.
- **Actual**: `error: new row for relation "rooms" violates check constraint "rooms_disabled_pair_check"`. The fixture sets only `disabled_at`; the check (db/migrations/20261201150000_room_disable.sql:5) requires `disabled_at` and `disabled_by` to be both null or both set. Test bug, not product code.
- **Fix instruction**: change the statement to `update rooms set disabled_at = $2, disabled_by = 'sub-x' where id = $1` (same as src/server/chat/unread-mentions.db.test.ts:145). Re-run `pnpm test:db`.

#### Issue 2 — 🔴 blocker — failing DB tests (posts spaced under the 1-per-second chat rate limit)
- **Where**: src/server/chat/chat.db.test.ts:871-873 (unsend test: posts at `at(100)`, `at(200)`) and :891-894 (markRead test: posts at `at(100)`, `at(200)`, `at(300)`).
- **Expected**: every post by x succeeds, then the unsend (A1) and read (A2) assertions run.
- **Actual**: `Error: post failed` — the second post comes 100 ms after the first by the same author, so `decideChatRate` refuses it with 429 (src/lib/chat/rate.ts:20, "at most 1 message per second", checked in postMessage before the insert). The limit is per author across rooms, so the R2 post at `at(300)` is refused too. Test bug, not product code; the A1/A2 code paths (chat.ts:383, chat.ts:452, chat-mention.ts) are currently unexercised by any passing test.
- **Fix instruction**: space each of x's posts at least 1000 ms apart, e.g. unsend test: `at(1000)`, `at(2000)`, `del(..., { at: at(5000) })`; markRead test: `at(1000)`, `at(2000)`, `at(3000)` for the R2 post, then reads at e.g. `at(10_000)` and `at(15_000)` with the `read_at` expectations updated to the first read time. Re-run `pnpm test:db` and record the real summary in impl-log.

### Rules (CLAUDE.md)
- R5: no PASS without green checks — `pnpm test:db` is red (Issues 1-2). Otherwise no violations found: R1 (check:layers clean; chat-mention.ts starts with `import "server-only"`; build.ts imports only `@/lib`), R2 (one forward-only, expand-only migration, README entry with rollback note), R6 (all new queries via `orgQuery` with `org_id = $1`; recipients filtered by member ids from the org-scoped mention delete), R7 (no new 401/403; notification write after all refusals, no try/catch).

### Blockers from review agents
None.

### Nits (do not block)
- chat.db.test.ts:839: the 20 seeded messages at `at(-1000)` trigger the 1-per-second rule, not the 20-per-minute rule the loop seems to target; either is a valid refusal for the assertion, but `at(-5000)` would exercise the per-minute path as the loop suggests.
- `countKind(items, ids, kind)` takes `kind: string`; `NotificationKind` would catch typos at compile time.

### Follow-ups (out of scope)
- UI grouping of many unread mentions per room (A5), as already noted in impl-log.

## Attempt 2 — 2026-12-03
Verdict: PASS

Scope of this attempt: commit 8ef4153 (impl-log "Attempt 3 (REWORK 2)"), a test-only change to `src/server/chat/chat.db.test.ts` (+ impl-log). Product code is unchanged since attempt 1, so the attempt-1 code review (R1/R2/R6/R7, AC1-AC6 except the failed items) still stands.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "Types generated successfully"; "check-layers: 1381 files, no violations".
- `pnpm test` — exit 0, Test Files 537 passed | 1 skipped (538); Tests 5374 passed | 7 skipped (5381). Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres, throwaway DB) — exit 0, Test Files 36 passed (36); Tests 589 passed (589). Same total as attempt 1 (586 + 3 failed), so the 3 previously failing tests now run and pass; no `.skip`/`.only` in the changed test files. Matches impl-log.
- `pnpm schema:check` (local) — exit 0, "schema check ok".
- `pnpm migrate:smoke` (local) — exit 0, "migrate smoke ok".

### Acceptance criteria
- [x] AC1 fan-out A and B, none for C, same transaction — unchanged from attempt 1 (chat.db.test.ts fan-out case passes; chat.ts:180).
- [x] AC1 "a failed post creates none" — chat.db.test.ts:837 "a refused post (429, room_disabled) writes no notification" passes; fixture now sets `disabled_by` on a fresh empty room R3 (chat.db.test.ts:841-845), as instructed in Issue 1 (fresh room needed because the empty-room trigger refuses to disable occupied R2; justified).
- [x] AC2 duplicate mention → one row — unchanged, passes.
- [x] AC3 org scope / active members / own rows — unchanged, passes.
- [x] AC4 bell text/time/link, read on open — unchanged (unit tests); manual part is Ming's.
- [x] AC5 tab count once — unchanged, passes.
- [x] AC6 unit + DB tests — all present and green.
- [x] A1 unsend rule — chat.db.test.ts "unsend deletes the recipients' unread chat_mention rows …" passes; posts at at(2000)/at(4000), delete at at(10000) (>= 1 s spacing, Issue 2).
- [x] A2 read rule — chat.db.test.ts "markRead past the message marks its chat_mention read; …" passes; posts at at(2000)/at(4000)/at(6000), reads at at(10000)/at(50000), `read_at` expectations updated to the first read.
- [x] Migration expand-only and correct — schema:check and migrate:smoke green.

Ming verification after merge (carry to PR): two accounts, push off, A mentions B → B's bell shows "A mentioned you in R: "…"" with time within seconds, click opens `/checkin` on R's Chat tab; with R's chat open at the bottom the item turns read by itself; tab title of B elsewhere counts the mention once.

### Issues
None. Attempt-1 Issues 1 and 2 are fixed as instructed.

### Rules (CLAUDE.md)
No violations found. Diff since attempt 1 is test-only (R4: no out-of-plan files); R5 now satisfied (all checks green, including test:db).

### Blockers from review agents
None. security-review.md attempt 1 has one 🟡 (unsend leaves `excerpt` in already-read bell rows, chat-mention.ts:22-24) that refines the approved A1 and needs Ming's decision; it is not a blocker and must be carried to the PR description for Ming.

### Nits (do not block)
- chat.db.test.ts:839: seeded messages at `at(-1000)` still trip the 1-per-second rule rather than the 20-per-minute rule (carried from attempt 1).
- `countKind(items, ids, kind)` takes `kind: string`; `NotificationKind` would catch typos (carried from attempt 1).

### Follow-ups (out of scope)
- UI grouping of many unread mentions per room (A5).
- Security 🟡: strip `excerpt` from read chat_mention rows on unsend, if Ming approves (record under D132).
