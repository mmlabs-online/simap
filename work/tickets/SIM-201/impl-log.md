## Attempt 1 — 2026-12-11

### Files touched
All 26 plan files (16 new, 10 modified); no others.

| File | Required because |
|---|---|
| `src/lib/points/celebration.ts` (+test) | Selection, grouping, cap, marker rules (a) |
| `src/lib/points/celebration-marker.ts` (+test) | Marker per (sub, org) in browser storage (a) |
| `src/ui/copy/cookie-celebration.ts` (+test) | D36 copy via SIM-190 helpers (a) |
| `src/ui/points/celebration-lines.ts` (+test) | Line data to copy and cutoff text (a) |
| `src/ui/points/celebration-gate.ts` (+test) | Open / wait / drop gate, editable-focus test (a) |
| `src/ui/points/points-member-api.ts` (+test) | Optional `limit` on `myHistory` (50 rows) (a) |
| `src/ui/points/history-format.ts` (+test) | `formatDayMonth` for "on 10 Dec" (a) |
| `src/ui/points/celebration-flow.ts` (+test) | Pure trigger reducer (b) |
| `src/ui/points/CookieCelebrationDialog.tsx` (+test) | Design B dialog and scene, 16/48 px sprites (b) |
| `src/ui/points/CookieCelebrationProvider.tsx` | Provider, check, gate, marker, context (b) |
| `src/ui/AppShell.tsx` | Provider placement, balance refresh tick (b) |
| `src/ui/points/useOwnBalance.ts` | `refreshKey` param for the re-read after check-in (b) |
| `src/ui/announcements/AnnouncementsProvider.tsx` (+test) | `whatsNewOpen` in context (b) |
| `src/ui/checkin/useCheckinFlow.ts` | Call `ownCheckedIn()` after a successful check-in (b) |
| `src/app/globals.css` | `.cc-scene`, `.cc-hero`, rain and pop keyframes (b) |

### Tests added / changed
- celebration.test.ts: marker rules, qualifying sources, pair merge, cap/more, total, actor shapes
- celebration-marker.test.ts: key, none/id/unavailable, garbage, write, isolation
- celebration-lines.test.ts, cookie-celebration.test.ts, celebration-gate.test.ts, celebration-flow.test.ts
- CookieCelebrationDialog.test.tsx: semantics, content, motion, closed
- points-member-api.test.ts › myHistory limit; history-format.test.ts › formatDayMonth
- AnnouncementsProvider.test.tsx › whatsNewOpen

### Checks (actual output summary)
- typecheck: green (next typegen + tsc, no errors)
- check:layers: "check-layers: 2115 files, no violations"
- format:check: "All matched files use the correct format."
- test: "Test Files 828 passed | 1 skipped (829); Tests 8497 passed | 7 skipped (8504)"
- build: exit 0

### Manual script (plan step 15)
Not run: `pnpm dev` needs a Postgres (`DATABASE_URL`) and an Identity token, neither available here. Steps 1-13 remain for the reviewer.
Static render only: the dialog markup was rendered with the built CSS and screenshotted with headless Chrome at 390 px (reduced-motion variant, not modal, icon font not loaded): `.cache/cc-390.png` (not committed). Layout fits; rain, pop, focus and gate behaviour are untested in a browser.

### Deviations (small)
- `failed` also clears `again` (a failed check with a queued re-run would otherwise re-run on a later unrelated result).
- Dialog takes a `cutoff` prop (plan props list omitted it; lines need it).
- Gate `modalOpen` is `dialog[open]` present while own dialog is closed (own dialog counted by `celebrationOpen`).
- Marker changed since check (other tab): pending dropped and a new check requested via the `mount` event.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- After own check-in the balance bump and `ownCheckIn` can both request a check; the in-flight guard turns that into one extra history read.

### Scope self-check
- Could the diff be smaller? No; every file is on the plan list.

## Attempt 2 (REWORK)

### Files touched
- `src/ui/points/CookieCelebrationDialog.tsx`: rain now ends on the cookie with the largest delay + duration (`LAST_RAIN_INDEX`, not the last list item); "See history" is a `next/link` `Link` with `onClick={onClose}`.
- `src/ui/points/CookieCelebrationDialog.test.tsx`: test for `LAST_RAIN_INDEX`; existing markup test keeps `href="/portal?tab=points"` before Yay!.

### Checks
- pnpm typecheck: exit 0; pnpm check:layers: no violations; pnpm format / format:check: clean; pnpm test: exit 0; pnpm build: exit 0.

### Out-of-plan files
None. Review nits not addressed.
