## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, 2912 files
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 2762 files, no violations
- `pnpm test` — exit 0, 1084 files passed, 1 skipped; 11876 tests passed, 7 skipped
- `pnpm build` — exit 0
- `pnpm test:db` — exit 0, 107 files, 1851 tests passed
- `pnpm schema:check` — exit 0, 777 pass lines, 0 FAIL, new section 52 included
- `pnpm migrate:smoke` — exit 0

All match impl-log.md. The branch is two commits behind `origin/main` (SIM-289, `src/lib/tug/**` and work files): no migration there, and the merge has no conflict.

### Independent verification (reviewer's own scripts and scratch databases, dropped afterwards)
**Parallel writes**
| Attack | Result |
|---|---|
| 12 members open one room at once, 30 runs | Always 1 opened, 11 `xidach_rounds_org_room_live_key` |
| One member opens 5 rooms at once, 30 runs | Always 1 opened, 4 `xidach_participants_pkey` |
| One member opens in room B while betting in room A, 40 runs | Always 1 accepted, 1 `xidach_participants_pkey` |
| 24 parallel bets for 6 seats, 30 runs | Always 6 accepted, 18 `xidach_hands_round_seat_key` |
| 6 parallel bets, bank covers 2, 30 runs | Always 2 accepted, 4 `xidach_rounds_bet_total_check`; `bet_total` = sum of bets |
| Storm, run twice: 30 workers x 150 random open, bet and end calls, 4 rooms, 12 members | No deadlock (40P01) and no unexpected error. Afterwards no round with a wrong `bet_total`, no missing or stray participant slot |

Two bets by different members do not deadlock: the FK check takes a key-share lock on the round, which is compatible with the trigger's update because `bet_total` is in no key. The second bet waits for the first and is then accepted.

**Single statements**
- Refused: banker betting on their own round; another org's player, round or banker (FKs); a bet after the deal; changing, clearing or index-shifting a set deck; going back to betting; cancelling after the deal; removing, swapping or clearing dealt cards (banker and player); a null card; changing a bet or the terms; deleting a round with hands; reopening or touching a finished round; a positive `xidach_hold`.
- Accepted, see Nits: cards on a hand before the deal, `bet_total` written directly, a repeated card, an array that is not one-dimensional or does not start at 1.

**Replaced bodies**, diffed against the newest earlier versions
- `map_items_seed` against `20261223130000_map_items_tet_more.sql`: one added line, `table.xidach`.
- `points_ledger_before_insert` against `20261223150000_points_event_hold.sql`: only the two sources added to the refused list.
- Both ledger checks against the same file: only `xidach_hold` and `xidach_return` in the source list, and `xidach_hold` in both negative lists. No later file defines any of them.

**Migration locks**, on 1,000,000 ledger rows (477 MB), 4,000 members, 201 orgs
- Applied in 463 ms. `members` holds SHARE ROW EXCLUSIVE (from the new foreign keys; blocks member writes, not reads) and `points_ledger` ACCESS EXCLUSIVE (blocks reads and writes) until commit. The ledger lock comes last. Same pattern as pet battles.
- With another transaction holding the ledger it stopped after 5 s on `lock_timeout`, nothing was left behind, and a re-run succeeded.
- Every org ended with 102 items; the org with a clashing name got `table xidach (built-in)`.

### Acceptance criteria
- [x] Forward-only, expand-only, previous image keeps working, `schema:check` covers it — evidence: migration read; `schema:check` section 2 and 52. Re-run by the reviewer: `origin/main` code with this migration, `test:db` 1827 passed, 6 failed, the same six map item count tests as impl-log.md. The v0.7.6 server start (`/api/readyz` 200) is the implementer's result, not repeated.
- [x] No second live round in a room, no member in two live rounds in either role — evidence: attacks above; `src/server/xidach/schema.db.test.ts`; `schema:check` section 52
- [x] `org_id` and org-scoped keys; deleting a room keeps the round — evidence: composite PKs and FKs in the migration; cross-org attacks refused; `schema.db.test.ts` › org scope, a deleted room keeps the round
- [x] Ledger takes each source once per member and reference; not earned, on neither weekly board, not reversible — evidence: `points.db.test.ts` › xidach sources (db); `ranking.db.test.ts` › xì dách rows on the boards; `reversals.db.test.ts` › xidach rows -> 422 not_reversible; `sources.test.ts`
- [x] Existing and new orgs get `table.xidach`: games, 3 x 2, blocking, fixed size, never placed by the AI — evidence: backfill run above; `map-items.db.test.ts` SIM-280 cases; `library`, `walk-path`, `brief` and `compile` tests

### Issues
None that block.

### Scope
- Every changed file is in the plan except `src/ui/copy/no-literals.test.ts`, which impl-log.md justifies: the plan's labels fail that test, and D255 / OQ-369 and GAM-17 *History* keep the Vietnamese name.
- The exemption is narrow: two full label strings, only in `points.ts`; any other diacritic there still fails. It has the shape of the D226 exemption, except that nothing checks it for staleness (Nits).
- Snapshot diffs only add `table.xidach` lines. The atlas gains one frame; the other 886 changed only in position.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None recorded here; the orchestrator copies any from `security-review.md`.

