Status: READY

# Plan — GAME-004: Furniture palette pass

Track: GAME (D136). Branch `ticket/GAME-004` from `origin/feature/change-game-ui`; diff and PR base
`origin/feature/change-game-ui`.

## Scope summary
- Spec `docs/spec-v1.md` VIS-04 (l. 1329–1333): "Imersa and 2dPig sprites are recoloured to the style guide §3 palette
  so they read as one set with the characters (both licences allow modification, `CREDITS.md`). The 2dPig 16 px art
  keeps its 2× scale (no redraw). The recolour is done in the pack step or as exported PNGs (style guide §8b); no key
  changes. Ming reviews before and after."
- Spec VIS-04 second bullet (l. 1334) and OQ-98 / D137: the remaining code-drawn furniture placeholders stay **out of
  scope**.
- Style guide §3 (`docs/art/style-guide.md` l. 48–78): "One palette for every sprite. Art from other packs is recoloured
  to it (Pixelorama: Image → Palette → map to palette). Add a colour only by updating this table." The table rows
  (l. 53–76) are the target colours.
- Style guide §8 (l. 157–158): "A packing script (SIM-024) builds `office.png` + `office.json` … so nobody edits the
  atlas or JSON by hand." §8b (l. 194–197): the pack cuts `rect`, scales by `scale`; "A missing source sheet falls back
  to the placeholder."
- D45: "Sources and `CREDITS.md` in `assets/art/`, exported atlas in `public/sprites/`; the repo stays private." Sprite
  map `_doc` (`assets/art/sprite-map.json` l. 7): the Imersa sheets "must not be committed".
- D136: GAME tickets branch from and PR into `feature/change-game-ui`. D137: GAME-003 delivered the art tooling
  ("derive/recut and palette-map, palette listing, contact sheet"), which this ticket reuses.
- Ticket AC: only §3 colours (script or test); keys and frame geometry unchanged; Ming reviews the before/after sheet.

Environment constraint (from the orchestrator): the Imersa sheets are git-ignored and absent here; the committed
`public/sprites/office.png/json` is the only copy of the Imersa frames. So the recolour is (a) applied **once in place**
to the committed atlas by a scripted, documented tool and (b) applied by the **same table** inside the pack step, so a
later `pnpm sprites:pack` with the sources reproduces the same pixels. `pnpm sprites:pack` must not be run over
`public/sprites/*` in this ticket.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Every Imersa and 2dPig sprite uses only §3 palette colours (checked by a script or test) | `pnpm test` → `scripts/sprites/recolour.test.ts › committed atlas › every imersa-office and 2dpig-office map frame uses only §3 furniture colours` passes; failure lines read `key: #rrggbb xN`. Also `pnpm sprites:recolour --check` prints `0 off-palette colours` and exits 0. |
| 2 | Keys and frame geometry are unchanged | `git diff origin/feature/change-game-ui -- public/sprites/office.json` shows only the `meta.version` line; `git diff origin/feature/change-game-ui --stat -- assets/art/sprite-map.json src/lib/sprites/keys.json` is empty; existing `committed-atlas.test.ts` (validation, keys, blocks, version = sha256, map/placeholder sources) passes; `recolour.test.ts › pack output equals the committed atlas for every map key whose sheet is present` passes (2dPig in CI: same w/h and same pixels). |
| 3 | Ming has reviewed the before/after sheet (noted in the ticket) | **Ming only.** The implementer produces `.cache/sprites/recolour-before-after.png` (command recorded in impl-log and Handoff); the reviewer checks the command regenerates it and that it lists all 84 map keys with a before and an after cell. The AC checkbox stays open until Ming's review is noted in `ticket.md` → *Notes / answers from Ming*. See *Ming verification after merge*. |

## Ming verification after merge
- AC 3: review `.cache/sprites/recolour-before-after.png` (regenerate with the command in style guide §8b, *Recolour*;
  it needs only git, no Imersa sheets) and note the verdict in `ticket.md`. Table fixes go in
  `assets/art/recolour-map.json` + a re-run of `pnpm sprites:recolour` (follow-up or rework).
- Imersa reproduction: on a machine with `assets/art/sources/imersa-office/` present, run `pnpm test` (the
  reproduction test un-skips the Imersa keys) or `pnpm sprites:pack --out /tmp/pack-check` and diff the map frames.
  This is the only way to prove the pack route for the Imersa frames (2dPig is proven in CI).
