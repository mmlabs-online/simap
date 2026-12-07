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
