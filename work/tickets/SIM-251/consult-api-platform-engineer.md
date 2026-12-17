# Consult — api-platform-engineer (SIM-251)

**Findings**

- Route `src/app/api/points/ranking/route.ts`: GET, `withAuth` tier `user`, `no-store`, `force-dynamic`. A validator failure maps to a bare 400 `invalid_request`. A missing pool returns 503 `unavailable`. A points-off org gets `POINTS_OFF` from `readRanking`.
- The wire param is `month=current|previous`, not `which`. `RankingWhich` is only the TS type name. `validateRankingQuery` reads only `month` and ignores other params, so an old server would silently ignore `?board=`.
- DTO today: `{which, month, items[{rank, displayName, character, points, isMe}], own: {rank|null, points} | null}`. `own` is null for the super-admin grant and for Admins (`rankedMemberId`). No ids or timestamps are exposed (PTS-10).
- `src/server/points/ranking.ts` runs one SQL, `RANKING_SQL`, filtered on `earn_month`. The member filters are already right: active, not leaving, `tier is distinct from 'admin'`. `earn_month` cannot give a week window, so the week boards need a `created_at` range plus the `reverses` join.
- `rankRows` and `topAndOwn` in `src/lib/points/ranking.ts` are generic: earned desc, folded name, shared rank, drop values <= 0. All three boards can reuse them.
- Client `points-member-api.ts`: `ranking(which)` calls `?month=${which}`. Its strict `readRanking` requires `which` in (`current`, `previous`), `month` as a string, `items` as an array and `own` as null or a record. A new-shape body would fail that reader with `internal`, and an old-shape body would fail a new reader.
- Error codes in use are `invalid_request`, `unavailable`, `unauthenticated`, `forbidden` and the points-off answer.

**Recommendations**

1. **One endpoint**, `GET /api/points/ranking?board=richest|earners|spenders`. The ticket AC already specifies it, and the auth, points gate and own-rank logic are shared. The page fires three parallel calls, one per board. A combined `board=all` would save the repeated settings, member and look-option reads, but I would skip it. Three small top-10 calls are fine.
2. **Validator**: replace `validateRankingQuery` with `board`.
   - Accept exactly one of the three values.
   - A missing, empty, repeated or unknown `board` returns 400 `invalid_request`. Do not default it. A default would let an old client's `?month=current` silently get a richest board it cannot parse.
   - `?month=previous` also gets 400.
   - Return `{ok:false, field:"board"}`.
3. **DTO**: `{board, weekStart?, items, own}`.
   - `board` is echoed back.
   - `weekStart` is a `YYYY-MM-DD` string for the UTC+7 Monday. It is present on `earners` and `spenders` and omitted on `richest`. It is optional and additive.
   - `items` and `own` keep their shape. `points` means balance, earned or net spent depending on the board.
   - Drop `which` and `month`, and do not keep them as aliases.
4. **Client reader**: require `board` to be one of the three, `items` to be an array and `own` to be null or a record. `ranking(board)` calls `?board=...`. Check that the returned `board` equals the requested one, and return `internal` on a mismatch.
5. **Errors**: no new codes. 401 and 403 come only from `withAuth` (R7), and the route is read-only, so there is no late-refusal risk.
6. **Caching**: keep `no-store` and `force-dynamic`. Responses are per viewer (`isMe`, `own`) and org-scoped (R6), so there should be no shared cache. Add no in-process cache. The boundary and reversals would make it stale, and top 10 is cheap.
7. **Server shape**:
   - Export `RICHEST_SQL`, `EARNERS_SQL` and `SPENDERS_SQL`.
   - `readRanking(db, scope, sub, access, board, now)` picks the SQL by board.
   - Compute the week start in `src/lib/points/ranking.ts` as Monday 00:00 `Asia/Ho_Chi_Minh`. Pass it as a `timestamptz` bound and never use `'UTC+7'` (D35). Use `[weekStart, weekStart + 7 days)`.
   - Reuse `NOT_EARNED_SQL`.
   - For reversals, use the reversed row's `created_at` through `reverses`.
   - Richest must use the same balance expression as `/api/points/me`, so the DB test can assert equality.
   - Spenders: spends minus `music_refund` in the same week. Do not subtract `lottery_prize`. Drop net <= 0.
8. **Deploy compatibility**: the exposure is a short mixed window, and everything involved is read-only.
   - Old client on new server: `?month=current` gets 400, and the old page shows its error state until reload.
   - New client on old server: `?board=` is ignored and the body is the monthly DTO. The new reader rejects it, so the page shows an error.
   - There is no schema change unless EXPLAIN demands an index, so the previous image keeps working against the same DB.
   - I recommend no shim, which matches the ticket's "monthly removed" scope.
   - If a clean window is wanted, add a one-release shim. When `board` is absent and `month` is `current|previous`, return the old DTO. That means keeping `earn_month`, `RANKING_SQL` and the old reader for one more release, then removing them in a follow-up (R2).

**Risks**

- A missing index on `points_ledger (org_id, created_at)` could make the week queries scan the whole org ledger. Adding one would make this a High path and move the gate to `plan-approval` (R2, expand-only).
- The richest board aggregates the full org ledger on every call, three times per page open. Use a stored balance if one exists. Otherwise check the cost with the `database-optimizer`.
- The week-boundary and reversal-via-`reverses` logic carries the most correctness risk. It needs DB fixtures at Sunday 23:59 versus Monday 00:00 UTC+7, and a reversal that falls in a different week from its original row.
- `rankRows` drops values <= 0 and the SQL also uses `having sum > 0`. Keep both so a negative net never lists.
- Other consumers of `RankingDto`, `which` or `RankingWhich` need a repo grep. These are `RankingPage`, `RankingView`, `ShortcutCards`, any dev or demo page, tests and fixtures.

**Open questions**

- Board labels: the Vietnamese brand names or English labels (D36)? The ticket already flags this for Ming.
- Is the one-release compat shim wanted, or is a brief error during deploy acceptable? I recommend no shim.
- Is a combined `board=all` response wanted instead of three parallel calls? I recommend no.
- Should `weekStart` be in the DTO so the UI can show "week of ..."? I recommend yes, as an optional field.
