Status: READY

# Plan — SIM-268: Event cookie ranking counted from 2026-12-24, switched on by an Admin

Gate: plan-approval (DB migration = High path).

## Scope summary
Ming, 2026-12-23 (ticket.md, the scope source):
> tạo ranking tương tự top Hoa Hậu và top Đại gia nhưng cookie tính từ 00h ngày 24/12/2026. tức là doanh thu và số hoa được
> nhận tính từ ngày này. nút enable rank này nằm ở admin. Không thay thế rank hiện tại. rank hiện tại chỉ tạm ẩn đi. [...]
> khi admin tắt thì trang rank lại show rank bình thường

Existing rules that stay (spec PTS-08): "Each board lists the top 10 and the viewer's own rank"; "ties share a rank";
"deactivated members, members who left or are leaving, super-admin accounts and Admins [...] are not listed" (D187); "a
reversal [...] counts in the week of the row it reverses" (OQ-149), here: at the time of that row. PTS-02: "Every
settings change writes one audit row with old and new values (SYS-03)". R6: every query scoped by the token's org.

### Decisions for Ming (defaults planned, none blocks)
| # | Question | Default | To change it |
|---|---|---|---|
| Q1 | What is "doanh thu"? | Every earned cookie since the start: both check-in rules, device return, profile complete, missions, kudos, gifts received, grants. Spending is never deducted; SiLoteri prizes, battle rows and refunds never count. | Edit one list, `EVENT_BOARD_SOURCES.eventRichest`. Add `"lottery_prize"` to include prizes; use every source except `reversal` for the net balance change. Then the unit test that pins the list, the subtitle and the spec line. |
| Q2 | "Kẻ hủy diệt cookie" during the event? | Hidden, like the other current boards | View change only |
| Q3 | Start and end | Fixed start in code, no end date; the event ends when the Admin switches it off | New ticket |
| Q4 | Titles | Same two Vietnamese titles; the English subtitle says "Event" and the start | Copy only |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin turns the event ranking on and off in Configurations → Cookies; off by default, per org, audited | T3, T5, T6, T8, T9, T12; the PUT route is already Admin-only (`admin-points-routes.test.ts`, unchanged 403 case); settings screenshot |
| 2 | On: only the event Top đại gia and event Top Hoa Hậu | T10 event cases, T1 (mode); screenshot `/dev/ranking?view=event`; code reading: `RankingPage` mounts the normal boards only when the mode is `false` |
| 3 | Off: the current three boards exactly as before; switching changes no data | Existing `RankingView.test.tsx` cases and normal-board DB cases pass with assertions unchanged; `RICHEST_SQL`, `EARNERS_SQL`, `SPENDERS_SQL` have no diff; T5 shows only `points_settings` and `audit_log` are written |
| 4 | Event Top đại gia = cookies earned since the start, spending not deducted | T1, T7 revenue cases |
| 5 | Event Top Hoa Hậu = cookies received from other members since the start, no weekly reset | T7 received cases |
| 6 | 23:59:59.999 on Dec 23 (UTC+7) out, 00:00:00 on Dec 24 in; a reversal counts at the time of its original row | T7 boundary and reversal cases, both boards |
| 7 | Admins, inactive and leaving members not listed, top 10 plus own rank, org-scoped | T7: the shared `describe.each` runs on all five boards |

## Ming verification after merge
- After deploy: switch it on in Configurations → Cookies, open the ranking page (two event boards), switch it off, open
  the page again (three normal boards). An already open page keeps its boards until it is revisited.
