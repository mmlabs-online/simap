# Consult: frontend-developer (GAME-006, 2026-12-03)

## Findings

- Keys.json today (`src/lib/sprites/keys.json`): `avatar.body.sit.{e,n,s}` and `avatar.shirt.sit.{e,n,s}` exist as optional placeholders. There is no `sit.w`, no `type.*`, and no `avatar.top.*` or `avatar.pants.*`. I only grepped `avatar.(top|pants|shirt|body.(sit|type|stand))`, so I can't rule out a `pants`/`top` entry that doesn't match that pattern. A full-file check for other `avatar.*` prefixes is a plan-time item.
- The resolver already does everything GAME-006 needs, so `character.ts` and `idle.ts` need no code change:
  - `candidateKeys` tries `<prefix>.sit.<d>`, with `w` falling back to the mirrored `e`. For `s` and `n` it then falls back to `.front` / `.back` and to `stand.<d>`.
  - `type` frame 1 tries `<base>.type.<d>.1` and then falls back to the sit chain. `type` frame 0 is the sit frame.
  - `idle.ts` and `placement.ts` use `restPose({dir, pose})`, which gives `sit.<d>` at a chair. The idle overlay uses `type.<d>.1`.
  - `sit.w` is optional because `w` mirrors `e`. The mirror is correct only if the art is symmetric. The derived walk and stand frames have their own `w` frames, so the ticket's "4 directions" can mean either drawing `w` or relying on the mirror. Open question 1 covers this.
- "Each outfit" today means body plus `avatar.shirt.*`. The head, hair and shadow layers are not posed. The head layer is `head.<d>` plus `head.blink.<d>`, and it follows the body's `head` anchor.
- How the sit keys are drawn and placed:
  - `placement.ts` draws the character at the chair tile origin (`chairX*TILE`, `chairY*TILE`) with `toFrameOps`.
  - Only `dir == "s"` with a desk puts the character before the desk. The desk then hides the legs, and `mask` is the desk group's ops, which the overlay erases after drawing an idle character.
  - For `n`, `e` and `w` the character is drawn over the chair and desk. So `s` needs the legs and hips drawn so the desk edge clips them cleanly. For `n`/`e`/`w` the sit sprite must carry its own lowered pose.
  - The chair is not in the sprite. It is the Imersa chair, and it should be behind the character for `n`/`e`/`w` and in front of the legs for `s`. I did not check chair layering in `seat-parts.ts`, so this needs checking.
- Derive tooling (`scripts/sprites/derive.mjs`): the steps are only `clear`, `keepRects`, `keepColours`, `dropColours`, `map` and `shift`, plus `blit` and `crop` internally. There is no step that paints individual pixels. A cut-and-lower is possible with `clear`, `keepRects` and `shift`. Bent legs and typing arms need new pixels, which derive cannot produce.
- The MetroCity head box is `[8,1,16,18]`. `NECK_Y` is s:18, e/n/w:19. Head anchors are per frame in `HEAD_OFFSET` and emitted as `head: [BX+dx, BY+dy]` on the body key. Head and hair layers use `anchor [-BX,-BY]`.
- `scripts/sprites/contact-sheet.mjs` already has the pose columns stand, walk.0..3, sit, (type?), blink. I saw `sit` and `blink` in the grep and could not confirm a `type` column, so check lines 22-32.
- Tests that will break or need updating:
  - `committed-atlas.test.ts` asserts `METROCITY_KEYS.length == 57`.
  - `registry.test.ts:103` pins the exact set of optional keys.
  - `pack.test.ts:307` compares placeholders to the legacy pixels for the new optional keys.

## Recommendations

1. **Keys to produce** (AC1). Add them to `METROCITY_KEYS` in `scripts/sprites/metrocity.mjs` and to `keys.json` as optional avatar keys (dir null, layer avatar), as GAME-005 did. Each of these exists for both `body` and `shirt`. Pants and top get no entries until a wardrobe ticket exists.
   - `sit.{s,e,n}` (replace the placeholders) and `sit.w`.
   - `type.{s,e,n,w}.1`.
   - Total new keys: 2 layers × 8 = 16. Without `sit.w` and `type.w.1` it is 12, relying on the mirror. I recommend authoring `w` and not relying on the mirror, because the MetroCity source has its own `w` block and rim-lit shading, and `walk.w` / `stand.w` are already separate frames.
   - Either way, pin the set in the unit test.
   - Add a `sit.<d>` row for the head: the head layer needs no new keys, because the body key's `head` anchor handles it.
2. **Pixel authoring.** Do not extend derive with a general paint step. Make it a generator in `metrocity.mjs`:
   - It builds the source-derived cell with the existing derive steps (`clear`, `keepRects`, `shift` of the torso/head/arms) for the unchanged parts (torso, arms, head).
   - It adds the new pixels as pixel grids in code (string arrays with a palette letter per colour, using the SKIN, SHIRT, JEANS and SHOES index colours), written as a derive-compatible overlay. The simplest form is a new derive step, `paint: {at:[x,y], rows:[…], palette:{…}}`. This is a small, testable, deterministic addition and it keeps `sprites:derive` as the single writer of the committed sheets.
   - A generator that writes PNGs directly would bypass the derive step's strict colour check (`map strict`) and make the sheets harder to reproduce. So I recommend adding the `paint` step, with strict palette validation (every letter must be in the palette; only index colours and FIXED_COLOURS are allowed).
   - Cut-and-lower is enough for `s` and `n`:
     - Cut the standing legs below the hip and `shift` the torso and head down 2-3 px.
     - For `s`, the desk hides the legs anyway.
     - For `n` (back view), the lowered torso covers the chair back.
     - Add a few `paint` pixels for the thigh/knee line.
   - `e`/`w` need hand-drawn pixels: horizontal thighs (about 5-6 px) plus shin and shoe down to the chair seat. Typing frames need the forearm and hand drawn onto the desk side.
   - `type.<d>.1` can be the sit cell with the arm `shift`ed 1 px (or a 2-px paint). Keep the arms on the shirt layer in its own colours.
