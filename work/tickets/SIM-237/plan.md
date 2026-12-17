Status: READY

# Plan — SIM-237: Gaming settings: SiLoteri 2-digit prize with payout hint (GAM-01, D219)

## Scope summary
From ticket.md `## Scope`:
- "Admin settings read/write: 2-digit prize field, whole number 0–10,000, else 422 `invalid_settings` with the field; audited like the other fields; no change = no audit row."
- "Gaming page field with copy in `src/ui/copy/gaming.ts`; hint under it: "On average about N cookies per ticket" (N = 0.12447 × prize, one decimal) plus "The jackpot is extra" (OQ-299); 0 = no 2-digit prize."
- "Public lottery settings include the 2-digit prize (for the panel and rules page)."
- Out of scope: settlement use (SIM-236, merged), player UI (SIM-238).

The DB column `lottery_settings.two_digit_prize integer not null default 100 check (0..10000)` already exists (SIM-234, `db/migrations/20261217160000_lottery_any_order.sql:30-32`), and `TWO_DIGIT_PRIZE_MAX = 10_000` is in `src/lib/lottery/types.ts:19`. No schema change.

Design: add `twoDigitPrize` as a sixth key of `LotterySettings`. Because `KEYS`/`COLS` in `admin-settings.ts` and `LOTTERY_SETTINGS_COLUMNS` drive the read, the diff and the audit, the read and audit follow from adding the column mapping. The upsert SQL and the validator's exact-key check are hand-written and must be edited.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Admin saves 0, 100 and 10,000; 10,001, -1 and 1.5 → 422 `invalid_settings` naming the field | `lottery-settings.test.ts` › accepts 0/100/10000 and rejects 10001/-1/1.5/"5"/NaN with `{kind:"field", field:"twoDigitPrize"}` (non-number type = body error, like the other numbers); `route.test.ts` › PUT 10001 → 422 `{error:{code:"invalid_settings",field:"twoDigitPrize"}}`; `admin-settings.db.test.ts` › saves 0, 100, 10000 and reads them back |
| 2 | Audited with old and new values; applies from next draw (open draw keeps its snapshot) | `admin-settings.db.test.ts` › changing the prize writes one `lottery.settings_update` audit row whose `meta.changed.twoDigitPrize` is `{old:100,new:250}`; saving the same value writes no row; the open draw's `lottery_draws.two_digit_prize` is unchanged after the save (the settlement copy is SIM-235/236) |
| 3 | Hint shows 12.4 for 100 and updates as the value changes | `two-digit.test.ts` (lib) › 100 → "12.4", 0 → "0.0", 10000 → "1244.7"; `SiLoteriSection`/`GamingSettingsView.test.tsx` › typing 200 changes the hint to "24.9"; invalid text hides the figure; screenshot (step 8) |
| 4 | Org-scoped (R6); non-Admin gets 403 from the auth wrapper | `route.test.ts` › existing non-Admin 403 and org-scoped cases still pass with the six-key body; `admin-settings.db.test.ts` › org B's setting is untouched by org A's save |
| 5 | Public lottery settings include the prize | `state.db.test.ts` › `GET` lottery state `settings.twoDigitPrize` is 100 by default and follows the saved value; no row → 100 |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/settings.ts` | add `twoDigitPrize: number` to `LotterySettings`, `LOTTERY_SETTINGS_COLUMNS` (`two_digit_prize`), `LOTTERY_SETTINGS_DEFAULTS` (100), `LOTTERY_RANGES.twoDigitPrize = [0, TWO_DIGIT_PRIZE_MAX]`, field union `LotterySettingsField` | settings model, ranges, defaults (lines 4-36) | no |
| `src/lib/lottery/two-digit.ts` (new) | `TWO_DIGIT_EXPECTED_PER_COOKIE = 0.12447`; `expectedCookiesPerTicket(prize): string` (one decimal, `toFixed(1)`) | pure hint maths, unit-testable | no |
| `src/lib/lottery/two-digit.test.ts` (new) | hint formatting tests | rule 6 | no |
| `src/lib/validate/lottery-settings.ts` | require sixth key, `typeof` number check, `inRange` → field `twoDigitPrize`; include in value; update doc comment "five" → "six" (lines 19-50) | validator | no |
| `src/lib/validate/lottery-settings.test.ts` | extend with the new key and ranges | tests | no |
| `src/server/lottery/admin-settings.ts` | upsert SQL: add `two_digit_prize` to insert columns, select list, `on conflict` set, and `$8` param (lines 96-115); comment "five" → "six" | write path; read/diff/audit come from `LOTTERY_SETTINGS_COLUMNS` | no (imports `@/server/http/org-scope` but does not edit it) |
| `src/server/lottery/admin-settings.db.test.ts` | prize save, audit meta, no-change no-audit, open-draw snapshot, org isolation | DB tests | no |
| `src/server/lottery/state.ts` | add `ls.two_digit_prize` to the select (line ~51) and its row type (~44); `settings.twoDigitPrize: settings.two_digit_prize ?? 100` (line ~254) | public settings | no |
| `src/lib/lottery/types.ts` | `LotteryStateDto.settings` gains `twoDigitPrize: number` (line 106) | public DTO type | no |
| `src/server/lottery/state.db.test.ts` | assert `settings.twoDigitPrize` | tests | no |
| `src/ui/gaming/lottery-api.ts` | accept optional/number `twoDigitPrize` in the state reader (line ~70); keep tolerant of a missing key during rollout | client reader | no |
| `src/ui/gaming/lottery-fixtures.ts` | add `twoDigitPrize: 100` to the fixture settings (line 40) | typecheck | no |
| `src/ui/gaming/gaming-api.ts` | `FIELDS` gets `"twoDigitPrize"` (line 13); `readView` checks and returns it (lines 36-82); `put` body includes it (133-139) | client API | no |
| `src/ui/gaming/gaming-api.test.ts` | six-key view/body, 422 field `twoDigitPrize` | tests | no |
| `src/ui/gaming/gaming-state.ts` | `GamingDraft.twoDigitPrize: string`; `formFromSettings`, `validateForm` (error `gamingCopy.errors.twoDigitPrize`), `settingsFromForm` | form state | no |
| `src/ui/gaming/gaming-state.test.ts` | tests for the new field | tests | no |
| `src/ui/gaming/SiLoteriSection.tsx` | new `NumberField` in a "2-digit prize" Group (after Jackpot group, ~line 127) with the hint line below it: `gamingCopy.twoDigit.hint(...)` + "The jackpot is extra"; hidden figure when the draft is invalid | UI | no |
| `src/ui/gaming/GamingSettingsView.test.tsx` | field renders, hint 12.4 for 100, updates on change | tests | no |
| `src/ui/copy/gaming.ts` | `sections.twoDigit`, `twoDigit.label/hint/average(n)/jackpotExtra/none` and `errors.twoDigitPrize` ("Enter a whole number from 0 to 10,000.") | UI copy rule (D36) | no |
| `src/app/dev/gaming/page.tsx` + small client component `GamingDemo.tsx` (new) | dev-only (`NODE_ENV !== "development"` → `notFound()`, like `src/app/dev/shell/page.tsx`) stateful demo of `GamingSettingsView` using `initialForm`/`setField` from `gaming-state` with fixture data, no sign-in or DB | needed to take the screenshot (CLAUDE.md UI rule); pages → ui, lib only (R1) | no |
| `work/tickets/SIM-237/screenshots/*.png` (new) | committed screenshots | CLAUDE.md UI PR rule | no |
| `src/app/api/lottery/settings/route.ts` / `route.test.ts` | no code change expected (generic validator). Extend `route.test.ts` bodies to six keys | tests | no (`src/server/http` not touched) |

No file matches a High path (`db/migrations`, `src/server/http`, `**/config.*`).

## Data model / migration
None. Column and check constraint exist (SIM-234). `scripts/schema-check.mjs` already covers them.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/lottery/settings` | none | `LotteryAdminView`, `settings` gains `twoDigitPrize` | 200, 401/403 from the wrapper | Admin |
| PUT | `/api/lottery/settings` | exactly six keys incl. `twoDigitPrize` integer 0–10,000 | updated `LotteryAdminView` | 200; 422 `invalid_settings` with `field: "twoDigitPrize"` (or `body` error for a wrong shape/type); 409 `points_off` as today | Admin |
| GET | lottery state (public to members) | none | `settings.twoDigitPrize` added | unchanged | member |

