# Implementation log: SIM-267

## Attempt 1 — 2026-12-23

### Assumptions compared with the code
| Plan assumption | Real code |
|---|---|
| Ledger `ref` = match id | Confirmed (`challenge.ts` stake insert, `store.ts` payout and refund). |
| Fixtures in `src/test/db/pet-battle.ts`, `play.db.test.ts` | Both exist; used as they are. |
| `/dev/pet-battle` demo | Exists. It switches on `?state=`, with a `map-*` / `arena-removed` branch from SIM-266; `history` and `rules` are two more branches. |
| `createPetBattleApi` | In `src/ui/gaming/pet-battle-api.ts`; `get()` returns the `PetBattleView` and never throws. |
| SIM-268 / SIM-269 changed the points files | `history.ts` (server and lib) has no event-specific code. `event_hold` / `event_return` are new sources with their own labels; neither has a match or a CASE branch, so battle and event rows live on one page (both shown in the demo). Cookie rules has no event code. The later `points_ledger` migration keeps the three battle sources in its refused-reversal list. |
| Settings `GET` settles overdue battles | Confirmed (`settleBattlesQuietly` in the route). |
| No notification code in `src/server/pet-battle` | Confirmed; only the new test mentions `notifications`. |

No difference required a change of approach.

### Files touched
| File | Required because |
|---|---|
| `src/server/points/history.ts` | Battle join for own and Admin history (AC 1, 2, 6) |
| `src/lib/points/history.ts` | `battle.opponent` on the history item (AC 1, 2) |
| `src/ui/points/history-format.ts` | "<label> · vs <name>" (AC 1, 2) |
| `src/ui/copy/points.ts` | `history.versus` (D36) |
| `src/ui/points/cookie-rules-rows.ts` | `battleRule` and the costs row (AC 3) |
| `src/ui/points/CookieRulesPage.tsx` | Reads the battle settings (AC 3) |
| `src/ui/copy/cookie-rules.ts` | Battle row texts (AC 3) |
| `src/ui/gaming/GamingSettingsPage.tsx` | Section shown in every mode (AC 4) |
| `src/app/dev/pet-battle/page.tsx`, `PetBattleDemo.tsx` | `history` and `rules` states for screenshots |
| `work/tickets/SIM-267/screenshots/*.png` | UI PR rule |

### Tests added / changed
- `history-format.test.ts` › battle labels; battle rows are never reversible
- `lib/points/history.test.ts` › battle: present only when the row has an opponent id
- `history.db.test.ts` › battle rows name the opponent (both fighters, own and Admin, opponent left, check-in row on the page); foreign or unfought match id gives no `battle` key; pages battle rows without repeating or dropping one (extra to the plan)
- `HistoryList.test.tsx` › no Reverse on battle rows
- `cookie-rules-rows.test.ts` › pet battle row (4 tests); `CookieRulesView.test.tsx` › battle row
- `GamingSettingsPage.test.tsx` › replaced the development-only test; `test` mode added to the no-request test
- `celebration.test.ts` › pet battle rows never celebrate
- `play.db.test.ts` › a finished match writes no notification (win and draw)

### Checks (actual output summary)
- typecheck + check:layers: exit 0, "check-layers: 2728 files, no violations"
- format:check: exit 0, "All matched files use the correct format"
- test: exit 0, 1070 files passed, 1 skipped; 11647 tests passed, 7 skipped. The first run failed once (`no-literals.test.ts`: `emptyText=""` in the demo); fixed and re-run.
- build: exit 0
- test:db: exit 0, 104 files, 1814 tests passed (run before the demo-only literal fix)

### Query plan (history read with the new join)
Throwaway database migrated with the real migrator: 8,900 ledger rows (8,000 check-ins with date `ref`s, 900 battle rows from 300 matches), 40 members, `explain analyze` of the own and Admin queries, page of 21. The database was dropped afterwards.
- The ledger is still read by `Index Scan using points_ledger_org_member_created_idx`, 21 rows for a 21-row limit.
- `pet_battles` is probed by `pet_battles_pkey` and the opponent by `members_org_id_key`.
- The cast stays inside `CASE WHEN l.source = ANY('{battle_stake,battle_payout,battle_refund}') THEN l.ref::uuid ELSE NULL END`: a non-battle row gives a null key. No date `ref` was ever cast (the query would have failed), also with nested loop, hash join and index scans switched off in turn.
- Both joins are on a primary or unique key, so no row is duplicated: paging by 7 returned 223 distinct rows, equal to the one-shot read and to the ledger count; all 23 battle rows were named and no other row was.
- Seen, not from this change: the `reversed` column's `exists` runs as a hashed subplan with a sequential scan of the whole `points_ledger` (`SubPlan 2`, 8,900 rows).

### Screenshots
`screenshots/`: `history`, `cookie-rules`, `gaming`, each also `-390`; `deviceScaleFactor` 2. All viewed; no horizontal overflow and no layout problem found. They come from the dev demo pages with made-up data. `/dev/gaming` draws `PetBattleSection` directly, so the production gating (AC 4) is proven by the unit test, not by the picture.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The `reversed` subquery in `HISTORY_COLUMNS` scans the whole ledger (all orgs) on each history read.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +405 / -19 lines (non-test +140 / -10, about half of it the demo states).
