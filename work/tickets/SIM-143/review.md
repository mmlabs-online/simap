## Attempt 1 — 2026-12-07
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1592 files, no violations".
- `pnpm test` — exit 0, "Test Files 627 passed | 1 skipped (628); Tests 6441 passed | 7 skipped (6448)". Matches impl-log.
- `pnpm build` — exit 0.

### Acceptance criteria
- [x] AC1 Flakes on every route; input passes through — evidence: `src/app/layout.tsx` mounts `<SeasonEffects />` as a direct child of `<body>` after `{children}`; `SeasonEffects.test.tsx` › "server render is empty" and › "SnowCanvasView: aria-hidden canvas, pointer-events-none fixed inset-0, z-[SNOW_Z], print:hidden, no tabindex, no text"; `snow-gate.test.ts` › "on only with data-season-snow=on …"; impl-log headless Chromium: canvas present on the sign-in screen, computed `pointer-events: none`, z-index 25. Pointer-events none makes the input checks hold by construction. The manual map interaction pass was not run (impl-log:32); I accept the test and headless evidence for this AC.
- [x] AC2 Dialogs, menus and toasts above the snow — evidence: `snow-z.test.ts` (literal classes + numeric order against `SNOW_Z`), `RoomMap.tsx:276` `isolate` in every placement + `RoomMap.test.tsx` › "scroll region is isolate in every placement", `EmojiPicker.tsx:43` / `MentionList.tsx:37` z-30; dialogs use the top layer. Z 25 is Ming's decision (batch 2026-12-07-1 question 1, default yes). No toast component exists (plan assumption 3, documented in the `AppShellView.tsx` comment).
- [x] AC3 Count follows the viewport, cap 120; hidden tab runs no frames — evidence: `snow.test.ts` › "snowCount …", › "resizeFlakes … never above 120"; `snow-loop.test.ts` › "setVisible(false) cancels the pending frame …", › "setVisible(true) resumes … no fast-forward", › "resize applies on the next frame …", › "stop: …". Reviewer grep: no `setTimeout`/`setInterval` in `src/lib/snow.ts`, `src/ui/shell/snow-*.ts`, `SeasonEffects.tsx`.
- [x] AC4 Reduced motion / forced colours: no layer, live — evidence: `snow.test.ts` › "SNOW_OFF_QUERY is …"; `snow-gate.test.ts` › "a media change notifies the subscriber …"; `SeasonEffects.tsx:54,82` gate via `useSyncExternalStore`, gate false returns `null`; impl-log headless: toggling `reducedMotion` while open removes and restores the canvas without a reload; `forcedColors: active` gives no canvas. The default observer's `attributeFilter` is not tested (Issue 2).
- [ ] AC5 Busy room (8 walkers + ambient) with snow meets the VIS-05 bar on desktop and at 390 px, measured and recorded — FAILED, see Issue 1.

### Issues
#### Issue 1 — 🔴 blocker — acceptance criterion without evidence (R5)
- **Where**: `work/tickets/SIM-143/impl-log.md:33` ("Performance (AC5): NOT run").
- **Expected**: plan.md AC5 row: an impl-log "Performance" section with Chrome Performance numbers, snow on vs off, check-in view with 8 walkers + ambient, at 1440×900 and at 390×844 with 4× CPU throttle, light and dark: snow time per frame (target about 2 ms or less, OQ-131), no added long tasks, WalkLayer cadence unchanged, draw rate 30 fps or less, plus a 3840×2160 check (120 flakes, backing store at DPR 1).
- **Actual**: no measurement. The reason given is "no seeded DB / Chrome trace in this environment". That does not hold: during review a local Postgres accepted connections (`pg_isready`: `/var/run/postgresql:5432 - accepting connections`), and `docker` and `google-chrome` are installed. Headless Chromium already runs for the impl-log checks.
- **Fix instruction**: (a) Point `DATABASE_URL` at the local Postgres (or `docker compose -f compose.dev.yml up -d`), run `pnpm migrate` and `pnpm seed:dev`, sign in the way README describes for `pnpm dev`, and record the AC5 numbers using the plan's method (Playwright `page.tracing` / CDP `Performance` + `Emulation.setCPUThrottlingRate(4)` is enough). (b) If the signed-in check-in view really cannot be reached here (for example, no Identity credentials for `pnpm dev:token`), still measure snow cost per frame on the sign-in screen at 1440×900, 390×844 (4× throttle) and 3840×2160. Record the exact blocker in impl-log and set the ticket so the orchestrator can ask Ming whether the busy-room part moves to "Ming verification after merge". Only Ming can make that plan change. Do not mark AC5 met without numbers.

