# Consult: frontend-developer (GAME-007, 2026-12-03)

GAME-007 consult (read-only; I could not run commands, so I did not measure Hairs.png or the atlas).

## Findings

**Resolver already supports blink and per-direction hair**
- `resolveCharacter` in `src/lib/sprites/character.ts` (lines ~182-185) already tries `avatar.head.blink.<d>` first when `pose.blink` is set, then `avatar.head.<d>`.
  - `perDir` makes `w` try its own key, then `e` mirrored.
  - `src/lib/sprites/idle.ts` already sets `blink` for type, sit and stand.
  - So blink needs only new keys and art, no resolver change.
- `hairCandidates` looks up `avatar.hair.<style>.<d>` for every pose. Seated poses use only `.<d>`. Walk adds `.walk.<d>.<frame>` as a legacy fallback.
- Hair and head are placed by the body frame's `head` field, plus the frame anchor:
  - `walk.*` frames already carry the 1 px bob.
  - Seated frames carry `head: [BX+SIT_DX, BY+SIT_DROP]` and `anchor [0, SIT_LIFT]`.
- So hair needs one frame per style and direction (4 per style), not per pose. Stand, walk and sit all work with the existing `[8,1,16,18]` head box, as styles 1-3 do today.
- The `style` token of the key is already free text, so `avatar.hair.4..N` needs no resolver change.

**Hairs.png layout**
- It is 768x256: 8 style rows, 24 columns of 32x32.
- GAME-005 used the same `DIR_COLUMNS` (s 0, e 6, n 12, w 18) for hair as for the body. The existing derive therefore already cuts all four directions, including `w` and `n`, from the source for styles 1-3 (rows 3, 7, 5).
- Remaining rows are 0, 1, 2, 4 and 6. Each should have all four directions in the same layout, so side and back frames probably need no painting. This is unverified: check on the contact sheet.
- The `w` direction is a real cut in the source and ships as `avatar.hair.N.w`. The registry marks it optional with the mirrored `e` as fallback.
- Likely painting cases:
  - A style whose pixels leave the head box `[8,1,16,18]`, such as tall, volumetric or long hair. Either widen `HEAD_BOX` (this shifts every anchor and head cut, so avoid it) or pick other rows.
  - A style whose `n` frame is not covered by the hair on the back of the head.
  - Frame 0 of a row that is not a neutral pose.
- Decide by looking at a contact sheet of all 8 rows before choosing the six.

**Hair colour map**
- `HAIR_MAP` in `scripts/sprites/metrocity.mjs` is `strict: true` and sized for rows 3, 5 and 7:
  - light: `#fba327 #e8941e #fbf236 #464646`
  - mid: `#cc741d #242424`
  - dark: `#9f5413 #9e510d #bd600f`
  - outline: `#441319 #451b1d #591a22 #000000`
- The other rows probably use different source palettes, so strict mode will throw on unmapped colours.
  - Add each new colour to the index it matches by luminance (light, mid, dark), with the darkest or outline shade going to `OUTLINE #2a3140`.
  - Keep the three-tone ramp.
  - Check that a row does not collapse to two tones. If a row has more than 3 tones, merge the nearest.
  - Do NOT re-map existing colours, or styles 1-3 would change.

**Blink**
- Blink = the head cell with the eyes closed. This is how to author it:
  - Add a `metrocity-head.json` row (or sheet) for blink, with the same cut as `head`: the same `keepRects` and `SKIN_MAP` steps, plus a `paint` step (`paintStep` and `PAINT_PALETTE`, as in GAME-006).
  - Paint over the eye pixels with `o` (outline) or `d` (dark), replacing the white and pupil pixels.
  - Eye pixel positions per direction are not known to me. I need the `s`, `e` and `w` eye coordinates from the derived `metrocity-head.png`, in head-cell coordinates (the paint grid origin is the 32x32 cell, so subtract nothing; `at` is in cell pixels).
  - For `s`: two eyes. For `e` and `w`: one eye, and `w` is mirrored with `mirrorPaint`.
  - For `n`: the eyes are not visible, so the blink frame is identical to `head.n`. Still ship `avatar.head.blink.n` (same rect) to meet the acceptance criterion "blink frames for every direction".