- Manual look (ticket Test plan): check-in map and layout editor at 1× and 2×; furniture and characters read as one
  set, nothing became unreadable (e.g. a lost outline or merged ramp).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/recolour.mjs` | **New.** Pure library (Node built-ins only, JSDoc types like `palette.mjs`): `SECTION3` (role → hex list, hard-coded from §3 l. 55–76), `FURNITURE_PALETTE` (Set: §3 minus the *State* row, plus the shadow `#202a3a`), `RECOLOUR_SOURCES = ["imersa-office", "2dpig-office"]`, `tableFor(table, source, key)` (section merged with `overrides[key]`; `null` when the source has no section), `recolourImg(img, table)` (in place on a copy; exact `#rrggbb` lookup; alpha kept; alpha-0 pixels skipped; colours already in `FURNITURE_PALETTE` and not in the table pass through; any other colour is collected as unmapped), `offPalette(img, rect)` (built on `listColours`), `suggestTable(colours)` (nearest colour in OKLab to `FURNITURE_PALETTE`, generator only), `beforeAfterSheet(before, after, manifest, keys)` (rows grouped by key prefix, label + before cell + after cell at 2×, on `#dcdcdc`, using `font.mjs`/`raster.mjs`). | Recommendations 1, 2, 5, 6; the one table is used by both routes. | No |
| `scripts/sprites/recolour-atlas.mjs` | **New.** CLI for `pnpm sprites:recolour`. Modes: `--suggest` (writes a draft table to `.cache/sprites/recolour-suggest.json` from the distinct colours of the map frames of `--before`, never to `assets/`); default (apply): reads `--before <png>` + `--before-manifest <json>` (default `.cache/sprites/recolour-before/office.png/json`), refuses unless the before manifest's `frames` deep-equal `public/sprites/office.json` `frames` and every target key has `meta.sources[key] === "map"`, recolours only the pixels inside each `imersa-office`/`2dpig-office` map frame rect, re-encodes, writes `public/sprites/office.png` and `office.json` (the before manifest with only `meta.version` replaced, `JSON.stringify(…, null, 2)` + `\n`), then writes `.cache/sprites/recolour-before-after.png`; exits non-zero on any unmapped colour (writes nothing). `--check` lists off-palette colours of the committed atlas per key and exits 1 if any. | Recommendation 4 (in-place remap, scripted, re-runnable from the untouched base atlas); AC 1 script; AC 3 sheet. | No |
| `scripts/sprites/pack.mjs` | In `resolveSources` (l. 81–82 load `assets/art/recolour-map.json` next to the sprite map, only when present; l. 128–138 after `scaleNearest(crop(…))`): `const t = tableFor(table, m.source, key)`; when `t`, run `recolourImg`; unmapped colours push `recolour "<key>": unmapped #rrggbb …` to `errors`. Exports and placeholders untouched. | Recommendation 3 (reproducibility: a pack with the sources gives the recoloured frames). | No |
| `assets/art/recolour-map.json` | **New, data.** `{ "_doc": [...], "imersa-office": { "#from": "#to" }, "2dpig-office": { … }, "overrides": { "<key>": { "#from": "#to" } } }`. Drafted by `--suggest`, then hand-curated per §3 role (see Approach step 3). | Recommendation 2: explicit, reviewable, deterministic table. | No |
| `public/sprites/office.png` | Rewritten by `pnpm sprites:recolour` (map frames recoloured; layout, gaps, other frames byte-identical in pixels). | The committed atlas is the only Imersa copy. | No |
| `public/sprites/office.json` | Only `meta.version` changes (written by the tool). | Version = sha256 of the PNG (`committed-atlas.test.ts` l. 30–35). | No |
| `scripts/sprites/recolour.test.ts` | **New.** Unit tests + committed-atlas palette check + pack reproduction check (see *Tests to write*). | R5; AC 1, AC 2. | No |
| `scripts/sprites/pack.test.ts` | Add two fixture tests (pack applies a fixture `recolour-map.json`; pack errors on an unmapped colour). | Covers the `pack.mjs` change. | No |
| `package.json` | Add `"sprites:recolour": "node scripts/sprites/recolour-atlas.mjs"`. | CLI entry, same style as `sprites:derive`/`sprites:palette` (l. 18–21). | No |
| `docs/art/style-guide.md` | §0 (after l. 10): one sentence that VIS-04 (GAME-004) recoloured the pack (map) frames to §3. §8b: new `### Recolour (GAME-004)` subsection after the GAME-003 block (l. 199–231): the table format, that the pack applies it to `imersa-office`/`2dpig-office` map frames, the one-off in-place remap (why: Imersa sheets not redistributable), how to re-run it from the base atlas (`git show <base>:public/sprites/office.png > .cache/sprites/recolour-before/office.png`, same for `.json`), `--suggest`, `--check`, and the alpha policy. | Recommendation 4 (documented tool; "nobody edits the atlas by hand"). | No |
| `work/tickets/GAME-004/impl-log.md`, `ticket.md` (Handoff) | Record the in-place remap, the commands, the sheet path, and the Ming follow-ups. | Workflow; recommendation 4 "recorded as a one-off". | No |