#### Issue 2 — 🟡 should-fix — planned test not delivered (R5)
- **Where**: `src/ui/shell/snow-gate.ts:23-27` (`defaultObserve`); `src/ui/shell/snow-gate.test.ts` › "observer is created on the root and notifies on change".
- **Expected**: plan test "observer is created on <html> with attributeFilter ['data-season-snow'] and notifies on change". This is the code path that gives live SIM-142 updates in production.
- **Actual**: only the injected fake observer is tested. The real factory and its `attributeFilter` are never run in a test. The reason given (Vitest node env) does not stop this: a global can be stubbed.
- **Fix instruction**: add a test that does `vi.stubGlobal("MutationObserver", FakeMO)`. `FakeMO` records the constructor callback and the `observe(target, options)` arguments and has `disconnect`. Call `subscribeSnowGate({ root, mq })` without `observe`. Assert `target === root`, `options` equal `{ attributes: true, attributeFilter: ["data-season-snow"] }`, invoking the recorded callback calls `cb`, and cleanup calls `disconnect`. Then `vi.unstubAllGlobals()`.

### Deviations judged
1. `scripts/check-tokens.mjs` ALLOWLIST entry for `src/lib/snow.ts` (out-of-plan): **accepted**. Canvas `fillStyle` cannot use CSS tokens without a `getComputedStyle` read per frame or per theme change. The guard already allowlists the other canvas colour sources (`src/ui/roomlayout/paint.ts`, `src/ui/portal/photo-canvas.ts`, `src/lib/sprites/**`). Plan assumption 6 deliberately places the per-season colours in `src/lib/snow.ts`. The entry is scoped to that one file, which is pure data and model with no classes. `scripts/check-tokens.mjs` is not a High path. The justification is recorded under impl-log "Out-of-plan files".
2. `advanceClock` test correction: **accepted** on the arithmetic (16 + 16 = 32 < 33.3, so 0 then 0). The test name still says "16 ms twice -> 0 then 1" (`src/lib/snow.test.ts:91`); see Nits.
3. Default MutationObserver factory not exercised: **not accepted**. See Issue 2.

### Rules (CLAUDE.md)
No violations found. R1: `src/lib/snow.ts` imports only `./season`; `src/ui/shell/*` imports only `@/lib/*` and local ui; `layout.tsx` imports `@/ui/shell/SeasonEffects`; check:layers clean. R2/R6/R7: n/a. R3: no config or env. R4: all changed src files are in the plan's file list, apart from the justified `scripts/check-tokens.mjs`; `work/` changes are batch bookkeeping. R5: see Issues 1 and 2.

### Blockers from review agents
None. No review trigger matched: no `src/server/`, auth, migration or workflow paths changed.

### Nits (do not block)
- `src/lib/snow.test.ts:91` test name no longer matches its assertions. Rename it to "16 ms twice -> 0 then 0, 33.5 ms total -> 1". Line 96 reuses `a.acc` instead of chaining the second call's `acc`; chaining it would better show that the remainder is carried.
- `src/ui/shell/SeasonEffects.tsx:9-10` calls `window.matchMedia(SNOW_OFF_QUERY)` on every `getSnapshot` call (a new MediaQueryList each time). A module-level lazy MQL would avoid the allocations.
- Overlapping flakes can stack above 0.8 alpha (two 0.8 squares give about 0.96). Each flake is within OQ-130, so this is acceptable. Noted for the record.

### Follow-ups (out of scope)
- None.

## Attempt 2 — 2026-12-07
Verdict: REWORK

**Decision on AC5**: the busy-room part is still a blocker, and only Ming's plan change can clear it. No code change is needed. The implementer cannot fix it (verified below), so the orchestrator should **not** send this back for another implement round. Ask Ming one question: may the busy-room measurement (8 walkers + ambient, snow on vs off, WalkLayer cadence) move from AC5 to "Ming verification after merge"? I recommend yes; the reasons are under AC5. If Ming agrees and plan.md is amended, a re-review can PASS with no code change. Every other criterion and issue is now met.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1592 files, no violations".
- `pnpm test`: exit 0, "Test Files 627 passed | 1 skipped (628); Tests 6442 passed | 7 skipped (6449)". Matches impl-log Attempt 2 (+1 test, the new observer test).
- `pnpm build`: exit 0.

