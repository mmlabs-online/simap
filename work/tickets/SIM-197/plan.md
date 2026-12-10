Status: READY

# Plan — SIM-197: Configurations → Cookies: music prices

Batch 2026-12-10-6 (SIM-194..SIM-198). Fast lane (S, no consult). Builds on SIM-194 (schema), see Assumptions A1.

## Scope summary
- `docs/spec-v1.md` PTS-12 *Prices* (line 2411): "Configurations → Cookies gets a Music group with the upload, queue and
  skip prices (defaults 1, 1, 2; whole numbers 0–1000, 0 = free; out of range 422). Stored on the PointsSettings row (§4)
  by a forward-only expand migration (R2; OQ-199) … Every change is audited with the other settings (PTS-02). Any member
  may read the prices (public values, PTS-02)."
- PTS-02 (lines 2242-2243): "Points values are whole numbers 1–1000; out-of-range values are refused (422). A **Music**
  group sets the three music prices of PTS-12 (upload 1, queue 1, skip 2 by default; whole numbers 0–1000, 0 = free)."
  (2246-2247): "Every settings change writes one audit row with old and new values (SYS-03). Any member may read whether points
  are on and the public values …; only an Admin changes them (SYS-01)."
- D182 decision 8 (spec line 2408): "The Admin sets the three prices on Configurations → Cookies (PTS-02): upload 1,
  queue 1, skip 2 by default; whole numbers 0–1000, 0 = free." D183: OQ-199 default (price columns on the settings row).
- Ticket scope: API reads and writes the three prices; one audit row per Save with old and new values; public read for
  members; a "Music" group with three number fields, 0 reads "free"; copy in `src/ui/copy/`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin saves the three prices; out-of-range or non-integer values are 422 with field errors. | `pnpm test`: `validate/points.test.ts › music prices: 0 and 1000 ok; -1, 1001, 1.5 -> points (422)`; `admin-points-routes.test.ts › PUT music price out of range -> 422 validation`. `pnpm test:db`: `settings-write.db.test.ts › saves the three music prices and reads them back`. UI field errors: `points-state.test.ts › validateForm: music prices 0..1000, "1.5" and "-1" and "" give a field error`. |
| 2 | Each Save writes one audit row with old and new values. | `pnpm test:db`: `settings-write.db.test.ts › one Save that changes the three prices writes one points.settings_update row whose meta.changed holds musicUploadPrice/musicQueuePrice/musicSkipPrice with old and new`. The write path is the existing generic loop over `POINTS_SETTINGS_COLUMNS` (`settings-write.ts:72-74`), so no new audit code is needed; the test proves it. |
| 3 | Members read the prices through the public settings read; Managers and Users cannot change them (wrapper 403). | `history.test.ts › toPublicSettings keeps the three music prices and still drops the grant limits`. `points-routes.test.ts › GET /api/points/settings as a user returns the prices`. `admin-points-routes.test.ts` existing 403 cases for user and manager on PUT now send the 19-key body (the route is unchanged, `tier: "admin"`). Client read: `points-member-api` test (the file next to it, or a new one) `settings(): a body with a missing or out-of-range price is rejected as unreadable`. |
| 4 | The page is keyboard operable, labelled, and works at 390 px. | Manual local run (`pnpm dev`): Tab reaches the three fields in order, each has a visible `<label>` and the Music `<fieldset><legend>`; typing `0` shows "Free"; at 390 px the fields stack in one column (`grid-cols-1`, `sm:grid-cols-3`); an invalid value shows the error text and disables Save. `pnpm build` is green. |