- Before 2026-12-24 00:00 (UTC+7) the event boards are empty; that is expected.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261223140000_points_event_ranking.sql` | New column (below) | AC 1 | **Yes** |
| `db/migrations/README.md` | One entry at the end | Repo convention | No |
| `scripts/schema-check.mjs` | `:4559-4575` add `r.event_ranking_on !== false` | Pins the default | No |
| `src/lib/points/settings.ts` | `eventRankingOn: boolean` (last key) in type, defaults (`false`), column map (`event_ranking_on`) | AC 1; read, write and audit follow from the map | No |
| `src/lib/points/ranking.ts` | Event boards, start constant, source lists, `eventRankingMode`, wider `RankingDto.board` | AC 2, 4–6 | No |
| `src/lib/validate/points.ts` | Optional `eventRankingOn` in the PUT; the ranking query accepts the two event boards | AC 1, 2 | No |
| `src/server/points/ranking.ts` | `eventSql`, two SQL constants, event branch and 409 | AC 4–7 | No |
| `src/server/points/settings-write.ts` | Comment at `:71` only: the event key may be absent too | Accuracy | No |
| `src/ui/points/points-api.ts` | `BOOLEAN_KEYS`; a missing key reads `false`; PUT omits it when unchanged | AC 1, rollout | No |
| `src/ui/points/points-state.ts` | `eventRankingOn` in `BooleanKey` | AC 1 | No |
| `src/ui/points/points-member-api.ts` | `ranking(board: AnyRankingBoard)`; `readPublicSettings` also sets `eventRankingOn` (`=== true`) | AC 2; keeps the returned type true | No |
| `src/ui/points/PointsSettingsView.tsx` | "Event" group with one `Switch` after the master group | AC 1 | No |
| `src/ui/points/RankingPage.tsx` | Reads the mode, then mounts normal or event boards | AC 2, 3 | No |
| `src/ui/points/RankingView.tsx` | Normal or event board set, unknown mode, mode error | AC 2, 3 | No |
| `src/ui/copy/ranking.ts`, `src/ui/copy/points.ts` | Copy below | AC 1, 2 | No |
| `src/app/dev/ranking/RankingDemo.tsx`, `src/app/dev/ranking/page.tsx` | `view=event`, `event-empty`, `settings`; the header comment | Screenshots | No |
| `docs/spec-v1.md` | §4 PointsSettings row (`:172`), PTS-02, PTS-08, §12 change log | Scope source | No |
| `work/decisions.md` | Row D241 | Scope source | No |
| Test files named under *Tests to write* | New cases and the listed fixture edits | R5 | No |

No change: `history.ts` (`toPublicSettings` passes the new key through), `server/points/settings.ts`, `settings` and
`ranking` route handlers, `points-gate*`, `shortcuts.ts`, `no-literals.test.ts` (it strips every use of the two titles).

## Data model / migration
`20261223140000_points_event_ranking.sql` (sorts after `20261223130000_map_items_tet_more.sql`, the latest here):
```sql
-- header: SIM-268, PTS-02, PTS-08, D241; expand-only; rollback note as below
set local lock_timeout = '5s';

alter table points_settings add column event_ranking_on boolean not null default false;
```
- Constant default: no table rewrite, no backfill; no check, no index.
- Previous image: never reads the column; its insert and update name only their own columns, so the value survives.
- Rollback: rolling the app back needs nothing (the normal boards show). Forward-only; a later migration may drop the column.
- **Name clash check**: SIM-264 (`claude/inspiring-heisenberg-iy2uio`) "may add a database guard in a later migration" and
  the planner had no git access. Before writing the file, and again after the last rebase, run
  `git ls-tree --name-only origin/claude/inspiring-heisenberg-iy2uio db/migrations/` and the same on `origin/main`; if
  either has a version ≥ `20261223140000`, take the next free later one and update the README entry.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/ranking?board=eventRichest\|eventEarners` | exactly one `board` | `RankingDto`, `weekStart: null` | 200; 409 `points_off` (checked first); **409 `not_allowed` while the switch is off**; 400 unknown or repeated board | any member |
| GET | `/api/points/ranking?board=richest\|earners\|spenders` | unchanged | unchanged | unchanged, **also while the switch is on** (hiding is UI only, so old tabs and the previous image keep working) | any member |
| GET | `/api/points/settings` | none | plus `eventRankingOn: boolean` (`false` when off or no row) | unchanged | any member |
| GET | `/api/admin/points/settings` | none | `settings.eventRankingOn` | unchanged | Admin |
| PUT | `/api/admin/points/settings` | optional `eventRankingOn: boolean`; absent = stored value kept; non-boolean = 400 | as GET | unchanged | Admin |

