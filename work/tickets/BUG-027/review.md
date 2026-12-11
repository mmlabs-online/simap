## Attempt 1 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0 (removed stale `.next/dev` first).
- `pnpm check:layers` — 2214 files, no violations.
- `pnpm test` — exit 0 (matches impl-log: 871 files passed, 1 skipped).
- `pnpm build` — exit 0.
- Browser harness re-run (impl-log script `bug027.mjs`, own Vite on 127.0.0.1:5199, killed afterwards), after the fix:
  - 250 px panel: all 6 boxes have overBubble -5, overCol -5, no avatar or time overlap, no hscroll, no page errors. Sizes 180x90, 120x240, 152x76, 1x240, placeholder 180x90, unavailable 180x135. Placeholder size equals the loaded size (no jump).
  - 480 px panel: 1600x800 box is exactly 240x120 (cap kept), unavailable 240x180.
  - These numbers match impl-log exactly.

### Acceptance criteria
- [x] Regression test fails before the fix, passes after — evidence: `ImageMessage.test.tsx` "box scales down: width-relative max-width and aspect-ratio, no fixed height" asserts `max-w-full`, `aspect-ratio:240 / 120`, `not.toMatch(/height:/)` and a `w-full` inner box, for the loading, ready and failed states. The old code on `origin/main` rendered `width:240px;height:120px` (the `thumbSize` fixed style), which contains `height:` and has no aspect-ratio, so it cannot pass. impl-log records "3 failed | 1 passed" with only the tests changed. The test is green now.
- [x] Scripted browser check at about 250 px, recorded in impl-log and re-run by me; the numbers match. The before-fix numbers are in impl-log (overflow +55 / +83, overlap true). I did not re-run `main`.
- [x] Expected behaviour holds for own and others' messages, placeholder and unavailable box (re-run above).
- [x] 240 px cap and aspect kept — `thumbBox` cases in `image-fit.test.ts`; wide-panel run gives 240x120.
- [x] All checks pass.

### Issues
None.

### Scope
- Changed `src/` files match the plan: `ImageMessage.tsx`, `image-fit.ts`, `image-fit.test.ts`, `ImageMessage.test.tsx`. No High path touched.
- Out-of-plan `src/ui/checkin/RoomChat.test.tsx` (lines 484 and 489): justified. The two assertions encoded the old fixed `height:120px` markup, so `pnpm test` fails without the change. It is test-only, minimal (two strings), and not a behaviour change. It is a direct consequence of the fix.
- `work/backlog.md` and `work/tickets/BUG-027/*` are the loop's own bookkeeping.

### Rules (CLAUDE.md)
No violations found. R1: only `@/` imports, layers green. R4: in scope apart from the justified test file. R5: new logic (`thumbBox`) has tests, checks are green. D36: UI copy unchanged.

### Blockers from review agents
None.

### Nits (do not block)
- Vitest is node-only, so the unit tests only see markup strings. The layout is covered by the browser check, which is not committed.
- Ming's check after merge: the Chat tab in the real side panel with a pasted portrait GIF still (plan's `Ming verification after merge`).

### Follow-ups (out of scope)
- None.