### Attempt 1 issues
- Issue 2 (default MutationObserver): **fixed**. `src/ui/shell/snow-gate.test.ts:51-78` stubs the global with `vi.stubGlobal`. It asserts `{ target: root, options: { attributes: true, attributeFilter: ["data-season-snow"] } }`, checks that the recorded callback notifies and that cleanup disconnects. `afterEach(() => vi.unstubAllGlobals())` is at line 81.
- Nits: **fixed**. `src/lib/snow.test.ts:91-97` has the new test name and chains `b.acc`. `src/ui/shell/SeasonEffects.tsx:8-12` uses a lazy module-level `MediaQueryList` (`getMql`). It is only created on the client because `subscribe` and `getSnapshot` run only in the browser. The server snapshot path does not touch `window`, and the "server render is empty" test still passes.
- Issue 1 (AC5): partly resolved; see below.

### Acceptance criteria
- [x] AC1 to AC4: unchanged from attempt 1, and the evidence still holds. The rework touched only the three files above.
- [ ] AC5: **measured part met; busy-room part unmeasured, and that is blocked outside the implementer's control.**
  - Evidence read: impl-log "Performance (AC5), measured". On the sign-in screen with the real gate path (`data-season-snow="on"`), at 1440×900 light/dark, 390×844 DPR 3 with 4× CPU throttle light/dark, and 3840×2160: mean 0.064–0.211 ms per rAF callback, p95 ≤ 0.7 ms, max 2.4 ms (one frame, 4× throttle). That is under about 2 ms (OQ-131). Draw rate: 240–241 draws in 8 s = 30 fps. Long tasks: 0 with snow on, 0 with snow off. Backing store is DPR 1 at 390 (DPR 3 device) and at 3840×2160. I read the harness (`/tmp/claude-0/-home-user-simap/e235f573-a2eb-5f50-a4b0-fb18e021cb33/scratchpad/perf.cjs:13-25`). It wraps `requestAnimationFrame` to time each callback, counts `clearRect` calls, observes `longtask` entries and uses CDP `Emulation.setCPUThrottlingRate`, which is a sound method for the snow's JS cost. Limits: raster and composite cost of the full-viewport canvas layer are not included, and the 120-flake count at 3840 was not read in the browser (it is covered by `snow.test.ts` › "snowCount …").
  - Blocker claim verified: the signed-in check-in view needs a dev token from `pnpm dev:token`, which signs in to Identity with a real email and password (README.md:18-26). This environment has no `.env.local` (only `.env.example`), no `SIMAP_DEV_*` env and no token file at `~/.config/simap/dev-token` (`scripts/dev-token.mjs:109-111`). Tokens are checked against Identity's JWKS (`src/server/identity/jwks.ts`), so faking one would mean building an auth bypass, which is not reasonable. The one unauthenticated room view, `/dev/roommap` (`src/app/dev/roommap/fixture.ts:60-72`), has 6 static seats and no walkers or ambient items, so it cannot stand in for the busy room without new demo code, which is out of plan (R4). My attempt 1 suggestion that a seeded DB would be enough was wrong: the seed does not get past sign-in.
  - Why I recommend moving the remainder to Ming: the snow runs its own rAF loop on a separate canvas, and at 4× throttle its JS cost is about 0.2 ms mean. In a 33 ms frame budget this leaves the WalkLayer most of the frame. What is left to check is visual and composite behaviour (the WalkLayer cadence with an extra fixed layer on top), and a real device answers that better than headless Chromium. Ming already has a post-merge phone check of the check-in map with snow (plan.md:53-56). Suggested wording to add there: "Check-in room with about 8 walkers + ambient, Christmas + Snowfall on: walkers stay smooth on desktop and phone; Chrome Performance shows no long tasks from the snow canvas."

### Issues
#### Issue 1: 🔴 blocker, needs Ming's plan decision (not an implementer fix)
- **Where**: plan.md:49 (AC5 row) vs impl-log "Performance (AC5), measured" (busy room NOT measured).
- **Expected**: AC5 measured in a check-in room with 8 walkers + ambient, snow on vs off, WalkLayer cadence unchanged.
- **Actual**: snow cost measured on the sign-in screen only. The busy room cannot be reached without Identity credentials (verified above).
- **Fix instruction (orchestrator)**: escalate one question to Ming: move the busy-room part of AC5 to "Ming verification after merge" (wording above), or provide dev Identity credentials so it can be measured here. With the first answer, amend plan.md (the AC5 row covers the measured scope, and the remainder goes under Ming verification) and re-run review. No code change is expected.

### Rules (CLAUDE.md)
No violations. The rework stays inside `src/lib/snow.test.ts`, `src/ui/shell/SeasonEffects.tsx` and `src/ui/shell/snow-gate.test.ts`, all in the plan. check:layers is clean. R5: the new logic (MQL cache) is covered by existing gate and component tests. The AC5 gap is Issue 1.

