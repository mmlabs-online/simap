# Consult: ux-architect (GAME-006, 2026-12-03)

GAME-006 consult (visual/UX). I read the ticket, the style-guide template and derive sections (§8b), and spec VIS-02/VIS-03. I did not open the sprites or the Imersa chair/desk art, so every pixel number below is a starting value to confirm against the real cells.

## Findings
- The cell is 32×32 with the head guide at [16,8] and the feet guide at [16,31]. Each avatar layer is one 32×32 cell, so `sit` and `type.1` must keep the same head box as `stand`, shifted only by the body drop. The head, hair and face layers are shared across poses and are not redrawn for `sit`. The head layer follows the body, so the renderer or manifest needs a per-pose head y-offset equal to the body drop. Check whether GAME-002/005 already has one. If it doesn't, GAME-006 needs it, and it is the main hidden dependency.
- Spec VIS-02 sets the draw order: for a chair facing `s` the character is drawn before the desk, and for `n` after it. For `e`/`w` the spec doesn't say.
- The spec defines `type` as 2 frames where frame 0 = `sit`. Only frame 1 is drawn, and it must differ from `sit` by just a few pixels so the loop reads as typing and not as a jump.
- The template marks `w` as optional, because it is mirrored from `e` (VIS-07). Draw `e` only, and the contact sheet shows `w` as the mirror.

## Recommendations

1. Seated pose per direction (starting values, adjust to the real cells)
- Common to all: lower the torso and head by 3 px, within the spec's 3–4 px range. Pick one value, 3 px, and use it for every layer so layers never drift apart. Cut the legs with a `clear` step on the feet rows, then redraw 2–3 rows of thigh and shoe where the legs remain visible.
- `s` (facing the viewer): torso and head down 3 px. The shins stay hidden behind the desk, so keep only a short thigh stub of 2 rows, with a knee line and feet peeking out at the bottom edge for chair-only seats. Do this per layer: pants stub plus shoes, and the outfit's lower part cut to match. The body, top and outfit layers must all cut at the same row, or a seam shows.
- `n` (back to the viewer): the same 3 px drop. The back, the hair and the shoulders dominate. Legs are mostly hidden by the chair back and desk, so draw no shoes. Keep 1 px of pants below the torso only if it shows under the chair.
- `e`: the profile reads on the knee. Draw the thigh horizontal for 3–4 px toward the facing side, then a vertical shin of 3 px. The shoe points the same way, and the torso sits upright over the hips. Torso down 3 px. The hips are about 1–2 px behind the cell centre so the knee doesn't exceed the cell. `w` is the mirror.
- Keep the outline and shading of MetroCity: 1 px dark outline, three index colours. Never add anti-aliased pixels.

2. `type` frame 1
- `s`: both forearms forward and slightly down, with hands in a 2 px blob at torso-bottom level (about y 22–23 after the drop). Frame 0 has the hands at rest, resting 1 px lower, so the difference is a 1 px hand lift or a 1 px alternate-hand offset. Most of the hands are hidden by the desk. The visible tell is a 1 px shoulder or elbow shift.
- `n`: hands are hidden by the back. Show motion by a 1 px elbow or upper-arm nub at each side of the torso, one side raised in frame 1 and not in frame 0. A 1 px shoulder shrug is the only other safe cue. Do not draw a hand.
- `e`/`w`: the near arm reaches forward, with the forearm horizontal toward the desk. Frame 1 moves the hand 1 px forward or up, and a 1 px dark hand pixel is enough. The far arm is hidden.
- Cap the change at 2–4 pixels per frame. A larger swing flickers at 250 ms.

3. Position relative to Imersa chairs and desks
- Compare against the real chair art before fixing offsets. The chair back is drawn over the character in `n`, and the seat edge over the thighs in `e`/`w`. So the order for `n` is desk, then character, then chair back, or the chair art must be split. Confirm the chair sprite has a separate back layer, or the character will need to be drawn before the chair. If the chair is a single sprite, the occlusion rule means `n` and `e`/`w` look right only with the character drawn before the chair back. Flag this as the main alignment risk.
- Chair facing `s`: character drawn first, then desk over it, so the desk hides the legs and the lower torso. Show the head, hair, shoulders and about 8–10 px of torso above the desk edge. If the desk shows less than 6 px of torso, move the character 1 px up.
- Chair facing `n`: character after desk, so the whole back and head show, with the desk behind.
- `e`/`w`: the chair is side-facing, so the hips sit on the seat centre, and the desk is beside the character. Check that the knee ends 1–2 px short of the desk edge, not through it.
- Anchor: sit cells use the same cell anchor as `stand`, so alignment is a pure per-pose y-shift in the manifest. The `sit` frame's head byte must be updated to match the drop.

