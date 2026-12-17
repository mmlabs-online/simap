## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261217190000_lobby_contract_check.sql` (new) | NOT VALID check, no scan under ACCESS EXCLUSIVE (plan file 1) |
| `db/migrations/20261217190100_lobby_contract.sql` (new) | null pre-check, validate, set not null, drop check/constraint/trigger/function (plan file 2) |
| `db/migrations/README.md` | Lobby contract entry (R2 docs) |
| `scripts/schema-check.mjs` | plan items (a)-(h): pIns room_id, 23502/23503 checks, 14a not null, trigger gone, later-run line |
| `src/server/presence/presence-schema.db.test.ts` | rewritten for the contracted schema |
| `src/server/{chat/chat,lottery/buy,music/lounge-drop,music/lounge-skip,music/lounge-upload,music/lounge,positions/positions,presence/lobby-read,rooms/disable}.db.test.ts` | fixtures insert `room_id` (scalar subquery from the seat) |

### Tests added / changed
- presence-schema.db.test.ts › insert without room_id -> 23502; seatless null room_id -> 23502; seat-only update within the room / other room -> 23503; other-org seat with own room -> 23503; contract shape test; others kept with room_id given.
- 9 fixtures listed above: insert room_id.

### Checks (actual output summary)
- migrate on fresh local DB: applied ...190000_lobby_contract_check, ...190100_lobby_contract; schema:check: "schema check ok"; migrate:smoke: "migrate smoke ok"
- test:db: Test Files 95 passed (95), Tests 1592 passed (1592)
- format:check: all matched files use the correct format; typecheck: ok; check:layers: no violations
- test: see final run after the last commit (reported in the hand-back)
- build: not run (no product code changed)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Expect a rebase conflict at the README / schema-check append points with GAME-048.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see git diff --stat (about +300 / -100, mostly the rewritten schema test).