The 409 comes from the service, before the board query, with no write (R7).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| T1 `src/lib/points/ranking.test.ts` › event boards are `eventRichest`, `eventEarners`; the start equals `2026-12-23T17:00:00.000Z`; `eventRichest` sources equal `EARNING_SOURCES` minus `reversal` and contain no spend, refund, lottery or battle source; `eventEarners` is `kudos`, `gift_received`; `eventRankingMode`: null → null, key absent → false, true → true | AC 2, 4–6 |
| T2 `src/lib/validate/points.test.ts` › both event boards accepted, `board=eventrichest` refused | API |
| T3 same file › PUT with `eventRankingOn` true/false ok, absent ok and absent from the value, `"yes"`/`1`/`null` → `body`. Fixture edit: the 14/16/17/19 key-count cases (`:33-73`) also delete `eventRankingOn` from their base | AC 1 |
| T4 `src/app/api/points/ranking/route.test.ts` › `not_allowed` is 409; an event board is passed to the service | API |
| T5 `src/server/points/settings-write.db.test.ts` › on then off: one audit row each with `{ eventRankingOn: { old, new } }`; a PUT without the key keeps `true`; another org stays `false`; the org's ledger rows are unchanged | AC 1, 3 |
| T6 `src/lib/points/settings.test.ts`, `history.test.ts`, `src/app/api/points/points-routes.test.ts` › the new key in the pinned defaults, the public key list (now 17) and the literal fixture. `points.db.test.ts:336` needs no edit and proves column = default | AC 1 |
| T7 `src/server/points/ranking.db.test.ts` › see the list below | AC 3–7 |
| T8 `src/ui/points/points-api.test.ts` › missing key reads `false`; PUT omits the key when equal to saved and sends it when changed; the PUT without `saved` sends all 20 keys. `points-state.test.ts`: `CUSTOM` gets the key | AC 1 |
| T9 `src/ui/points/PointsSettingsView.test.tsx` › the event switch has its label and hint, off by default, checked when on; counts become 6 switches, 7 fieldsets, 7 legends | AC 1 |
| T10 `src/ui/points/RankingView.test.tsx` › event: exactly two boards in order, both titles, "Event" subtitles with "Thu Dec 24", no "Kẻ hủy diệt cookie", no week line, two-column grid, own rank, own empty copy; `boards: null`: heading, `aria-busy`, no board title; mode error: one alert and Retry, no board; gate off still wins | AC 2, 3 |
| T11 `src/ui/points/points-member-api.test.ts` › `ranking("eventRichest")` path and body; `publicSettings` gives 17 keys and a body without the key reads `false` | AC 2, rollout |
| T12 `pnpm migrate:smoke` and `pnpm schema:check` on the local DB, results in impl-log | Migration |

T7 list. `setup(enabled = true, event = false)`; widen the board types and `give`; event rows default to
`2026-12-25T03:00:00Z`:
- The shared `describe.each` runs on all five boards (switch on for the two event boards).
- Switch off: both event boards give 409 `not_allowed`; points off gives `points_off` even with the switch on.
- Switch on: the three normal boards still return their usual rows.
- Boundary, both boards: `2026-12-23T16:59:59.999Z` out, `2026-12-23T17:00:00Z` in.
- No weekly reset or end: rows on 2026-12-25 and 2027-02-10 add up; `weekStart` is null.
- Reversal, both boards: a reversal after the start of a row before it changes nothing (another post-start row keeps its
  full value); a reversal of a post-start row subtracts; net 0 is not listed.
- `eventRichest`: one row of each of the 8 sources sums; a member with a pre-start balance and no later row is not listed.
- `eventRichest` never counts spends or battle/lottery rows: +100 grant with `purchase`, the three music spends,
  `music_refund`, `lottery_ticket`, `lottery_prize`, `gift_sent`, `battle_stake`, `battle_payout`, `battle_refund` → 100;
  a member with only a `lottery_prize` and a `battle_payout` is not listed.
