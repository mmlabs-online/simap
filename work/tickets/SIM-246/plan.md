Status: READY

# Plan — SIM-246: SiLoteri kiosk and panel at short intervals (GAM-04, GAM-05, D222)

## Scope summary
Ticket scope (ticket.md, D222; spec GAM-04, GAM-05; OQ-323, OQ-324 accepted by default):
- "Kiosk LED keeps its countdown formats; lights blink faster in the last 5 minutes, or in the last fifth of the interval when the interval is under 25 minutes (12 s at 1 minute)."
- "The draw moment (roll plus bubble) never delays the next draw; the bubble ends when the next moment starts."
- "Screen-reader cues: "5 minutes" only when the interval is over 10 minutes, "1 minute" only at 10 minutes or more; the result is still announced once per draw."
- "PR screenshots or a GIF from a dev demo page."
Out of scope: server schedule (SIM-244), settings field and wording (SIM-245).

Current code (found):
- Blink: `src/lib/lottery/kiosk-view.ts:14` `LAST_MINUTES_MS = 300_000`, used at `:88` in `lampsLit` (`period = remainingMs <= LAST_MINUTES_MS ? LAMP_FAST_MS : LAMP_SLOW_MS`); called from `kioskView` at `:139`.
- Moment: `kiosk-view.ts:7-10` (`ROLL_MS` 4 s, `BUBBLE_MS` 6 s, `MOMENT_MS` 10 s), `nextMoment` `:25-36`, `momentPhase` `:41`. Hook `src/ui/gaming/useKioskMoment.ts:22-45` (`setMoment(m)` replaces the old moment at once; the end timer is cleared and re-armed on `[moment]`). `useWinnerPhase.ts` flips roll to bubble on the same moment.
- SR cues: `src/lib/lottery/clock.ts:41-46` `countdownCue(prevMs, ms)`; used in `src/ui/gaming/LotteryPanel.tsx:114-126` (one polite live region at `:51`); copy `src/ui/copy/lottery.ts:58-62`.
- Interval source: `state.settings.intervalMinutes` (`src/lib/lottery/types.ts:113`); `SHORT_INTERVAL_MINUTES = 10` (`types.ts:10`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | At a 1-minute interval the fast blink starts 12 s before the draw; at 4 hours, 5 minutes before. | `kiosk-view.test.ts` › `blinkWindowMs` (1 min = 12_000, 4 h = 300_000) and `lampsLit` with `intervalMinutes` (fast at 12_000 ms left, slow at 12_001; fast at 300_000, slow at 300_001 for 240). |
| 2 | At a 1-minute interval no "5 minutes" or "1 minute" cue is announced; at 4 hours both are. | `clock.test.ts` › `countdownCue` with interval: 1 min gives null for crossings of 300 s and 60 s; 240 gives "5min" and "1min". |
| 3 | A result bubble never overlaps the next draw's moment; reduced motion keeps the static result. | `kiosk-view.test.ts` › moment replaced by the next result's moment (see Approach 3); `useKioskMoment` test if one exists/added; reduced: `kioskView` with `reduced: true` returns `phase: "bubble"` with the bubble from t0 and no roll (existing `momentPhase` test `:115`, plus a 1-minute-interval case). Screenshots show the static result. |

## Ming verification after merge
Watch the real kiosk with a 1-minute interval set in Gaming settings: lamps speed up in the last 12 s, the roll plus bubble ends before the next draw, and a screen reader hears no 5 or 1 minute cue.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/kiosk-view.ts` | Add `blinkWindowMs(intervalMinutes)` = `min(LAST_MINUTES_MS, intervalMinutes*60_000/5)`; `lampsLit` takes `blinkWindowMs` (or `intervalMinutes`) instead of the fixed constant; `kioskView` passes `state.settings.intervalMinutes`; `nextMoment` unchanged unless Approach 3 needs a guard | blink rule | No |
| `src/lib/lottery/clock.ts` | `countdownCue(prevMs, ms, intervalMinutes)`: "5min" only if interval > 10, "1min" only if interval >= 10 | cue rule | No |
| `src/ui/gaming/LotteryPanel.tsx` | Pass `state.settings.intervalMinutes` to `countdownCue` (lines 114-126) | cue rule | No |
| `src/ui/gaming/useKioskMoment.ts` | Only if needed: make sure a newer moment replaces the playing one and the old end timer is cleared (already true via `[moment]` effect); add a comment/guard | GAM-04 no overlap | No |
| `src/lib/lottery/kiosk-view.test.ts`, `src/lib/lottery/clock.test.ts` | New unit cases | tests | No |
| `src/app/dev/kiosk/page.tsx`, `src/app/dev/kiosk/KioskDemo.tsx` (new) | Dev-only demo (pattern of `src/app/dev/roommap/page.tsx`: `NODE_ENV === "development"` guard, dynamic import) rendering `KioskDisplay` with a fixture `DrawList` (kiosk at e.g. x 96, y 96, as in `KioskDisplay.test.tsx:9`) and `state` from `src/ui/gaming/lottery-fixtures.ts`. Query params: `?interval=1|240`, `?left=<seconds to draw>`, `?moment=1`, `?reduced=1`, and a fixed server clock so the shots are deterministic | no existing dev page shows the kiosk | No |
| `work/tickets/SIM-246/screenshots/*.png` (and optional `.gif`) + the Playwright script outside the repo | PR evidence (CLAUDE.md UI rule) | UI PR | No |

No High path from `.claude/loop.config.md` is touched (no migrations, auth/config, build or deploy files). Layers: all edits are in `lib` (pure) or `ui`/`app`; imports via `@/`; `pnpm check:layers` unaffected.

## Data model / migration
None.

## API contract
None. The interval already arrives in the public lottery state (`settings.intervalMinutes`, SIM-245).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `kiosk-view.test.ts` › `blinkWindowMs` | 1 min = 12 s, 9 = 108 s, 10 = 120 s, 24 = 288 s, 25 = 300 s, 240 = 300 s |
| `kiosk-view.test.ts` › `lampsLit` boundary | fast at exactly the window, slow 1 ms before it, for 1 and 240 min; chase while rolling and dark when closed unchanged |
| `kiosk-view.test.ts` › `kioskView` at 1-minute interval | blink uses `state.settings.intervalMinutes`; LED countdown format unchanged ("00:12") |
| `kiosk-view.test.ts` › moment never outlives the next draw | at a 1-minute interval a result at T0 and the next at T0+60 s: `nextMoment` for the second returns a new moment; the first is `done` at T0+10 s; reduced shows the bubble at once |
| `clock.test.ts` › `countdownCue` per interval | 1, 9 (neither cue), 10 ("1min" only), 11 (both), 240 (both); first reading null; fires once |
| `LotteryPanel.test.tsx` (existing, `:131`) | still exactly one `aria-live` region; add a case only if the render path changes |

## Approach
1. Pure helpers first (`blinkWindowMs`, interval-aware `lampsLit`, `countdownCue`) with tests, including the 1, 9, 10, 24, 25 minute and 4 hour cases from the ticket's test plan. Keep `LAST_MINUTES_MS` as the cap.
2. Wire `state.settings.intervalMinutes` into `kioskView` (kiosk) and `LotteryPanel` (cues). The result announcement (`LotteryPanel.tsx:106-112`) stays as is: once per new newest draw.
3. Draw moment: the moment is 10 s from `settledAt` and the shortest interval is 60 s, so a moment cannot delay the next draw (it is display-only and runs off the server clock). Verify and lock it with tests; the only code change, if any, is making `useKioskMoment` end the old moment at `min(momentEnd, next result's t0)`, which `setMoment(m)` already does when a new result arrives. If the review finds the replacement path already correct, no hook change; record that in impl-log.
4. Dev demo page `/dev/kiosk`; Playwright (script kept outside the repo, scratch dir) captures: (a) 1-minute interval 13 s left (slow) and 11 s left (fast lamps), (b) 240-minute interval at 6 min and 4 min left, (c) bubble phase with `reduced=1`. Save PNGs to `work/tickets/SIM-246/screenshots/` and link them with `?raw=true` URLs in the PR body.
5. GIF: lamps are 3 small canvas squares in a pixel kiosk, and a blink is hard to read in a still. Plan a short GIF (about 3 s at 8 fps, 1-minute interval, last 12 s, built from Playwright frames, as in `work/tickets/GAME-046/screenshots/butterfly-fly.gif`). If the tooling for GIF assembly is missing in the sandbox, fall back to two stills (slow vs fast) and say so in the PR.
6. Rules: R1 (pure code in `lib`), R4 (stay in listed files), R5 (new logic has tests), UI copy unchanged (D36; no new copy).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Blink window = `min(5 min, interval/5)`: it equals the ticket's "last fifth when under 25 minutes" (at 25 minutes the fifth is exactly 5 minutes), so there is no discontinuity.
- "5 minutes" cue when interval > 10, "1 minute" cue when interval >= 10, as the ticket words it. At exactly 10 minutes only "1 minute" fires.
- Hotspots: `src/lib/lottery/kiosk-view.ts` and `src/ui/gaming/LotteryPanel.tsx` were last touched by merged tickets; I did not check for other open tickets editing them (SIM-247 drops `intervalHours`; it should not touch these files, but expect a rebase if it does).
- No existing dev page renders the kiosk, so a new dev page is needed. It is development-only (`notFound()` in production).

## Blocking questions
None.

## Split proposal
None. Estimated 150-250 changed lines including tests and the demo page.
