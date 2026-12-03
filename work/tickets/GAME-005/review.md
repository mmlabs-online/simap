Verdict: PASS
## Attempt 1 — 2026-12-03

Diff base `origin/feature/change-game-ui...HEAD` (41 files). No High path touched.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1335 files, no violations"
- `pnpm test` — exit 0, "Test Files 526 passed | 1 skipped (527)", "Tests 5220 passed | 7 skipped (5227)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — skipped (no `DATABASE_URL`; CI-only, no schema change)

Extra reviewer checks:
- `pnpm sprites:pack --keep-atlas --out <scratch copy of public/sprites>` — "kept 79 map frames from the old atlas", "208 frames (0 export, 141 map, 67 placeholder)"; output `office.png` and `office.json` are byte-identical to the committed ones. Working tree clean afterwards.
- Own script against `git show origin/feature/change-game-ui:public/sprites/office.{png,json}`: all 145 base frames not in `METROCITY_KEYS` have identical pixels (sha256 of the RGBA crop), w/h/anchor/head/tiles/blocks and `meta.sources`; 0 differ, 0 missing. 47 new keys = 41 MetroCity + 6 VIS-01 `sit.{n,e,s}` placeholders (body/shirt) that the base atlas lacked.
- Own colour scan of the 57 MetroCity frames in the committed atlas: every opaque pixel is an INDEX colour (`#e6e6e6 #bdbdbd #8f8f8f`) or in `FIXED_COLOURS`, every non-shadow frame holds at least one index colour, shadow is only `#202a3a`; all are `map` frames at most 32x32.
- `pnpm sprites:contact --out <scratch>` — byte-identical to `.cache/sprites/contact.png`. I viewed it: heads sit on the bodies without gaps in s/e/n/w for stand and walk.0..3, e faces right, w faces left, shadow present.

### Acceptance criteria
- [x] 1 Stand and walk frames in 4 directions come from MetroCity, at native 32x32 — evidence: `committed-atlas.test.ts` "every MetroCity key is a map frame of the derived source at scale 1, at most 32x32"; `metrocity.test.ts` cell-rect test; `derive.test.ts` "committed derived sheets equal a fresh derive"; contact sheet; all pass.
- [x] 2 Recolourable layers use only the three index colours plus fixed colours — evidence: `committed-atlas.test.ts` "MetroCity layers use only the index colours plus the generator's fixed colours" (passes) and the reviewer's own colour scan above.
- [x] 3 Head layers attach at the anchors without gaps — evidence: `committed-atlas.test.ts` "head attaches to every stand/walk body frame without a gap" (touching columns over 2 and one 8-connected piece for all 20 body frames) and "stand frames recompose the colour-mapped source cell exactly"; contact sheet viewed.
- [x] 4 Credits table, `credits.ts` and the in-app Credits page list MetroCity; `credits.test.ts` passes — evidence: `assets/art/CREDITS.md` new row and bullet removed; `src/lib/credits.ts:27-33`; `credits.test.ts` asserts the attribution "Character art: MetroCity by JIK-A-4 (jik-a-4.itch.io), CC0" (same text in CREDITS.md); `CreditsPage.test.tsx` "lists MetroCity"; all pass.
- [ ] 5 Contact sheet reviewed by Ming — open for Ming (Ming verification after merge). impl-log names the path `/home/user/simap/.cache/sprites/contact.png` and the command `pnpm sprites:contact`.
- [x] T1 Pack keeps map frames from the committed atlas byte for byte — evidence: four `keepAtlas` tests in `pack.test.ts`; `committed-atlas.test.ts` "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte"; reviewer's own repack above.
- [x] T2 Every pre-existing non-MetroCity frame is pixel-identical — evidence: `committed-atlas.test.ts` "every pre-GAME-005 frame that GAME-005 does not re-cut is unchanged" (fixture, 145 keys) plus the reviewer's own comparison against the base atlas.

Ming verification after merge (carry into the PR): AC 5 contact sheet; manual walk on the check-in map (or `/dev/roommap`) in n/e/s/w; answers to A1–A7 (in particular A5 walk frames 1, 2, 4, 5 and A7 interim seated look).

### Issues
None.

### Scope
Every changed file is in the plan's file table. `placement.test.ts`, `signin-scene.test.ts`, `small-world-scenes.test.ts`, `avatar-walk.test.ts` and `paint.test.ts` are named in plan Approach step 9 as conditional, and impl-log justifies them. I read all 12 updated existing test files (`character`, `walk`, `avatar`, `avatar-walk`, `placement`, `signin-scene`, `small-world-scenes`, `paint`, `registry`, `derive`, `credits`, `CreditsPage`). The changes to existing expectations cover only avatar ops, counts, keys and tints: shadow/head layers added, `front`/`back` changed to `sit.<d>`, 4-frame walk. The other changes add new assertions. No non-avatar expectation changed. Ticket scope items "outfits split / 2.0 hats / more hair" are deferred by the plan (A1, Split proposal), which is in line with the approved plan.

### Rules (CLAUDE.md)
No violations found. R1: no `src/` layer changes besides `src/lib/credits.ts` (pure); check:layers clean. R3: no config. R4: within plan. R5: green checks, new logic tested.

### Blockers from review agents
None.

### Nits (do not block)
- `src/lib/sprites/avatar.test.ts:78` test name "paints body, shirt, hair in that order" no longer describes the 5-op list (shadow, body, shirt, head, hair).
- `scripts/sprites/pack.mjs:180-185`: if a missing sheet has some keys kept and others with no old map frame, those other keys become placeholders without the "using placeholders" warning (the overwrite guard still catches map → placeholder losses, so there is no silent regression).
- `HEAD_OFFSET` is the same for every direction. It could be one list, but the per-direction shape is fine for GAME-006/007.

### Follow-ups (out of scope)
- Ming: VIS-02 says walk = "stand, left step, stand, right step"; the cut uses source 1, 2, 4, 5 (no neutral pose in the cycle). Confirm or change `WALK_SRC`.
- Ming: interim seated look (A7): the placeholder `sit.*` body is wider than the MetroCity head (visible in the contact sheet SIT/TYPE columns) until GAME-006.
- Plan *Split proposal*: wardrobe (top/pants split, outfit items), 2.0 hats + `trim`, hair styles beyond 1–3.
