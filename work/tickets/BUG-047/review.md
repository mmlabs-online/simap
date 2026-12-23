## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all matched files correctly formatted (2891 files).
- `pnpm typecheck && pnpm check:layers` — both exit 0; check-layers 2745 files, no violations.
- `pnpm test` — exit 0; 1077 files passed, 1 skipped; 11685 tests passed, 7 skipped. `vitest run pet-battle`: 28 files, 310 passed. Matches impl-log.md.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only, no `DATABASE_URL`); the diff touches no server or database code.

### Acceptance criteria
- [x] A regression test reproduces the bug and passes after the fix — `battle-flow.test.ts` › "leaving after a lost answer" › "cancelling the waiting sheet after a lost answer: the next open has a new request id". In a scratch worktree with `if (lost) openId = o.newId();` removed: 1 failed, 30 passed (`expected 'id-1' not to be 'id-1'`, test line 254). With the line: passes. The two other new tests are guards and pass either way, as planned.
- [x] A re-send after a lost answer, without a cancel, uses the same request id — unchanged test "keeps the request id after an unknown outcome and renews it after a refusal" (`expect(b).toBe(a)`) passes; `battle-flow.ts:89`.
- [x] All checks pass — see above.

### Extra orders probed (temporary tests, scratch worktree, removed; 9 passed)
| Order | Request ids / result |
|---|---|
| Cancel while a re-send is in flight; answer success, lost or refused | `id-1, id-1, id-2`; one cancel call |
| Cancel twice at once, then again | one cancel call; `id-1, id-2` |
| Cancel fails (unknown twice, or refused) | id renewed; challenge stays live (`cancelling` empty); a forced open is refused `already_in_battle` and reads the own battle |
| Lost answer, re-send refused, cancel | `id-1, id-1, id-2` |
| Two lost answers in a row, cancel | `id-1, id-1, id-2` |
| Renewed id, that open lost too, re-send | `id-1, id-2, id-2` (the new id is kept) |

A renewed id cannot open a second challenge: the waiting sheet shows only a committed challenge, the server checks `inBattle` before inserting (`src/server/pet-battle/challenge.ts`, `openChallenge`), and a unique-index conflict maps to `already_in_battle`.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Changed source files are the two named in the plan (`battle-flow.ts:139`, `battle-flow.test.ts`); no High path; no out-of-plan source file. The SIM-272 and SIM-273 planning files on the branch belong to the batch and were not reviewed.

### Blockers from review agents
None.

### Nits (do not block)
- None.

### Follow-ups (out of scope)
- A new **Challenge** pressed while `recover()`'s `/me` read is still in flight can be returned by that read and cancelled (`battle-flow.ts:74-79`; plan question 1, already in impl-log.md).

### For the PR
- `Ming verification after merge`: none.
- The ticket's area is `ui` but nothing visible changes; the PR body should say why it has no screenshot.