4. Readability at 1× and 2×
- At 1× (32 px cell) a 1 px change is barely seen, so every key feature should be at least 2 px: the knee in `e`, the shoes in `s`, the hand blob in `type`.
- At 2× check that nothing relies on a single-pixel difference between `sit` and `type.1` alone. Make the `type.1` hand pixel a lighter or darker index colour from the sleeve or skin, so the contrast carries it.
- Keep a clear silhouette: the seated character should be 3 px shorter than standing, with the head not merging into the chair back (use the dark outline).

5. Idle feel (timing is GAME-002's)
- Typing should read as a quiet small loop, never a bounce: change only the arms and hands, never the head or torso. Blink is on the head layer only, so there's no coupling to `type`. Check that the head layer's blink frame matches the lowered head position, which only works if the head offset for `sit` is applied the same way in the blink frame.

6. Contact sheet for Ming
- One sheet at 4× (the existing `sprites:contact`), plus a second at 1× and 2× for readability.
- Rows: one per sample look (body-only, pants, then each outfit, then 2–3 hair or head combinations). Columns: `stand` | `sit` | `type.0` | `type.1`, repeated for `s`, `e`, `n`, `w` (the mirror, labelled).
- A second section on the same sheet: each direction on a real Imersa chair and desk, with the correct draw order, for `s`, `n`, `e` and `w`, at 1× and 2×, showing `sit`, `type.0` and `type.1` side by side. This is what the second acceptance criterion asks of Ming.
- Label each cell, mark the layer-seam rows (the leg cut line), and put `stand` next to `sit` so the 3 px drop is visible. Add a small A/B strip of the typing loop (frame 0 / frame 1) stacked, so Ming can see the pixel differences without animation.
- Keep the checklist short: "legs/outline OK", "seams OK", "hands readable at 1×", "lines up with chair", with a yes/no per direction.

## Risks
- The chair and desk are drawn as single sprites, so back-occlusion in `n` and `e`/`w` may not be possible without a split. This is the main risk for the second acceptance criterion.
- Head offset: if the renderer has no per-pose offset for the head/hair/face layers, seated heads float 3 px above the body, and fixing it touches GAME-002/005 code, which is out of scope here unless agreed.
- The seam between layers (body, pants, top, outfit) is likely if each layer is cut by hand. Derive them all from the same `shift` and `clear` rows, in one script.
- A very subtle `type.1` fails at 1×, and a heavy one flickers. Ming's review is the arbiter.
- `w` is a mirror, so any asymmetric detail (a pocket, a bag, a hair parting) flips. Check that no outfit has a side-specific mark.
- The Imersa sheets are not committed, so the sheet showing chairs needs `--keep-atlas` and must not overwrite the atlas without it.

## Open questions
1. Is the drop 3 px or 4 px? I recommend 3 px, kept constant across layers and directions.
2. Do the chair sprites have a separate back or an overlay layer, or is draw order the only tool? And what is the draw order for `e`/`w`?
3. Where does the per-pose head offset live (manifest `head` byte or the renderer)? Who owns it?
4. For chair-only seats, should shoes show below the chair in `s`? This depends on the real chair art.
5. Should `type.1` for outfits with long sleeves or dresses get the same arm shape, or a per-outfit adjustment?
6. Does Ming want the contact sheet committed to the repo, or generated into `.cache/` only? The current tool writes to `.cache/sprites/contact.png`.

Files read: /home/user/simap/work/tickets/GAME-006/ticket.md, /home/user/simap/docs/art/style-guide.md (lines 196–245 and a grep), /home/user/simap/docs/spec-v1.md (lines 1286–1321).