- `eventEarners`: only `kudos` and `gift_received` count.
- Clamp: 2147483647 plus 5 reads 2147483647.
- EXPLAIN: both event SQLs use `points_ledger_org_month_member_idx` for `l` (same harness as `:567`).

## Approach
1. **Migration, settings key** (R2): add the column and the key. The existing diff in `savePointsSettings` audits it.
2. **`src/lib/points/ranking.ts`** (pure). Leave `RANKING_BOARDS` and `RankingBoard` as they are; add:
   ```ts
   export const EVENT_RANKING_BOARDS = ["eventRichest", "eventEarners"] as const;
   export type EventRankingBoard = (typeof EVENT_RANKING_BOARDS)[number];
   export type AnyRankingBoard = RankingBoard | EventRankingBoard;
   export const EVENT_RANKING_START = "2026-12-24T00:00:00+07:00";
   /** Q1 (D241): the rows each event board adds up. Never list `reversal`: the SQL adds reversals of these rows. */
   export const EVENT_BOARD_SOURCES: Record<EventRankingBoard, readonly PointsSource[]> = {
     eventRichest: ["checkin", "checkin_early", "device_return_on_time", "profile_complete", "mission", "kudos", "grant", "gift_received"],
     eventEarners: ["kudos", "gift_received"],
   };
   ```
   `eventRankingMode(s: { eventRankingOn?: boolean } | null): boolean | null` returns null for null, else
   `s.eventRankingOn === true`. An explicit allowlist, so a future ledger source does not join the event by accident.
3. **SQL** in `src/server/points/ranking.ts`, one builder for both boards (constants only, never input):
   ```ts
   const eventSql = (board: EventRankingBoard) => {
     const list = EVENT_BOARD_SOURCES[board].map((s) => `'${s}'`).join(", ");
     return `with x as (
          select l.member_id, least(sum(l.amount), 2147483647)::int as points from points_ledger l
           left join points_ledger o on o.org_id = $1 and o.id = l.reverses
           where l.org_id = $1 and (l.source in (${list}) or (l.source = 'reversal' and o.source in (${list})))
             and l.earn_month >= $3::date
             and coalesce(o.created_at, l.created_at) >= $2::timestamptz
           group by l.member_id having sum(l.amount) > 0)
        ${SELECT} ${MEMBER_FILTER}`;
   };
   export const EVENT_RICHEST_SQL = eventSql("eventRichest");
   export const EVENT_EARNERS_SQL = eventSql("eventEarners");
   ```
   Params: `$2` = `EVENT_RANKING_START`, `$3` = `earnMonthUtc7(new Date(EVENT_RANKING_START))` (`2026-12-01`). The trigger
   copies the reversed row's `earn_month`, so the month pre-filter drops nothing. Spends, refunds, lottery and battle
   rows match neither arm, and the DB refuses reversals of them.
4. **`readRanking`**: read settings once; `points_off` first; then an event board with `!eventRankingOn` returns
   `{ ok: false, status: 409, code: "not_allowed" }`. Replace the ternary with explicit branches: its last arm would send
   an unknown board to the spenders SQL. `weekStart` is null for `richest` and both event boards.
5. **PUT validator**: take `eventRankingOn` off the body before the exact-shape check, so the four shapes stay as they
   are; add it to `BOOLEAN_FIELDS` and `OptionalKey`; the copy loop returns it when present.
6. **Admin UI**: sending the key only when changed means a stale form cannot undo another Admin's switch, and a new
   client works with the previous server. Copy: section "Event"; label "Show the event ranking"; hint "Replaces the
   ranking boards with two event boards that count cookies from Dec 24, 2026, 00:00 (UTC+7). Turn it off to show the
   normal boards again. No cookies change. Needs cookies turned on."