### Blockers from review agents
None (no trigger paths changed).

### Nits (do not block)
- The impl-log light/dark rows use Playwright `colorScheme`. If the app theme follows a stored preference rather than `prefers-color-scheme`, the "dark" rows may have measured the light theme. Snow colour does not change draw cost, so this does not matter for the numbers.

### Follow-ups (out of scope)
- Optional: a dev-only busy-room fixture (walkers + ambient) under `/dev/roommap`, so performance can be measured without Identity credentials.

## Attempt 3 — 2026-12-07
Verdict: PASS

### Basis
- Code unchanged since attempt 2: `git diff cc5520e3 -- src scripts` is empty (0 lines). HEAD d71ac306 and the working tree change only `work/` bookkeeping. The attempt 2 Checks therefore still apply, and I did not re-run them.
- Plan change by Ming: on 2026-12-07 (batch question 6) Ming answered "Ming kiểm sau merge", recorded at ticket.md:52. Compared with cc5520e3, plan.md changes in only two places: the AC5 row (plan.md:49) and a new bullet under "Ming verification after merge" (plan.md:57), which carries the busy-room check with my suggested wording.

### Checks (from attempt 2, code unchanged)
- `pnpm format:check`: exit 0. `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1592 files, no violations". `pnpm test`: exit 0, "Test Files 627 passed | 1 skipped (628); Tests 6442 passed | 7 skipped (6449)". `pnpm build`: exit 0.

### Acceptance criteria
- [x] AC1 to AC4: evidence as in attempts 1 and 2. The Issue 2 fix is at `src/ui/shell/snow-gate.test.ts:51-78`.
- [x] AC5 (amended): snow meets the OQ-131 bar on desktop and at 390 px, measured and recorded. The amended row requires these items, and impl-log "Performance (AC5), measured" covers each one:
  - Reachable screen, snow on vs off: sign-in screen with the real gate (`data-season-snow="on"`). Snow off gives 0 callbacks and 0 long tasks.
  - 1440×900 light and dark: mean 0.075 / 0.083 ms per callback, p95 0.2 ms, max 0.6 / 0.5 ms.
  - 390×844 with 4× CPU throttle, light and dark: mean 0.208 / 0.211 ms, p95 0.7 ms, max 2.4 / 1.5 ms. The backing store is 390×844 at DPR 1 on a DPR 3 device.
  - 3840×2160: mean 0.064 ms, backing store 3840×2160 at DPR 1. The 120-flake cap is unit-tested (`snow.test.ts` › "snowCount …").
  - Snow JS time ≤ about 2 ms: met. The mean per actual draw is under 0.5 ms; the single 2.4 ms maximum is one throttled frame and is not a long task.
  - Long tasks: none in any config.
  - Draw rate ≤ 30 fps: 240–241 draws in 8 s = 30 fps.
  - Method: I read the harness at `/tmp/claude-0/-home-user-simap/e235f573-a2eb-5f50-a4b0-fb18e021cb33/scratchpad/perf.cjs:13-25` (rAF timing wrapper, `clearRect` count, `longtask` observer, CDP CPU throttle). It is sound for the snow's JS cost.
- Ming verification after merge (not verified by the reviewer; the PR must carry these):
  - On a real phone (about 390 px) with Christmas + Snowfall saved: snow on the check-in map, seat taps and scrolling work, the bottom bar and check-in button stay usable, and phone Reduce Motion removes the snow without a reload.
  - Optional: Windows high-contrast theme gives no snow.
  - Check-in room with about 8 walkers + ambient, Christmas + Snowfall on: walkers stay smooth on desktop and phone, and Chrome Performance shows no long tasks from the snow canvas (moved from AC5, Ming 2026-12-07).

### Issues
None. Attempt 2 Issue 1 is resolved by Ming's plan change, and no code change was needed.

### Rules (CLAUDE.md)
No violations (see attempts 1 and 2). R4: the only out-of-plan file, `scripts/check-tokens.mjs`, was justified and accepted in attempt 1. R5: Checks green, every AC has evidence.

### Blockers from review agents
None (no trigger paths changed).

### Nits (do not block)
- Carried from attempt 2: the impl-log "dark" rows use Playwright `colorScheme`, which may not switch an app-controlled theme. This does not affect the cost numbers.

### Follow-ups (out of scope)
- Optional: a dev-only busy-room fixture (walkers + ambient) under `/dev/roommap`, so performance can be measured without Identity credentials.
