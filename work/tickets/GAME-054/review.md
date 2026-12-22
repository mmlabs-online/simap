## Attempt 1 — 2026-12-22
Verdict: PASS

Reviewed `git diff origin/main...HEAD` (`34b70c9`, `c6d7e47`).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all matched files use the correct format (2742 files).
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, 2604 files, no violations.
- `pnpm test` — exit 0, 1028 test files passed, 1 skipped; 11077 tests passed, 7 skipped. Matches the count in the ticket handoff.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only, needs Postgres); no server or DB file is in the diff.

### Acceptance criteria
- [x] 16 frames per pet in the D223 cells, in the committed atlas — evidence: reviewer script: exactly 32 new keys in `office.json`, walk and sit 32 x 48 with anchor `[0, -16]`, sleep 32 x 16 with anchor `[0, 16]`, all with source `export`; `pets.test.ts` and `committed-atlas.test.ts` pass.
- [x] Upright, taller than the owner's character, readable on light and dark, every pixel outlined — evidence: standing frames measure 36-38 px high against 26-28 px for a character; "every pixel is outlined" (`pets.test.ts:280`) runs for both; both screenshots opened, and their frames equal the committed art pixel for pixel.
- [x] No other atlas frame changes — evidence: reviewer script comparing the `origin/main` atlas with the branch atlas: 606 old frames, 0 pixel differences, 0 metadata differences (x/y ignored). The new fixture has exactly the `origin/main` keys, and "every pre-GAME-054 frame is unchanged" passes.
- [x] Ming's art review recorded — evidence: `ticket.md:44` quotes "Duyệt hình, mở PR". Likeness not re-judged.

### Issues
None.

### Also checked
- `girlStand` / `girlRows` refactor: `buildFrame` from `origin/main` and from the branch give identical output for all 176 frames of the 11 older pets, the Chibi girl included.
- Older fixture tests only add `GAME_054_KEYS` to totals and allow-lists; no pixel or metadata assertion is removed.
- The script-vs-lib `PET_IDS` test (`pets.test.ts:89`) stays a prefix check with the remainder pinned to the three unseeded pets; GAME-053 restores equality.
- The golden snapshot (256 added) and `keys.json` (288 added) have 0 removed lines.
- `officeScene.ts` version and all 5 prop rectangles equal `office.json`.
- No demo edit is left: no `src/app/**` file is in the diff, and the working tree was clean after the build.
- GAME-053 is BACKLOG with gate `plan-approval`; it and D235 leave price, visibility and order "to confirm". D235 says the names were chosen by Claude and shown with the approved art, which claims no more than Ming's answer.

### Rules (CLAUDE.md)
No violations found. No High path is touched.

### Blockers from review agents
None.

### Nits (do not block)
- `work/tickets/GAME-054/ticket.md:47` — the handoff still says it is waiting for Ming's art review, which `ticket.md:44` records as given; criteria 1-3 are unticked.
- `docs/art/style-guide.md:480` — the Suit boy palette omits skin `#f3e6d0` and ear shade `#e8b8a0` (`L`/`P` and `T` in the legend).
- `scripts/sprites/pets.mjs:205` — the Dress girl legend calls `D` only "dress fold", but `dgLeg` also uses it for the far sock in side view.

### Process notes
- No `plan.md`: drawn directly in the main session at Ming's request, so scope was checked against the ticket, D235 and the GAME-052 precedent. Every changed file fits that scope.
- GAME-052, GAME-053 and GAME-054 have no board rows in `work/backlog.md` yet; the board changes only on `main`.

### Follow-ups (out of scope)
- `src/server/identity/verify.test.ts:330` — `exp: goodClaims().exp` is computed a second time after signing, so the test can fail when the second changes in between (reported in the handoff; confirmed by reading, not reproduced). Candidate for `/bug`.