3. **Head anchors** (AC2). Sit frames lower the whole figure, so `head` for sit is `[BX+dx, BY+dy]` with `dy = lowering` (the same value as the shift). Type frame 1 keeps the sit head, so the offset is the same unless the head bobs. Put `SIT_DROP = {s, e, n, w}` as a single named constant, as `HEAD_OFFSET` is, and use it for both the shift step and the `head` anchor so they cannot drift. Check that the `clear` rect over the head (the head layer is cleared out of the body sheet) moves with the shift: the existing `clear` uses `[BX+dx, BY+dy, BW, NECK_Y-BY]`, so reuse it with the sit offset.
4. **Alignment** (AC2). The frames are drawn at the chair tile origin, so they use the same 32 px cell as stand. Align the feet and the seat line to the Imersa chair seat height, not to the stand baseline. Use a measured constant per direction in the generator, recorded in the impl-log as GAME-005 did.
5. **Tests** (the unit-test plan in the ticket):
   - A manifest-completeness test that `METROCITY_KEYS` contains the full expected list (sorted), and that the packed atlas has a frame for each of the 16 (or 12) keys, for body and shirt.
   - A test that every sit/type frame has a `head` anchor on the body key, equal to `[BX+dx, BY+dy]`.
   - An alignment test: the lowest non-transparent row of each sit frame is within the chair-seat band, and for each direction the sit frame's bounding box fits in the 32 px cell.
   - Fix `committed-atlas.test.ts` (57 → new count), `registry.test.ts` (optional key list) and `pack.test.ts`.
   - A character.test case that `resolveCharacter` returns real keys with no `missing` for every `sit.<d>`/`type.<d>.1`, using the committed manifest.
   - A test for the new derive `paint` step (valid, bad palette letter, out of cell).
   - Rebuild with `pnpm sprites:pack --keep-atlas` (the Imersa sheets are absent) and commit the atlas.
6. **How Ming reviews** (AC3). Use the existing contact sheet (`pnpm sprites:contact`, output in `.cache/`). Make sure the `sit`, `type.1` and `blink` columns appear for every direction and the MetroCity look. I'd add a `type.1` column (frame 1) if it is absent. Also give Ming a composite check-in map screenshot: a chair and desk in each of the 4 rotations with a seated character, at scale 4. Do this before the final commit and keep PNGs out of the repo (`.cache/`), or attach them to the PR. The contact-sheet scale is already 4. Because MetroCity art style is the review criterion, give Ming a before/after of the placeholder vs the new frames.

## Risks

- Hand-drawn pixels are the largest risk: the first draft will likely miss the style, and each Ming review loop costs a rework (max 2 before escalation). Mitigation: get an early contact sheet of `e` and `type` and ask Ming before polishing the others.
- Mirror vs own `w`: if `sit.w` is mirrored from `e`, the shading light direction flips. This is an art choice for Ming.
- A change to derive (the `paint` step) touches kit-adjacent tooling: `scripts/sprites/` is project code (not kit-managed), so it is allowed, but `derive.test.ts` needs coverage.
- Seated `s` relies on the desk covering the legs, and that only happens when the seat has a desk. A chair-only seat (`mode: "chair"`) facing south shows the legs uncovered, so the legs must look right on their own.
- Count-pinning tests (57, optional list) are brittle and must be updated together or CI goes red.
- Typing-arm pixels sit on top of the desk and devices (n/e/w draw the character over the desk), so they may overlap a monitor or keyboard sprite. Check this on the check-in map.

## Open questions

1. Author `w` frames, or mirror `e` (which gives 12 new keys instead of 16)? Recommended: author them.
2. Is `type` frame 1 required for `s` and `n`, where the desk or the character's back hides the arms? Per the ticket, "type frame 1 per direction". Confirm that the arm movement should still be visible for `n`.
3. Which Imersa chair/desk set is the alignment reference (Standard only, or also the other seat sets from `seat-parts.ts`)?
4. Is `avatar.pants.*` / `avatar.top.*` really absent from the manifest? "Body, pants and each outfit" in the ticket suggests Ming expects more layers than body and shirt.
5. Does the contact sheet already have a `type.1` column?

Files: /home/user/simap/work/tickets/GAME-006/ticket.md, /home/user/simap/scripts/sprites/metrocity.mjs, /home/user/simap/scripts/sprites/derive.mjs, /home/user/simap/scripts/sprites/contact-sheet.mjs, /home/user/simap/src/lib/sprites/character.ts, /home/user/simap/src/lib/sprites/placement.ts, /home/user/simap/src/lib/sprites/keys.json, /home/user/simap/scripts/sprites/committed-atlas.test.ts, /home/user/simap/scripts/sprites/registry.test.ts.
