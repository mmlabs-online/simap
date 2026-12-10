Status: READY

# Plan — SIM-191: First check-in rule: schema and API

## Scope summary
- `docs/spec-v1.md` PTS-04 (lines 2235-2243): "the first check-in of a UTC+7 work date earns the rule's points whatever
  the time, source `checkin`, ref = work date. It is its own rule with its own on/off and points (default off for every
  org, 2 points when turned on, OQ-190). An early first check-in writes this row **and** the early row below: two ledger
  rows, one per rule, each reversible on its own (OQ-191). Self and provider check-ins both count; a reopen or a later
  check-in the same day never pays; turning the rule on pays no past days (OQ-192). The same privacy rule as the early
  rule applies: the row stores only the work date, the API never returns the check-in time with points data, and no list
  shows who checked in (OQ-193). Needs a forward-only expand migration (R2): the `checkin` ledger source and the rule's
  on/off and points settings columns."
- PTS-04 early rule (line 2244): the early rule "pays on its own even when the first check-in rule is off".
- PRE check-in (line 1505): "While points are on, the first check-in of the work date (self or provider, PRE-04) runs
  the PTS-04 first check-in rule (D180) and early check-in rule in the same transaction; a reopen (D81) or move never
  pays again."
- PTS-02 data model (line 163): PointsSettings has "per auto rule (first check-in `checkin` (D180, OQ-190), early
  check-in, ...): on/off and points".
- OQ-190 (3158): off for every org (existing and new), 2 points, "range 1–1000 like every rule".
- OQ-191 (3162): two rows, both ref = work date; "Existing `checkin_early` rows are not changed or split."
- OQ-192 (3166): first check-in of the UTC+7 work date only; self and provider; no back-fill; deactivated member earns
  nothing.
- OQ-193 (3170): rows carry the work date only, never the time; no list, report, export or Dashboard figure of who
  checked in.
- D181 (decisions, spec 3187): OQ-186 to OQ-193 answered with their defaults.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Rule on: first check-in of a day writes one `checkin` row (ref = work date); an early one writes `checkin` and `checkin_early`; a second check-in that day writes nothing | `pnpm test:db` › `src/server/points/auto.db.test.ts` › describe "first check-in rule" (cases a-h below) |
| 2 | Rule off (default) → behaviour unchanged | Existing `auto.db.test.ts` early-rule cases stay green untouched (they run with the new default `checkin_on = false`); new case "rule off: early check-in writes only checkin_early"; `points.db.test.ts` defaults test |
| 3 | Settings API reads/writes `checkinOn`/`checkinPoints` in range; org-scoped (R6); auth codes only from the wrapper (R7) | `src/lib/validate/points.test.ts` (16-key, 14-key, 15-key, ranges); `src/app/api/admin/points/admin-points-routes.test.ts` (400/422/200 bodies); `src/server/points/settings-write.db.test.ts` (keep-stored-values, org scoping, audit diff); `pnpm schema:check` (DB range check); route file unchanged (no new 401/403) |
| 4 | No API, list or report exposes check-in times or who checked in; history rows carry the date only | `src/lib/points/history.test.ts` (`checkin` → `createdAt: null`, `date` = work date); `src/server/points/history.db.test.ts` (own history of a `checkin` row: no `createdAt`, `date` = work date, no `ref` key); `auto.db.test.ts` asserts `created_at` = start of the work date for the `checkin` row; reviewer greps the diff for `checked_in_at` in `src/app/api/points/**` and `src/server/points/**` (none) |
| 5 | Previous image keeps working on the widened schema (expand only) | Migration review: only drop+add of a superset check, `add column ... not null default`, a new check; `pnpm migrate:smoke`; `pnpm schema:check`; the old 14-key PUT body still accepted (validator test) |

All checks: `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`, `pnpm migrate:smoke`, `pnpm schema:check`, `pnpm test:db`.

