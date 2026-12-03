Verdict: REWORK
## Attempt 1 — 2026-12-03

### Checks (run by reviewer)
Diff base `origin/feature/change-game-ui...HEAD` (GAME track).
- `pnpm format:check` — exit 0, "All matched files use the correct format" (1419 files).
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit).
- `pnpm check:layers` — exit 0, "1335 files, no violations".
- `pnpm test` — exit 0, Test Files 528 passed | 1 skipped; Tests 5254 passed | 7 skipped. Targeted run of `pixel-look-preview.test.ts`, `ChatAvatar.test.tsx`, `WhosHere.test.tsx`, `CheckinWelcome.test.tsx`: 4 files, 22 tests passed.
- `pnpm build` — exit 0.
- `pnpm test:db` — skipped (no DATABASE_URL; no DB change in this diff).

### Acceptance criteria
- [ ] The four places render the new head and hair for a member's look — partly. Welcome card and POR-06 preview: unchanged code, go through `previewOps` → `resolveCharacter`; test `previewOps › includes the new head and hair layers` passes. Chat avatar fallback and Online cards: `PixelHead` now draws `headOps` (head + hair), but with the real atlas it always draws at 1x, not the planned 2x — see Issue 1.
- [x] No management screen changes — diff touches only `src/ui/checkin/PixelHead.tsx`, `src/ui/portal/pixel-look-preview.ts`, `src/ui/portal/pixel-look-preview.test.ts` and ticket files.
- [x] Reduced motion: static — no `requestAnimationFrame`/`setInterval`/`setTimeout` in `PixelHead.tsx`, `LookPreview.tsx`, `pixel-look-preview.ts`; head candidates exclude blink (`pose.blink` unset in `viewPose`); test `headOps › never uses the blink frame and gives the same result on repeated calls` passes.
- [x] Face/headwear appear when present — test `headOps › includes face and headwear ops when the character look has them`.

### Style-0 / null-head question (checked, not a regression)
- `PixelLook.style` is typed `1 | 2 | 3` (`src/lib/sprites/pixel-look.ts:4`); stored looks go through `parsePixelLook`/`isPixelLook`, which rejects style outside 1..3 (`pixel-look.ts:21`); `derivedChoice` (`pixel-look.ts:49`) and `avatarFor` (`avatar.ts:48`) both produce `(h % 3) + 1`. Every `PixelHead` caller passes `parsePixelLook(...) ?? derivedChoice(id)` (`src/lib/presence/whos-here.ts:44,53`, `RoomChat.tsx:108,116`, `MentionList.tsx:57`). No real member reaches style 0.
- The real atlas has `avatar.head.s`, `avatar.hair.{1,2,3}.s`, `avatar.body.sit.s`, `avatar.shirt.sit.s`, so `headOps` is non-null for every reachable look.
- Before this change, `previewOps` also returned null for style 0 (hair is a reported slot in `resolveCharacter` when hairMode is `full`), so `PixelHead` was already empty in that case. Same null rule now; no regression. The "style 0" remark in impl-log refers to a probe outside the reachable domain.

