Verdict: PASS
## Attempt 1 — 2026-12-03
Verdict: PASS

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track, D136). Head commit `edf1ede7`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1419 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1335 files, no violations"
- `pnpm test` — exit 0; "Test Files 528 passed | 1 skipped (529); Tests 5250 passed | 7 skipped (5257)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — skipped (CI-only, no `DATABASE_URL`; no schema change)
- Extra: `pnpm sprites:pack --keep-atlas --out <scratch>` (Imersa sheets absent; no `--force`) — "238 frames (0 export, 177 map, 61 placeholder)", kept 79 map frames from the old atlas; `office.png` and `office.json` byte-identical to the committed files (`cmp`).
- Extra: independent pixel compare (own script, not the fixture) of `origin/feature/change-game-ui:public/sprites/office.{png,json}` vs HEAD — 218 base keys, 0 metadata differences (w/h/anchor/head/tiles/blocks), 0 pixel differences; 20 keys added (`avatar.head.blink.{e,n,s,w}`, `avatar.hair.{4..7}.{e,n,s,w}`); `meta` differs only in `version` and the 20 new `sources` entries.

### Acceptance criteria
- [x] Every hair style has frames for all directions used by stand, walk and sit — evidence: `hair-blink.test.ts` › "every hair style resolves its own avatar.hair.<s>.<d> for stand, walk.0..3, sit and type.1 in all 4 directions, unflipped, nothing missing" (passed, 7 styles); `metrocity.test.ts` key completeness; `committed-atlas.test.ts` › "every MetroCity key is a map frame …" (count `73 + 4 + 4·(N−3)`); contact sheet `.cache/sprites/contact.png` (regenerated, 1122x5392) shows styles 1–7 in s/e/n/w across stand, walk.0..3, sit, type.1, blink with hair attached on bob and sit.
- [x] Blink frames exist for every direction — evidence: `hair-blink.test.ts` › "with pose.blink the head resolves to avatar.head.blink.<d> …", › "blink.s/e/w: same w/h/anchor …, no #ffffff pixel, … every differing pixel lies inside the BLINK_GRIDS[d] rect", › "blink.n is pixel-identical to head.n"; `committed-atlas.test.ts` › "blink keys are sized like the head of their direction". Visual: a 6x zoom of `head.<d>` vs `head.blink.<d>` from the committed atlas shows the eye whites replaced by a 2 px dark lid dash (two on `s`, one on `e`/`w`), `n` unchanged; reads as closed eyes. On the contact sheet blink reads as closed on light and dark skin, no glitch.
- [x] Existing looks with style 1–3 still show a hair style — evidence: `hair-blink.test.ts` › "stored styles 1-3 are unchanged: avatarFor … derivedChoice … isPixelLook rejects style 4 … resolve to avatar.hair.<1..3>.<d>"; `committed-atlas.test.ts` › "every pre-GAME-007 frame is unchanged" (218 keys); my independent compare above (0 pixel differences, includes `avatar.hair.{1,2,3}.*`, `avatar.head.<d>`). `HAIR_ROWS` keeps `1:3, 2:7, 3:5` and styles 1–3 still use exactly `HAIR_MAP` (`scripts/sprites/metrocity.mjs` `deriveSpecs`, `style <= 3 ? HAIR_MAP : …`). Stored-style mapping and DB untouched: no diff in `src/lib/sprites/avatar.ts`, `pixel-look.ts`, `character.ts` or `db/**` (only `src/lib/sprites/keys.json` changes under `src/`, 20 optional keys added); `HAIR_STYLES = [1, 2, 3]` still at `src/lib/sprites/avatar.ts:76`; no `src/` code enumerates hair keys from the manifest, so styles 4–7 are not selectable.
- [ ] Ming approved the contact sheet — open for Ming (not reviewer-verifiable). Impl-log names `.cache/sprites/contact.png`, `.cache/sprites/contact-before.png`, `.cache/sprites/hairs-all.png`, the chosen rows and the commands; all three files present.
- [x] T1 (orchestrator) all 218 pre-existing frames pixel-identical — see Checks (fixture test + independent compare + byte-identical `--keep-atlas` repack).

### Ming verification after merge (carry into the PR)
- AC 4: review `.cache/sprites/contact.png` (styles 1–7 × s/e/n/w × stand, walk.0..3, sit, type.1, blink), `.cache/sprites/contact-before.png`, `.cache/sprites/hairs-all.png` (regenerate with the impl-log commands; not committed).
- Manual: a room with several present members, check hair and blink (~150 ms) at room zoom.
- Answer plan assumptions A1–A6 (style choice rows 0, 6, 2, 1 as styles 4–7; row 4 dropped; identity mapping; blink look 1 px lid; `blink.n` = copy).

### Judgement calls requested by the orchestrator
- **Clipping up to 4 out-of-HEAD_BOX pixels (rows 0 and 6) instead of the plan's strict fit**: accepted, not a defect. The plan's alternative for a row that does not fit was to drop it and draw a bun/top-knot, which carries more art risk than losing a 1 px ear tuft (row 0: one pixel in `s` and `n`) or the last 1 px of curl tips (row 6: y=19, 2–4 px). HEAD_BOX is not widened (widening would move every existing head/hair rect and break T1). The deviation is measured in impl-log, recorded in `docs/art/style-guide.md` ("rows 0 and 6 lose at most 4 stray pixels") and bounded by the test ("at most 4 opaque source pixels … outside HEAD_BOX"). On the contact sheet the clipped edges are not visible as cuts. It is listed for Ming under A1.
- **Styles 5 and 6 busy rib texture at 1x**: acceptable for Ming's review, not a defect. `hairs-all.png` shows the ribbing is MetroCity's own drawing of source rows 6 and 2 (the same treatment as row 5, already shipped as style 3), mapped faithfully to the three-tone ramp plus outline. The silhouettes are distinct (5 fluffy with side curls, 6 straight curtain; distinctness test ≥ 10 px). Whether to redraw/drop is an aesthetic decision that belongs to AC 4 (D132), and the implementer already flagged it as a follow-up.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: no `src` code change beyond `keys.json` data; check:layers clean. R2/R6/R7/R3: n/a (no schema, API or config). R4: every changed file is in the plan's file list (`metrocity.mjs`, generated derive JSON/PNGs, `sprite-map.json`, `keys.json`, `office.png/json`, new fixture, the six named tests, style guide, CREDITS, work files); `avatar.ts` named by the ticket is deliberately unchanged per plan A2 (identity mapping). R5: checks green, new logic tested.

### Blockers from review agents
None.

### Nits (do not block)
- `HAIR_ROW_MAP[1]` (style 7, light row) has no outline entry, so style 7 has no `#2a3140` outline in its frames (the source row has none either); it reads fine on the contact sheet but is the only style without an outline. Ming may comment at AC 4.
- `deriveSpecs` casts the row to `0 | 1 | 2 | 6`; adding a new row later needs that cast updated too (the strict map would fail loudly anyway).

### Follow-ups (out of scope)
- Styles 4–7 selectable only with the v2 look (`pixel_look_v2`, D137; GAME-013/015/018).
- `Hairs.png` row 4 unused (near-duplicate of style 1).
- Possible redraw or drop of styles 5/6 if Ming finds the rib texture too busy at 1x.
