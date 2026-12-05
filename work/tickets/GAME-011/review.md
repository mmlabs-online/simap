Verdict: PASS

## Attempt 1 — 2026-12-04
Verdict: PASS

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track, D142). 24 files, no High path.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (route types generated, tsc clean).
- `pnpm check:layers` — exit 0, "check-layers: 1342 files, no violations".
- `pnpm test` — exit 0, "Test Files 532 passed | 1 skipped (533); Tests 5331 passed | 7 skipped (5338)". Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only, no schema change).

### Acceptance criteria
- [x] Walk-in ends stand → transition → sit; walk-out starts sit → transition → stand — evidence: `src/lib/sprites/walk.ts` `plan` sets `tailMs` when `endPose.anim === "sit"` and `leadMs` when `startPose.anim === "sit"`, `walkFrame` returns `{anim:"trans", dir: chair dir}` at the chair tile for the lead / tail window and `done` only at `t >= duration`. Tests in `walk.test.ts` › "sit<->stand transition (GAME-011)": "in with transition …" (walk → trans at (4,2) facing n → sit, done), "out with transition …" (trans first, no sit/trans during the walk, alpha 0 at the end), "move has lead and tail". All green.
  - Fades get no transition: the `w.kind === "walk"` guard in `walk()` runs after the `kind: "fade"` override; test "fades and desk-only (stand pose) seats get no transition" covers fades and a `stand` rest pose.
  - 4300 ms cap stays on the walking part: `duration = min(MAX_WALK_MS, …) + leadMs + tailMs`; test "the 4300 ms cap applies to the walking part" (duration = MAX_WALK_MS + 150 on a long path).
  - Without `transition` the walks are unchanged (`toEqual` the plain walk; `walkFrame` keeps the old `p <= 0` start-pose branch when `leadMs === 0`).
  - Walks always have `path.length >= 2` (plan falls back to fades otherwise), so `walkMs` is never 0 in `walkFrame`.
- [x] Missing transition key skips it — evidence: `hasTransition` (`src/lib/sprites/character.ts`) needs own body and shirt `trans` for s/e/n and w-or-e; `RoomMap.tsx` passes `transition: hasTransition(atlas?.manifest)` to `useWalks` → `startWalks`. Tests: `hasTransition(bare) === false` and no `.trans.` key requested on a manifest without them (`walk.test.ts`), plus `character.test.ts`.
- [x] Reduced motion skips it — evidence: `startWalks` returns `NO_WALKS` before planning when `reduced`; test "reduced motion starts nothing, with transition: true".
- [ ] Ming approved the frames — open by design (plan: Ming verification after merge). Frames are in the atlas (8 `avatar.{body,shirt}.trans.<d>` keys, `map` source) and the preview exists.

Focus checks:
- Pre-GAME-011 atlas pixel-identity, verified independently (not via the committed fixture): own script decoding `origin/feature/change-game-ui:public/sprites/office.png` and the new `office.png` with `scripts/sprites/png.mjs` and comparing every base frame pixel by pixel plus `w,h,anchor,head,tiles,blocks,anim`: "base frames 241 new frames 249 bad 0". `meta.sources` of all 241 base keys unchanged; the 8 new keys are `map`. Counts: 3 export, 185 map, 61 placeholder, matching impl-log.
- `--keep-atlas`: the 3 Imersa `export` frames are still present and pixel-identical while the Imersa sources are absent from the checkout, which is only possible with `--keep-atlas` (without it they would turn into placeholders). Consistent with impl-log.
- Avatar keys stay out of the placeable lists: the 8 `keys.json` entries have the same shape as `avatar.body.sit.e` (group `avatar`, layer `avatar`, `dir: null`, `optional: true`); `palette.test.ts` (no avatar group in the palette) and `registry.test.ts` (optional key list now includes the 8 keys) are green.
- impl-log claims match the code: constants (`TRANS_DROP = 2`, `TRANS_LIFT` s4/e5/n4/w5, `TRANS_CUT` row 26 height 2), sheets 96 x 128, body `head` anchor `[8,3]` = `[BX, BY + TRANS_DROP]`, 249 frames, test counts and check results all match my runs. Working tree clean.

Preview (`/tmp/claude-0/-home-user-simap/e235f573-a2eb-5f50-a4b0-fb18e021cb33/scratchpad/game-011-transition.png`): in all four rows the trans frame is clearly distinct from sit. Sit shows the thighs folded forward (blue jeans block, e/w legs horizontal); trans keeps straight, shortened legs with the feet visible. Head height falls between stand and sit in every row (s: about 10 px of 6x scale lower than stand's position versus about 30 for sit). It reads as midway in height, but more as a "lifted, slightly shorter stand" than a bent-knee crouch (see Nit 1). Ming gives final art approval.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `RoomMap.tsx`/`useWalks.ts` (ui) import only `@/lib/sprites/*`; `check:layers` is clean. R3/R6/R7/R2: not touched. R4: every changed file is in the plan's file table (`pack.test.ts`/`contact-sheet.test.ts` were listed but did not need edits). R5: checks green, new logic is tested.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- 💭 1 Art: the trans figure keeps the stand feet and is lifted by `TRANS_LIFT` (4–5 px), so at 1x its feet sit a few pixels above the floor and shadow in front of the chair, with no knee bend. If Ming finds it reads as "hovering", a small knee `paint` grid (plan A4) is the fix. Ming's call at approval.
- 💭 2 Item art (`avatar.top.<item>`, `pants`, `hand`) would resolve to `<item>.stand.<d>` under a trans body (same fallback pattern as `sit`). No item frames exist in the atlas today, so nothing is visible now.
- 💭 3 The plan listed a `pack.test.ts` placeholder case for the 8 keys; it was not written (impl-log says so). The existing placeholder tests pass and the registry test covers the keys.

### Follow-ups (out of scope)
- Contact-sheet font has digits only, so review composites cannot carry text labels (from impl-log).
