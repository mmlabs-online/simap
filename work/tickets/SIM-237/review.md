## Attempt 1 — 2026-12-17
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted.
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2543 files, no violations".
- `pnpm test` — exit 0; Test Files 1003 passed | 1 skipped; Tests 10568 passed | 7 skipped. Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db src/server/lottery src/app/api/lottery` (local Postgres 16) — exit 0; Test Files 5 passed; Tests 169 passed. Matches impl-log.

### Acceptance criteria
- [x] Admin saves 0, 100 and 10,000; 10,001, -1 and 1.5 → 422 `invalid_settings` naming the field — evidence: `src/lib/validate/lottery-settings.test.ts` (ranges incl. NaN, string → body), `src/app/api/lottery/settings/route.test.ts` › "PUT 422 invalid_settings with the field for a prize of 10001", `admin-settings.db.test.ts` › "saves 0, 100 and 10000 and reads them back"; all green.
- [x] Audited with old and new values; applies from the next draw — evidence: `admin-settings.db.test.ts` › "audits old and new; the same value writes no row; the open draw keeps its snapshot" (`meta.changed.twoDigitPrize = {old:100,new:250}`, second save no row, `lottery_draws.two_digit_prize` stays 100). Upsert at `src/server/lottery/admin-settings.ts:99-115`.
- [ ] Hint shows 12.4 for 100 and updates as the value changes — the figure is right (`two-digit.test.ts`, `GamingSettingsView.test.tsx`, screenshots), but the hint text does not match the accepted spec wording, see Issue 1.
- [x] Org-scoped (R6); non-Admin gets 403 from the auth wrapper — evidence: existing 403 cases in `route.test.ts` pass with the six-key body; `admin-settings.db.test.ts` › "org B's setting is untouched by org A's save"; all queries stay on `orgQuery` scope.
- [x] Public lottery settings include the prize — evidence: `state.db.test.ts` › "settings.twoDigitPrize: 100 with no row, then the saved value"; `src/server/lottery/state.ts:52,259`.

Scope: all changed files are in the plan or justified (`kiosk-view.test.ts`, `panel.test.ts` fixtures for typecheck). No High path touched. Screenshots present under `work/tickets/SIM-237/screenshots/` (default 12.4, edited 24.9, error 10001); the dev page `/dev/gaming` is 404 outside development, like `/dev/shell`.

### Issues
#### Issue 1 — 🔴 blocker — spec deviation (payout hint wording)
- **Where**: `src/ui/copy/gaming.ts:51-52` (`twoDigit.average`), `src/ui/gaming/SiLoteriSection.tsx:142-156`.
- **Expected**: the spec (source of truth) GAM-01 (`docs/spec-v1.md:3438-3440`) and OQ-299 (`docs/spec-v1.md:5033-5035`), accepted by Ming, give the exact hint "On average about N cookies per ticket go back to players as 2-digit prizes (price P). The jackpot is extra." The ticket price is the point of the hint: the Admin compares N with what a ticket costs to see the minting.
- **Actual**: "On average about 12.4 cookies per ticket go back to players as 2-digit prizes." with no "(price P)". The impl-log lists this as a follow-up, but it is part of the accepted spec text, not new scope.
- **Fix instruction**: change `average` to take the price, e.g. `average: (n: string, price: number) => \`On average about ${n} cookies per ticket go back to players as 2-digit prizes (price ${price}).\``. In `SiLoteriSection`, pass the draft ticket price when it is valid (`!all.ticketPrice` → `Number(d.ticketPrice.trim())`), otherwise the saved `form.saved.settings.ticketPrice`. Extend `GamingSettingsView.test.tsx` to assert "(price 10)" for the defaults and that the price in the hint follows a valid edited ticket price (e.g. 25). Re-take `gaming-prize-default.png` and `gaming-prize-edited.png`.

### Rules (CLAUDE.md)
No violations found. R1: the dev page imports only ui and lib (`check:layers` green). R2: no schema change (column from SIM-234). R6/R7: unchanged scoping; no 401/403 from the handler. D36: copy in `src/ui/copy/gaming.ts`. UI-PR screenshots present (must be re-taken after Issue 1).

### Blockers from review agents
None (to be filled by the orchestrator if `security-review.md` reports any; `src/server/` changed, so the security trigger applies).

### Nits (do not block)
- `src/ui/gaming/SiLoteriSection.tsx:138`: `describedBy={prizeHintId}` is set even when the hint paragraph is not rendered (invalid draft), leaving a dangling IDREF. Pass it only when the hint renders (`all.twoDigitPrize ? undefined : prizeHintId`).
- `src/ui/gaming/lottery-api.ts:72`: the tolerant reader accepts a missing `twoDigitPrize` but the returned `LotteryStateDto` types it as `number`; SIM-238 should default it (e.g. `?? 100`) when it starts reading the field, or the reader should fill it in.

### Follow-ups (out of scope)
- None.

## Attempt 2 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check && pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2543 files, no violations".
- `pnpm test` — exit 0; Test Files 1003 passed | 1 skipped; Tests 10568 passed | 7 skipped. Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db src/server/lottery src/app/api/lottery` (local Postgres) — exit 0; Test Files 5 passed; Tests 169 passed.

### Attempt-1 issue
- Issue 1 (hint wording) — fixed. `src/ui/copy/gaming.ts:51-52` `average(n, price)` renders "On average about N cookies per ticket go back to players as 2-digit prizes (price P)." followed by the existing "The jackpot is extra." span, matching GAM-01 / OQ-299. `src/ui/gaming/SiLoteriSection.tsx:149-153` passes the draft ticket price when valid, else the saved price. `GamingSettingsView.test.tsx` asserts "(price 10)" by default, "(price 25)" after a valid edit, and "(price 10)" when the draft price is "abc"; green. Screenshots `gaming-prize-default.png` (12.4, price 10) and `gaming-prize-edited.png` (200 + price 25 → 24.9, price 25) re-taken and checked.

### Acceptance criteria
- [x] Admin saves 0, 100, 10,000; 10,001, -1, 1.5 → 422 `invalid_settings` naming the field — unchanged from attempt 1, tests green.
- [x] Audited old/new; applies from the next draw — unchanged, `admin-settings.db.test.ts` green.
- [x] Hint shows 12.4 for 100 with the ticket price and updates as values change — evidence above.
- [x] Org-scoped (R6); non-Admin 403 from the auth wrapper — unchanged, tests green.
- [x] Public lottery settings include the prize — unchanged, `state.db.test.ts` green.

Scope: the rework touched only `src/ui/copy/gaming.ts`, `src/ui/gaming/SiLoteriSection.tsx`, `GamingSettingsView.test.tsx`, two screenshots and impl-log; all in the plan. No High path.

### Rules (CLAUDE.md)
No violations. D36 copy stays in `src/ui/copy/gaming.ts`; R1 layers green.

### Blockers from review agents
None. `security-review.md` reports no 🔴 or 🟡 findings.

### Nits (do not block)
- Still open from attempt 1: dangling `aria-describedby` on the prize field when the hint is hidden (`SiLoteriSection.tsx:138`); `lottery-api.ts:72` types a possibly-missing `twoDigitPrize` as `number` (SIM-238 should default it).

### Follow-ups (out of scope)
- None.
