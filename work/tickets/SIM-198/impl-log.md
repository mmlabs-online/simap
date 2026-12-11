## Attempt 1 — 2026-12-10

SIM-196 (#423) and SIM-197 (#422) were merged before this run, so the whole plan was built, including Skip and prices.

### Files touched
| File | Required because |
|---|---|
| `src/ui/music/lounge-cost.ts` (new) | Pure cost, check, skip-control, D168 outcome and request-id logic |
| `src/ui/music/useLoungeCost.ts` (new) | Loads settings and balance, `reload`, gate interplay |
| `src/ui/music/LoungePrice.tsx` (new) | `PricedText` and `BalanceLine` (cookie icon next to the amount) |
| `src/lib/music/lounge-view.ts` | `skip` display gate (own item, or another's while points are on, never Admin) |
| `src/ui/music/lounge-api.ts` | `add` sends `requestId`/`expectedPrice`; new `skip`; upload query carries both |
| `src/ui/music/lounge-actions.ts` | `add` with price and request id, new `skip`, `reloadCost` |
| `src/ui/music/lounge-upload.ts` | `reloadCost` effect flag |
| `src/ui/music/useLoungeUpload.ts` | `price`/`canPay`, request id kept on unknown outcome |
| `src/ui/music/useLoungePanel.ts` | Cost hook, `skipConfirm` state, `reloadCost` wiring |
| `src/ui/music/LoungeUploadForm.tsx` | Priced submit label, `costBlock` hint |
| `src/ui/music/LoungePanel.tsx` | Balance line, restart note, priced tabs (wrapping), priced Add rows, `SkipControl` with confirm |
| `src/ui/copy/music.ts` | All new words (D36, PTS-11) |
| `src/ui/checkin/CheckinPage.tsx` | Passes `pointsApi` and `ownMemberId` |
| Tests: `lounge-cost.test.ts` (new), `lounge-view.test.ts`, `lounge-api.test.ts`, `lounge-actions.test.ts`, `lounge-upload.test.ts`, `LoungeUploadForm.test.tsx`, `LoungePanel.test.tsx`, `cookie-copy.test.ts`, `HistoryList.test.tsx` | Tests listed in the plan |

### Tests added / changed
- `lounge-cost.test.ts`: costFromSettings/costWithBalance, prices, costCheck, costReason, skipControl, loungeOutcome, requestIdFor, uploadRequestKey
- `lounge-view.test.ts › loungeView skip`
- `lounge-api.test.ts`: add body, skip route/body/reader, upload query ids
- `lounge-actions.test.ts › lounge actions: prices`: request-id reuse, cost reloads, skip own/another/stale/not_allowed/busy
- `lounge-upload.test.ts`: `reloadCost` per code
- `LoungeUploadForm.test.tsx`: priced submit, costBlock
- `LoungePanel.test.tsx › prices, skip`
- `cookie-copy.test.ts › lounge prices`
- `HistoryList.test.tsx › music rows`

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: Types generated successfully, tsc no errors
- check:layers: 2097 files, no violations
- test: Test Files 820 passed | 1 skipped (821); Tests 8433 passed | 7 skipped (8440)
- build: exit 0
- test:db: not run (no server code touched)

### Differences from the plan
- Merged code matches A3/A4 (skip body `{ expectedPrice? }`, 200 `state + skipped`; three price keys in `readSettings`).
- `requestIdFor(prev, key, gen)` has no `same` argument (the key string is compared).
- `costCheck` returns `{ ok: true } | { ok: false; reason: "short"|"loading"|"unavailable" ... }` (`.ok` as the plan uses it).
- `skipControl` returns plain `text` plus `priceShown`; the view renders the icon.
- While the cost reloads, the last balance stays on screen (no flicker; the confirm text keeps its numbers).
- The "name never appears" action test was dropped: the actions never receive a name, so it proved nothing. The panel test checks the confirm question instead.
- Manual 390 px and keyboard run in `pnpm dev` not done here (no browser); focus effects follow the tested `OwnRow` code.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Manual check at 390 px and with the keyboard (AC5) before merge.
- `useLoungeCost` has no unit test (hook, no `renderHook` pattern in the repo); its pure parts are tested.

### Scope self-check
- Could the diff be smaller? No: each file is in the plan's list.
- Diff size: about +890 / -55 lines including tests.

## Attempt 2 (rework)

Fixes review Issue 1 (blocker) and the `priceFree` nit.

- `src/ui/music/LoungePanel.tsx`: the non-confirm skip click now calls `p.onSkip(expectedPriceOf(p.cost, skipPrice))`, so a free skip of another's item sends `expectedPrice: 0` (required because OQ-200 / D183).
- `src/ui/music/lounge-actions.ts`: `skip` sends `{ expectedPrice }` whenever it is not null, regardless of `own`. Chosen behaviour: own skip with points on sends the price too (the server ignores it); points off sends `{}`.
- `src/ui/music/lounge-actions.test.ts`: points-off own sends `{}`; another's free item sends `{ expectedPrice: 0 }`; own with points on sends its price; the paid case still sends its price.
- `src/ui/copy/music.ts`: removed unused `priceFree` (output text unchanged).
- `skipControl` unchanged, so its tests are unchanged.

### Checks
format:check, typecheck, check:layers (2097 files, no violations), build: green. test: 820 files passed (1 skipped), 8434 tests passed (7 skipped).

### Out-of-plan files
None.

## Attempt 3 (rework)

Fixes review Attempt 2, Issue 2 (option 1): pin the price the panel sends.

- `src/ui/music/lounge-cost.ts`: `SkipControl` gains `send: number | null`, set to `expectedPriceOf(o.cost, skipPrice)` (required because the panel needs a testable source for the sent price).
- `src/ui/music/LoungePanel.tsx`: the non-confirm click calls `p.onSkip(ctl.send)`. The confirm branch is unchanged (it sends the price stored when the confirm was asked, which can differ from the live one).
- `src/ui/music/lounge-cost.test.ts`: `send` is 0 for another's free item (points on); null for own with points off; 2 (the skip price) for own with points on; 2 for another's paid item.

### Regression check
Temporarily set `send: null`: 2 tests in `lounge-cost.test.ts` failed (own with points on, another's paid and free). Restored; green.

### Checks
format, format:check, typecheck, check:layers (2097 files, no violations), test, build: green.

### Out-of-plan files
None.