Not touched: `assets/art/sprite-map.json` (named in the ticket's Technical notes, but no key, rect, scale or anchor
changes are needed; the table lives in its own file), `src/lib/sprites/keys.json`, `assets/art/export/`,
`scripts/sprites/placeholders.mjs`, `assets/art/palette/*` (no new palette colours, see Assumption A1), `CLAUDE.md`
(commands are documented in the style guide like the GAME-003 tools), `.claude/loop.config.md` (no new Check).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `recolour.test.ts › SECTION3 equals simap-style2.hex minus the avatar greys, plus the shadow` | Palette parity with `assets/art/palette/simap-style2.hex` (l. 1–58; `c8c8c8 9a9a9a 6c6c6c` excluded; `202a3a` added) |
| `recolour.test.ts › FURNITURE_PALETTE excludes the State overlay colours` | `#14b8a6 #f59e0b #ef4444` are not targets |
| `recolour.test.ts › recolourImg maps only table colours and keeps alpha` | 2×2 fixture: opaque, partial alpha (e.g. `#000000` at 0x40 → `#202a3a` at 0x40), unchanged palette pixel |
| `recolour.test.ts › recolourImg skips fully transparent pixels` | alpha 0 with non-zero RGB stays byte-identical |
| `recolour.test.ts › recolourImg reports unmapped non-palette colours and changes nothing` | strict behaviour; error lists `#rrggbb` |
| `recolour.test.ts › recolourImg is idempotent` | second run equals first run |
| `recolour.test.ts › an empty / fully transparent image is unchanged and reports nothing` | empty edge case |
| `recolour.test.ts › tableFor merges overrides over the source section; null for a source without a section` | per-key overrides; future `derived`/`metrocity` sources pass through untouched |
| `recolour.test.ts › recolour-map.json: every target is in FURNITURE_PALETTE` | table validity |
| `recolour.test.ts › recolour-map.json: every override key is an imersa-office or 2dpig-office sprite-map key` | no stray overrides |
| `recolour.test.ts › recolour-map.json: no target is remapped to another colour` | idempotency of the data (for every target t, table[t] is undefined or t, per merged key table) |
| `recolour.test.ts › suggestTable picks the OKLab-nearest palette colour` | generator: exact palette colour → itself; a near-grey → the expected grey |
| `recolour.test.ts › beforeAfterSheet has one row per key with a before and an after cell` | sheet size/layout from a 2-key fixture |
| `recolour.test.ts › committed atlas › every imersa-office and 2dpig-office map frame uses only §3 furniture colours` | **AC 1.** Decode `public/sprites/office.png`, for each sprite-map key with those sources, `listColours(img, [x,y,w,h])`; collect `key: #hex xN` for RGB not in `FURNITURE_PALETTE`; expect `[]` |
| `recolour.test.ts › pack output equals the committed atlas for every map key whose sheet is present` | **AC 2 + reproducibility.** `resolveSources({ root: ROOT, registry: loadRegistry(), useMap: true })`; for every `map` item, w/h equal the committed frame and pixels equal `crop(atlas, frame)`. 2dPig always runs (5 keys; expect ≥ 5 compared); Imersa keys are compared only when their sheet exists (Ming's machine), otherwise counted as skipped |
| `pack.test.ts › applies recolour-map.json to map frames only` | fixture root: a map frame recoloured, an export and a placeholder untouched |
| `pack.test.ts › fails on a map colour missing from recolour-map.json` | `ok: false`, error names key and hex |

Existing tests that must stay green: `committed-atlas.test.ts` (all five), `pack.test.ts` (fixture roots have no
`recolour-map.json`, so the pack does not recolour there: "output is byte-stable" etc. unchanged), `palette.test.ts`,
`contact-sheet.test.ts`.

## Approach
1. **Before atlas.** `mkdir -p .cache/sprites/recolour-before && git show origin/feature/change-game-ui:public/sprites/office.png > .cache/sprites/recolour-before/office.png` (same for `office.json`). `.cache/` is git-ignored (`.gitignore` l. 20). Do not run `pnpm sprites:pack` over `public/sprites`.
2. **Library + tests first** (`recolour.mjs`, unit tests in `recolour.test.ts`). Pure functions; reuse `listColours` (`palette.mjs` l. 18), `crop`/`create`/`blit`/`fillRect`/`scaleNearest` (`raster.mjs`), `decodePng`/`encodePng` (`png.mjs`), `drawText`/`textWidth` (`font.mjs`).
3. **Survey and table.** Run `pnpm sprites:recolour --suggest`, then list alpha values (`pnpm sprites:palette` on the before atlas per frame rect) to see partial-alpha pixels. Curate `assets/art/recolour-map.json` by §3 role, not by nearest colour:
   - pick targets per material ramp so each material keeps 2–3 tones where §3 has them (§4 l. 88 "Use 2–3 flat tones per material"): floors → Carpet/Lavender/Wood floor rows, walls → Wall top/face rows, desks → Desk top/front, chairs → the teal Chair ramp, monitors → Screen row, PCs → PC row, plants → Plant row, cabinets → Cabinet row, shelves → Wood furniture, sofa → Soft furniture, tables → Table row, small accents → Accent warm;
   - Imersa warm orange wood (sprite-map notes) goes to Wood furniture/Table, not to Accent warm;
   - dark outline-like colours → `#2a3140`; semi-transparent baked shadow pixels → `#202a3a` (alpha kept);
   - a source colour that means two roles in different frames gets a per-key `overrides` entry;
   - 2dPig colours in their own `2dpig-office` section.
4. **Pack route.** Wire `tableFor`/`recolourImg` into `resolveSources` (`pack.mjs` l. 81–82, 128–138); add the two `pack.test.ts` fixture tests.
5. **In-place route.** Implement `recolour-atlas.mjs`, run `pnpm sprites:recolour` once. It writes the atlas, `office.json` (version only) and `.cache/sprites/recolour-before-after.png`.
6. **Checks.** `pnpm sprites:recolour --check`, then the AC 1 and reproduction tests. The 2dPig comparison proves the pack and in-place routes give the same pixels. Compare frame pixels, not PNG bytes: without the Imersa sheets a pack lays out differently because placeholders have other sizes.
7. **Docs.** Update style guide §0 and §8b. Fill in impl-log and the Handoff: the in-place remap was done once, the table, the commands, the sheet path, and the two Ming follow-ups (sheet review for AC 3; Imersa reproduction via `pnpm test` with the sheets). Ask the orchestrator to add the Imersa reproduction step to `work/ming-todo.md`. The implementer does not edit that file.
8. Run every Check: `pnpm format` / `format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 is not affected (only `scripts/`, `docs/`, `assets/`, `public/` change; `check:layers` stays green). R3: no env and no secrets. R4: stay in this file list; adding outlines (§4), new palette colours and drawing placeholders all go to follow-ups. R5: new logic is covered by the tests above. R2/R6/R7: nothing changes. The style guide §8 rule "nobody edits the atlas by hand" holds: the atlas is written only by a committed, documented, deterministic script from the base atlas and the table.

## Specialist input used
`consult-frontend-developer.md`:
- Rec 1 (single palette module, parity test): **adopted**. The palette is hard-coded with a parity test against `.hex`. This mirrors `derive.test.ts` l. 62–63.
- Rec 2 (explicit table; nearest colour only as a generator; per-key overrides; strict): **adopted**. The `suggest` mode is folded into the CLI to save a file.
- Rec 3 (apply in `resolveSources` to map items only; idempotent): **adopted**. Added: only sources that have a table section are recoloured, so future `derived`/`metrocity` map sources (GAME-005) pass through.
- Rec 4 (one-off in-place remap, geometry and JSON kept, version recomputed, 2dPig both-routes proof): **adopted, with one change**. The tool reads an explicit *before* atlas from git, not the current atlas. That makes it re-runnable after Ming's table fixes, and it is never applied twice to recoloured pixels. It refuses if the before frames differ from the committed frames. The proof compares frame pixels, not PNG bytes, because the layout differs without the Imersa sheets.
- Rec 5 (data-driven palette test, `key: #hex xN`, unit and table tests): **adopted**. The alpha rule is relaxed per A2.
- Rec 6 (before/after sheet from the git atlas, not committed, grouped): **adopted**. It is grouped by key prefix (≈ §7 groups) rather than by §3 role, because a key has no single role.
- Rec 7 (do not touch export, keys, scale, blocks, placeholders): **adopted**.
- Risks (alpha, ramp collapse, semantic collisions, missing roles, Imersa reproduction, atlas churn, guard, hand-edit record): each is handled in Approach or as an assumption below. `meta.version` is not hard-coded anywhere outside `public/` (checked with grep), so the churn is safe.

## Assumptions
Defaults chosen for the consultant's open questions. Each is for Ming to confirm when he reviews the sheet (AC 3). None blocks the code.
- **A1: Colours with no §3 role (OQ 1).** These map to the nearest §3 colour of the closest role or accent. No colour is added to §3 or to `simap-style2.hex/.gpl/.png`. The reason: the AC says "only §3 palette colours", and §3 l. 51 says to add a colour only by updating the table, which is Ming's call. If Ming wants a new colour, a follow-up adds it to §3 and all three palette files, then updates the table.
- **A2: Alpha policy and baked shadows (OQ 2).**
  - RGB is mapped and alpha is kept as it is. Nothing is forced to alpha 0 or 255, and no pixel is dropped.
  - Semi-transparent dark shadow pixels map to RGB `#202a3a`, the §3 shadow colour, with their own alpha.
  - The AC 1 check tests RGB membership for every visible pixel (alpha > 0). The `--check` output also reports counts of partial-alpha pixels, for information.
  - Removing baked shadows (§4 "not baked into the sprite") changes the look, so it is left to a follow-up if Ming wants it.
- **A3: Shading-ramp collapse (OQ 3).** Some merging is accepted. The table maps per material so each material keeps the 2–3 tones §3 gives it (§4). Lost detail is judged on the before/after sheet. No §4 outlines are added: that would be redrawing, out of scope.
- **A4: Before/after PNG (OQ 4).** It is not committed. It lives in `.cache/sprites/recolour-before-after.png`, which is git-ignored. Anyone can regenerate it from git with the documented command, so no second copy of the Imersa pixels goes into the repo. The orchestrator gives Ming the path, or attaches the image to the PR description if he prefers.
- **A5: Separate 2dPig table (OQ 5).** Yes. `recolour-map.json` has separate `imersa-office` and `2dpig-office` sections plus per-key `overrides`.
- **A6: Who verifies the Imersa pack reproduction (OQ 6).** Ming, or anyone with the Imersa sheets. They run `pnpm test`, where the reproduction test un-skips the Imersa keys, or `pnpm sprites:pack --out <tmp>` followed by a diff. CI proves it only for 2dPig. This is listed under *Ming verification after merge* and goes to `work/ming-todo.md` through the orchestrator.
- **A7: `sprite-map.json` is not modified** even though the ticket's Technical notes list it. The table lives in its own file so that the sprite map stays geometry-only. The ticket's "applied in the pack step" is met through `pack.mjs`.
- **A8: Allowed set.** `FURNITURE_PALETTE` = §3 minus the State overlay row (`#14b8a6 #f59e0b #ef4444`, "overlays (section 6)"), plus the shadow colour. This is stricter than "all §3 colours" and still satisfies the AC. Avatar greys are not §3 (l. 78), so they are excluded.
- **A9: Hotspots.** No other GAME ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board l. 237–259). GAME-005 (BACKLOG) will later touch `pack.mjs`, `public/sprites/office.png/json` and `sprite-map.json`. It must rebase onto this ticket and re-pack. The pass-through rule for sources without a table section keeps its frames untouched.
- **A10: Size.** Roughly 450–550 changed code and test lines, plus the table data (`recolour-map.json`, maybe 150–400 lines) and a binary PNG. That is above the ~400-line guide, but most of it is tests and data, and the two routes must ship together to keep the atlas reproducible. So this stays one PR, as the orchestrator asked.

## Blocking questions
None.

## Split proposal
None. One PR, as instructed. Fallback if review finds it too large: move `beforeAfterSheet` and the `--suggest` mode into a follow-up and produce the sheet once with a scratchpad script. Do not split the pack route from the in-place route.
