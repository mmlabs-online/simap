## Attempt 1 — 2026-12-29
Verdict: PASS

No blocker. Two small visual defects (Issues 1 and 2) should be fixed, and the screenshots retaken, before Ming judges the art in the PR.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, 2931 files
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2778 files, no violations
- `pnpm test` — exit 0, 11950 passed, 7 skipped (same as impl-log; no index workaround needed now that the files are committed)
- `pnpm build` — exit 0; `pnpm check:dev-bundle` — exit 0
- `pnpm test:db` — not run (CI-only; no database change)

### Acceptance criteria
- [x] The table fits 3 × 2 and reads as a card table at map scale — `committed-atlas.test.ts` › "table.xidach is the export frame" (96 × 80, anchor `[0,-16]`, tiles `[3,2]`, blocks); `xidach-map-idle-1x.png` and `-4x.png`: half-round felt, chip tray, deck and six spots are recognisable at 1x.
- [x] Every rank and suit readable at 390 px; suits differ by shape — `xidach-faces-390.png`, `xidach-hands-390.png`: all 52 faces are clear at 64 px, and the hands at 44 px; "10" is narrow but clear. Spade/club and heart/diamond differ clearly in outline without colour. On the map (`xidach-map-reveal-{1,2,4}x.png`, taken at device pixel ratio 2) rank and suit are readable at 2x and 4x, and small but legible at 1x.
- [x] Original, credited, passes the sprite checks — table drawn by `scripts/sprites/xidach.mjs`, cards by path data in `card-art.ts`; recorded in style guide §4, §7, §8. In-house art needs no `CREDITS.md` row. Reviewer script: export PNG equals `drawXidachTable()`.
- [ ] Ming approves the review sheet in the PR — PENDING (Ming's step, not a failure). Do not auto-merge.

### Requested checks
- **Atlas**: compared pixel by pixel with `origin/main`: 7360 changed pixels inside `table.xidach`, 0 outside; `frames` JSON identical; the fixture's 887 digests all match `origin/main`'s atlas.
- **R1**: `card-art.ts` has one type-only import from `./rules`; `PlayingCard.tsx` imports lib only.
- **Exports for SIM-286 / SIM-287**: `PlayingCard`, `CARD_SHEET_W`, `CARD_SHEET_SMALL_W`, `paintCard`, `CARD_MAP_W`, `CARD_STEP` are documented in code and impl-log. `PlayingCard`, `paintCard` and the map strip are tested.
- **Label**: with `label`, `role="img"` and `aria-label`; without, `aria-hidden`. Tested.
- **Dead code**: no pixel-card code left (`cardBoxes`, `CardBox`, `crispEdges` not found).
- **Dev page**: `notFound()` outside development, tested; no demo strings in the production build output.
- **Deviation from the plan** (vector cards, changed `card-art` contract): follows Ming's words of 2026-12-29 in `ticket.md`; accepted.
- **Out-of-plan file**: `scripts/check-tokens.mjs`, one allowlist entry, justified in impl-log.

### Issues
#### Issue 1 — 🟡 should-fix — art
- **Where**: `src/lib/xidach/card-art.ts`, `CARD_BACK.lattice` (the `M45 ${y}` lines)
- **Expected**: an even 45-degree lattice, as the other three line groups draw.
- **Actual**: four of the five lines from the right edge are not at 45 degrees (dx/dy 35/40, 25/30, 15/20, 5/10), so the lattice is visibly skewed at the lower right of every card back in the sheet.
- **Fix instruction**: change `Math.max(5, y - 15)` to `Math.max(5, y - 20)`; retake the faces and hands screenshots.

#### Issue 2 — 🟡 should-fix — art
- **Where**: `src/ui/xidach/PlayingCard.tsx`, the `<svg>`
- **Expected**: the same border on all four sides.
- **Actual**: heights are fractional (89.6 and 61.6 px), so in some rows the bottom border is clipped to a faint line (`xidach-hands-390.png`: Bình, Dũng, Linh; `xidach-faces-390.png`: several rows).
- **Fix instruction**: stop the clipping, e.g. `overflow="visible"` on the `<svg>`, or inset the border rect; check it in the retaken screenshots.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None

### Nits (do not block)
- 💭 `card-art.test.ts` › "suits differ by shape" only checks that the four path strings differ; the plan asked for a measured shape difference. The screenshots are the real evidence.
- 💭 No test compares the rank glyph's real width with the 8 px map strip; only "10" is limited. A wider system font could put A, Q or K under the next card. Check on Windows and macOS in SIM-287.

### Follow-ups (out of scope)
- SIM-287: seven full hands hide almost the whole table, with no room for names, the bet range or results. The map layout needs its own design.
- Add `sprites:xidach` to `CLAUDE.md` → Commands (needs Ming's consent).
