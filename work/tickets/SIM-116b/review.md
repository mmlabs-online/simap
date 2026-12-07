## Attempt 1 — 2026-12-07
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1623 files, no violations"
- `pnpm test` — exit 0, "Test Files 641 passed | 1 skipped (642); Tests 6651 passed | 7 skipped (6658)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only, not applicable (no schema or server change)

### Acceptance criteria
- [ ] Check-in room map offers "Export PNG" for every tier and downloads a PNG of the shown room named after the room code — partly evidenced: button and no tier gating (`RoomMap.test.tsx › RoomMap export button › is a labelled button when exportName is set`; `CheckinPage.tsx:403` passes `shownCode`; no role check in the diff); file name rule (`export.test.ts › exportFileName`). The download itself (`downloadRoomPng`: file name on the anchor, PNG blob, failure paths) has no test, although the plan promised one. See Issue 1.
- [x] Image shows the layout as drawn (items, seats, labels), no UI chrome — evidence: `paint.ts:174-197` `paintExport` = `paintRoom` + label plates on an offscreen canvas (`exportPng.ts:18-19`), so HTML overlays, stepper and buttons cannot be included; `paint.test.ts › paintExport › draws the labels after the ops`; `export.test.ts › seatLabels` (code, Vietnamese name, clamping).
- [x] Keyboard reachable, labelled, works at 390 px — evidence: real `<button type="button">` with visible text "Export PNG" (`RoomMap.test.tsx` regex on the markup); `w-full sm:w-auto` in `RoomMap.tsx:467`. The browser run at 390 px stays with Ming's manual check.
- [x] A room whose map has not loaded does not offer the action — evidence: `RoomMapSection.test.tsx › export gating` (loading, error, empty, atlas not ready); `RoomMap.test.tsx › is absent without exportName and while the atlas loads`; code path: control rendered only after the `failed` / `!atlas || !list` / `effective === null` early returns (`RoomMap.tsx:346-349`) and not while `onFit` is pending (`RoomMap.tsx:462`).

Ming verification after merge (carry into the PR):
- Chrome, Firefox, Safari desktop and Android Chrome: the download works and the PNG opens.
- A very large room (canvas near the 8192 px limit) on iOS Safari.

### Issues
#### Issue 1 — 🔴 blocker — tests (R5, plan deviation)
- **Where**: `src/ui/roomlayout/exportPng.ts:8-36` (no test file); plan.md "Tests to write" row `RoomMap.test.tsx › export button` ("click calls the download helper with `<code>`; failure shows the alert").
- **Expected**: the new download logic is tested, as the plan promised. The impl-log says this was skipped because the suite renders static markup only. But `downloadRoomPng` is a plain async function. It can be tested in the node environment by stubbing `document`, `URL` and a fake canvas with `vi.stubGlobal`. The repo already does this, e.g. `src/ui/roomlayout/useTimeTint.test.ts` and `src/ui/auth/tokenStore.test.ts`.
- **Actual**: `downloadRoomPng` is untested. Nothing checks that the file is named `<code>.png`, that `toBlob` is asked for `image/png`, or that every failure branch returns `"failed"` and does not throw.
- **Fix instruction**: add `src/ui/roomlayout/exportPng.test.ts` with these cases:
  - (a) Success: stub `document.createElement` to return a fake canvas (whose `toBlob` calls back with a Blob) and a fake anchor; stub `document.body.appendChild`, `URL.createObjectURL` and `URL.revokeObjectURL`. Assert the result is `"ok"`, `a.download === "A-101.png"`, `click` was called once, `toBlob` got `"image/png"`, and that `revokeObjectURL` runs after the timer (`vi.useFakeTimers`).
  - (b) `toBlob` calls back with `null`: result is `"failed"` and there is no click.
  - (c) `toBlob` throws a `SecurityError` (`new DOMException("x", "SecurityError")`, or a plain Error if DOMException is missing): result is `"failed"`.
  - (d) Bounds too large for any zoom (`exportZoom` returns null): result is `"failed"` and no canvas is created.
  
  A click test on `RoomMap` is not required if these cases are covered. If you leave it out, write in impl-log that the button wiring (`RoomMap.tsx:469-472`) is checked by code reading. Rerun all Checks and record the new test count.