### Ming verification after merge (for the PR body)
- Before the production deploy: take the pre-release backup and run the name-clash query from the migration header (expected: no org listed).
- Cut a release with SIM-280 and confirm it is live one release before SIM-288.

### Nits (do not block)
- `db/migrations/20261229100000_xidach.sql`, `xidach_hands_cards_check` and `banker_cards`: unlike `deck`, they do not require a one-dimensional array starting at 1. `'[0:3]={…}'` is accepted, and the guard then refuses every later update of that hand, so it could not be settled. Normal driver arrays and appends do not produce this. Cheapest to tighten before the merge, because an applied migration cannot be edited.
- `src/ui/copy/no-literals.test.ts`: add the two labels to a "still contains" test like the D226 one, so the exemption cannot go stale.
- The migration header names the ledger lock but not the SHARE ROW EXCLUSIVE lock on `members`.

### Follow-ups (out of scope)
- SIM-283 / SIM-284: the database does not refuse a direct write of `bet_total` (setting it to 0 also lets a round with bets be cancelled), cards on a hand before the deal, the same card twice in a hand or in two hands, or deleting a hand. The service must never do these, and its tests should cover them.
- SIM-283 / SIM-284: the storm covered the schema only. The service adds member and ledger locks, so keep one lock order and test for deadlocks again.

## Attempt 1b — 2026-12-29
Verdict: PASS

Delta since 12de67c1 in `db`, `scripts` and `src`, at b9f55737 (with `origin/main`, SIM-289, merged in).

### Checks (run by reviewer on the merged tree)
- `pnpm format:check` — exit 0, 2921 files
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 2771 files, no violations
- `pnpm test` — exit 0, 1088 files passed, 1 skipped; 11932 tests passed, 7 skipped (impl-log.md has 11877, counted before the merge)
- `pnpm build` — exit 0
- `pnpm test:db` — exit 0, 107 files, 1853 tests passed
- `pnpm schema:check` — exit 0, 777 pass lines, 0 FAIL
- `pnpm migrate:smoke` — exit 0

The branch contains all of `origin/main`; `src/lib/tug/**` is identical to it, and `db/` differs only by this ticket's two files.
The previous-build check was not repeated: the delta only tightens tables that the previous image never touches.

### Independent verification (scratch databases, dropped afterwards)
**`bet_total` guard**
- Refused: writing 0, a lower, a higher or a null value; cancelling with `bet_total = 0`; cancelling with bets; inserting a round with a non-zero total; the same write through an upsert, a `do` block, and a CTE that places a bet in the same statement.
- No way past it found with plain SQL: only code running inside another trigger reaches depth 2, and the only trigger that updates rounds is the bet trigger.
- Legitimate updates still work: deadline only, `bet_total = bet_total`, a deal that waited for a parallel bet (total 11 -> 18 kept), `players` -> `banker` -> `finished`, cancelling an empty round.

**Card arrays**
- Refused for hands and the banker: an array not starting at index 1, two-dimensional, a repeated card (also when appended), a null card.
- Accepted: normal arrays, `||`, `array_append`, a slice taken from the deck.

**`xidach_cards_shape` in a CHECK**
- Immutable in fact as well as by label: it reads only its argument, through built-in functions. Not `security definer`.
- Null-safe: null gives null, which a check accepts, but both columns are `not null`. A null element gives false, an empty array true.
- Dump and restore: `pg_dump` of 505 rounds and 648 hands, one round live, restored with no error into an empty database. Same row counts, same checksum of the rounds, and the checks still refuse bad rows there.

**Parallel run:** same results as Attempt 1 for all five races. Storm of 4,500 calls: no deadlock, no unexpected error, no wrong `bet_total`, no missing or stray slot.

### Acceptance criteria
All five still met; evidence as in Attempt 1, with the new cases `schema.db.test.ts` › only a bet changes bet_total, and › card arrays.

### Issues
None.

### Earlier nits and findings
- Array shape, stale exemption test: fixed. `security-review.md` findings 1 and 6: fixed; finding 3: header note added.
- The `bet_total` and repeated-card-in-one-hand follow-ups of Attempt 1 are now enforced by the database.

### Rules (CLAUDE.md)
No violations found. The migration was edited before it was merged or released, so R2 is respected. A developer who already applied the first version locally must recreate that database.

### Blockers from review agents
None (`security-review.md`: no blockers; its one should-fix, finding 1, is fixed).

### Nits (do not block)
- A data-only restore (`pg_dump --data-only`) runs the triggers, so rounds with bets would be refused; it needs `--disable-triggers`. A full dump is not affected. Worth one line in the migration README.
- The migration header still does not name the SHARE ROW EXCLUSIVE lock on `members`.

### Follow-ups (out of scope)
- SIM-283 / SIM-284 still own: no cards on a hand before the deal, the same card in two hands or in a hand and the banker's cards, no deleting of hands or participant slots, results written before `finished`, and one lock order.