- Put the blink cells in row 1 of `metrocity-head.json` (change the sheet to `[4*CELL, 2*CELL]`) or in a new `metrocity-head-blink` sheet. A second row is simplest.
- Registry keys: `put("avatar.head.blink.<d>", "metrocity-head", [r*CELL+BX, CELL+BY, BW, NECK_Y[d]-BY], { anchor: [-BX, -BY] })`.

**Stored styles 1-3 and the DB**
- `PixelLook.style` is `1|2|3`. It is validated in `src/lib/sprites/pixel-look.ts` by `inRange(o.style, 1, 3)` and in the DB by `members_pixel_look_check` (`^[1-3]$`, migration `20261126140000`).
- So no DB change is needed if keys 1, 2 and 3 stay as they are. The ticket's "stored styles 1-3 map to three of them" is satisfied by identity.
- Keep `avatar.hair.1..3.<d>` exactly as they are. They are also bound to `Hair` row 3, 7 and 5, to the fixtures and to the existing looks. Add styles as `avatar.hair.4..6.<d>` (or up to 8).
  - Do not renumber the existing styles to make room: renumbering changes how existing members look.
  - `HAIR_ROWS` becomes `{1: 3, 2: 7, 3: 5, 4: <row>, 5: <row>, 6: <row>}`.
- Exposing styles 4+ to users (picker, `PixelLook`, `isPixelLook`, `avatarFor`, `derivedChoice`) would need a widened check constraint and a migration under R2 (expand then contract). The ticket does not ask for it, and D143 says the reference look moves to a new `pixel_look_v2` column, which is where it belongs. So in GAME-007:
  - Leave `avatarFor`/`derivedChoice` `% 3` untouched. Changing it to `% 6` would restyle every member without a stored look.
  - Leave `PixelLook` and its validator at 1-3.
  - Only add the art keys.
  - Widen `AvatarLook.style` and `CharacterLook.style` to a new `HairStyle` type if the unit test needs to build looks with style 4+. Compile errors in `HAIR_STYLES` (`[1,2,3] as const`, which also drives `walkFrameKeys`) are legacy: leave `walkFrameKeys` alone because it lists the legacy two-key walk art that new styles do not have. Do NOT add new styles there.
- Record in the plan that styles 4-6 are not selectable until a v2 look ticket exists.

## Recommendations (tied to acceptance criteria)

1. **Keys.**
   - Per `d` in `s,e,n,w`: `avatar.head.blink.<d>` (4 keys).
   - Per new style: `avatar.hair.<s>.<d>`. For 6 styles that is 3 new styles x 4 = 12 keys.
   - Total new: 16 (more if you go to 8 styles).
   - All are `optional: true`, `layer: avatar`, `group: avatar`, `dir: null`, `tiles: null`, the same shape as `avatar.hair.3.s` in `src/lib/sprites/keys.json`.
   - Where `keys.json` is generated or hand-edited, I did not trace: see Open questions.
2. **Generator.**
   - In `scripts/sprites/metrocity.mjs`, extend `HAIR_ROWS`, the style loop `[1,2,3]` in `deriveSpecs` and `spriteMapEntries`, the `METROCITY_KEYS` hair loop, and the hair sheet size `4*CELL x N*CELL`. Add blink to the head spec, the sprite map, `METROCITY_KEYS` and `metrocity-head`.
   - The hair rect in the sprite map is `[r*CELL+BX, i*CELL+BY, BW, BH]` with `anchor [-BX,-BY]`, so each row index `i` must follow the style order.
   - Hair is the same for stand, walk and sit, so there are no per-pose hair keys.
   - Then `pnpm sprites:derive`, `pnpm sprites:pack --keep-atlas` and `pnpm format`.