### Issues
#### Issue 1 — 🔴 blocker — correctness / impl-log mismatch (head drawn at half size)
- **Where**: `src/ui/checkin/PixelHead.tsx:21`
- **Expected**: Plan (`plan.md` Files table and Approach step 2): "integer scale 2, canvas centred … heads are ~16 x 18 so they fit 32 px". impl-log line 15 claims real-atlas styles 1-3 render "2x, centred and uncropped".
- **Actual**: With the real `public/sprites/office.json`, the head group box is 16 x 18 (`avatar.head.s` 16x17 and `avatar.hair.N.s` 16x18, both placed at the body's head point `(8,-4)`). `Math.max(16, 18) * 2 = 36 > 32`, so `scale = 1` for every real member: a 16x18 px head in a 32 px circle, half the size the old `PixelHead` showed (old code drew at 2x; the head filled the circle width). "2x, uncropped" is impossible for 32x36 in a 32 px box, so the impl-log browser-render claim does not match the code.
- **Fix instruction**: Keep the head at 2x for the real art. Put the scale choice in a pure exported helper in `src/ui/portal/pixel-look-preview.ts` (e.g. `headScale(box, size)`), returning 2 when `box.width * 2 <= size` (let the round `overflow-hidden` box crop the extra height; with `items-center` that is 2 px top and bottom, or use `items-start` to crop only the chin — pick one and say why in impl-log), else 1. Use it in `PixelHead.tsx`. Add a test in `pixel-look-preview.test.ts` that uses the real frame sizes (16x17 head, 16x18 hair, body `anchor [0,-8]`, `head [8,4]`) and asserts box 16x18 and scale 2. Correct the impl-log browser-render note to what was actually observed.

### Rules (CLAUDE.md)
No violations found. R1: `PixelHead.tsx` (ui) imports `@/lib/sprites/pixel-look` and ui-relative modules only; `pixel-look-preview.ts` imports `@/lib/sprites/*`; `pnpm check:layers` clean. R4: only planned files changed. R5: new logic has tests (scale logic will need one per Issue 1).

### Blockers from review agents
None (no review trigger paths changed).

### Nits (do not block)
- `headOpsOf` is exported mainly for the face/headwear test; fine, but a one-line comment that it is the `CharacterLook` entry point for future face/headwear fields would help.

### Follow-ups (out of scope)
- Ming's art check on the preview build (tinted colours, crop), as listed in plan `Ming verification after merge`.

Verdict: PASS
## Attempt 2 — 2026-12-03

### Checks (run by reviewer)
Diff base `origin/feature/change-game-ui...HEAD` (GAME track).
- `pnpm format:check` — exit 0, "All matched files use the correct format" (1419 files).
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "1335 files, no violations".
- `pnpm test` — exit 0, Test Files 528 passed | 1 skipped; Tests 5256 passed | 7 skipped (attempt 1: 5254, +2 new `headScale` tests). Targeted `pixel-look-preview.test.ts` + `src/ui/chat` + `src/ui/checkin`: 18 files, 161 tests passed.
- `pnpm build` — exit 0.
- `pnpm test:db` — skipped (no DATABASE_URL; no DB change).

### Attempt 1 Issue 1 (head drawn at 1x) — fixed
- `src/ui/portal/pixel-look-preview.ts:85` `headScale(box, size)` returns 2 when `box.width * 2 <= size`; `src/ui/checkin/PixelHead.tsx:20` uses it. Pure, exported, as instructed.
- Test `headScale › draws the real 16x18 head group at 2x in a 32 px avatar` uses the real frame sizes (body 24x30 anchor [0,-8] head [8,4], head 16x17, hair 16x18), asserts box [16,18] and scale 2; `falls back to 1x when the width does not fit at 2x` covers width 17. Both pass. Frame sizes match `public/sprites/office.json`.
- impl-log Attempt 2 corrects the Attempt 1 "2x, centred and uncropped" claim, states the browser render was not re-run, and justifies `items-center` (even 2 px top/bottom crop). Matches the code; no claim/run mismatch.

### Real render (reviewer, Chromium via Playwright)
Bundled the real `PixelHead` component (so `headOps` + `headScale` + `tintedFrame` palette remap from `src/ui/roomlayout/paint.ts`) with Vite in a scratch dir, served the committed `public/sprites/office.{json,png}`, rendered 12 looks (styles 1-3, varied skin/hair) with CSS equivalent to the component's Tailwind classes. Measured for every look: head box 16x18, scale 2, canvas 32x36, canvas top -2 px / left 0 px inside the 32 px circle.
Seen: hair tints apply correctly (brown, navy, purple, blond, red, black), skin tones vary, the head fills the circle width. Top crop: styles 1 and 3 lose only background/outline above the hair, style 2 (rounded bob) loses the top 1 atlas px of the dome — reads fine. Bottom crop: the 1 atlas px chin row is cut and the round mask trims the lower cheeks, so the face shows as eyes plus one skin row; the face still reads clearly as a face. Not a blocker; hair dominates the avatar, which is an art call for Ming (listed below).

### Acceptance criteria
- [x] The four places render the new head and hair — Welcome card and POR-06 preview unchanged via `previewOps` (test `previewOps › includes the new head and hair layers`); chat avatar fallback and Online cards use `PixelHead` → `headOps` at 2x (test above + reviewer Chromium render with the real atlas).
- [x] No management screen changes — diff source files: `PixelHead.tsx`, `pixel-look-preview.ts`, `pixel-look-preview.test.ts` only.
- [x] Reduced motion: static — no timers in `PixelHead.tsx`; `headOps › never uses the blink frame and gives the same result on repeated calls` passes.
- [x] Face/headwear appear when present — `headOps › includes face and headwear ops when the character look has them` passes.

### Ming verification after merge
- Preview build: tinted colours and the crop of the small round heads (chin row cut, hair-heavy); if Ming prefers more face, a follow-up can switch to `items-end` (crop 4 px of hair top instead).

### Rules (CLAUDE.md)
No violations. R1: ui imports lib and ui only; `check:layers` clean. R4: only planned files changed, no out-of-plan files. R5: checks green, new logic (`headScale`) tested.

### Blockers from review agents
None (no review trigger paths changed).

### Nits (do not block)
- Attempt 1 nit on `headOpsOf` doc comment still open; optional.

### Follow-ups (out of scope)
- Optional crop alignment change (`items-end`) if Ming's art check asks for more face.
