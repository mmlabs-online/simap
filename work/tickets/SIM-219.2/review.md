## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0; "All matched files use the correct format." (2583 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; types generated, tsc clean; "check-layers: 2465 files, no violations"
- `pnpm test` — exit 0; Test Files 972 passed | 1 skipped (973); Tests 10016 passed | 7 skipped (10023). Matches impl-log.
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only; the diff touches no server, SQL or route code.

### Acceptance criteria
- [x] The card shows while SiLoteri is on, or while I hold tickets in a pending draw after switch-off — evidence: `src/lib/lottery/panel.ts:82` (`(enabled && pointsOn) || myTicketGroups(s).length > 0`); `panel.test.ts › siLoteriCardVisible` (on; off/points-off with no tickets; off with tickets in `selling` and `closing`); `SiLoteriCard.test.tsx › hidden when off and no tickets` (renders ""), `› shown when off with tickets in a pending draw` (pending line, no countdown). `GET /api/lottery` returns the state when switched off (`src/app/api/lottery/route.ts:12-25`, no `lottery_off` refusal), so the pending case is reachable. All pass.
- [x] No Buy control in My Portal (test); the kiosk link is hidden when no kiosk is placed or its room is closed — evidence: `SiLoteriCard.test.tsx › has no Buy control` (no `<input`, no "Random", no ">Buy<", source does not import `LotteryBuyForm`/`useLotteryBuy`); `› kiosk link shown with room href; hidden for kiosk null and kioskClosed` (`href="/checkin?room=R1"`); `SiLoteriCard.tsx:81,105`.
- [x] Keyboard and screen-reader accessible; works at 390 px — evidence: `SiLoteriCard.tsx:84` `<section aria-labelledby>` with `h2`; reused `DrawCountdown` keeps the ticking text `aria-hidden` with an sr-only static line; "Show all" is a real `<button type="button" aria-expanded aria-controls>` (`:57`, tested); kiosk link is a Next `Link` (`<a>`), `min-h-11` touch targets; single column with `min-w-0` + `break-words` (`:38,83`). Phone check listed for Ming below.

### Ming verification after merge (carry to PR)
- Open My Portal → Cookies on a phone (about 390 px wide) with SiLoteri on: the card fits, no horizontal scroll, the link opens the kiosk's room on check-in. Switch SiLoteri off while holding a ticket: the card stays until the draw settles, then disappears.

### Issues
None.

### Scope
All changed source files are in the plan's file list (`SiLoteriCard.tsx`/`.test.tsx`, `panel.ts`/`.test.ts`, `copy/lottery.ts`, `PointsTabView.tsx`/`.test.tsx`, `PointsTab.tsx`); the rest are this ticket's work files. No High path touched.

### Rules (CLAUDE.md)
No violations found. R1: the card (ui) imports only `@/lib/*` and `src/ui/*`; `check:layers` clean. D36: copy in `src/ui/copy/lottery.ts`. R3/R6/R7: no env, server or route change; the card shows only the caller's own tickets/results from the org-scoped state read. R5: new pure helpers and the view have tests.

### Blockers from review agents
None.

### Nits (do not block)
- `SiLoteriCard.tsx:123` — the container declares a `status` prop that it never reads (only `snapshot` is destructured); either drop it or use it.
- `SiLoteriCard.tsx:105` — `showKiosk && state.kiosk` is redundant (`showKiosk` already checks `kiosk !== null`; kept only for type narrowing; a narrowed `const kiosk = …` would read cleaner).
- `SiLoteriCard.test.tsx › labelled section…` checks `<section` and `<h2` separately; it does not assert that `aria-labelledby` matches the `h2` id.
- `MyResults` wraps its list in a `<section aria-label>` and also has an `h3` with the same text, so screen readers announce the name twice.

### Follow-ups (out of scope)
- None.