3. **Index-colour mapping.** Extend `HAIR_MAP` per new row, keeping strict mode. Do not touch existing entries. `pnpm sprites:palette <png>` is the tool for listing the colours of a source row.
4. **Counts and fixtures (R5).**
   - `scripts/sprites/metrocity.test.ts` and `scripts/sprites/committed-atlas.test.ts`: `METROCITY_KEYS` count 73 becomes 73 + 4 blink + 12 hair = 89 for 6 styles (change the literal and the title text "(73)"). Update its title text, which lists the layers.
   - `scripts/sprites/registry.test.ts`, the "optional keys" test: add `avatar.head.blink.<d>` and `avatar.hair.4..6.<d>` (all four directions, including `w` and `n`) to `want`. The test requires an exact list, so a missed key fails.
   - `committed-atlas.test.ts`: the test header says a later art ticket that changes these frames regenerates it. Regenerate whatever fixture it uses (`public/sprites/office.json` / png via `pnpm sprites:pack --keep-atlas`), and check whether it hashes the non-MetroCity frames.
   - `scripts/sprites/pack.test.ts` (head frames, line ~332) and `seated.test.ts`: check they do not assume 4 head keys or 3 styles.
   - New unit tests: a key-completeness test (every style in 1..6 has all four directions, all four blink keys exist and are in the registry), and a resolver test: with `pose.blink` the head resolves to `avatar.head.blink.<d>`, and `w` falls back to the mirrored `e`.
   - The style 1-3 mapping test: `resolveLook`/`derivedChoice` stay unchanged for the same inputs.
5. **Contact sheet.**
   - `scripts/sprites/contact-sheet.mjs` already has the pose columns stand, walk.0-3, sit, type.1 and blink, and four directions per look. Its `ids("avatar.hair.")` already yields one sample look per hair style, so styles 4-6 appear automatically once the keys are in the manifest.
   - Check that with 6 styles x 4 directions x 8 poses the output stays a readable size. Ming's review needs: each style on its own block, rows = directions, columns = poses, and blink last. If the sheet gets too wide, split it into one image per style.
   - Run the contact sheet before choosing the six rows from `Hairs.png`: render all 8 rows first (a throwaway `HAIR_ROWS` with 8 entries), then drop the two that look worst.
6. **Docs.** Update `docs/art/style-guide.md` line 146, which says `avatar.hair.{1..3}.<d>`; also `CREDITS` need nothing new (same pack).

## Risks
- A new style that extends beyond `HEAD_BOX` gets clipped by `keepRects`: some rows may have a top row outside y 1..18 (or beyond x 8..24). Widening the box moves every head and hair anchor, the seated head offsets and the committed fixtures. Pick styles that fit instead.
- Strict map failures are likely on the first run for the new rows. This is an intended signal, not a bug.
- `blink` on `n` is identical to the head cell, so it costs 4 frames in the atlas for no visible change (needed for completeness). If Ming prefers, `n` may fall back to `avatar.head.n` and the criterion is amended instead.
- Blink eyes are drawn over the same head cell for every skin tone, so painting with index letters (`d`, `o`) is the only way to keep them tint-correct. Never paint literal skin hexes.
- Widening `style` types affects `AvatarLook`, `CharacterLook` and tests in `avatar.test.ts` and `character.test.ts` (those test files pin hair keys and head keys, lines 84, 105 and 301-308); widen carefully.
- The atlas is repacked with `--keep-atlas` only (Imersa sheets absent): the blink and hair frames add to the atlas size.

## Open questions
1. Which 3 of Hairs.png rows 0, 1, 2, 4 and 6 become styles 4-6, and do any of them need a painted `n` or side frame? This needs the contact sheet.
2. Should the six be the minimum, or ship all 8 rows (styles 4-8)? Cost is 4 keys per extra style. The ticket says at least 6.
3. Is `keys.json` generated from the sprite map or hand-maintained? I did not find the generator in my grep. If it is generated (`pnpm sprites:pack`), confirm that it picks up the new optional keys. If hand-edited, 16 entries to add.
4. Are Ming and D143 expecting styles 4+ to be selectable in the picker in this ticket? I assumed not: that needs a migration and `pixel_look_v2`.
5. Should the blink eyes be one pixel row (`o`) or two rows? Ming's call at the contact sheet; propose a 1 px row at the eye height of the stand head.

Files: /home/user/simap/scripts/sprites/metrocity.mjs, /home/user/simap/src/lib/sprites/character.ts, /home/user/simap/src/lib/sprites/avatar.ts, /home/user/simap/src/lib/sprites/pixel-look.ts, /home/user/simap/src/lib/sprites/keys.json, /home/user/simap/scripts/sprites/registry.test.ts, /home/user/simap/scripts/sprites/metrocity.test.ts, /home/user/simap/scripts/sprites/committed-atlas.test.ts, /home/user/simap/scripts/sprites/contact-sheet.mjs, /home/user/simap/db/migrations/20261126140000_members_pixel_look.sql.
