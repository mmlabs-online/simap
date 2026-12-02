## Attempt 1 — 2026-12-02 (slice SIM-101.1: AC2-AC4)

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261202150000_chat_mentions.sql` | AC2 storage: `chat_message_org_id_key`, table `chat_message_mention` (High path, plan approved) |
| `db/migrations/README.md` | schema entry |
| `scripts/schema-check.mjs` | section 16b |
| `src/lib/chat/mentions.ts` (+ test) | limits, `mentionSegments`, `mentionsMember` |
| `src/lib/validate/chat.ts` (+ test) | `parseChatPost` mentions, `checkChatMentions` |
| `src/lib/chat/types.ts`, `merge.ts` (+ `merge.test.ts`) | DTO field; unsend clears mentions on poll |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts`, `src/ui/copy/chat.ts` | new codes and copy |
| `src/server/chat/sql.ts`, `chat.ts` (+ `chat.db.test.ts`) | mentions aggregate, validate+insert, delete on unsend |
| `src/app/api/rooms/[id]/chat/route.ts` (+ test) | POST mentions, body cap 8192 |
| `src/ui/checkin/RoomChat.tsx` (+ test) | render segments, viewer marking |

### Tests added / changed
- validate/chat.test.ts: parseChatPost (back-compat, valid, bad shapes), checkChatMentions (cap, ranges, normalisation drift, NFD, sorted/self).
- chat/mentions.test.ts, chat/merge.test.ts, route.test.ts (4 new POST cases), RoomChat.test.tsx (4 new), chat.db.test.ts describe "mentions" (5 tests).
- Changed: chat.db.test.ts "deleted rows have no body" expected DTO now includes `mentions: []`; parseChatPost existing test expects `mentions: []`.
- NFD test uses "hi @Nguyễn" (a range at the end): the server cannot detect an NFD-based range that still lies inside the body, only one past its end.

### Checks (actual output summary)
- typecheck: exit 0; check:layers: no violations (1199 files)
- format:check: all files correct format
- test: 4623 passed | 7 skipped (first run failed check-tokens on `px-0.5`; fixed to `px-1`)
- build: exit 0
- migrate + schema:check: "schema check ok" (16b: 3 pass); migrate:smoke ok
- test:db: (superseded by attempt 2: 451 passed on the merged head)
- Step 10 manual local run (pnpm dev + curl, light/dark theme) NOT done: no dev token / browser in this environment.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Light/dark visual check of mention tokens still to do.

### Scope self-check
- Could the diff be smaller? No; about 60% is tests.
- Diff size: see `git show --stat HEAD`.

## Attempt 2 — 2026-12-02 (REWORK: review Issue 1)

### Files touched
| File | Required because |
|---|---|
| merge of `origin/main` (no conflicts) | review Issue 1: branch was behind main's test fix |
| `src/server/chat/chat.db.test.ts` | review nit: "rename after posting" now asserts the post succeeded |

### Checks (merged head, actual output)
- format:check: all files correct format; typecheck exit 0; check:layers: no violations (1199 files)
- test: 466 files passed | 1 skipped; 4624 passed | 7 skipped
- build: exit 0; migrate: up to date; schema:check: "schema check ok"
- test:db: 27 files, 451 passed (451), 0 failed. The earlier "2 pre-existing failures" are gone after the merge.

### Out-of-plan files
None.

### Follow-ups
- Light/dark visual check of mention tokens (plan step 10) still open; for the PR body or SIM-101.2.

### Scope self-check
Only the merge and one assertion added.