## Ming verification after merge
- On the hosted app, as an Admin open Configurations → Cookies, change the three prices, Save, reload and see them kept;
  as a User, open `/api/points/settings` (or the lounge once SIM-198 is live) and see the new prices. Needs SIM-194's
  migration live first.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/settings.ts` | Add `musicUploadPrice`, `musicQueuePrice`, `musicSkipPrice` to `PointsSettings` (after `adminGrantCap`, lines 2-21), to `POINTS_DEFAULTS` (1, 1, 2; lines 24-41) and to `POINTS_SETTINGS_COLUMNS` (`music_upload_price`, `music_queue_price`, `music_skip_price`; lines 44-61). Add `export const MUSIC_PRICE_MIN = 0`, `MUSIC_PRICE_MAX = 1000`, `MUSIC_PRICE_KEYS = [...] as const` (like `CHECKIN_RULE_KEYS`, line 64). | Type, defaults, column map: the readers (`server/points/settings.ts:13`, `settings-write.ts:22,67`) and the audit loop all derive from the map | No |
| `src/lib/points/settings.test.ts` | Defaults test (lines 17-34) gets the three keys; defaults inside `[MUSIC_PRICE_MIN, MUSIC_PRICE_MAX]`. | R5 | No |
| `src/lib/points/history.ts` | No code change expected: `PointsPublicSettings`/`toPublicSettings` (lines 67-76) omit only the three grant limits, so the prices pass through. Add a one-line comment saying the prices are public (PTS-12). | AC3 | No |
| `src/lib/points/history.test.ts` | Extend `toPublicSettings` test (line 59): prices present, limits absent. | AC3, R5 | No |
| `src/lib/validate/points.ts` | Add the music keys as an optional group (all three or none, see Q1/A3) next to the check-in rule keys. Range check `inRange(v, MUSIC_PRICE_MIN, MUSIC_PRICE_MAX)` for each present price, failing with field `points` (422). Type `PointsSettingsPut` omits them from the required part. Update the doc comment (line 63: "14 legacy … or all 16"). | AC1 | No |
| `src/lib/validate/points.test.ts` | Update the key-set test (line 32-39: counts become 14, 16, 17, 19) and add the price range tests. | AC1, R5 | No |
| `src/server/points/settings-write.ts` | No logic change expected (`{ ...old, ...put }`, generic key loop, lines 71-82). Verify and, if needed, only touch the comment at line 70 ("Absent check-in rule keys") to say the price keys too. | AC2 | No |
| `src/server/points/settings-write.db.test.ts` | Add the save and audit tests. | AC1, AC2 | No |
| `src/app/api/points/settings/route.ts` | No change (returns `toPublicSettings`). Covered by a test. | AC3 | No |
| `src/app/api/points/points-routes.test.ts` | Add: public GET returns the prices. | AC3 | No |
| `src/app/api/admin/points/admin-points-routes.test.ts` | Valid body now has 19 keys; add the 422 price case; user and manager still 403. | AC1, AC3 | No |
| `src/ui/points/points-member-api.ts` | `readSettings` (line 54-55): besides `enabled`, require the three price fields to be integers in 0–1000 (use `MUSIC_PRICE_*` from `@/lib/points/settings`); otherwise `undefined` (unreadable). | SIM-198 frontend consult asks for it; AC3 | No |
| `src/ui/points/points-api.ts` | No code change: `readSettings` (lines 27-37) loops over `POINTS_SETTINGS_COLUMNS`, so the three number keys are required from the Admin GET. Confirm. | AC1 | No |
| `src/ui/points/points-state.ts` | `BOUNDS` (lines 48-59, typed `Record<NumberKey, …>`) gets three entries `[MUSIC_PRICE_MIN, MUSIC_PRICE_MAX]`. Add pure `musicPriceIsFree(text: string): boolean` (trimmed text is `0`). `settingsFromForm` already loops over the column map. | AC1, AC4 | No |
| `src/ui/points/points-state.test.ts` | Form tests for the three fields, the "free" helper, and `settingsFromForm` carrying the prices. | R5 | No |
| `src/ui/points/PointsSettingsView.tsx` | New `<Group title={pointsCopy.sections.music}>` after the kudos group (line 193), before limits: a note, then `grid grid-cols-1 gap-4 sm:grid-cols-3` with `number("musicUploadPrice", …)`, queue, skip. For each field the hint is `pointsCopy.music.free` when `musicPriceIsFree(d[key])`, else the normal hint. No other change. | AC4 | No |
| `src/ui/copy/points.ts` | `sections.music: "Music"`; `music: { note, upload/queue/skip: { label, hint }, free: "Free" }`; `errors.whole` is reused. Defaults: labels "Upload price", "Queue price", "Skip price"; note "Cookies a member pays in the lounge. Only while cookies are on. 0 means free."; free hint "Free: no cookies are charged." | Ticket scope, D36 | No |
| `src/server/points/points.db.test.ts` | Remove the temporary exclusion of `music_upload_price`/`music_queue_price`/`music_skip_price` that SIM-194 added in the column-map test (SIM-194 plan lines 344-356 of the file) so the test compares every column to the map again. | A2 | No |
| `scripts/schema-check.mjs` | Only if it compares the settings column list to `POINTS_SETTINGS_COLUMNS`: check by grep for `checkin_early_points`; otherwise no change. | AC5-style drift guard | No |

No migration, no new endpoint. No file here matches a High path in `loop.config.md` (no `db/migrations/**`, no auth wrapper
change). Gate: none (as the ticket says).

## Data model / migration
None. The three columns come from SIM-194 (`20261211120000_points_music_costs.sql`): `music_upload_price`,
`music_queue_price`, `music_skip_price`, integer not null, defaults 1/1/2, check `points_settings_music_prices_check`
(0–1000). This ticket never writes a migration.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/settings` | none | public settings: the existing fields plus `musicUploadPrice`, `musicQueuePrice`, `musicSkipPrice` (grant limits still omitted) | 200 always; 401/403/503 from the wrapper | any member (`tier: "user"`) |
| GET | `/api/admin/points/settings` | none | `{ settings, updatedAt, updatedBy }`, settings now include the three prices | 200; wrapper codes | Admin |
| PUT | `/api/admin/points/settings` | the settings keys: 14 legacy, or +2 check-in keys, or +3 price keys, or all 19 (see Q1); the price keys are all-or-none | the same view as GET | 200; 400 `validation` for shape or type; 422 `validation` field `points` for a price outside 0–1000 or not an integer; wrapper 401/403 before any write (R7) | Admin |

Audit: the existing `points.settings_update` row, `meta.changed` gets the price keys with `{ old, new }` (SYS-03). One row
per Save, none when nothing changed.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `settings.test.ts › POINTS_DEFAULTS equal the spec values` (extended), `every default lies inside its bound` | Defaults 1/1/2, range constants |
| `settings.test.ts › pointsSettingsFromRow maps every snake column` (existing, now covers the 3 new columns) | Column map |
| `validate/points.test.ts › music prices: 0 and 1000 accepted; -1, 1001, 1.5, NaN-like -> points` | AC1 (edge cases: bounds 0 and 1000, non-integer, negative) |
| `validate/points.test.ts › music prices: a non-number value -> body; one or two price keys -> body; the 14, 16, 17 and 19 key sets ok` | Strict shape |
| `validate/points.test.ts › check-in rule keys` (updated counts) | No regression |
| `history.test.ts › toPublicSettings keeps the prices, drops the limits` | AC3 |
| `points-state.test.ts › validateForm / settingsFromForm / musicPriceIsFree` | AC1, AC4 (0 reads "free") |
| `points-member-api` test › `settings()` rejects a body with a missing, fractional or out-of-range price | SIM-198 ask |
| `points-routes.test.ts › GET /api/points/settings returns the prices to a user` | AC3 |
| `admin-points-routes.test.ts › PUT price 1001 -> 422; user and manager PUT -> 403 before any write` | AC1, AC3, R7 |
| `settings-write.db.test.ts › saves the three prices, read-back equals; a price out of range never reaches the DB (422 earlier) ` and `› one audit row with old and new for the three prices; a Save with no change writes none` | AC1, AC2 |
| `points.db.test.ts › insert (org_id) returning *: columns equal the column map` (exclusion removed) | A2; fails if the map misses a column |

## Approach
1. Lib: add the keys, defaults, columns and constants in `settings.ts`. Typecheck now lists every place that builds a
   full `PointsSettings` (tests and fixtures using literals); fix those with the three values.
2. Validator: price keys as an optional all-or-none group, range check to field `points`. The shared server functions
   need no change: they derive from the column map, so the Admin read, the write and the audit pick the prices up.
3. Public read: `toPublicSettings` already passes them; harden `points-member-api.ts` `readSettings`.
4. UI: bounds, free helper, Music group, copy. Copy lives in `src/ui/copy/points.ts` (D36). Keep the existing
   `NumberField` (label, hint, error, described-by) so labelling and keyboard behaviour match the other groups.
5. Remove the SIM-194 test exclusion. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`,
   `pnpm build`, and `pnpm test:db` against the local compose DB (needs SIM-194's migration on the branch base).
- R1: `lib` stays pure; `ui` imports only lib and copy; the API route is unchanged. R2: no schema change. R6: the
  queries already scope by `org_id` through `orgQuery`; no cross-org read. R7: the 422 comes from the validator after the
  wrapper, before any write. R3: no config. R4: charging and the lounge panel stay out (SIM-195, 196, 198).

## Specialist input used
None (fast lane, no consults). The SIM-198 frontend consult request (public settings read validates the price fields in
`points-member-api.ts` `readSettings`) is adopted.

## Assumptions
- A1. **Builds on SIM-194** (plan at `/tmp/claude-0/s/530852725506/scratchpad/SIM-194-plan.md`, not merged). SIM-197 is
  planned and implemented only after SIM-194 is on its base. It relies on the columns `music_upload_price`,
  `music_queue_price`, `music_skip_price` (defaults 1, 1, 2; check 0–1000, constraint `points_settings_music_prices_check`).
- A2. SIM-194 adds a temporary exclusion of these three columns in the `points.db.test.ts` column-map test (its plan A2,
  "mapped by SIM-197"). SIM-197 removes the exclusion in the same change that adds the keys to the map.
- A3. Settings key names (camelCase): `musicUploadPrice`, `musicQueuePrice`, `musicSkipPrice`. SIM-198 and the later
  charging tickets read these names.
- A4. The price validation range is its own pair of constants (0–1000), not `POINTS_VALUE_MIN` (1), because 0 = free.
- A5. Hotspots (same batch, not yet IN_PROGRESS/REVIEW/DONE on the board): `src/lib/points/settings.ts` and
  `points.db.test.ts` (SIM-194, A2), `src/ui/copy/points.ts` (SIM-194 adds history labels; SIM-198 adds panel copy),
  `src/ui/points/points-member-api.ts` (SIM-198 builds on the validated read). Expect rebases; SIM-197 runs after SIM-194.
- A6. Public read: the prices are public to every member of the org in `/api/points/settings` even while points are off
  (the route always returns 200, PTS-02); the lounge shows them only when points are on (SIM-198).
- A7. Size: about 120 lines of code plus about 200 lines of tests. One cycle, no split.

## Blocking questions
None block the plan. Question for Ming (the plan follows the default if he does not answer):
1. **PUT shape for previous clients.** (a) The three price keys are optional as a group, like the two check-in keys of
   SIM-191: an old browser tab that sends 14 or 16 keys still saves, and the stored prices stay. (b) Required: a PUT
   must send all 19 keys, an old tab gets 400 until it reloads. **Default: (a)**, because the previous image must keep
   working during a deploy (R2 spirit) and a stale tab must not silently fail.

## Split proposal
None.
