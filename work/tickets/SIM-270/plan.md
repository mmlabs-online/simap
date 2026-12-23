Status: READY

# Plan — SIM-270: Limit how often a member opens a pet battle challenge, and index recent results by room (GAM-09)

## In short
- A member can open one challenge every 3 seconds and 10 in 10 minutes, counted per org. The next one is refused with
  429 and "Too many challenges in a short time. Try again in 4 minutes."
- The count uses the challenges already stored in `pet_battles`, so it survives a restart and needs no new table.
- One migration adds two indexes: one for this count, one for a room's latest finished match. It changes no table or
  data, and the previous image keeps working.
- Size: about 300 changed lines, more than half of them tests.

### Questions for Ming
Approving the plan accepts the defaults.

1. **Do challenges that became a match count toward the 10?** Default: **yes, every opened challenge counts**, as you
   approved it ("10 in 10 minutes").
   - By the GAM-10 times a match lasts at least 7 s. A fast real one (2 to 4 rounds, about 2 s to choose) takes about
     11 to 19 s; D236 expects about 1 minute.
   - Two members who rematch quickly can therefore reach the limit, but only if the same one challenges every time and
     each match plus the next challenge takes under 60 s on average. The other member can still challenge, so a pair
     gets up to 20 matches in 10 minutes.
   - Alternative: count only challenges nobody accepted. Fast rematches are then never refused, but two members can
     keep an arena busy by accepting and giving up in a loop.
2. **Where to fix a small existing bug?** If the answer to Challenge is lost, the waiting sheet can still appear from a
   later read. Cancelling there keeps the old request id, so the next press of Challenge gets the cancelled challenge
   back and the sheet closes. The press after that works. Confirmed by reading the code, not reproduced. Default: **a
   separate bug ticket**, because it is outside this ticket's approved scope (R4) and the limit does not make it worse.
   Alternative: include it here (one line in `battle-flow.ts` and one test).

## Scope summary
- Ticket: "A per-member limit on opening challenges: one every 3 seconds and 10 in 10 minutes." "An index for a room's
  recent finished matches." "The spec text, the decision row, and the message for the new refusal."
- Ming, 2026-12-23: "Tạo ticket này", after that proposal.
- GAM-09 *Idempotent* (D168): "a re-send writes nothing new and returns the first result."
- GAM-11 *Updates*: "Each change sends a data-free `battle` room signal (D93) and viewers re-read the match."
- GAM-09 *Refusals* (`docs/spec-v1.md:3940-3943`) has no limit yet; this ticket adds it.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Too fast: 429, `Retry-After`, clear message; nothing written, no signal | T1 (boundaries), T2 (header), T4 and T5 (rows and signal), T10 and T11 (client and message) |
| 2 | The same request id returns the first result and does not count | T6 |
| 3 | Per member and per org; others not affected | T4 (second member), T7 (same `sub`, second org) |
| 4 | A room with no live match uses the new index with a long history | T9 |
| 5 | Forward-only, works with the previous image | Read the SQL: two `create index`, nothing else. `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check`. No earlier migration file in the diff |
| 6 | Spec and decision row | GAM-09 text and the new row in `work/decisions.md` match this plan |

"Nothing written, no signal" is checked on `openChallenge`. The route first runs `settleBattlesQuietly`
(`src/app/api/pet-battles/route.ts:37`), which may end an overdue match and signal it. That is existing behaviour
(GAM-10 *No scheduler*), not an effect of the refused opening.

