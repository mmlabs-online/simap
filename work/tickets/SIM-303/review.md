Verdict: PASS

## Attempt 1 — 2026-12-29

### Checks (run by reviewer)
All on HEAD `404444ec` (after the merge of main), which did not change during the runs.
- `pnpm format:check` — exit 0
- `pnpm check:layers` — exit 0, 3033 files, no violations
- `pnpm typecheck` — exit 0
- `pnpm test` — exit 0, 13230 passed, 7 skipped
- `pnpm build` — exit 0
- `pnpm test:db` (full suite) — exit 0, 117 files, 2106 passed

### Acceptance criteria
- [x] Only the owner sits, until the reveal is over; else 409 `not_your_chair` before any write — evidence: `positions.ts:243-271` (the check comes before the clean-up loop); `positions.unit.test.ts` › banker on chair 0 / a refusal writes and signals nothing; `positions.db.test.ts` › 9 s and 11 s, cancel
- [x] Two bets at once give two chairs — evidence: `positions.db.test.ts` › two bets at once
- [x] The new owner gets the chair, the old sitter stands beside it or goes home — evidence: `positions.ts:101-116`; unit › new owner, top wall, lobby member; db › a new round over old sitters
- [x] After the round sitters stay; whoever left cannot sit again — evidence: unit › after the round, entry goes while the owner query runs; db › after a cancel
- [x] Move, removal and check-out empty the chairs; round, hands and ledger unchanged — evidence: `stillValid` (`positions.ts:87-95`), used in both re-checks; unit › table %s (4 cases); db › check-out, a table move and a removal
- [x] Org scope; a refusal tells nothing — evidence: `chair-owner.ts:21-30` (org on the round and on the hand; selects only seat and `opened_at`); db › another room or org; `route.test.ts` › whole body compared

### Points examined (by reading the code)
- Interleavings: no await lies between the owner query and the store. The caller's entry and the newer claims are read after the query. Hands are never deleted and no code changes their seat, so two members cannot have the same chair with the same `opened_at`.
- Late older claim: refused while a newer owner sits. If the newer owner has not sat yet, the late sitter gets on and is moved when the owner arrives.
- A moved sitter keeps check-in and work date, loses `chair`, and `heldSince` restarts. The tile is judged from their own seat or spawn tile, so closed-off tiles at a wall are not used.
- PRE-17 takeover and sofas: those branches are the same as before; chairs carry no `scene` flag, so `scenePlaces` ignores them.
- `main` stays releasable: `OFFERED_XIDACH_TABLE` is still the old table and `saveRoomLayout` uses it by default, so no client can meet a chair spot in a real room. Today's client would not handle `not_your_chair` (it is not in `NO_REPEAT` or `position-answers.ts`), so SIM-304 must add that before or together with offering the set.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Every changed product file is in the plan. No High path is changed.

### Blockers from review agents
To be filled by the orchestrator from `security-review.md` (not read for this review).

### Nits (do not block)
- If a round is opened, its banker sits and it is cancelled, all inside the previous round's 10 s reveal, the previous banker is the owner again but gets 409, because the sitter's claim is newer. It lasts seconds and affects only a seat, not the game. No change needed.
- The implementer's table of temporary breaks was not repeated, because the reviewer does not edit code. The named tests exist and assert those cases.

### Follow-ups (out of scope)
- SIM-304: handle `not_your_chair` in `usePositions.ts` (`NO_REPEAT`) and `position-answers.ts` before the set is offered.
- Bug ticket from the plan: `checkKioskReach` ignores a position with an older layout version until the next positions read.

## Security review
Merged from `security-review.md`: no 🔴, no 🟡; three notes. Follow-up: skip entries of a newer layout in the clean-up loop.
