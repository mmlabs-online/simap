Status: READY

# Plan — GAME-008: New character head off the map

## Scope summary
- Spec VIS-03 last bullet: "The new head and hair replace today's pixel head wherever it already shows outside the map: chat avatar fallback (PRE-08), Online cards (PRE-06), the welcome card (PRE-02) and the POR-06 preview (D133)."
- D133: "Management screens stay on the clean UI kit (D52 kept). Only places that already show the pixel character (room maps, chat avatar fallback, Online cards, welcome card, POR-06 preview) get the new character."
- Ticket: acceptance "The four places render the new head and hair for a member's look", "No management screen changes", "Reduced motion: static."

Finding (current code, `origin/feature/change-game-ui`): all four places already go through `previewOps` (`src/ui/portal/pixel-look-preview.ts:19-46`) -> `resolveCharacter` (`src/lib/sprites/character.ts:163`) -> `tintedFrame` palette remap (`src/ui/roomlayout/paint.ts:22`).
- Welcome card: `CheckinPage.tsx:319-333` passes `<LookPreview view="front" scale={2}>` as `character`; `CheckinWelcome.tsx` only places the node. POR-06 preview: `LookPreview.tsx` (also used by `LookStage`, `PixelLookPicker`, `RequestSeatCardContainer`). These two already draw the layered character (shadow, body, shirt, new head, hair) in a seated front pose. No change needed beyond a test.
- Chat avatar fallback and Online cards: `ChatAvatar.tsx:27` and `WhosHere.tsx:64` use `PixelHead.tsx`, which draws the WHOLE seated character at 2x into a 32 px round box and relies on `overflow-hidden` + `items-start` to crop to the head by accident (canvas is 64 px wide, centred; only the top 16 atlas px show). That is the real gap: the new head and hair are only visible by luck of the crop, and a taller hair/headwear frame or a different head anchor would be cut off or shifted.

So the smallest change: make `PixelHead` draw only the head-group layers (head, face, hair, headwear) cropped to their own bounding box and centred, from the same `resolveCharacter` ops. The welcome card and POR-06 preview stay as they are (already new art) and get regression tests.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Chat avatar fallback and Online cards draw the new head + hair for the member's look | Test `pixel-look-preview.test.ts › headOps keeps only head, face, hair, headwear ops with the look's skin and hair tints` and `› headOps box fits the head group`; `pnpm dev` check-in view with the dev token: Online cards and a chat message without photo show the MetroCity head with hair. |
| 2 | Welcome card and POR-06 preview render the new head and hair | Test `pixel-look-preview.test.ts › previewOps includes the new head and hair layers (avatar.head.s, avatar.hair.<style>.s)`; manual look at the welcome card and My Portal look editor. No code change in these two. |
| 3 | If a look has face/headwear slots, they appear | Test `headOps includes face and headwear ops when the character look has them` (uses `resolveCharacter` directly with a `CharacterLook`; `PixelLook` has no such fields yet, so nothing is wired from member data). |
| 4 | No management screen changes | `git diff origin/feature/change-game-ui --stat` lists only files in the table below; no file under `src/ui/admin*` / management screens. |
| 5 | Reduced motion: static | Test `headOps never uses the blink frame and a fixed pose` (no `avatar.head.blink.*` key; same output on repeated calls). Code: `PixelHead` and `LookPreview` draw once in an effect with no timer or rAF, so they do not depend on `useReducedMotion`. Reviewer greps both files for `requestAnimationFrame|setInterval|setTimeout` (none). |
| 6 | Checks green | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`. |

