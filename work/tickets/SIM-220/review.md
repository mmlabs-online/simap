# Review — SIM-220

## Attempt 1 — 2026-12-16
Verdict: PASS

Scope reviewed: slice 1 only (art, LED and lamps, rolling digits and result bubble, jackpot count-up, reduced motion,
VIS-05 gating). Winner confetti/prize bubble and the buying pose are SIM-220.2; late viewers follow spec GAM-04
(both recorded in ticket.md Notes). AC2 (Ming approves the art) is a merge condition handled by the orchestrator.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "check-layers: 2463 files, no violations".
- `pnpm test` — exit 0, "Test Files 971 passed | 1 skipped (972); Tests 10003 passed | 7 skipped (10010)" (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only; no DB, API or migration change in this diff).
- Targeted re-run: `officeScene.test.ts`, `committed-atlas.test.ts`, `kiosk-art.test.ts`, and the three golden tests
  (`placement`, `editor`, `layout` golden) — 6 files, 49 tests passed; `git status` clean afterwards (no snapshot rewritten).

### Atlas repack
- `public/sprites/office.json` diff: only `meta.version` and `meta.sources["kiosk.lottery"]: placeholder -> export`; no
  frame rect moved, so `src/ui/announcements/officeScene.ts` offsets stay valid (file untouched, `officeScene.test.ts` green).
- Pixel diff of `office.png` vs `origin/main`: 1074 changed pixels, all inside x597..626, y112..158, i.e. inside the
  `kiosk.lottery` frame (x597 y111 32x48). No other frame changed.
- Golden snapshots (`src/lib/{sprites,layout-editor,validate}/__snapshots__`) unchanged in the diff and still pass.
- Contact sheet `work/tickets/SIM-220/kiosk-contact.png` exists (768x704 PNG) and is byte-identical to the
  `.cache/sprites/kiosk-contact.png` the test regenerated in my run. The orchestrator must link it in the PR (plan AC2).

### Acceptance criteria
- [x] Every viewer of the kiosk's room sees the same result at the same draw — evidence: `kiosk-view.test.ts` ›
  `nextMoment` (first state -> null; new result inside window at settledAt; >= 10 s -> null; same id / bad settledAt -> null;
  two new results -> only results[0]), › `digitsAt` (two viewers at the same server ms identical; rollDigit one change per
  125 ms), › `momentPhase`; `KioskDisplay.test.tsx` › bubble "Draw #12: 4 7 2" with winner count or names. Timeline is
  `settledAt` + skew-corrected `serverNowMs` (`src/lib/lottery/kiosk-view.ts:27-38`, `src/ui/gaming/useKioskMoment.ts:22-34`);
  digits come from `result.number`. All green.
- [ ] Ming approves the kiosk art — merge condition, not a reviewer check (orchestrator records it in ticket.md Handoff).
  Reviewer part done: sheet committed; `kiosk-art.test.ts` green (size, palette, outline, LED window and lamp housings at
  the `KIOSK_*` constants, office.json carries the export).
- [x] Reduced motion shows no animation; performance bar holds — evidence: `kiosk-view.test.ts` › `kioskView reduced`
  (jackpot face only, pending shows UTC+7 draw time, no digits, bubble at once), › `lampsLit` steady when reduced,
  › `kioskViewKey` equal inside one 125 ms step, › `kioskTicking` false when hidden/reduced/closed;
  `KioskDisplay.test.tsx` › reduced roll phase: no board, bubble at once; `RoomMap.test.tsx` › `RoomMap kiosk display`
  (none without presenceView, so editor/static maps stay static). Code: interval only while `kioskTicking`
  (`KioskDisplay.tsx:117-136`), repaint only on key change. Browser performance check remains a Ming manual check.

Ming verification after merge (carry into the PR):
- Art review of `work/tickets/SIM-220/kiosk-contact.png` (before merge, AC2).
- Watch a real draw on two devices in the kiosk room; a third browser opened later sees the panel only.
- Busy room (8 walkers) with the kiosk on the reference laptop stays smooth (VIS-05); DevTools reduced motion shows a
  still LED and lamps and an instant bubble.

### Issues
None.

### Scope
All changed files are in the plan's file list. `LED_COLOURS` placed in `src/lib/sprites/kiosk.ts` (re-exported from
`led.ts`) is justified in impl-log (`check-tokens` allows hex only under `src/lib/sprites/**`). `officeScene.ts`
untouched (conditional in plan, not needed). No High path changed. `kiosk.winners(n)` copy helper not added (inlined in
`kiosk.result`), recorded in impl-log.

### Rules (CLAUDE.md)
No violations found. R1: lib files import only lib; UI imports `@/lib` and UI modules (check:layers green). R3: no env.
R6: client shows only DTO fields (winner names only from `results[].winners`). R7: no route handler change. D36: copy
in `src/ui/copy/lottery.ts`. R5: new logic has tests.

### Blockers from review agents
None (no review-trigger path changed).

### Nits (do not block)
- `src/ui/gaming/useKioskMoment.ts:43`, `src/ui/roomlayout/KioskDisplay.tsx:114,135`: `eslint-disable-next-line`
  comments in a repo with no ESLint (D2); harmless.
- `src/lib/lottery/kiosk-view.ts:121-124`: after a winning draw with no headline draw left (SiLoteri switched off), the
  bubble phase LED shows "0" (`head?.jackpot ?? 0`); dark LED might read better. Edge case only.
- `useKioskMoment` has no direct hook test; its logic is thin and `nextMoment` is covered.

### Follow-ups (out of scope)
- SIM-220.2: winner confetti and "+N cookies!" bubble, buying pose.