Compatibility: the PUT now requires the sixth key (exact-key check). Client and server ship together in one image (D1), so no mixed-version window except a stale open tab, which gets a 422 body error and reloads; accepted.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/lottery/two-digit.test.ts` › one decimal: 100→"12.4", 0→"0.0", 10000→"1244.7", 1→"0.1" | hint formatting |
| `src/lib/validate/lottery-settings.test.ts` › twoDigitPrize 0/100/10000 ok; 10001, -1, 1.5 → field `twoDigitPrize`; string/missing key → body | validator ranges |
| `src/ui/gaming/gaming-state.test.ts` › draft ↔ settings round trip; "", "1.5", "-1", "10001", "abc" give an error; "0" and "10000" valid | form logic |
| `src/ui/gaming/gaming-api.test.ts` › view and PUT body carry the prize; 422 field maps | client API |
| `src/ui/gaming/GamingSettingsView.test.tsx` › hint shows 12.4 for 100, updates to 24.9 for 200; 0 reads as no 2-digit prize | UI |
| `src/app/api/lottery/settings/route.test.ts` › 422 field `twoDigitPrize` for 10001; 403 for non-Admin | route |
| `src/server/lottery/admin-settings.db.test.ts` › save 0/100/10000; audit old/new; no change = no audit row; open draw snapshot unchanged; org isolation | DB, audit, R6 |
| `src/server/lottery/state.db.test.ts` › public `settings.twoDigitPrize` default and saved | public DTO |

Run: `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`, `pnpm test:db src/server/lottery/admin-settings.db.test.ts src/server/lottery/state.db.test.ts`.

## Approach
1. Lib first: `settings.ts` (type, column map, default, range, field union), `two-digit.ts` + test, validator + test.
2. Server: edit the upsert in `admin-settings.ts` (the only hand-written column list); confirm the `changed` diff picks the new key up automatically; add the column to `state.ts` and the DTO type. DB tests. R6: all queries keep `orgQuery` scope; no 401/403 from the handler (R7 unchanged).
3. Client API and state: `gaming-api.ts`, `gaming-state.ts`, `lottery-api.ts`, fixture, tests.
4. UI: copy first (`src/ui/copy/gaming.ts`), then `SiLoteriSection.tsx` field and hint. Hint text: `On average about ${expectedCookiesPerTicket(prize)} cookies per ticket.` and a second line `The jackpot is extra.`; for 0 show "No 2-digit prize. Only the jackpot pays." (copy to be confirmed in review; non-blocking). Hint computed from the draft, so it updates as the user types; shown only when the draft passes validation.
5. Stale-comment sweep: "five settings" in `admin-settings.ts`, validator and `gaming-state.ts` comments.
6. Dev demo page `src/app/dev/gaming/page.tsx` (+ client wrapper) so the Gaming view renders without sign-in or DB.
7. Run the checks above.
8. Screenshots (CLAUDE.md UI rule): start `pnpm dev`, open `/dev/gaming`, with Playwright (`require('playwright')`, preinstalled Chromium) capture (a) the default state with the hint "12.4" for 100, (b) after typing 200 (hint 24.9), (c) an invalid value (10001) showing the field error. Save under `work/tickets/SIM-237/screenshots/` (e.g. `gaming-prize-default.png`, `gaming-prize-edited.png`, `gaming-prize-error.png`); the PR body links them with `?raw=true` blob URLs.

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- "Public lottery settings" means `LotteryStateDto.settings` built in `src/server/lottery/state.ts` (the member panel and rules page source); the Admin view already carries it via `LotterySettings`.
- Settlement already copies the prize into new draws (SIM-235/236, merged), so "applies from the next draw" needs only a test that saving does not touch the open draw.
- The 0.12447 factor lives in `src/lib/lottery/two-digit.ts` as a named constant (spec OQ-299 value); it is a display estimate, not used for payouts.
- Hotspots: `src/ui/gaming/*`, `src/ui/copy/gaming.ts`, `src/lib/lottery/types.ts` and `state.ts` are also touched by SIM-238 (player UI); expect a rebase if SIM-238 is open. SIM-234/235/236 are merged, so no other open conflict is known.
- Empty-prize (0) hint copy wording is my proposal.

## Blocking questions
None

## Split proposal
None. Estimated about 300 changed lines including tests, one implement/review cycle.
