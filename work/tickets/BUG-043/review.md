## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed commit c4274ee against `origin/main` (`git diff origin/main...HEAD`, branch `claude/happy-bell-jpwayi`). The only uncommitted change is the ticket state flip in `ticket.md`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format" (2692 files).
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2567 files, no violations".
- `pnpm test` — exit 0; Test Files 1011 passed | 1 skipped (1012); Tests 10814 passed | 7 skipped (10821). Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only, not touched by this diff (no server/db changes).

### Acceptance criteria
- [x] Regression test fails on `main`, passes after — evidence: copied the new `committed-atlas.test.ts` into an `origin/main` export (scratch dir) and ran `vitest run scripts/sprites/committed-atlas.test.ts -t "pixel mirror"`: exit 1, `AssertionError: avatar.hair.2.w: expected [...] to deeply equal [...]`. On HEAD the same test passes (part of the green `pnpm test`).
- [x] Every `avatar.hair.<n>.w` and `.trim.w` frame is the mirror of `.e` — evidence: `committed-atlas.test.ts › every avatar.hair.<n>.w and .trim.w frame is the pixel mirror of its .e frame` (all 7 styles x plain/trim, also checks size/anchor and a non-empty `e`), green.
- [x] Only the 6 intended frames changed in the atlas — evidence: reviewer's scripted compare of `origin/main` vs HEAD `public/sprites/office.{png,json}`: same key set and order, same frame positions and metadata, same atlas size (1024x604); pixel-changed frames are exactly `avatar.hair.{2,3,5}.w` and `avatar.hair.{2,3,5}.trim.w`; 0 differing pixels outside those frames. `office.json` differs only in `meta.version` (`0cd6121653b4` → `47ac0335c947`). So `--keep-atlas` (missing imersa source sheets here) carried every other frame over unchanged.
- [x] Generated files are reproducible — evidence: in an export of HEAD, re-ran `node scripts/sprites/metrocity.mjs`, `node scripts/sprites/wardrobe.mjs`, `node scripts/sprites/derive.mjs`, then `oxfmt` on `assets/art`: `git status` clean (committed derive JSON and derived PNGs match the generators).
- [x] All checks pass — see above.

Ming verification after merge (for the PR): walk left with hair style 5 (and 2, 3) on the room map; the hair opening faces left.

### Issues
None blocking.

### Scope
- Every changed file is in the plan's file list except `src/ui/announcements/officeScene.ts`, which is justified under `Out-of-plan files`. Judgement: necessary consequence. `OFFICE_ATLAS_VERSION` must equal `office.json` `meta.version` by design (BUG-036, `officeScene.test.ts:25-30`), and any repack that changes the atlas changes the hash; GAME-047/049 (9c03691) updated it the same way. One-line constant change, no behaviour change beyond cache-busting the new atlas.
- The pinned "unchanged" tests in `committed-atlas.test.ts` now skip the digest (size, anchor, source still checked) for the 6 re-cut keys via `BUG_043_RECUT`; fixtures not edited, as the plan required. The skipped digests are covered by the new mirror test.
- No High path touched.

### Rules (CLAUDE.md)
No violations found. R1: no new imports across layers (scripts only; `officeScene.ts` constant only). R4: in plan (plus the justified constant). R5: green checks; new `mirror` step has a unit test (`derive.test.ts`), generator change covered by the updated `metrocity.test.ts`.

### Blockers from review agents
None (no review trigger paths changed).

### Nits (do not block)
- `scripts/sprites/metrocity.mjs:440` comment says "rows 3, 5 and 7"; per `HAIR_ROWS` (`metrocity.mjs:69`) the affected source rows are 5, 6 and 7 (styles 3, 5, 2). Row 3 is style 1, which was correct.
- `scripts/sprites/metrocity.test.ts:127-129`: `expect(c.steps.at(-1)).toEqual(d === "w" ? { mirror: true } : c.steps.at(-1))` is a tautology for non-`w` directions; the next assertion (`some(mirror) === (d === "w")`) already covers it.

### Follow-ups (out of scope)
- None.