## Ming verification after merge
None. Release order is already in `work/ming-todo.md` M-267 (this ticket ships with or before the battle release).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261223170000_pet_battles_indexes.sql` | New: two indexes | AC 4, cheap count | **Yes** |
| `db/migrations/README.md` | One entry after the last one (line 612) | Repo convention | No |
| `scripts/schema-check.mjs` | Two names in the list at 8176-8178 | The check compares the exact list | No |
| `src/lib/pet-battle/gates.ts` | `OPEN_LIMIT`, `openWaitS`; extend the header comment | Pure rule | No |
| `src/lib/pet-battle/gates.test.ts` | T1 | Boundaries | No |
| `src/server/pet-battle/challenge.ts` | `RECENT_OPENS_SQL`, the check, the refusal type | The limit | No |
| `src/server/pet-battle/read.ts` | Move the history query (76-78) unchanged into exported `ROOM_RECENT_SQL` | T9 tests the exact SQL | No |
| `src/server/pet-battle/respond.ts` | Set `Retry-After` | AC 1 | No |
| `src/app/api/pet-battles/routes.test.ts` | T2 | AC 1 | No |
| `src/test/db/pet-battle.ts` | `ageOpens`, `addOpens` helpers | Existing and new DB tests | No |
| `src/server/pet-battle/challenge.db.test.ts` | T4 to T8; age earlier openings (see *Existing tests*) | AC 1-3 | No |
| `src/server/points/history.db.test.ts` | Age the first opening in the loop at 457 | Would get 429 | No |
| `src/server/pet-battle/indexes.db.test.ts` | New: T9 | AC 4 | No |
| `src/lib/api/error.ts` | `too_many_challenges` after `daily_stake_limit` | Error code list | No |
| `src/ui/copy/api.ts` | Its generic message | `satisfies Record<ApiErrorCode, string>` | No |
| `src/ui/copy/pet-battle.ts`, `pet-battle.test.ts` | Refusal message with the wait; T11 | AC 1 | No |
| `src/ui/pet-battle/battle-api.ts`, `battle-api.test.ts` | Read `Retry-After`; T10 | AC 1 | No |
| `src/app/dev/pet-battle/PetBattleDemo.tsx`, `page.tsx` | Demo state `limited`, for the PR screenshot | UI PR rule in `CLAUDE.md` | No |
| `docs/spec-v1.md` | GAM-09 text | AC 6 | No |
| `work/decisions.md` | Decision row (on `main`, by the orchestrator) | AC 6 | No |

Not changed: `battle-flow.ts` (unless Ming picks the alternative in question 2), `StakeViews.tsx` (its `Alert` already
shows any refusal), `apiFetch` (re-sends only on 401/403).

## Data model / migration
`db/migrations/20261223170000_pet_battles_indexes.sql`, with a header comment in the style of the SIM-260 file:

```sql
set local lock_timeout = '5s';

-- The opening limit (GAM-09) reads one member's newest challenges, whatever their status.
create index pet_battles_org_challenger_opened_idx on pet_battles (org_id, challenger_id, opened_at);
-- A room with no live match reads its latest finished one (GAM-11).
create index pet_battles_org_room_finished_idx on pet_battles (org_id, room_id, ended_at)
  where status = 'finished';
```

- No column, constraint or data change. The previous image ignores the indexes and does not enforce the limit (R2).
- `create index` blocks writes to `pet_battles`, not reads, while it builds. Battles are not on in production yet, so
  the table should be empty or small. If the lock is not free in 5 s, the file rolls back whole and can be run again.
  The migrator runs each file in a transaction, so `concurrently` is not possible.
- Downgrade: forward-only; a later migration may drop both indexes. Rolling the app back needs nothing.
- `20261223160000` is the newest file in this checkout. Before the PR, check `origin/main` and open PRs, and rename
  the file if its version no longer sorts last.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/pet-battles` | unchanged | New refusal: 429 `{ "error": { "code": "too_many_challenges" } }` with `Retry-After: <whole seconds, 1 or more>` | adds 429 | unchanged (member) |

The wait is only in the header, as in chat.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| T1 `gates.test.ts › openWaitS` | None yet: null. 2,999 ms after the last: 1; exactly 3,000 ms: null; 0 ms: 3. Nine in the window: null. Ten: waits for the tenth newest; exactly 10 minutes old: null. Both limits apply: the longer wait, in both directions. More than ten rows, any order |
| T2 `routes.test.ts › a limited opening is 429 with Retry-After` | `retryAfterS: 240` gives header `240`, body with the code only, `no-store` |
| T3 `scripts/schema-check.mjs › 50 table, constraint and index names` | Both new index names exist |
| T4 `challenge.db.test.ts › open limit (db) › open, cancel, open again` | 429 with `retryAfterS` 1 to 3; counts unchanged; a second member opens at the same arena at once |
| T5 same › `a limited opening sends no signal` | Listen on `ROOM_EVENTS_CHANNEL` as in `play.db.test.ts:311-316`. After the refusal send one marker with `pg_notify` and wait for it, then compare this org's signals: only those of the open and the cancel. No fixed sleep |
| T6 same › `a re-sent opening while limited` | The first id again: 200, same match, counts unchanged. Re-sent several times, it does not lengthen the wait of a new id |
| T7 same › `ten in ten minutes, per org` | Ten stored openings (cancelled, expired and finished), the tenth newest 9 minutes old: 429, `retryAfterS` 50 to 60. With nine: 201. A member with the same `sub` in a second org: 201 |
| T8 same › `refused openings do not count, and other refusals come first` | Twelve `stake_limit` refusals, then 201. While limited after a cancel, stake 21 still answers `stake_limit` |
| T9 `indexes.db.test.ts › EXPLAIN (db)` | Below |
| T10 `battle-api.test.ts › reads Retry-After` | `240` gives `retryAfterS: 240` (not 60); a missing or non-numeric header leaves it out |
| T11 `pet-battle.test.ts › the opening limit says how long` | 3: "3 seconds"; 240: "4 minutes"; no value: the API message |

