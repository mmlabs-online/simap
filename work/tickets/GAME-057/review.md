## Attempt 1 — 2026-12-28
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0.
- `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0, 2756 files, no violations.
- Tests (`vitest run --shard 1/2` and `2/2`): exit 0; 6128 passed, 1 skipped + 5652 passed, 6 skipped.
- `pnpm build`: exit 0.
- `pnpm test:db`: not run (CI only; no DB or server change).
- Regeneration in a scratch copy (`wardrobe.mjs`, `derive.mjs`, `sprites-pack.mjs --keep-atlas`, oxfmt): sprite map, the four wardrobe derive files, both changed derived sheets and `office.{json,png}` are byte-identical to the commit.

### Acceptance criteria
- [x] 32 frames per outfit, `s`/`e`/`n` per headpiece — `wardrobe.test.ts` "WARDROBE_KEYS = the item keys…" and "generator output equals the committed derive files…"; `committed-atlas.test.ts` counts 134 new keys (3 x 32 + 32 trousers + 2 x 3).
- [ ] Long panels read as an áo dài at 1x — a look judgement, left to Ming. The tunic and trousers cover the lower body in every pose (`wardrobe.test.ts` "each áo dài covers the body…"); no glaring defect in the screenshots.
- [x] `ao-dai-colour` follows shirt and pants colours, the others are fixed — `wardrobe.test.ts` "only ao-dai-colour has own trousers…" and "recolourable outfits hold at least two index tones…"; the renderer asks for the outfit's pants key at `src/lib/sprites/character.ts:259`.
- [x] Headpieces above every hair style, no gap or bare scalp — draw order: `wardrobe.test.ts` "the headpieces keep the full hair…". Gaps are not covered by a test; a reviewer script over 2 headpieces x 7 styles x 4 directions (stand) found no enclosed transparent pixel, and skin above row 12 only on the forehead of styles 6 and 7 (row 11, `s`). `headpieces-hair.png` agrees.
- [x] No other atlas frame changes — `committed-atlas.test.ts` "every pre-GAME-057 frame is unchanged…"; the fixture was compared with the atlas of `HEAD~1`: 752 frames, no digest differs. No existing sprite-map entry changed.
- [ ] Ming approves the preview sheet and map screenshot (D138) — open, for the PR.

### Issues
#### Issue 1 — 🟡 should-fix — scope wording (not blocking)
- **Where**: `scripts/sprites/ao-dai.mjs:3` (header) and the `ao-dai-men` palette in `AO_DAI`
- **Expected**: the ticket scope says `ao-dai-men` is a "looser, knee-length" tunic.
- **Actual**: it uses the same grids as `ao-dai-red`; only the hem row is recoloured white, so it is one row shorter and not looser. The impl-log does not list this under *Deviation from the ticket*.
- **Fix instruction**: state it in the impl-log and PR so Ming can judge the cut, or give the men's outfit its own wider grids if Ming asks.

### Test edits
Older checks are not weakened: the frame-count and "only these keys added" tests exclude exactly `GAME_057_KEYS`, which the new test pins at 134. The cap-column test now uses `trimHats`, which still holds both caps. `avatar-walk.test.ts` excludes only wardrobe `top` and `pants` keys; no base pants frames exist. The golden snapshot and `keys.json` have added lines only.

### Rules (CLAUDE.md)
No violations found. Files outside the ticket's *Files* list (`ao-dai.mjs`, `placeholders.mjs`, `contact-sheet.mjs`, `keys.json`, snapshot, `officeScene.ts`, `avatar-walk.test.ts`, fixture) are listed in the impl-log and needed. No High path changed. The style guide colour row matches the palettes.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/sprites/wardrobe.mjs`, `spriteMapEntries`: the final `.map(([id, box]) => [id, box])` on `headwear` changes nothing at runtime.
- No committed test covers the "no gap or bare scalp" criterion.

### Follow-ups (out of scope)
- GAME-058 removes the `TET_ITEMS` exception in `wardrobe.test.ts`.
