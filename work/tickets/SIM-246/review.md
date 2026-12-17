## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed commit 6f813fe against `origin/main` (`git diff origin/main...HEAD`; 5f2405b only flips the ticket state).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, tsc clean, "check-layers: 2556 files, no violations".
- `pnpm test` — full run: "Tests 1 failed | 10707 passed | 7 skipped (10715)". The one failure is
  `src/server/identity/verify.test.ts > verifier > happy path`: `exp` was 1 s off (1797520011 vs 1797520010), a wall-clock
  second boundary under load. The file is not touched by this diff and has no import path into the changed code. Re-running
  `pnpm vitest run src/server/identity/verify.test.ts` gave "Tests 30 passed (30)". This is a pre-existing flake, not caused by this diff.
  All SIM-246 tests pass. impl-log reports 10708 passed, which matches the run without the flake.
- `pnpm build` — exit 0; `/dev/kiosk` listed as a dynamic route (`notFound()` outside development).
- `pnpm test:db` — not run: no server or DB code changed (per the orchestrator's instruction).

### Acceptance criteria
- [x] At a 1-minute interval the fast blink starts 12 s before the draw; at 4 hours, 5 minutes before. Evidence:
  `src/lib/lottery/kiosk-view.ts:16-17` `blinkWindowMs = min(300_000, interval*60_000/5)`, wired at `kiosk-view.ts:143-150`.
  `kiosk-view.test.ts` › `blinkWindowMs` (1, 9, 10, 24, 25, 240 → 12 s, 108 s, 120 s, 288 s, 300 s, 300 s) and
  › `lampsLit` "the fast blink starts exactly at the window" (fast at 12_000 and slow at 12_001 for 1 min; 300_000 and
  300_001 for 240 min). All pass. The GIF `kiosk-1min-last-12s.gif` (40 frames × 120 ms, 00:15 → 00:09) shows the lamps changing
  faster from 00:12.
- [x] At a 1-minute interval no "5 minutes" or "1 minute" cue is announced; at 4 hours both are. Evidence: `src/lib/lottery/clock.ts:44-53`;
  `clock.test.ts` › "countdownCue per interval" (1 and 9 → none, 10 → "1min" only, 11 and 240 → both); `LotteryPanel.tsx:117-127`
  passes `settings.intervalMinutes`. The result announcement path is unchanged (still once per draw).
- [x] A result bubble never overlaps the next draw's moment; reduced motion keeps the static result. Evidence: `kiosk-view.test.ts` ›
  "moment at a 1-minute interval" (the moment is `done` at T0+10 s; the next result at T0+60 s starts a new `roll` moment; with reduced
  motion the bubble shows at once). `useKioskMoment.ts` is unchanged and still replaces the moment on `setMoment`. Screenshot
  `bubble-reduced-motion.png` shows the static bubble with the LED as a clock (16:00).
- [x] PR screenshots or GIF from a dev demo page: `/dev/kiosk` (dev-only), 6 PNGs and 1 GIF under `work/tickets/SIM-246/screenshots/`.

Ming verification after merge (carry into the PR): watch the real kiosk with a 1-minute interval set in Gaming settings. The lamps
should speed up in the last 12 s, the roll and bubble should end before the next draw, and a screen reader should hear no 5-minute or
1-minute cue.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: the edits are in `lib` (pure) and `ui`, and the new dev page imports only `ui` and `lib` through `@/`
(`check:layers` is clean). R3: there is no config. R4: every changed file is in the plan's file list, and `useKioskMoment.ts` is
untouched as the plan allowed. R5: the checks are green apart from the unrelated flake above, and the new logic has tests. D36:
there is no new UI copy.

### Blockers from review agents
None.

### Nits (do not block)
- The Next.js dev badge shows in the corner of every still (impl-log already notes this).
- The still pairs (`*-slow.png` vs `*-fast.png`) cannot show a blink rate. The GIF carries that evidence, so the PR should
  lead with the GIF.
- `LotteryPanel.tsx:117` `?? 0` fallback for the interval: this is harmless because `drawAt` is null whenever `state` is null.

### Follow-ups (out of scope)
- `src/server/identity/verify.test.ts` "happy path" is flaky on a second boundary under full-suite load (`exp` off by 1 s).
  Freeze the clock or compare `exp` with a tolerance.
- No hook-level test pins `useKioskMoment` replacing a playing moment. The tests today cover the pure helpers only.