**T9.** Follow `src/server/points/ranking.db.test.ts:681-738`: `explain (format json)`, a walk over the plan nodes, one
transaction that is always rolled back, and the client discarded if the rollback fails.
1. In that transaction insert 5,000 finished matches (`generate_series`, one member against another, one room,
   `outcome = 'draw'`, `opened_at` and `ended_at` one minute apart per row, the newest 20 minutes old), then
   `analyze pet_battles`.
2. `set local enable_bitmapscan = off`, so the plan shows whether the index also gives the order.
3. `ROOM_RECENT_SQL` uses `pet_battles_org_room_finished_idx` and `RECENT_OPENS_SQL` uses
   `pet_battles_org_challenger_opened_idx`, each with no `Sort` node.
4. Control: drop the target index in the same kind of transaction; its name is gone from the plan.

One difference from the ranking test: the competing indexes stay. Dropping them only proves that the index *can* be
used, while AC 4 asks that it *is* used with a long history. BUG-031 came from few rows and statistics left by other
files. Here the statistics are taken in the same transaction and the other paths read 5,000 rows instead of about one.

**Existing tests.** Ended rows cannot be updated (trigger `pet_battles_sync_fighters_trg`, error 55000). Two helpers:
- `ageOpens(f)`: moves `opened_at` of the member's **ended** challenges back 11 minutes. It disables the trigger inside
  one transaction, as `endedAgo` does in `read.db.test.ts:137-152`. Never for an open challenge: that would expire it.
- `addOpens(f, secondsAgo[], status?)`: inserts ended rows with a chosen `opened_at`. Inserts are allowed.

| Place | Why it would get 429 | Change |
|---|---|---|
| `challenge.db.test.ts:529` | `a` opened `old` a moment before | `ageOpens(a)` before it |
| `challenge.db.test.ts:577`, `:582` | `c` opens three times | `ageOpens(c)` before each |
| `challenge.db.test.ts:654`, `:666`, `:698` | `a` opens a second time | `ageOpens(a)` before each |
| `challenge.db.test.ts:569` | `finishedMatch` stores `opened_at = now()` | In `finishedMatch` (106-114) store `opened_at` one minute before `startedAt` |
| `history.db.test.ts:457` | `a` opens twice in a loop | `ageOpens(a)` at the end of each turn |

The refusals asserted at `challenge.db.test.ts:169`, `:173`, `:558` and `:696` stay as they are because of the chosen
placement. `read.db.test.ts`, `settle.db.test.ts` and `play.db.test.ts` open once per member. `schema.db.test.ts` inserts
rows directly.

## Approach
1. **Pure rule** in `gates.ts`:
   ```ts
   export const OPEN_LIMIT = { gapMs: 3_000, windowMs: 600_000, perWindow: 10 } as const;
   /** Whole seconds until this member may open again (GAM-09), at least 1; null = now. `recent`: their opening times. */
   export function openWaitS(recent: readonly Date[], now: Date): number | null
   ```
   Allowed again at the later of "newest + 3 s" and "tenth newest + 10 min". Do not copy `decideChatRate`: it returns
   the short wait first.
