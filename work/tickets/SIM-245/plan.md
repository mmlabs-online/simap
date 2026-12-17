Status: READY

# Plan — SIM-245: Gaming settings: SiLoteri draw interval as hours + minutes (GAM-01, PTS-13, D222)

Fast lane: no consult. Depends on SIM-244 (merged): `saveLotterySettings(pool, scope, actorSub, put, intervalMinutes)` already writes `draw_interval_minutes` (and hours only for old allowed values) and the route passes `intervalHours * 60` (`src/app/api/lottery/settings/route.ts:49-55`). SIM-245 only switches the input, read side and UI.

## Scope summary
Spec `docs/spec-v1.md` GAM-01 (3448–3453):
> "**draw interval** as two number fields **hours** (0–24) and **minutes** (0–59) (D222; default 4 h 0 min; total at least 1 minute and at most 24 hours, so 24 h only with 0 min; anything else 422 `invalid_settings` with field `drawInterval` [...]), with a hint under the fields that names the sales close: "Sales close 10 seconds before each draw" under 10 minutes, else "Sales close 1 minute before each draw", and, under 10 minutes, "Every member who buys gets a result message after each draw" (OQ-326)"

GAM-01 audit and public values (3477–3480): "Every save writes one audit row (SYS-03) with old and new values (OQ-279). Any member may read the public values [...]. The interval is shown to players as "every 4 hours", "every hour", "every 90 minutes" (under 2 hours and not whole), "every 5 minutes", "every minute", or "every 2 h 30 min" (2 hours or more and not whole) (D222, OQ-325)."

PTS-13 (3173–3176): "a draw every 4 hours; [...] the interval in the GAM-01 player wording, e.g. "every minute", "every 90 minutes", D222). Read from the public lottery settings (GAM-01)."