7. **`RankingPage`**: `useLoaded(api.settings)` on each mount (the points gate caches settings per org, so it can be
   stale), then `eventRankingMode`:
   - null: `RankingView` with `boards: null`. Load error: the same plus the error and Retry; never fall back to the normal boards.
   - `false`: `NormalBoards` (today's three loads). `true`: `EventBoards` (two loads).
   - Both share the current photo, `points_off` and view code through one inner component that takes the states.
   - When an event board answers `not_allowed`, `EventBoards` calls the mode's `reload` once (effect on a boolean, like
     `markOff`). `useLoaded.reload` keeps the old data meanwhile, so there is no remount loop. No polling.
8. **`RankingView`**: `boards: Record<RankingBoard, RankingBoardState> | Record<EventRankingBoard, RankingBoardState> | null`
   and optional `modeError`. The keys choose the list and the grid (`lg:grid-cols-3` or `lg:grid-cols-2`). `BoardCard`
   only gets the wider board type.
9. **Board copy** (start label from `dayLabel(EVENT_RANKING_START.slice(0, 10))`):
   - `eventRichest`: "Event: most cookies earned since Thu Dec 24, 00:00 (UTC+7), spending not deducted"; empty "No one has earned cookies since Thu Dec 24 yet."
   - `eventEarners`: "Event: most cookies received from colleagues since Thu Dec 24, 00:00 (UTC+7)"; empty "No one has received cookies from colleagues since Thu Dec 24 yet."
10. **Spec and decision**:
    - §4 PointsSettings: "event ranking on (default off, D241)".
    - PTS-02: the Admin switch, off by default; any member may read it.
    - PTS-08, new item **Event boards** (D241): while on, the page shows only the two event boards; what each counts; fixed
      start 2026-12-24 00:00 UTC+7, no weekly reset, no end; reversals at the time of the reversed row; common rules
      unchanged; off brings the current boards back; no data changes.
    - §12: one 2026-12-23 row. D241: Ming's quote plus the Q1–Q4 defaults, marked as defaults until Ming answers at the gate.
11. **Screenshots** in `work/tickets/SIM-268/screenshots/` (`next dev` and Playwright, no sign-in): `/dev/ranking?view=ready`,
    `?view=event`, `?view=event-empty`, `?view=event` at 390 px, and `?view=settings` (`PointsSettingsView` with
    `POINTS_DEFAULTS`, cookies and the event switch on, no-op handlers). Link them in the PR body.

Rules: R1 (UI uses lib only; SQL stays in server), R2 (expand-only), R6 (every query keeps `org_id = $1`; `members.tier`
only hides rows), R7 (409, no late 401/403).

## Specialist input used
- database-optimizer: adopted the column, the open-ended earners SQL, optional PUT key, no new index, boundary tests.
  - Changed: no explicit `l.source <> 'purchase'`. The allowlist already implies it for the partial index, and it would
    break the Q1 "net" option. If the EXPLAIN test disagrees, add it and note it in impl-log.
  - Changed: an explicit source list pinned to `EARNING_SOURCES` minus `reversal` by T1, instead of a derived one.
  - Corrected: "`created_at` is write time, not work date" is wrong for check-in rows (see Assumptions).
- frontend-developer: adopted the fresh settings read, 409 while off, current boards still served, the omitted PUT key,
  the Event group and explicit branches. Shortcut hint "Richest and top of the week" stays as it is.

## Assumptions
- `checkin` and `checkin_early` rows store the **start of the work date** as `created_at` (`ledger.ts:28`). A Dec 24
  check-in is exactly 2026-12-24 00:00 UTC+7 and counts; a Dec 23 one does not.
- The Q1 list in the ticket is shorter than the code: `EARNING_SOURCES` also has device return, profile complete (both
  counted) and `reversal` (handled by the SQL's second arm, never listed as a source).
- D241 is the next free number here (last is D240). SIM-264's branch may take it: check at rebase, renumber if needed.
- Hotspots with SIM-264 (IN_PROGRESS): `db/migrations/README.md`, `scripts/schema-check.mjs`, `docs/spec-v1.md`,
  `work/decisions.md`. Expect a rebase.
- `work/backlog.md` has no SIM-268 row yet; the orchestrator adds it on `main`.

## Blocking questions
None

## Split proposal
None. About 200 changed lines of code plus tests and docs; the switch is useless without the boards, so one PR.