2. **Server.** In `openChallenge`, after `stakeCheck` (line 201) and before the insert, using the `now` from line 189:
   ```sql
   select opened_at from pet_battles
   where org_id = $1 and challenger_id = $2 and opened_at > $3 order by opened_at desc limit 10
   ```
   `$3` is `now` minus 10 minutes. The own member row is already locked (line 179), so one member's openings are
   counted one at a time. Return `{ ok: false, status: 429, code: "too_many_challenges", retryAfterS }`.
3. **Placement: last check before the insert.** The replay lookup stays first, so a re-send is never limited.

   | A limited member who also… | Right after the replay lookup | Before the insert (chosen) |
   |---|---|---|
   | already has a challenge or match | 429 | `already_in_battle`, with "Open it" |
   | finds the arena busy | 429 | `arena_busy` |
   | walked away, has no pet or too few cookies | 429 | the reason they can fix |
   | has battles switched off | 429, then `battles_off` later | `battles_off` |
   | has no other problem | 429 | 429 |

   Neither place leaves a hole. Every opening that would write and signal passes the check. A refused one writes and
   signals nothing. It still costs one short transaction, as every refused opening does today; the chosen place adds a
   few reads for a limited member.
4. **Response.** `battleResponse` sets `Retry-After` when the refusal has `retryAfterS`. 429 is a domain refusal, given
   before any write (R7).
5. **Client.** `errorOf` reads `Retry-After` as digits into `BattleFailure.retryAfterS`. Do not use `parseRetryAfter`
   (`src/lib/chat/composer.ts:62`), which caps at 60 s. The message uses `waitText` (`src/lib/format.ts:15`):
   `Too many challenges in a short time. Try again in ${waitText(s)}.` Without a value it falls back to the API message
   `Too many challenges in a short time. Wait a while and try again.` The button stays enabled and there is no
   countdown. A 429 already renews the request id (`submitOutcome`), so the next press is a new request.
6. **Spec**, in GAM-09:
   - New bullet after *One at a time*: "**Opening limit** (D244). A member opens at most one challenge every 3 seconds
     and 10 in 10 minutes, per org. Every opened challenge counts, whether it was cancelled, expired or played; refused
     openings and re-sends do not. Beyond that: 429 `too_many_challenges` with `Retry-After` (the longer wait when both
     limits apply); nothing is written and no signal is sent. Accepting is not limited."
   - *Refusals*: add "429: `too_many_challenges` (*Opening limit*), checked last."
7. **Decision row.** D243 is the last one here, so D244; check `origin/main` first and use the same number in the spec:
   "SIM-270, pet battle opening limit (GAM-09): one challenge every 3 seconds and 10 in 10 minutes per member and org,
   counted from the stored challenges, matches played included; refused openings and re-sends do not count; 429
   `too_many_challenges` with `Retry-After`. Amends GAM-09." Add Ming's answers to the two questions.
8. Run the Checks, `pnpm test:db`, `pnpm migrate:smoke` and `pnpm schema:check`. Screenshot `/dev/pet-battle?state=limited`
   for the PR. That demo state answers `{ status: 429, code: "too_many_challenges", retryAfterS: 240 }` and submits by
   itself like `refusal` (lines 120 and 176).

Rules: R1 (pure rule in lib), R2, R6 (org and member from the verified scope), R7, R5 (tests above).

## Specialist input used
- Database: adopted the count in the database, both indexes, the longer wait, the disabled-trigger helper and the
  schema-check change. Not adopted: the check right after the replay lookup (step 3), dropping competing indexes in the
  EXPLAIN test (T9), and the test with two parallel openings: the second is already refused as `already_in_battle`,
  so it would not test the limit.
- API: adopted the placement before the insert, the code name, the header, the unclamped wait, no blocked button.
  Corrected: "`challenge.db.test.ts` looks mostly safe" (seven places change), and reaching 10 in 10 minutes is less
  rare than it says (question 1).

## Assumptions
- No open ticket that edits the same code is `IN_PROGRESS` or `REVIEW`. SIM-271 and SIM-271.1 are `DONE`; `docs/spec-v1.md`,
  `src/lib/api/error.ts`, `src/ui/copy/api.ts`, the migrations README and `schema-check.mjs` may need a rebase.
- A member who cancels to change the stake and opens again within 3 s sees the message. This is intended.
- Follow-up, not in this ticket: `readMyBattle` (`read.ts:132-134`) reads a member's whole match history.

## Blocking questions
None. The two questions at the top have defaults.

## Split proposal
None.