OQ-322 (accepted): "The public API adds `intervalMinutes` next to `intervalHours` until the contract." Ticket: "`intervalHours` kept until SIM-247". Ticket scope bullets 1–5 (admin read/write in minutes, two fields + hint, public `intervalMinutes`, wording helper, copy in `src/ui/copy/`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | 0 h 0 min and 24 h 1 min are refused with field `drawInterval`; 0 h 1 min and 24 h 0 min save | `lottery-settings.test.ts › intervalMinutes 0, 1441 → field drawInterval; 1, 1440, 90 ok`; `route.test.ts › 422 invalid_settings field drawInterval`; `gaming-state.test.ts › 0 h 0 min and 24 h 1 min are invalid; 0 h 1 min and 24 h 0 min give 1 and 1440`; `admin-settings.db.test.ts › saves 1 minute and 1440 minutes` (CI `pnpm test:db`) |
| 2 | Hint switches between the 10-second and 1-minute text at 10 minutes; notification note only under 10 minutes | `interval.test.ts › hint: 1 and 9 min → 10 s + note; 10, 90, 240 min → 1 min, no note`; `GamingSettingsView.test.tsx › hint under the interval fields follows the typed value`; screenshots |
| 3 | Wording helper returns OQ-325 forms for 1, 5, 60, 90, 150, 240 | `interval.test.ts › intervalWording`: 1 → "every minute", 5 → "every 5 minutes", 60 → "every hour", 90 → "every 90 minutes", 150 → "every 2 h 30 min", 240 → "every 4 hours" (also 120 → "every 2 hours", 119 → "every 119 minutes", 1440 → "every 24 hours") |
| 4 | Public settings expose `intervalMinutes`; `intervalHours` remains | `state.db.test.ts` (existing state DB test file, extend) `› settings has intervalHours and intervalMinutes`, minutes-only row (hours 4, minutes 90) gives 90; `cookie-rules-rows.test.ts` uses minutes |
| 5 | Admin GET returns `intervalMinutes`, audited on change | `admin-settings.db.test.ts › read returns intervalMinutes (minutes row and legacy hours-only row)`; `› audit changed.intervalMinutes {old,new}` |

All Checks green: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db` (CI).

## Ming verification after merge
- On the deployed Gaming page: set 1 h 30 min, save, see the status block and the Cookie rules page read "every 90 minutes". Set 0 h 1 min with SiLoteri on and see draws each minute (engine is SIM-244).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/interval.ts` (new) | Pure helpers: `INTERVAL_MIN = 1`, `INTERVAL_MAX = 1440`, `isValidIntervalMinutes(n)`, `splitMinutes(n) → {hours, minutes}`, `joinParts(hoursText, minutesText) → number \| null` (whole numbers, hours 0–24, minutes 0–59, total 1–1440), `intervalWording(minutes)`, `salesCloseHint(minutes) → {closeSeconds: 10 \| 60, notifyNote: boolean}` (uses `SHORT_INTERVAL_MINUTES` from `types.ts`) | Pure logic first; shared by validator, form, Cookie rules | No |
| `src/lib/lottery/interval.test.ts` (new) | Tests for the above | R5 | No |
| `src/lib/lottery/settings.ts` | `LotterySettings.intervalHours` → `intervalMinutes` (default 240); `LOTTERY_SETTINGS_COLUMNS.intervalMinutes = "interval_minutes"`; add exported `LOTTERY_SETTINGS_SELECT` (the column list with `coalesce(draw_interval_minutes, draw_interval_hours * 60)::int as interval_minutes`); `LotterySettingsField` `"intervalHours"` → `"drawInterval"`; remove `isLotteryInterval` and `effectiveIntervalMinutes` only if unused after the change (keep `legacyHoursFor`) | Admin read/write in minutes | No |
| `src/lib/lottery/settings.test.ts` | Adjust for removed helpers | R5 | No |
| `src/lib/lottery/types.ts` | `LotteryStateDto.settings` (line 110–115): add `intervalMinutes: number` next to `intervalHours` (comment: hours dropped in SIM-247) | Public settings | No |
| `src/lib/validate/lottery-settings.ts` | Six keys now `enabled, intervalMinutes, ...`; `intervalMinutes` must be a number (else 400 body error), integer 1–1440 else `{field: "drawInterval"}` | Scope bullet 1 | No |
| `src/lib/validate/lottery-settings.test.ts` | Rewrite the interval cases (lines 6, 25–32, 49–52, 78) | R5 | No |
| `src/app/api/lottery/settings/route.ts` | Line 49–55: pass `v.value.intervalMinutes` (drop `* 60`); doc comment says "six settings" | Switch input | No (`src/app/api/**` is not a High path) |
| `src/app/api/lottery/settings/route.test.ts` | PUT body uses `intervalMinutes`; 5th arg = minutes; 422 field `drawInterval` | Route wiring | No |
| `src/server/lottery/admin-settings.ts` | `COLS` → `LOTTERY_SETTINGS_SELECT` (lines 23–24, used at 32 and 95); drop the separate `oldMinutes` query and `effectiveIntervalMinutes` use (101–112): `before = old.intervalMinutes`, `intervalChanged = old.intervalMinutes !== put.intervalMinutes`; the generic `KEYS` diff now audits `intervalMinutes` (remove the manual `changed.intervalMinutes` line); signature `saveLotterySettings(pool, scope, actorSub, put)` using `put.intervalMinutes` (drop the 5th arg); update the doc comment | Scope bullet 1 (read + write + audit) | No (`src/server/lottery/**` is not a High path; area `security` review trigger still applies to `src/server/`) |
| `src/server/lottery/admin-settings.db.test.ts` | Update the helper (line ~49) to the 4-arg call and `intervalMinutes`; audit assertions: `intervalHours` key gone, `intervalMinutes` present; add 1 and 1440 saves, read of minutes row and hours-only row | DB test plan | No |
| `src/server/lottery/state.ts` | Select (line 52) adds `coalesce(ls.draw_interval_minutes, ls.draw_interval_hours * 60)::int as interval_minutes`; type at 42–48; DTO (255–260): `intervalMinutes: settings.interval_minutes ?? 240`, `intervalHours` unchanged | Public settings | No |
| `src/server/lottery/state.db.test.ts` (extend; if the state tests live elsewhere, the file that already asserts `settings.intervalHours`, found by grep) | Assert `intervalMinutes` | AC4 | No |
| `src/ui/gaming/gaming-state.ts` | `GamingDraft.intervalHours: number` → `intervalHours: string; intervalMinutes: string` (typed text, like the amounts); `formFromSettings` uses `splitMinutes`; `validateForm` sets `errors.drawInterval` via `joinParts`; `settingsFromForm` sends `intervalMinutes = joinParts(...)`; remove `intervalOptions` and the `LOTTERY_INTERVALS` import; add `intervalHint(draft)` using `salesCloseHint` (null when invalid) | Form model | No |
| `src/ui/gaming/gaming-state.test.ts` | Update fixtures (lines using `intervalHours`), add interval cases | R5 | No |
| `src/ui/gaming/gaming-api.ts` | `FIELDS` has `"drawInterval"` not `"intervalHours"`; `readView` requires `intervalMinutes` as a number (not `intervalHours`); `put` body sends `intervalMinutes` | Wire change | No |
| `src/ui/gaming/gaming-api.test.ts` | Follow the new shape (it uses `LOTTERY_SETTINGS_DEFAULTS`, so mostly the 422 field test) | R5 | No |
| `src/ui/gaming/SiLoteriSection.tsx` | Replace `IntervalField` (select, lines 99–104, 193–232) with `IntervalFields`: two number inputs "Hours" (0–24) and "Minutes" (0–59) in a `fieldset`/`legend` "Draw interval", shared error under it, and the hint `<p>` (sales-close line, plus note under 10 min) tied with `aria-describedby`; fix the error comparison (line 49–51: `drawInterval` has no draft key, so show it when `d.intervalHours`/`d.intervalMinutes` differ from saved); 390 px: the two fields side by side (`grid-cols-2`) | Scope bullet 2 | No |
| `src/ui/gaming/GamingSettingsView.test.tsx` | Interval fields render hours + minutes; hint follows typed value; error text; 24 h 1 min error | R5 | No |
| `src/ui/copy/gaming.ts` | `interval`: `label`, `hours`, `minutes`, `closeShort` "Sales close 10 seconds before each draw", `closeLong` "Sales close 1 minute before each draw", `notifyNote` "Every member who buys gets a result message after each draw"; `errors.drawInterval` "Enter 1 minute to 24 hours (hours 0–24, minutes 0–59)."; remove `errors.intervalHours` and `interval.option` | D36 | No |
| `src/ui/gaming/lottery-fixtures.ts` | Line 40: add `intervalMinutes: 240` | Type | No |
| `src/lib/lottery/panel.test.ts`, `src/lib/lottery/kiosk-view.test.ts` | Fixture `settings` add `intervalMinutes: 240` (lines 37, 69; 59) | Type | No |
| `src/ui/points/cookie-rules-rows.ts` | `LotteryRule = { intervalMinutes; ticketPrice }` (line 33); line 152 `c.lottery.interval(lottery.intervalMinutes)` | PTS-13 wording | No |
| `src/ui/copy/cookie-rules.ts` | Line 74: `interval: (m: number) => \`A draw ${intervalWording(m)}\`` | PTS-13 wording | No |
| `src/ui/points/cookie-rules-rows.test.ts` | Line 183–189: `intervalMinutes: 360` still reads "A draw every 6 hours"; add 90 and 1 minute cases | R5 | No |
| `src/ui/points/points-member-api.ts` | `readLotteryRule` (186–189): use `intervalMinutes` when an integer, else fall back to `intervalHours * 60` (a server still on the previous image), else `undefined` | Public read | No |
| `src/ui/points/points-member-api.test.ts` | Update the 3 `intervalHours` uses; add fallback case | R5 | No |
| `src/app/dev/gaming/GamingDemo.tsx` | Add a `?interval=` query (or a small preset switcher) so one page can show 4 h, 1 min, 90 min, and an invalid value; keep it dev-only | Screenshots | No |
| `work/tickets/SIM-245/screenshots/*.png` (new) | Committed screenshots | CLAUDE.md UI PR rule | No |

**High paths:** none. No file matches `db/migrations/**`, `**/*.sql`, `src/server/**/auth*`, `**/config.*`, `src/server/http/**`, `src/proxy.*`, deploy paths or `.env.example`. Area `api` has no consult here (fast lane); `security-ai-generated-code-auditor` still runs on `src/server/` changes per the review triggers.

## Data model / migration
None. Columns exist (SIM-243).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/lottery/settings` | — | `settings.intervalHours` replaced by `settings.intervalMinutes` (1–1440, from minutes else hours × 60) | unchanged | Admin |
| PUT | `/api/lottery/settings` | exactly six keys, `intervalMinutes` (integer 1–1440) instead of `intervalHours`; missing or non-number → 400 `invalid_request` | same as GET | 200, 400, 409 `points_off`, 422 `invalid_settings` with `field: "drawInterval"` (was `intervalHours`), 401/403 from the wrapper only | Admin |
| GET | `/api/lottery` (public state) | — | `settings` gets `intervalMinutes` beside `intervalHours` (unchanged meaning: the stored hours column) | unchanged | Member |

Breaking change for the Admin API only; its sole client is the Gaming page in the same image. A Gaming tab open across the deploy would get 400 on save until reloaded (accepted, see Assumptions).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `interval.test.ts › joinParts` "0","0" → null; "0","1" → 1; "24","0" → 1440; "24","1" → null; "1","60" → null; "25","0" → null; "", "5" → null (blank hours is invalid, not 0); "1.5","0" → null; "-1","5" → null | AC1, domain edges (empty/null) |
| `interval.test.ts › splitMinutes` 240 → 4/0; 90 → 1/30; 1440 → 24/0; 1 → 0/1 | Form default 4 h 0 min |
| `interval.test.ts › intervalWording` forms listed in AC3 plus 120, 119, 121 ("every 2 h 1 min"), 1440 | AC3 |
| `interval.test.ts › salesCloseHint` 1, 9 → 10 s + note; 10, 90, 240, 1440 → 60 s, no note | AC2 |
| `lottery-settings.test.ts › intervalMinutes` accepted 1, 90, 1440; refused 0, 1441, 1.5, −1 with field `drawInterval`; string → body error; old `intervalHours` key → body error | AC1 |
| `route.test.ts › PUT passes intervalMinutes as 5th/4th arg` and 422 field | Route |
| `gaming-state.test.ts › draft from settings 90 → "1","30"`; `settingsFromForm` sends minutes; errors on 0/0, 24/1, blank, 60 minutes; `isDirty` when only minutes change | AC1 |
| `GamingSettingsView.test.tsx › two fields, labelled, hint text 10 s under 10 min with note, 1 min at 10 min without note; field error shown for 0 h 0 min` | AC2 |
| `gaming-api.test.ts › 422 drawInterval field is passed through; PUT body has intervalMinutes` | Wire |
| `admin-settings.db.test.ts › saves 1 and 1440; audit changed.intervalMinutes; read returns minutes for both row kinds; no-op save writes no audit` | AC1, AC5 |
| `state.db.test.ts › public settings intervalMinutes next to intervalHours` | AC4 |
| `cookie-rules-rows.test.ts › 360 → "A draw every 6 hours"; 90 → "A draw every 90 minutes"; 1 → "A draw every minute"` | PTS-13 |
| `points-member-api.test.ts › readLotteryRule: minutes preferred; hours fallback × 60` | Rollout fallback |

## Approach
1. **Pure lib first** (`src/lib/lottery/interval.ts`, no React, no server). The wording strings are plain English constants in this module (it is the single source for the "every …" phrase, since both the Cookie rules copy and a panel line need the same text); `src/ui/copy/cookie-rules.ts` imports it (ui → lib is allowed by R1). `intervalWording(m)`: `m % 60 === 0` → `h === 1 ? "every hour" : "every ${h} hours"`; else `m < 120` → `m === 1 ? "every minute" : "every ${m} minutes"`; else `"every ${h} h ${mm} min"`. The ticket mentions `src/ui/copy/lottery.ts`; it is not edited here (no panel line, Assumption 1).
2. **Settings model** (`settings.ts`): rename the field to `intervalMinutes`; the column map value for it is the select alias, and one `LOTTERY_SETTINGS_SELECT` string builds the admin `select` so `lotterySettingsFromRow` keeps working unchanged. Check `grep LOTTERY_SETTINGS_COLUMNS` (only `admin-settings.ts`, `lottery-settings.ts`, `settings.ts`).
3. **Validator and route**: `validateLotterySettingsPut` checks `intervalMinutes` with `isValidIntervalMinutes`; failure → field `drawInterval`. Route passes `v.value`. R7: refusals stay before any write; no new 401/403.
4. **Server save/read** (`admin-settings.ts`): `saveLotterySettings` uses `put.intervalMinutes`; old value from the same locked row select (`old.intervalMinutes`), so there is one query less. Anchor logic (`anchorOnSave`) and `legacyHoursFor` stay as SIM-244 left them. Audit gets `intervalMinutes` through the generic diff (the old `intervalHours` audit key disappears; recorded in Assumptions).
5. **Public state** (`state.ts`): add `interval_minutes` to the existing select; both fields in the DTO.
6. **Gaming UI**: draft holds typed text for hours and minutes (so "" and "7" are representable); `IntervalFields` is two `NumberField`-style inputs (reuse `NumberField` from `PointsSettingsView` if it can take `min`/`max`/label; else a local input with the same classes). The hint appears whenever the draft interval is valid and updates as the Admin types; invalid → error under the fieldset instead. Keyboard and labels: `fieldset` + `legend`, each input has its own `label`; hint and error linked with `aria-describedby`. 390 px: the two inputs stay in one row. UI copy only in `src/ui/copy/gaming.ts` (D36).
7. **Cookie rules page**: `readLotteryRule` reads `intervalMinutes` (fallback hours × 60); row detail uses `intervalWording`.
8. **Screenshots** (CLAUDE.md UI rule): extend `/dev/gaming` with presets, run `pnpm dev`, and with Playwright (`require('playwright')`, preinstalled Chromium, deviceScaleFactor 2) capture into `work/tickets/SIM-245/screenshots/`: `gaming-interval-default.png` (4 h 0 min, "Sales close 1 minute before each draw"), `gaming-interval-1min.png` (0 h 1 min, 10-second hint plus the result-message note), `gaming-interval-90min.png` (1 h 30 min), `gaming-interval-error.png` (24 h 1 min, field error), and one 390 px wide shot of the default. PR body links them with `?raw=true` blob URLs. Stop the dev server afterwards.
9. **Rules**: R1 (lib pure, UI imports only lib; `import "server-only"` kept in server files), R2 no schema change, R3 nothing new, R6 queries stay `orgQuery`-scoped, R7 as above, R4 engine/kiosk untouched.

## Specialist input used
None (fast lane, no consult).

## Assumptions
1. **Panel rule line has no interval today.** The rule line under the jackpot (spec 3640) reads "Match all 3 digits in any order: share the jackpot. Match 2: +N cookies." and no code in `src/ui/gaming/` shows an interval to players. The ticket says the wording helper is "used on the Cookie rules page and the panel rule line"; this plan wires only the Cookie rules page and exports the helper, and does not add an interval to the panel text (the spec's panel line does not contain one). If Ming wants "A draw every …" in the panel, that is a one-line follow-up.
2. **Admin PUT/GET shape changes** (`intervalHours` → `intervalMinutes`, error field `drawInterval`) instead of accepting both. The previous client in an open tab gets 400 until reload; acceptable for an Admin-only page. Alternative if rejected: accept either key in the validator.
3. Audit `changed` for the interval is now `intervalMinutes` only (SIM-244 plan assumption 5 said SIM-245 may drop `intervalHours`).
4. Blank hours or minutes text is invalid (not 0), so the Save button is disabled until both are filled; the defaults fill both ("4", "0").
5. Public `intervalHours` is the stored hours column and may be stale for a non-legacy minute value (e.g. 90 min leaves hours as it was); only `intervalMinutes` is authoritative. Removed in SIM-247.
6. Hotspots: SIM-246 (kiosk, BACKLOG) and SIM-247 touch `src/lib/lottery/types.ts` and `LotteryStateDto`; no IN_PROGRESS/REVIEW/DONE ticket edits these files today (SIM-244 is merged).
7. Size: roughly 400 changed lines, over half in tests and copy. If it runs well over, the Cookie rules page part (`cookie-rules-*`, `points-member-api*`) can move to a follow-up.

## Blocking questions
None.

## Split proposal
None. If the implementer goes over ~400 non-test lines, split off the Cookie rules page wording (assumption 7).
