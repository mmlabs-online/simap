## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1395 files, no violations"
- `pnpm test` — exit 0, "Test Files 542 passed | 1 skipped (543); Tests 5402 passed | 7 skipped (5409)" (includes `scripts/check-tokens.test.ts`)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no DB or migration change in this diff)

These match the impl-log numbers.

### Acceptance criteria
- [x] Desktop drag handle between the panel and the map; dragging changes the panel width and the map takes the rest. Evidence: `CheckinView.test.tsx › splitter: a focusable vertical separator in room state, hidden below lg, absent in loading/error` and `› lg grid` (grid `lg:grid-cols-[var(--checkin-panel)_minmax(0,1fr)]`, `--checkin-panel:300px` inline). Drag logic is in `src/ui/checkin/PanelSplitter.tsx:33-38` (pointer capture, x minus root left + padding, clamped). The handle sits in the 16 px gap (`-left-3 w-2`). Real drag feel is Ming's check after merge.
- [x] Width stays between 300 px and 50% of the viewport, and a drag stops at a bound. Evidence: `checkin-panel-width.test.ts › clampPanelWidth clamps to the bounds…` and `› panelMaxPx`. Every drag value goes through `clampPanelWidth` (`PanelSplitter.tsx:37`).
- [x] When the window shrinks, the width drops to the new max and never below 300. Evidence: `› clampPanelWidth shrinks to the new max…` (900@1000 → 500, 900@500 → 300). The resize listener re-clamps at `CheckinView.tsx:56-63`.
- [x] Focusable `separator` with `aria-valuenow/min/max` and an English label; arrows step, Home/End jump to the bounds. Evidence: the splitter markup test (role, `aria-orientation`, `tabindex="0"`, valuenow/valuemin, label from `checkinCopy.panelSplitter.label`), `aria-valuemax` at `PanelSplitter.tsx:51`, and `› panelWidthForKey` tests (±32 px clamped, Home = 300, End = max, other keys = null).
- [x] At 390 px there is no handle and the layout is unchanged. Evidence: the handle has `hidden … lg:block`. The base grid `grid-cols-[minmax(0,1fr)]` is unchanged. The CSS variable is only read by the `lg:` template.

Ming verification after merge (carry this in the PR): drag feel at 1280 and 1920 px with mouse and touchpad, the shrink-window behaviour, and that a 390 px phone shows no handle.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `src/ui/checkin/*` imports only `@/lib/checkin-panel-width` and ui copy, and check:layers is green. R4: all changed files are in the plan's file list. The one deviation (no `,300px` fallback in `var()`, because check-tokens rejects arbitrary px) is justified in impl-log and is harmless, since the variable is always set inline. R5: the new logic has unit tests. D36: the copy is in `src/ui/copy/checkin.ts`. D91: there is no re-fit on frame resize (the plan cites `RoomMapSection` fitting only on `fitKey`).

### Blockers from review agents
None.

### Nits (do not block)
- `PanelSplitter.tsx:28-31`: `onPointerDown` captures any button, so a right-click or middle-click also starts a drag. Consider `if (e.button !== 0) return;`.
- `PanelSplitter.tsx:29`: `preventDefault()` on pointerdown also stops the click from focusing the handle. This is fine for a mouse, but the focus ring will not show after a click.
- `CheckinView` re-renders on every pointer move. The map element is a stable prop, so React bails out on it, but the frame width still changes on every move. This is expected.

### Follow-ups (out of scope)
- Persisting the chosen width per device (like D95), if Ming wants it.
- `work/decisions.md:138-139` has two rows numbered D133 (resizable panel and tab unread indicator, SIM-129). This file is not in this diff. The orchestrator should renumber one of them on `main` and fix the spec references (`docs/spec-v1.md:1255-1256, 1274`).
