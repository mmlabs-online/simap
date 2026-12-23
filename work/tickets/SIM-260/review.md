Verdict: PASS

## Attempt 1 — 2026-12-23

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all matched files correct (2755 files)
- `pnpm typecheck && pnpm check:layers` — both exit 0; 2613 files, no violations
- `pnpm test` — exit 0; 1032 files passed, 1 skipped; 11179 tests passed, 7 skipped
- `pnpm build` — exit 0
- `pnpm schema:check` — exit 0, "schema check ok"
- `pnpm test:db` — exit 0; 1678 passed (1678)
- All totals match `impl-log.md`.

### Acceptance criteria
- [x] Forward-only and expand-only; the previous image keeps working — evidence: the migration only adds tables, a
  trigger and rows, widens two checks and replaces two function bodies. Compared with their latest copies, the seed gains
  only the `arena.pet` line and the ledger function only the three sources. Re-run by me: a v0.6.6 database with seed data
  migrated cleanly, and v0.6.6's own `pnpm test:db` with this migration added gave the same 6 failures as `impl-log.md`,
  all in tests that pin map item counts. Signed-in flows on the old build were run by nobody (no Identity sign-in
  here); the plan allows that. I did not repeat the old build's server start.
- [x] One open or running match per (org, room) and per member; challenger = opponent refused — evidence:
  `src/server/pet-battle/schema.db.test.ts` (10 passed), and my own SQL: second match in a room, a challenger opening
  another, a busy challenger or opponent accepting another, self-accept, moving a live match to a busy room, and reopening
  an ended match were all refused. Two parallel opens in one room: the second got 23505 `pet_battles_org_room_live_key`
  after the first committed. Slots went from 3 to 1 when a match finished.
- [x] Ledger signs, one of each per member and match, no reversal — evidence: my own SQL: the three right signs accepted;
  wrong signs refused (`points_ledger_sign_check`); a duplicate `battle_stake` refused; a reversal of each refused
  (`points_ledger_reversal_rule`); reversing a grant still works. `points.db.test.ts` covers duplicates of all three;
  `reversals.db.test.ts` covers the 422.
- [x] Balance and Top đại gia include them; earned totals and the two weekly boards do not — evidence:
  `points.db.test.ts` "battle rows: spend changes, earned does not"; `ranking.db.test.ts` "pet battle rows on the boards"
- [x] Every org has `arena.pet` with the right properties — evidence: my run: both seeded orgs went from 89 to 96 items
  with one arena each, and a new org got 96 with one arena; `library.test.ts`, `item-spec.test.ts`, `walk-path.test.ts`,
  `map-items.db.test.ts`
- [x] `schema:check` and `test:db` pass; every new table has `org_id` — evidence: checks above; `org_id` is `not null` on
  all four tables
- [x] (plan widening) The AI generator is never offered `arena.pet` — evidence: `brief.test.ts`

### Deletions against the new foreign keys
No breakage found. Outside tests and check scripts, nothing in `src`, `scripts` or `db` deletes a `members` or
`wardrobe_items` row: members who left are only marked (`src/server/identity/sync.ts:72`) and wardrobe items are only
hidden. Rooms are deleted at `src/server/rooms/rooms.ts:361`, and `pet_battles.room_id` has no foreign key, so that still
works (DB test "a deleted room keeps the battle").

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Every changed file is in the plan's list.

### Blockers from review agents
Not assessed here: `security-review.md` is written by the security agent in parallel, and the orchestrator merges it.

### Nits (do not block)
- The trigger fixes ended rows and the fighters, but `stake`, the pets and `room_id` of a running match can still be
  updated. SIM-264 must not change them after acceptance.
- `pet_battle_fighters` can be written directly; only the header comment says the trigger alone fills it.

### Ming verification after merge
- Before the production deploy: take the pre-release backup and run the name-clash query from the migration header
  (expected: no org listed).
- This must be live in production one release before SIM-264.

### Follow-ups (out of scope)
- SIM-264: settle overdue rows before opening or accepting; an expired challenge holds its slots until its status changes.
- Any later replacement of `map_items_seed` must start from this 96-row body.
- The PR body must say why there is no screenshot (reason in `impl-log.md`).