### Rules (CLAUDE.md)
- R1: no violations (`check:layers` clean; `src/lib/sprites/export.ts` is pure and imports only lib; ui imports lib through `@/`).
- R3, R6, R7, R2: not touched (no server, env or schema change).
- R4: every changed file is in the plan's file list; no High path touched.
- R5: see Issue 1.
- D36: copy is in `src/ui/copy/roomlayout.ts:15-16`.

### Blockers from review agents
None.

### Nits (do not block)
- `src/lib/sprites/export.ts:16`: `// eslint-disable-next-line no-control-regex` is dead, because the project has no ESLint (D2). Drop it.
- `src/lib/sprites/export.ts:59`: label width uses a fixed 7 px per character, so names with wide glyphs are squeezed by `fillText(..., maxWidth)` (`paint.ts:193-194`). This is acceptable; `ctx.measureText` would be more exact.

### Follow-ups (out of scope)
- None.

## Attempt 2 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1624 files, no violations"
- `pnpm test`: exit 0, "Test Files 642 passed | 1 skipped (643); Tests 6655 passed | 7 skipped (6662)". This matches impl-log Attempt 2 (+1 file, +4 tests compared with Attempt 1).
- `pnpm build`: exit 0
- `pnpm test:db`: CI-only. Not applicable because there is no schema or server change.
- `vitest run src/ui/roomlayout/exportPng.test.ts`: 4 passed

### Attempt 1 issues
- Issue 1 (🔴 untested `downloadRoomPng`): fixed in `src/ui/roomlayout/exportPng.test.ts`. `./paint` is mocked, and `document` and `URL` are stubbed with `vi.stubGlobal`.
  - (a) `downloads <code>.png and revokes the URL after the timer`: the result is `"ok"`, `download === "A-101.png"`, there is one click, `toBlob` gets `"image/png"`, and revoke runs only after `vi.runAllTimers()`.
  - (b) `fails without a click when toBlob gives null`.
  - (c) `fails when toBlob throws a SecurityError`. It uses a plain Error, which the fix instruction allows.
  - (d) `fails without creating a canvas when the bounds are too large`: `createElement` is not called.
  - The impl-log records that the button wiring (`RoomMap.tsx:469-472`) is checked by code reading, as the review allowed.
- Nit (dead `eslint-disable` comment): removed from `src/lib/sprites/export.ts`.

### Acceptance criteria
- [x] The check-in room map offers "Export PNG" for every tier and downloads a PNG of the shown room named after the room code. Evidence:
  - `RoomMap.test.tsx › RoomMap export button › is a labelled button when exportName is set`
  - `CheckinPage.tsx` passes `shownCode`, and the diff has no role gating
  - `export.test.ts › exportFileName`
  - `exportPng.test.ts` cases (a) to (d)
- [x] The image shows the layout as drawn, with no UI chrome. The Attempt 1 evidence still holds: `paintExport` paints on an offscreen canvas, and `paint.test.ts › paintExport`.
- [x] The action is keyboard reachable, labelled, and works at 390 px. The Attempt 1 evidence still holds: a real `<button type="button">` with visible text, and `w-full sm:w-auto`.
- [x] A room whose map has not loaded does not offer the action. The Attempt 1 evidence still holds: `RoomMapSection.test.tsx › export gating` and `RoomMap.test.tsx › is absent without exportName and while the atlas loads`.

Ming verification after merge (carry into the PR):
- In Chrome, Firefox, Safari desktop and Android Chrome, the download works and the PNG opens.
- A very large room (canvas near the 8192 px limit) on iOS Safari.

### Scope and rules
- R4: Attempt 2 touched only `exportPng.test.ts`, which is the test the review asked for, and `export.ts` (the nit). No High path was touched.
- R1: `check:layers` is clean. R5: green, and the new logic has tests. R2, R3, R6 and R7 are not touched.
- D36: the copy is in `src/ui/copy/roomlayout.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- `src/lib/sprites/export.ts`: label width uses a fixed 7 px per character, so wide glyphs get squeezed by `fillText` maxWidth. Carried from Attempt 1; acceptable.

### Follow-ups (out of scope)
- None.