## Ming verification after merge
Look at the check-in view (Online cards, chat avatar without photo, welcome card) and My Portal look editor on the preview build to judge the head crop and art. Art review is Ming's (D132).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/portal/pixel-look-preview.ts` | Add `slot` to `PreviewOp` (from `CharacterOp.slot`) and export `headOps(manifest, look)`: run `resolveCharacter` with `viewPose("front")`, keep ops whose slot is `head`/`face`/`hair`/`headwear`, return `{width,height,ops}` normalised to their bbox; null when `missing` or no ops (same rule as `previewOps`). Share the box-normalising code with `previewOps` via a small private helper. | Single pure, testable place for the head crop (rule: pure logic first). | no |
| `src/ui/checkin/PixelHead.tsx` | Use `headOps` instead of `previewOps`; scale so the head box fits the 32 px circle (integer scale 2, canvas centred with `items-center justify-center`); keep `aria-hidden`, `tintedFrame`, no timers. | Draw the head group explicitly instead of cropping the full body. | no |
| `src/ui/portal/pixel-look-preview.test.ts` | Update to the current `resolveCharacter` keys (the existing fixtures use legacy `.front` keys that only work through the fallback) and add the tests below. | Tests for the new function and criteria 2, 3, 5. | no |

Not touched: `ChatAvatar.tsx`, `WhosHere.tsx`, `CheckinWelcome.tsx`, `LookPreview.tsx` (they already use the shared renderer; their props do not change). `ChatAvatar.test.tsx` / `WhosHere.test.tsx` must keep passing unchanged (atlas null -> empty `bg-tile` circle). If `PixelHead` markup classes change, `src/ui/screen-tokens.test.ts:86` lists the file, so keep token-only classes.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/portal/pixel-look-preview.test.ts › headOps keeps only head, face, hair, headwear ops with the look's skin and hair tints` | Criteria 1; slot filter, tints from `SKIN_RAMP`/`HAIR_RAMP` |
| `… › headOps box fits the head group and offsets are non-negative` | Crop/normalisation with negative anchors |
| `… › headOps includes face and headwear ops when the character look has them` | Criterion 3 (calls `resolveCharacter` + the shared filter with a `CharacterLook` that has `face`/`headwear`; export the filter helper for this, or build the manifest-only case) |
| `… › headOps never uses the blink frame` | Criterion 5 (static) |
| `… › headOps returns null when a frame is missing` | Existing null rule |
| `… › previewOps includes avatar.head.s and avatar.hair.<style>.s` | Criterion 2 (welcome card, POR-06 preview path) |
| Existing `ChatAvatar.test.tsx`, `WhosHere.test.tsx`, `CheckinWelcome.test.tsx` | Unchanged, must stay green |

## Approach
1. In `pixel-look-preview.ts`, add `slot` to `PreviewOp`; extract `boxOf(ops)` (min/max normalisation, current lines 30-45); add `headOps`. Pure, no React.
2. Rewrite the effect in `PixelHead.tsx` to use `headOps`; size the canvas to `box * 2` (heads are ~16 x 18 so they fit 32 px; if the box is larger, clamp by using scale 1). Same `tintedFrame` palette remap as the map.
3. Update/add tests; run `pnpm test`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`.
- Rules: R1 (ui imports only `@/lib` and ui; `pixel-look-preview.ts` already imports from `@/lib/sprites/*`); R4 (nothing else); no atlas or sprite changes; no copy changes (no new strings).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- `PixelLook` (`src/lib/sprites/pixel-look.ts:4`) has no face or headwear fields, and no ticket in this plan adds them; "face/headwear if present" is satisfied by the shared `resolveCharacter` path, so they will show once a look carries them.
- The existing `pixel-look-preview.test.ts` fixtures use legacy `avatar.body.front` keys; they pass through the fallback chain. Rewriting them to current keys is in scope because the file is edited anyway.
- Hotspot: `src/ui/portal/pixel-look-preview.ts` is also used by `LookPreview.tsx`; no other open GAME ticket is known to edit these files (GAME-001..007 merged). Rebase risk only if GAME-009+ touch them.
- Welcome card and POR-06 preview need no code change; if the reviewer finds their current crop wrong on screen, record as a follow-up rather than widening this ticket.

## Blocking questions
None

## Split proposal
None (well under 400 changed lines).