## Ming verification after merge
- After deploy to a dev or staging org: turn the rule on through `PUT /api/admin/points/settings` (the toggle UI ships in
  SIM-192), check in before and after the cutoff on two days, and confirm the history shows the right rows with dates
  only. Optional: roll back to the previous image once and confirm its history still renders (unknown source label).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261211110000_points_checkin_rule.sql` | New: widen `points_ledger_source_check` (+`checkin`), add `points_settings.checkin_on`, `checkin_points`, new `points_settings_checkin_points_check` | Schema (R2) | **High** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | New bullet after the Kudos entry (line 312-324) | Migration log convention | **High** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | Section 33 (~3402-3712): new constraint in `wantConstraints` (3457-3475), defaults (3684-3695), range refusals (3700-3712), `checkin` insert / pair / duplicate / reversal cases (near 3506, 3540-3550) | Scripted real-schema check | no |
| `src/lib/points/sources.ts` | Add `"checkin"` first in `POINTS_SOURCES` (same order as the new check); add `WORK_DATE_SOURCES = ["checkin", "checkin_early"]` and `isWorkDateSource()` | Source list mirrors the check; one list for history SQL and TS | no |
| `src/lib/points/sources.test.ts` | Line 7: read the new migration file (the latest definition of the check) | Keeps the mirror test true | no |
| `src/lib/points/settings.ts` | `checkinOn`, `checkinPoints` in `PointsSettings` (2-18), `POINTS_DEFAULTS` (false, 2) (21-36), `POINTS_SETTINGS_COLUMNS` (39-54); export `CHECKIN_RULE_KEYS` | Contract | no |
| `src/lib/points/settings.test.ts` | Defaults test (16-33) gets the two keys | Defaults changed | no |
| `src/lib/points/auto.ts` | `AUTO_SOURCES` + `"checkin"` (line 5); `AUTO_RULES.checkin = { on: "checkinOn", points: "checkinPoints" }` (9-13) | Rule wiring | no |
| `src/lib/points/auto.test.ts` | `autoRuleOn(POINTS_DEFAULTS, "checkin") === false`, `autoRulePoints(..., "checkin") === 2` (near 66-77) | New rule | no |
| `src/lib/validate/points.ts` | `checkinOn` in `BOOLEAN_FIELDS` (38-43); `checkinPoints` in `POINTS_VALUE_KEYS` (44-51); key check accepts the 14 legacy keys or all 16 (56-87); returns `PointsSettingsPut` | Settings PUT validation, old-client compatibility | no |
| `src/lib/validate/points.test.ts` | Cases listed below | New logic | no |
| `src/lib/points/history.ts` | `toHistoryItem` (50-65) uses `isWorkDateSource`; doc comments (14-16, 35) | Date-only history for `checkin` | no |
| `src/lib/points/history.test.ts` | `checkin` case beside the `checkin_early` case (line 21); public settings include `checkinOn`/`checkinPoints` (49-51, automatic) | New logic | no |
| `src/server/points/auto.ts` | Line 72: `createdAt: isWorkDateSource(g.source) ? workDateStartIso(g.ref) : undefined` | No check-in time in `created_at` / ordering / cursor | no |
| `src/server/points/ledger.ts` | Doc comments only (28, 35): the work-date `createdAt` applies to both check-in rules | Accuracy | no |
| `src/server/points/history.ts` | `HISTORY_COLUMNS` (28-32): `work_date` / null `created_at` for both work-date sources, built from `WORK_DATE_SOURCES` | Date-only history | no |
| `src/server/points/settings-write.ts` | `savePointsSettings(…, next: PointsSettingsPut)`: merge `{ ...old, ...next }` after the `for update` read (65-71), diff and update on the merged value | Absent new keys keep stored values | no |
| `src/server/presence/presence.ts` | Self (225-232) and provider (316-321): call `grantAuto` for `checkin` first, then `checkin_early` | Pay the rule in the check-in transaction | no |
| `src/server/points/auto.db.test.ts` | New describe "first check-in rule" | AC 1, 2, 4 | no |
| `src/server/points/auto.test.ts` | One case: `grantAuto` with `checkin` and rule off returns false, no insert (mock row at 20-21 gets `checkin_on`, `checkin_points`) | Unit cover of the gate | no |
| `src/server/points/points.db.test.ts` | Idempotency loop title "each of the 9 sources" (228); defaults test (338-350) is automatic | Source added | no |
| `src/server/points/history.db.test.ts` | One `checkin` row case near 63-75 | AC 4 | no |
| `src/server/points/settings-write.db.test.ts` | 14-key save keeps stored `checkin_*`; 16-key save writes them and audits the diff; other org untouched | AC 3 | no |
| `src/app/api/admin/points/admin-points-routes.test.ts` | PUT with 14 keys → 200, 16 keys → 200, 15 keys → 400, `checkinPoints: 0` → 422 | AC 3 | no |
| `src/ui/points/points-state.ts` | `BooleanKey` + `"checkinOn"` (21-25); `BOUNDS.checkinPoints` (47-57) | Type completeness after `PointsSettings` grows (else `typecheck` fails); no visible change | no |
| `src/ui/points/points-state.test.ts` | `CUSTOM` (33) gets the two keys | Typecheck | no |
| `src/ui/points/points-api.ts` | `BOOLEAN_KEYS` + `"checkinOn"` (18-23) | Else the client rejects the new GET body | no |
| `src/ui/copy/points.ts` | `sources.checkin: "First check-in"` (107-116); `history.otherSource: "Other"` | `sourceLabel` is typed by `PointsSource`; fallback label | no |
| `src/ui/points/history-format.ts` | `sourceLabel` (33) falls back to `pointsCopy.history.otherSource` for an unknown source | Rollback / later-source safety | no |
| `src/ui/points/history-format.test.ts` | Unknown source → "Other" (near 43) | New logic | no |

## Data model / migration
File `db/migrations/20261211110000_points_checkin_rule.sql` (sorts after the newest, `20261211100000_wardrobe_shop.sql`).
Header in the SIM-145 style: ticket, spec refs (PTS-04, D180, D181, OQ-190..193), "Expand-only", rollback note.
```
set local lock_timeout = '5s';

alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase'));

alter table points_settings add column checkin_on boolean not null default false;
alter table points_settings add column checkin_points integer not null default 2;
alter table points_settings add constraint points_settings_checkin_points_check
  check (checkin_points between 1 and 1000);
```
- Same constraint name for the source check (schema-check and error mapping use names). Plain drop + add: the file runs
  in one transaction, so NOT VALID + VALIDATE gives no lock benefit (consult); `points_ledger` is small and append-only;
  a superset check cannot fail on existing rows.
- `add column ... not null default <constant>` is metadata-only (PG 11+). Existing rows get off / 2: no back-fill
  (OQ-190, OQ-192).
- No change to the unique key `(org_id, member_id, source, ref)`: `checkin` and `checkin_early` with the same ref are
  different keys; a second `checkin` the same day is a 23505 swallowed by `on conflict do nothing`.
- No change to the sign, reason, reversal checks or the triggers: `checkin` is a positive, reason-less, reversible row.
- No column stores a check-in time; `created_at` of a `checkin` row is set to the start of the work date (as for
  `checkin_early`).
- Rollback note (in the header and README): forward-only. The previous image never writes `checkin` and never reads the
  two columns; its 14-column settings update leaves them untouched. If withdrawn, a later migration drops the two
  columns and the new check; the source check stays wide while `checkin` rows exist (ledger rows cannot be deleted one
  by one, the append-only trigger blocks it). Any later migration that widens `points_ledger_source_check` must keep
  `checkin`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/admin/points/settings` | — | `{ settings: PointsSettings (16 keys, + checkinOn, checkinPoints), updatedAt, updatedBy }` | 200; 503 `unavailable`; auth codes from `withAuth` only | Admin (`tier: "admin"`), token `org` |
