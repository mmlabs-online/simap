Status: READY

# Plan — SIM-269: Hold every member's cookies for an event and return them after it

Gate: plan-approval (DB migration = High path). Build only after SIM-268 is merged (shared files, see Assumptions).

## Scope summary
Ming, 2026-12-23 (ticket.md, the scope source):
> backup lại số lượng cookie của mỗi người vào 1 bảng tính rồi reset về 0. sau lễ cộng lại trả

then "vậy làm cả 2 thì sao" (with SIM-268) and "ok đồng ý". The ledger rows are the backup; there is no spreadsheet.

Existing rules that stay: PTS-01 "Append-only ledger [...] no balance column", "Spending locks the member's row so two
parallel purchases cannot overspend", D168 (unique org, member, source, ref); PTS-02 points off "stops every earning and
spending path (409 `points_off`)"; PTS-03 "a reversal may leave the spend balance below zero"; PTS-10 no audit `meta`
"beyond ids and amounts"; R6, R7.

### Design in short
- Two ledger sources: `event_hold` (negative) and `event_return` (positive). Not earned, not a spend, never reversible.
- **No new table.** `ref` = the hold id (the browser's request id) on both rows. A hold is open while one of its rows has
  no `event_return` row with the same member and ref. The existing unique key makes a second return impossible in the DB.
- A per-org advisory lock serialises hold and return. The hold also locks the member rows, like every spend.

### Decisions for Ming (defaults planned, none blocks)
| # | Question | Default |
|---|---|---|
| Q1 | Are Admins' own cookies held too? | Yes, everyone in the org |
| Q2 | Deactivated or left members? | Held and returned like everyone, so nobody loses cookies if they come back |
| Q3 | Tell the members? | No automatic notification or pop-up. The history rows explain it; an Admin can post an announcement |
| Q4 | SiLoteri tickets bought (or battles staked) before the hold that pay out during it? | The payout is kept as event cookies. For a clean start, hold right after a draw |
| Q5 | An Admin reverses an old entry during the hold? | Allowed as today. That member's balance can go below 0 until the return, which makes it right again |
| Q6 | Cookies switched off during the hold? | Hold and return are refused until cookies are on again; nothing is lost |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin holds all cookies after a confirmation; every positive balance becomes 0 | T4 hold cases, T7; screenshots of the card and the dialog |
| 2 | Return gives each member exactly the held amount; event earnings stay | T4 return cases |
| 3 | Double click, retry or two Admins never hold or return twice | T4 idempotency and concurrency cases, T2 (unique key) |
| 4 | Never earned, never on a weekly board or a SIM-268 event board | T1, T5. "Top đại gia" is the current balance, not a weekly sum: it drops with the hold and recovers with the return |
| 5 | Both rows in the member's own history with a clear label | T4 history case, T6; history screenshot |
| 6 | Admin only, org-scoped, audited without per-member balances | T3 (403, sub from the token), T4 other-org and audit cases |

## Ming verification after merge
- Take the pre-release DB backup before the migration. Press **Hold** only once the release is confirmed good: an older
  image cannot return cookies.
- Hold and return are manual. Press **Hold all cookies** at the start of the event and **Return cookies** after it
  (Configurations → Cookies).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261223150000_points_event_hold.sql` | Wider ledger checks and trigger body (below) | AC 1–4 | **Yes** |
| `db/migrations/README.md` | One entry at the end | Repo convention | No |
| `scripts/schema-check.mjs` | New block after the section 50 ledger loop (`:8206-8251`), same shape, for the two sources | Pins the constraints | No |
| `src/lib/points/sources.ts` | Append `event_hold`, `event_return` to `POINTS_SOURCES` and `NOT_EARNED_SOURCES`; `event_hold` to `NEGATIVE_SOURCES`; comments | AC 4; `NOT_REVERSIBLE_SOURCES`, `EARNING_SOURCES`, `NOT_EARNED_SQL` follow | No |
| `src/lib/points/event-hold.ts` (new) | `EventHold = { id: string; heldAt: string; members: number }`, `EventHoldDto = { hold: EventHold \| null }` | Shared type | No |
| `src/lib/validate/points.ts` | `validateEventHoldBody` (`{requestId}`), `validateEventReturnBody` (`{holdId}`): exact keys, canonical uuid | AC 3 | No |
| `src/server/points/event-hold.ts` (new) | `readEventHold`, `holdAllCookies`, `returnHeldCookies` | AC 1–3, 6 | No |
| `src/app/api/admin/points/event-hold/route.ts` (new) | GET, POST | AC 1, 6 | No |
| `src/app/api/admin/points/event-hold/return/route.ts` (new) | POST | AC 2, 6 | No |
| `src/ui/points/event-hold-api.ts` (new) | `get`, `hold`, `giveBack`; never throws, returns `PointsResult` | AC 1, 2 | No |
| `src/ui/points/EventHoldCard.tsx` (new) | Pure `EventHoldCardView` plus the container with the confirm dialog | AC 1, 2 | No |
| `src/ui/points/PointsSettingsView.tsx` | Optional `footer?: ReactNode`, rendered after `Body` when `access` is `ok` | Card sits outside the settings `<form>` | No |
| `src/ui/points/PointsSettingsPage.tsx` | `PointsFormPanel` passes `footer={<EventHoldCard />}` | AC 1 | No |
| `src/ui/copy/points.ts` | Two `sources` labels and an `eventHold` block (below) | AC 1, 5 | No |
| `src/app/dev/ranking/RankingDemo.tsx`, `src/app/dev/ranking/page.tsx` | `view=hold`: card (none, held, dialog) and `HistoryList` with both rows | Screenshots | No |
| `docs/spec-v1.md`, `work/decisions.md` | Text below, row D242 | Scope source | No |
| Test files named below | New cases | R5 | No |

Checked, no change needed:
- `balance.ts`, `ranking.ts` (server): built from the lists. `EVENT_BOARD_SOURCES` (SIM-268), `EARNERS_SQL` and `SPENDERS_SQL`
  name their own sources, so the new ones never match.
- `celebration.ts`: `CELEBRATED_SOURCES` is an explicit list, so no pop-up on the return.
- `history.ts`, `history-format.ts`: both rows use the source label; `canReverse` follows `NOT_REVERSIBLE_SOURCES`; no
  "From ..." line. The actor name is in the JSON as for reversals today.
- `reversals.ts`, `gifts.ts`, `unlock.ts`, `music-charge.ts`, `lottery/*`: no change. Notifications: none (Q3), so
  `notifications_kind_check` stays. Cookie rules page: a hold is neither a way to earn nor to spend.

## Data model / migration
`20261223150000_points_event_hold.sql` (sorts after SIM-268's `20261223140000`). No table, column, index or backfill:
1. `set local lock_timeout = '5s';`
2. Drop and re-add `points_ledger_source_check`: the 20 current sources in order, then `'event_hold', 'event_return'`.
3. Drop and re-add `points_ledger_sign_check`: add `'event_hold'` to **both** negative lists.
4. `create or replace function points_ledger_before_insert()`: the `20261223120000_pet_battles.sql:287` body; the refused
   list gains both sources.

Keep the exact text layout of the pet battle file: `sources.test.ts` parses the latest migration with regexes.

- **Name and clash check**: before writing, and after the last rebase, list `db/migrations` on `origin/main` and on
  SIM-264's branch. If either has a version ≥ this one or redefines these checks, take a later one and keep their sources.
- **Previous image**: never writes the sources; all its writes stay valid. If the app is rolled back after a hold, balances
  stay right, but earned totals count the hold as negative (its list lacks the source), the history says "Other", and it
  cannot return cookies. Roll forward to return. Rolling back before any hold is clean.
- **Rollback**: forward-only. The checks stay wide while such rows exist.
- The checks take ACCESS EXCLUSIVE and scan the ledger, as in SIM-260: deploy at a quiet time.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/admin/points/event-hold` | none | `{ hold: { id, heldAt, members } \| null }`; `members` = still to be returned | 200 (also while points are off) | Admin |
| POST | `/api/admin/points/event-hold` | `{ requestId }` | `{ hold }` | 201 held; 200 replay, or nobody has cookies (`hold: null`); 400; 409 `points_off`; 409 `not_allowed` when another hold is open | Admin |
| POST | `/api/admin/points/event-hold/return` | `{ holdId }` | `{ hold: null }` | 200, also for a replay; 400; 404 `not_found`; 409 `points_off` | Admin |

All use `withAuth(..., { tier: "admin" })` and `no-store`. Refusals come before the first write (R7). Existing codes only.
No endpoint returns a per-member amount.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| T1 `src/lib/points/sources.test.ts` › both sources are not earned, not spends, not reversible; only `event_hold` is negative. The three migration-sync tests pass unedited | AC 4 |
| T2 `src/server/points/points.db.test.ts` › same cases as `battle sources (db)`: sign, unique ref, no reversal; spend changes, earned does not. Plus the `schema-check` block | AC 3, 4 |
| T3 `src/app/api/admin/points/admin-points-routes.test.ts` › three new exports are marked, a Manager gets 403 before the service, status mapping, extra key or non-uuid is 400, `sub` comes from the token. `src/lib/validate/points.test.ts`: both validators | AC 3, 6 |
| T4 `src/server/points/event-hold.db.test.ts` (new) › list below | AC 1–3, 5, 6 |
| T5 `src/server/points/ranking.db.test.ts` › a hold and a return change neither `earners`, `spenders` nor both event boards; `richest` drops the member and lists them again | AC 4 |
| T6 `src/ui/points/history-format.test.ts` › both labels; `canReverse` is false for `event_return`. `celebration.test.ts`: `event_return` is not celebrated | AC 5 |
| T7 `src/ui/points/EventHoldCard.test.tsx` (new) › no hold: only the Hold button; held: date, member count and only the Return button; loading, error with Retry; dialog texts. `event-hold-api` paths, bodies and error codes. `PointsSettingsView.test.tsx`: `footer` is outside the form and absent when forbidden | AC 1, 2 |
| T8 `pnpm migrate:smoke`, `pnpm schema:check`, `pnpm test:db` on the local DB, results in impl-log | Migration |

T4 list:
- Balances 120, 0, −5 (after a reversal), an Admin's 30, a deactivated member's 7: three hold rows; balances 0, 0, −5, 0, 0.
- Event earnings after the hold, then the return: held amount plus earnings; earned totals unchanged by both actions.
- Same `requestId` twice: one set of rows, one audit row, second answer 200. The same after the return: writes nothing.
- A different `requestId` while open: 409, no rows. Return twice: one set of rows, one audit row. Unknown `holdId`: 404.
- After a return, a new hold works; a late retry of the first return does not touch it.
- Two parallel holds with different ids: one wins, one gets 409. Two parallel returns: one set of rows.
- Spend race, made deterministic: a client holds the member row `for no key update` with an uncommitted −40 spend of 100;
  start the hold, commit the spend; the held amount is 60 and the balance is 0.
- Hold in parallel with `sendGift` of the whole balance: the sender never goes below 0.
- Reversal of an older grant during the hold: balance −X; after the return it is the old balance −X.
- Points off: hold and return give `points_off` and write nothing; after switching on, the return works.
- Another org: its rows are untouched and its Admin gets 404 for this `holdId`.
- Audit meta equals `{ members: n }`; no notification rows. `listOwnHistory` returns both rows with no `reason`.

## Approach
1. **Migration, source lists, labels, spec** first (T1 fails until the lists and the SQL match).
2. **`event-hold.ts`**. Every query keeps `org_id = $1` through `orgQuery` (R6). Lock order, documented in the file header:
   1. `pg_advisory_xact_lock(hashtextextended('simap.points_event_hold:' || o.org_id::text, 0))`, as in `announcements.ts:72`;
   2. hold only: `select id from members where org_id = $1 order by id for no key update`.
3. **`holdAllCookies(pool, scope, { sub }, requestId)`** in one `withTx`: advisory lock → `points_off` → a row with this ref
   exists: replay, 200 → an open hold exists: 409 → lock members → insert → audit. The insert must be a **separate statement
   after the lock** (READ COMMITTED takes a new snapshot, so it sees spends that were in flight):
   ```sql
   insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
   select b.org_id, b.member_id, -least(b.total, 2147483647)::int, 'event_hold', $2::text, null, $3::text
     from (select org_id, member_id, sum(amount) as total from points_ledger
            where org_id = $1 and member_id = any($4::uuid[]) group by org_id, member_id having sum(amount) > 0) b
   returning member_id
   ```
   No `on conflict`: an unexpected clash must roll everything back. Zero rows: 200, `hold: null`, no audit.
4. **`returnHeldCookies(pool, scope, { sub }, holdId)`**: advisory lock → `points_off` → no `event_hold` row with this ref:
   404 → insert `-h.amount`, `event_return`, `h.ref` from the hold rows `order by h.member_id`, with `on conflict (org_id,
   member_id, source, ref) do nothing` → audit only when rows were written. It only adds cookies, so it locks no member.
5. **`readEventHold`**: `event_hold` rows with no matching `event_return` (`not exists` on org, member, source, ref), grouped by
   `ref`: id, `min(created_at)` in ISO, count.
6. **Audit**: `points.event_hold` / `points.event_return`, entity `points_ledger`, `entityId` = hold id, `meta: { members: n }`.
   No total: in a one-member org it would be that member's balance.
7. **Why the races are safe**
   - Spends (unlock, music, SiLoteri buy, gift) take the same member lock before they read the balance. Each one is either
     included in the hold or sees 0 after it.
   - Awards, refunds, prizes and reversals only take `for key share`, which does not conflict. One committing just after the
     sum stays in the balance as an event cookie (or as Q5). Nothing is lost or doubled.
   - The member sync locks all members in no fixed order (`identity/sync.ts:124`). At worst Postgres aborts one of the two;
     the hold rolls back whole, and the retry uses the same request id.
8. **UI card** (Admin page only): `useLoaded(api.get)`; one button by state; `EntityFormDialog` as the confirmation (pattern:
   `PublishConfirmDialog`). One request id per opened dialog, kept for retries in it; buttons disabled while sending. On
   success or `not_allowed`: close, reload the state. Other errors: `apiErrorMessage` in the dialog. The header balance
   refreshes on the next navigation, as today.
9. **Copy** (`pointsCopy`):
   - `sources.event_hold`: "Held for the event"; `sources.event_return`: "Returned after the event".
   - Title "Event cookies". Lead: "Set every member's cookies to 0 for an event and give the same amounts back after it. Needs cookies turned on."
   - Not held: "No cookies are held." Button "Hold all cookies". Held: "Held since 24 Dec 2026: 42 members." Button "Return cookies".
   - Hold dialog: "Every member's balance becomes 0, Admins included, until you return the cookies. Cookies earned after this are theirs to keep. Members are not notified."
   - Return dialog: "Each member gets back exactly the cookies that were held. Cookies earned since then stay."
   - Nobody has cookies: "No member has cookies to hold."
10. **Spec and decision**:
    - §4 PointsLedger row: "event hold (D242): `event_hold` (−balance) and `event_return` (+the same amount), both ref = hold id".
    - PTS constraints and PTS-01: add both sources to the not-earned lists. PTS-03: never reversed.
    - PTS-02, new item **Event hold (D242)**: "An Admin sets every positive balance in the org to 0 with one ledger row per
      member and later returns exactly those amounts, once. One hold is open at a time. Admins and inactive members are
      included. Refused while cookies are off. No notification; one audit row per action with the member count only."
    - §12: one 2026-12-23 row. D242: Ming's quotes plus the Q1–Q6 defaults, marked as defaults until Ming answers at the gate.
11. **Screenshots** in `work/tickets/SIM-269/screenshots/` from `/dev/ranking?view=hold` (desktop and 390 px), linked in the PR.

Rules: R1 (UI imports lib only), R2 (expand-only), R6, R7 (409/404 before any write), R3 (no amounts in logs).

## Specialist input used
None (no consult files).

## Assumptions
- **SIM-268 is merged first.** Shared files: `PointsSettingsView.tsx`, `copy/points.ts`, `lib/validate/points.ts`,
  `ranking.db.test.ts`, the ranking demo, `schema-check.mjs`, the migrations README, the spec and decisions.
- **SIM-264 (pet battle service; in progress on its own branch per the SIM-268 plan, BACKLOG in this tree)** will write battle rows. Its stakes must lock both members `for no key update`
  in id order, or they can race or deadlock with the hold. Tell its implementer; expect a rebase in the shared docs.
- The hold time and `EVENT_RANKING_START` are independent. Cookies earned after 00:00 on Dec 24 but before a later hold are
  held, yet still count on the event boards.
- A balance above 2,147,483,647 is held up to that number (`amount` is an integer); not realistic, but it must not fail the hold.
- D242 is free if SIM-268 lands with D241; check at rebase.

## Blocking questions
None

## Split proposal
None. About 300 changed lines of code plus tests and docs. Hold without return must not ship alone, so it is one PR.