| PUT | `/api/admin/points/settings` | Either the 14 legacy keys, or all 16 (`checkinOn: boolean`, `checkinPoints: integer 1..1000`). Exactly one of the two new keys, or any other key, → 400. | Same as GET (after save) | 200; 400 `invalid_request` (shape/type); 422 `invalid_points` (range, incl. `checkinPoints`); 503 | Admin |
| GET | `/api/points/settings` (public) | — | `toPublicSettings`: now also `checkinOn`, `checkinPoints` (all non-limit keys, existing pattern) | unchanged | any member |
| GET | points history endpoints (own, member, granted, single entry) | unchanged | a `checkin` row: `source: "checkin"`, `date` = work date, `createdAt: null`; never `ref` | unchanged | unchanged |

PUT semantics when the two new keys are absent: the stored `checkin_on` / `checkin_points` are kept (merged under the
row lock in `savePointsSettings`), so a stale 14-key client never resets the rule. The audit diff covers only real
changes of the merged value. Route file `src/app/api/admin/points/settings/route.ts` is not changed.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/points/auto.db.test.ts` › first check-in rule › (a) rule on, late self check-in writes one `checkin` row: amount 2, ref = TODAY, reason null, actor system, created_at = start of the work date (`2026-12-08T17:00:00.000Z`) | AC 1, 4 |
| … › (b) rule on, early self check-in writes `checkin` (2) and `checkin_early` (5), both ref = TODAY, same created_at | AC 1, OQ-191 |
| … › (c) reopen, same-room repeat and a second check-in after checkout the same day write nothing more | AC 1, OQ-192 |
| … › (d) provider check-in pays `checkin` (late `at`) and both (early `at`); provider then self the same day gives no extra row; provider `at` on an earlier work date pays nothing (no back-fill) | OQ-192 |
| … › (e) `checkin_on` on but `checkin_early_on` off: early check-in writes only `checkin`; `checkin_on` off (default): early check-in writes only `checkin_early` | AC 2, spec 2244 |
| … › (f) points disabled (`enabled` false) with `checkin_on` true pays nothing; a deactivated member earns nothing | OQ-192 |
| … › (g) reversing the `checkin` row (`reversePoints`) leaves the `checkin_early` row unreversed; each can be reversed once | OQ-191 |
| … › (h) turning the rule on after a day was checked in pays no row for that day (next check-in the same day is a reopen) | OQ-192 no back-fill |
| … › (i) org scoping: rule on in org A only; a check-in in org B writes nothing | R6 |
| `src/server/points/auto.test.ts` › `checkin` with rule off returns false and inserts nothing | gate |
| `src/lib/points/auto.test.ts` › `checkin` rule defaults off, 2 points; AUTO_SOURCES ⊆ POINTS_SOURCES (existing) | lib |
| `src/lib/points/sources.test.ts` › POINTS_SOURCES equals the list in the new migration's check | mirror |
| `src/lib/points/settings.test.ts` › POINTS_DEFAULTS includes `checkinOn: false`, `checkinPoints: 2` | defaults |
| `src/lib/validate/points.test.ts` › 16 keys ok; 14 legacy keys ok (value lacks both new keys); only `checkinOn` or only `checkinPoints` → body; `checkinOn: "yes"` → body; `checkinPoints` 0 / 1001 / 1.5 → points; 1 and 1000 ok | AC 3 |
| `src/lib/points/history.test.ts` › `checkin`: date = work date, createdAt null even if a created_at is passed | AC 4 |
| `src/server/points/history.db.test.ts` › own history of a `checkin` row has no createdAt, date = work date, no `ref` field | AC 4 |
| `src/server/points/settings-write.db.test.ts` › 14-key save keeps stored `checkin_on = true, checkin_points = 7`; 16-key save writes them and audits `checkinOn`/`checkinPoints` old/new; another org's row unchanged | AC 3, R6 |
| `src/app/api/admin/points/admin-points-routes.test.ts` › PUT 14 keys 200, 16 keys 200, 15 keys 400, `checkinPoints: 0` 422 | AC 3, R7 |
| `src/ui/points/history-format.test.ts` › unknown source → "Other"; every POINTS_SOURCES label non-empty (existing, now includes `checkin`) | fallback |
| `scripts/schema-check.mjs` › constraint present; defaults `checkin_on = false`, `checkin_points = 2`; `checkin_points` 0 / 1001 refused by `points_settings_checkin_points_check`; `checkin` row inserts; `checkin` + `checkin_early` same ref both insert; second `checkin` same ref → 23505 `points_ledger_org_member_source_ref_key`; reversal of a `checkin` row inserts, a second → 23505 `points_ledger_org_reverses_key` | AC 5, schema |

## Approach
1. Migration + README bullet + `scripts/schema-check.mjs` (R2). Run `pnpm migrate:smoke`, `pnpm schema:check`.
2. Lib: `sources.ts` (+`checkin`, `WORK_DATE_SOURCES`, `isWorkDateSource`), `settings.ts` (type, defaults, columns,
   `CHECKIN_RULE_KEYS = ["checkinOn", "checkinPoints"]`), `auto.ts` (`AUTO_SOURCES`, `AUTO_RULES`), `history.ts`.
   Pure code under `src/lib` (R1).
3. Validator: `export type PointsSettingsPut = Omit<PointsSettings, "checkinOn" | "checkinPoints"> &
   Partial<Pick<PointsSettings, "checkinOn" | "checkinPoints">>`. Accept exactly the 14 legacy keys or exactly all 16
   (replace the single `hasExactKeys` call by "exact legacy set or exact full set"); the type and range loops skip
   absent keys; copy only present keys into the value.
4. `savePointsSettings`: take `PointsSettingsPut`; after the `for update` read, `const merged = { ...old, ...next }`;
   diff and update with `merged`. One transaction, one audit row, as today.
5. `src/server/points/auto.ts:72` and `src/server/points/history.ts:28-32` use the shared work-date list, so a
   `checkin` row has `created_at` = start of the work date and history returns `date` only, `createdAt: null`. The SQL
   literal list is built from the constant (no user input).
6. `presence.ts`: self path inside `if (decision === "insert")` → `grantAuto(c, scope, { memberId, source: "checkin",
   ref: today })` then the existing `checkin_early` call. Provider path → `grantAuto(…, { source: "checkin", ref: today,
   when: () => workDateUtc7(at) === today })` then the existing early call. Two independent `guarded` savepoints: a
   failure of one does not drop the other or the check-in.
7. UI type follow-through only (no visible control): `points-state.ts`, `points-api.ts`, `copy/points.ts`,
   `history-format.ts` fallback. The current settings page then round-trips the two hidden values in its 16-key PUT.
8. Tests, then all checks.

Rules: R1 (lib pure, server imports only from api routes; no new imports across layers), R2 (expand-only migration),
R6 (all writes and reads via `orgQuery` with `ctx.scope`; the grant runs in the scoped check-in transaction), R7 (no new
401/403; `grantAuto` returns no HTTP code and runs after writes only as a swallowed-on-skippable savepoint), R3 (no
config), R5 (tests above), D36 (copy in `src/ui/copy/points.ts`). Logs: `points_auto_failed` logs only source, code,
constraint (no ids, no times).

## Specialist input used
- database-optimizer 1 (drop + add source check, same name, `lock_timeout`): adopted; plain add chosen over NOT VALID +
  VALIDATE because one-file transactions give no lock benefit.
- database-optimizer 2 (`checkin_on` false, `checkin_points` 2, separate named range check): adopted.
- database-optimizer 3 (schema-check additions): adopted, including the pair, duplicate and reversal cases.
- database-optimizer 4 (header and README bullet with rollback text): adopted.
- database-optimizer 5 (mirror in `sources.ts` / `settings.ts`, audit the `checkin_early` mentions): adopted; the
  mentions were checked by grep, the only special-cases are `server/points/auto.ts:72`, `server/points/history.ts:29-30`
  and `lib/points/history.ts:51`, all moved to `isWorkDateSource`.
- api-platform-engineer 1 (optional new keys on PUT, keep stored values, not one of two): adopted.
- api-platform-engineer 2 (validation ranges, separate check): adopted.
- api-platform-engineer 3 (two guarded grants, `checkin` first, provider `when` guard, work-date `created_at` for both):
  adopted.
- api-platform-engineer 4 (shared `isWorkDateSource`, `ref` never selected): adopted.
- api-platform-engineer 5 (label fallback here): adopted (`sourceLabel` fallback + a `checkin` label).
- api-platform-engineer 6, 7 (R6/R7, no times out): adopted; no new HTTP codes, no presence time passed anywhere.

## Assumptions
- **PUT compatibility (consult open question):** the PUT accepts the 14 legacy keys or all 16; when `checkinOn` and
  `checkinPoints` are absent, the stored values are kept; exactly one of them → 400 `invalid_request`. This keeps an
  old browser tab (or the previous image's UI against the new server) working during deploy and never silently resets
  the rule. SIM-192 does not need to ship in the same release.
- **Range check (consult open question):** a separate named `points_settings_checkin_points_check` (1..1000); the
  existing `points_settings_points_check` is not touched.
- **`checkin_on` default for new rows (consult open question):** the settings upsert inserts only `(org_id)`
  (`settings-write.ts:61-63`), so a first save gets the column default `false` unless the PUT sets it; no code copies a
  sibling default. `POINTS_DEFAULTS.checkinOn = false` keeps "no row" equal to the DB defaults (DB test).
- **Unknown-source label (consult open question):** handled in this ticket with `sourceLabel` falling back to "Other"
  and a provisional `checkin` label "First check-in" (the SIM-192 AC wording; `PointsSource` typing requires a key).
  SIM-192 owns final copy and may reword it. The previous image (already released) cannot be changed: on rollback it
  shows a `checkin` row with an empty label and a date derived from `created_at` = work-date start, which is the right
  UTC+7 day and not a check-in time. Accepted as the same limit as earlier feature rollbacks (not verified by running
  the old image; Ming may check it in the optional post-merge step).
- **Public settings:** `toPublicSettings` exposes `checkinOn` and `checkinPoints` (existing pattern: all non-limit
  keys). These are rule values, not attendance data; OQ-193's "Manager sees none" concerns ledger rows, which are
  unchanged.
- **Order and timestamps:** the two rows of one day share `created_at` (work-date start) and order by `id`; acceptable
  (consult). Reversal rows keep the DB clock (the Admin's action time, not a check-in time).
- **`checkin` is not on the early-cutoff path:** it pays whatever the time; the provider path keeps
  `workDateUtc7(at) === today` so a late-delivered provider check-in for an earlier day pays nothing (OQ-192).
- **Migration timestamp:** `20261211110000` sorts after the current newest (`20261211100000_wardrobe_shop.sql`). SIM-176
  (DONE) and SIM-177 (PLANNING) add no migration per their tickets; if any migration with a later timestamp lands on
  `main` first, rename this file to sort last before merge (it is not yet applied anywhere).
- **Hotspots:** SIM-176 (DONE, unlock API) touches `src/server/points/` (new `unlock.ts`) and possibly `ledger.ts`;
  expect a small rebase if it merges first. SIM-190 (BACKLOG) will rewrite `src/ui/copy/points.ts`; it should keep the
  `sources.checkin` and `history.otherSource` keys.
- No new index: the check-in grant uses the existing unique key; history queries are unchanged in shape.

## Blocking questions
None.

## Split proposal
None. Estimate about 120 lines of product code, 40 lines of migration/README, 40 lines of schema-check and 200-250
lines of tests; one implement/review cycle.
