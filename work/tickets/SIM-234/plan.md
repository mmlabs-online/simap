Status: READY

# Plan — SIM-234: SiLoteri any-order schema: draw match rule, 2-digit prize, ticket digit set (GAM-01–03, D219)

## Scope summary
This ticket covers only the migration, the DB tests and the schema-check. It changes no app code (`src/server/**`, `src/lib/**` and `src/ui/**` stay untouched). The engine, buy, settings and UI work is in SIM-235 to SIM-238.

Spec §4 (`docs/spec-v1.md`):
- l.172 LotterySettings: "2-digit prize (D219; default 100, range OQ-296; 0 = no 2-digit prize) … Expand-only migration (R2)."
- l.173 LotteryDraw: "match rule (`exact` for draws opened before the D219 deploy, `any_order` for draws opened after it; set when the draw opens and never changed, OQ-298), 2-digit prize (copied from the settings when the draw opens; 0 on `exact` draws) … 2-digit ticket count and 2-digit total paid (D219; 0 on `exact` draws)".
- l.174 LotteryTicket:
  - "number (0–999 …; on `any_order` draws stored and shown sorted ascending, 581 → 158, OQ-303), digit set (D219: the three digits sorted, e.g. 581 → "158"; set only on `any_order` draws, null on `exact` draws) … status (active / won / won_2 / lost; `won_2` = exactly 2 digits matched, D219), digits matched (0–3, set at settlement)".
  - "On `exact` draws: unique (org, draw, member, number). On `any_order` draws (D219): unique (org, draw, member, digit set) … Expand migration (R2): new nullable columns and a unique index on the digit set (nulls never collide)."

Open questions:
- OQ-296: "a whole number 0–10,000 (0 = no 2-digit prize; tickets with 2 matches are then `lost` …)". This is why a `lost` ticket may have `digits_matched = 2`.
- OQ-297: one combined `lottery_prize` row. No ledger migration.
- OQ-298: "the match rule is fixed when a draw opens …; existing rows get `exact`."
- OQ-302: the cap of 80 is an engine constant, like the cap of 500. It gets no DB column.
- OQ-303: "stored canonically sorted ascending".

D219 (`work/decisions.md` l.226): "(4) One ticket per digit set per member per draw (581 = 158). (5) Draws opened before the deploy settle under the old exact-order rule; the new rule applies to draws opened after it."

Spec conflict, flagged and answered by the spec (the ticket's technical note leaves the choice to the planner):
- The plan uses the spec's shape: a separate `digit_set` text column with its own unique key, and `number` also stored sorted. It does not use the architect's "sorted `number` + reuse the old key" alternative.
- Second conflict: the spec says the 2-digit count and total are "0 on `exact` draws". Settled draws can't be backfilled, because the guard forbids it and the previous image writes null. So the plan allows **null or 0** on `exact` draws, and reads treat null as 0. See Q2 under Assumptions.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Forward-only migration in `db/migrations`; applies in `pnpm test:db`; `pnpm schema:check` passes. | The new file `db/migrations/20261217160000_lottery_any_order.sql` exists and no existing migration is edited (`git diff --stat main -- db/migrations`). `pnpm test:db` is green. `pnpm schema:check` is green against `compose.dev.yml` Postgres, including "1 later run applies lottery_any_order" and every new `47 …` check. |
| 2 | Existing draws and tickets read as `exact` with null digit set; the previous image's open, buy and exact settle still work (R2). | schema-check stage 11 plus section 47: "47 stage 11 rows read exact …" and "47 stage 11 open draw settles with the previous image's SQL". `schema.db.test.ts › SIM-234 › previous image: open, buy and exact settle (verbatim SQL) still work`. `settle.db.test.ts`, `buy.db.test.ts`, `state.db.test.ts` and `admin-settings.db.test.ts` pass **unchanged** (`git diff main -- src/server/lottery/*.db.test.ts` touches only `schema.db.test.ts`). |
| 3 | Two tickets with the same digit set for the same member and `any_order` draw are refused by the unique index; `exact` draws keep unique (org, draw, member, number). | `schema.db.test.ts › SIM-234 › same member + digit set twice on an any_order draw -> 23505` (constraint is `lottery_tickets_org_draw_member_digit_set_key` or `…_number_key`, see Assumption A4). `… two exact tickets with the same number still -> lottery_tickets_org_draw_member_number_key`. schema-check "47 unique digit-set key is (org_id, draw_id, member_id, digit_set)". |
| 4 | Guards: the match rule and 2-digit prize of a draw cannot change after opening; `won_2` only from `active`. | `schema.db.test.ts › SIM-234 › draw guard: match_rule / two_digit_prize frozen …` and `… ticket guard: won_2 only from active …` (55000 `lottery_draws_append_only` / `lottery_tickets_append_only`). |
| 5 | The previous image cannot settle an `any_order` draw silently under the exact rule (DB test). | `schema.db.test.ts › SIM-234 › previous image settle SQL on an any_order draw -> 23514 lottery_draws_any_order_settled; draw stays open, tickets stay active`. Second layer: `… previous image ticket settle SQL on an any_order ticket -> 23514 lottery_tickets_digits_matched_check`. schema-check "47 previous-image settle on an any_order draw refused". |

## Ming verification after merge
- At release, the `pnpm migrate` log shows `20261217160000_lottery_any_order` applied. Then run `select match_rule, count(*) from lottery_draws group by 1` on production. Every row should be `exact`, because no image opens `any_order` draws until SIM-236.
- Operations note, to act on when SIM-236 ships (nothing changes now): once any `any_order` draw exists, rolling the app image back to a pre-SIM-235/236 image stalls that org's lottery. Buys and settles fail with 23514, nothing is paid wrongly, and a roll-forward recovers it. See Q1.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261217160000_lottery_any_order.sql` | New. Expand-only DDL: new columns, checks and a unique key on the three lottery tables; redefines `lottery_draws_guard()`, `lottery_tickets_guard()` and `lottery_tickets_before_insert()`. | Every scope bullet; R2. | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `src/server/lottery/schema.db.test.ts` | Add `describe("SIM-234 any-order schema (db)")` after the `notifications kind` describe (end of file). Extend the local helpers `draw()` (l.57–79) with optional `matchRule` / `twoDigitPrize`, and `ticket()` (l.101–126) with optional `digitSet` / `digitsMatched`. Only send those columns when they are set, so the existing tests keep sending the previous image's column list. Existing tests stay unchanged. | AC 2–5; R5. | No |
| `scripts/schema-check.mjs` | (a) New stage 11 before the new migration (pattern: stage 10, l.445–482) and add it to `laterOnly` (l.484–493). (b) "1 later run applies lottery_any_order" check next to l.528–531. (c) Update the stage-45 exact constraint lists for the three tables (l.6027–6078). (d) New section `// 47 lottery any order (SIM-234)` after section 46 (ends l.7004), before `// extras` (l.7006). | AC 1. Without (c) the stage-45 lists fail (both consults). | No (`scripts/check-layers.mjs` is the only High script) |

`src/test/db/lottery.ts` is **not** modified. Its `insertDraw` and `buyTicket` are the previous image's SQL, used by `settle/buy/state.db.test.ts`. Leaving them alone keeps the R2 proof honest. SIM-235 and SIM-236 add `matchRule` / `digitSet` options when they need them.

`work/ming-todo.md` is not touched. The rollback note lives in the migration header, and SIM-236 (the ticket that makes `any_order` draws exist) adds the Ming step.

## Data model / migration
File `db/migrations/20261217160000_lottery_any_order.sql`, one transaction. Before writing it, re-check that no newer migration exists on `main`. If one does, take a later timestamp and update the stage-11 version constant.

**Header comment** (style of `20261216110000_lottery_schema.sql` l.1–27). It covers:
- SIM-234, D219, OQ-296/297/298/302/303, and that the migration is expand-only (R2).
- What the previous image sees:
  - It never names the new columns. Defaults keep every draw it opens `exact` and every ticket it buys digit-set-free.
  - Its open, buy and exact settle work unchanged.
  - It reads `won_2` as "not won" (`state.ts`). This is harmless because `won_2` only exists after SIM-236.
- Backstops: an `any_order` draw can't be settled, and can't get tickets, from an image that does not know the rule.
- Rollback behaviour (the stall, as above). Forward-only.
- Settled rows are never backfilled: old or `exact` settled draws keep null 2-digit columns, and the API reads them as 0.
- The 80 cap is engine-only (OQ-302), like the 500 cap.
- Later-widening rule: any later `lottery_tickets_status_check` keeps `won_2`, and any later guard redefinition keeps the `any_order` settle backstop.
- Secrets: the new trigger errors use fixed messages and never include row data. Never `select *` from `lottery_draws` (GAM-07, R3).
- How a later contract migration could withdraw this one: first restore the SIM-214 bodies of the three functions (the new bodies reference `new.match_rule` / `new.two_digit_ticket_count`), then drop the constraints and columns. It must not drop them while `won_2` rows or `any_order` draws exist.

Starts with `set local lock_timeout = '5s';`. Order: settings, then draws, then functions, then tickets last.

**1. `lottery_settings`**
- `add column two_digit_prize integer not null default 100`
- `constraint lottery_settings_two_digit_prize_check check (two_digit_prize between 0 and 10000)`

Constant default, so no rewrite. Existing orgs read 100 (OQ-296, accepted).

**2. `lottery_draws`** (each `add column` uses a constant default or none, so these are metadata-only)
- `match_rule text not null default 'exact'`. The default stays `exact` permanently (OQ-298), so any draw the previous image opens is `exact`. SIM-236 writes `any_order` explicitly.
- `two_digit_prize integer not null default 0`
- `two_digit_ticket_count integer null`, with no default. Null means "not settled under D219". The backstop depends on this.
- `two_digit_total_paid bigint null`, with no default. Bigint because members × 80 × 10,000 can pass 2^31 (both consults).
- `constraint lottery_draws_match_rule_check check (match_rule in ('exact', 'any_order'))`
- `constraint lottery_draws_two_digit_prize_check check (two_digit_prize between 0 and 10000)`
- `lottery_draws_two_digit_check`:
  ```
  check (
    (two_digit_ticket_count is null) = (two_digit_total_paid is null)
    and (two_digit_ticket_count is null
         or (status = 'settled' and two_digit_ticket_count >= 0
             and two_digit_total_paid = two_digit_ticket_count::bigint * two_digit_prize))
    and (match_rule = 'any_order' or (two_digit_prize = 0 and coalesce(two_digit_ticket_count, 0) = 0))
    and (match_rule = 'exact' or status = 'open' or two_digit_ticket_count is not null))
  ```
  - Open draws: both 2-digit columns are null.
  - Settled `any_order` draws: both are set, and total = count × prize.
  - `exact` draws: prize 0, and count null or 0.
  - The last line is the structural form of the backstop. In practice the guard below raises first, with a fixed message.
- `lottery_draws_result_check` stays unchanged.
- No new index.

**3. `create or replace function lottery_draws_guard()`.** Same trigger, same constraint name and errcode. Changes from l.147–164:
- The open → open branch is unchanged. Its list is still only `carry_in` and `seed_added`, so `match_rule` and `two_digit_prize` stay frozen.
- The open → settled branch also subtracts `two_digit_ticket_count` and `two_digit_total_paid`, and never subtracts `match_rule` or `two_digit_prize`. Inside that branch, before `return new`:
  ```
  if new.match_rule = 'any_order' and new.two_digit_ticket_count is null then
    raise exception 'lottery_draws: an any_order draw must be settled with its 2-digit result'
      using errcode = '23514', constraint = 'lottery_draws_any_order_settled';
  end if;
  ```
  - This is the AC 5 backstop. A BEFORE trigger fires before the CHECK, so the error carries no "Failing row contains (… number, salt …)" detail (architect finding 4).
  - Effect on the previous image: its settle update (`settle.ts:136`) is the first statement of each draw's settle, so the whole settle transaction rolls back. The draw stays open and no ticket or ledger row is written.
- The settled-draw, delete and truncate refusals are unchanged.

**4. `lottery_tickets`** (last, because its ACCESS EXCLUSIVE steps are kept adjacent)
- `add column digit_set text null`
- `add column digits_matched smallint null`
- `drop constraint lottery_tickets_status_check`, then add it again with the same name: `check (status in ('active', 'won', 'won_2', 'lost'))`.
- `lottery_tickets_digit_set_check`:
  ```
  check (digit_set is null or (
    digit_set ~ '^[0-9]{3}$'
    and substr(digit_set, 1, 1) collate "C" <= substr(digit_set, 2, 1) collate "C"
    and substr(digit_set, 2, 1) collate "C" <= substr(digit_set, 3, 1) collate "C"
    and digit_set = lpad(number::text, 3, '0')))
  ```
  This ties the digit set to OQ-303's sorted `number`. For example, 510 → `'015'` with `number` 15.
- `lottery_tickets_digits_matched_check`:
  ```
  check (
    (status = 'active' and digits_matched is null)
    or (digit_set is null and status in ('won', 'lost') and digits_matched is null)
    or (digit_set is not null and digits_matched is not null and (
          (status = 'won' and digits_matched = 3)
          or (status = 'won_2' and digits_matched = 2)
          or (status = 'lost' and digits_matched between 0 and 2))))
  ```
  - On `exact` tickets `digits_matched` is always null (Q3).
  - `won_2` requires a digit set.
  - `lost` with 2 is allowed because of a prize of 0 (OQ-296).
  - It is the second backstop: the previous image's `update … set status = 'won'|'lost'` on an `any_order` ticket leaves `digits_matched` null, so it is refused with 23514.
- `constraint lottery_tickets_org_draw_member_digit_set_key unique (org_id, draw_id, member_id, digit_set)`
  - It is a table constraint, like the existing `_key`s, so it appears in `pg_constraint`. Its 23505 reports this name.
  - Plain, not concurrent: the runner forbids `CONCURRENTLY` and the table is small.
  - Nulls never collide, so `exact` tickets are unaffected.
  - The old `lottery_tickets_org_draw_member_number_key` is kept.

**5. `create or replace function lottery_tickets_guard()`.** Changes from l.126–136, same triggers, name and errcode:
```
if old.status = 'active' and new.status in ('won', 'won_2', 'lost')
   and (to_jsonb(new) - 'status' - 'digits_matched') = (to_jsonb(old) - 'status' - 'digits_matched') then
  return new;
end if;
```
- Keep the nested `if` on `tg_op`, and keep the delete and truncate refusals.
- Message: `'lottery_tickets: only status active -> won, won_2 or lost (with digits_matched) may change'`.

**6. `create or replace function lottery_tickets_before_insert()`.** Changes from l.172–183:
- Keep the ledger-match block first, unchanged.
- Then:
  ```
  select match_rule into r from lottery_draws where org_id = new.org_id and id = new.draw_id;
  if found and ((r = 'any_order') <> (new.digit_set is not null)) then
    raise exception 'lottery_tickets: digit set does not match the draw''s match rule'
      using errcode = '23514', constraint = 'lottery_tickets_match_rule';
  end if;
  ```
  - Declare `r text`.
  - When the draw is not found, do not raise: the FK keeps reporting 23503 `lottery_tickets_draw_fkey`, which existing tests expect.
  - The lookup is scoped by `org_id` (R6).
  - `match_rule` never changes, so no lock is needed.

**Locks.** Adding columns with constant defaults is a brief ACCESS EXCLUSIVE with no rewrite. The new CHECKs and the unique key scan small tables. `create or replace function` takes no table lock. The migration uses plain `add constraint`, not `NOT VALID` + `validate`: the tables are small, and adding a check validates it in the same transaction. Schema-check asserts `convalidated`.

**Downgrade.** None: forward-only (R2, D3). The withdrawal path is in the header.

## API contract
None. No endpoint change. App code reads nothing new until SIM-235/236/237.

## Tests to write
All in `src/server/lottery/schema.db.test.ts` under `describe("SIM-234 any-order schema (db)")`, unless the row says `schema-check`. Use the existing `expectRefused`, `draw`, `ticket`, `org`, and the `upd` / `settleSet` style.

"Prev settle SQL" means `settle.ts:136` copied verbatim. "Prev ticket settle" means `settle.ts:170` verbatim. "Prev open" means `settle.ts:242` (column list without `match_rule`). "Prev buy" means `buy.ts:252` (column list without `digit_set`).

| Test (file › name) | Covers |
|---|---|
| › settings: `insert (org_id)` gives two_digit_prize 100; 0 and 10000 accepted; -1 and 10001 -> 23514 lottery_settings_two_digit_prize_check | Scope 1, OQ-296 |
| › previous image: open (prev open column list) reads match_rule exact, two_digit_prize 0, count/total null; buy (prev buy) reads digit_set and digits_matched null; prev settle SQL + prev ticket settle on that draw: draw settled, tickets won/lost, 2-digit columns still null | AC 2 (R2) |
| › draws: any_order with prize 0 and 100 accepted; match_rule 'random' -> lottery_draws_match_rule_check; two_digit_prize -1 / 10001 -> lottery_draws_two_digit_prize_check; exact with prize 100 -> lottery_draws_two_digit_check; open draw inserted with count 0 / total 0 -> lottery_draws_two_digit_check | Scope 2 |
| › draw guard: on an open draw, match_rule (both directions) and two_digit_prize -> 55000 lottery_draws_append_only; open -> settled that also changes match_rule or two_digit_prize -> 55000 | AC 4 |
| › any_order settle: open -> settled with count 3, total 300 (prize 100) accepted; total 299 -> 23514 lottery_draws_two_digit_check; count set without total -> two_digit_check; count/total changed on a settled draw -> 55000 | Scope 2, guard |
| › previous image settle SQL on an any_order draw -> 23514 lottery_draws_any_order_settled; in one transaction with prev ticket settle after it, the tx aborts; afterwards the draw is open and its tickets active | AC 5 |
| › previous image ticket settle on an any_order ticket (draw left open, statement run alone) -> 23514 lottery_tickets_digits_matched_check | AC 5, second layer |
| › exact settle: count/total null accepted (prev); 0/0 accepted (new engine shape); count 1 total 0 -> lottery_draws_two_digit_check | Q2 choice |
| › bigint total: any_order prize 10000, count 300000 -> total 3000000000 accepted; read back as the string "3000000000" | Overflow (both consults) |
| › tickets on any_order: number 158 + digit_set '158' accepted; number 15 + '015' accepted; '185' (unsorted), '158' with number 581, '15', 'abc' -> 23514 lottery_tickets_digit_set_check | Scope 3, OQ-303 |
| › same member + digit set twice on an any_order draw -> 23505 (constraint in {lottery_tickets_org_draw_member_digit_set_key, lottery_tickets_org_draw_member_number_key}); another member same set accepted; same member same set in another draw accepted | AC 3 |
| › two exact tickets with the same number still -> lottery_tickets_org_draw_member_number_key; many exact tickets (null digit sets) for one member accepted | AC 3 (nulls never collide) |
| › match-rule insert backstop: prev buy (null digit_set) on an any_order draw -> 23514 lottery_tickets_match_rule; digit_set on an exact draw -> 23514 lottery_tickets_match_rule; digit_set ticket on another org's draw -> 23503 lottery_tickets_draw_fkey | Scope 3, consult backstop, R6 |
| › ticket guard: any_order active -> won_2 (2), won (3), lost (0, 1, 2) accepted; won_2 -> lost, lost -> won_2, won_2 -> active -> 55000 lottery_tickets_append_only; digits_matched or digit_set changed on a settled ticket -> 55000; status change with digit_set changed -> 55000 | AC 4 |
| › status/digits consistency: any_order won_2 with 3, won with 2, lost with 3, won with null, active with 0 -> 23514 lottery_tickets_digits_matched_check; exact active -> won_2 with 2 -> 23514 lottery_tickets_digits_matched_check (won_2 needs a digit set); exact active -> won with digits_matched 3 -> lottery_tickets_digits_matched_check; status 'won_3' -> lottery_tickets_status_check | Scope 3 |
| `scripts/schema-check.mjs` › stage 11 (before `20261217160000`): an org with a settings row, a settled exact draw with a won and a lost ticket, an open draw with an active ticket, all written with the previous image's SQL; "1 later run applies lottery_any_order" | AC 1, AC 2 (migration on seeded data) |
| schema-check › "47 stage 11 rows read exact: match_rule exact, two_digit_prize 0, count/total null, digit_set/digits_matched null; settings two_digit_prize 100" | AC 2 |
| schema-check › "47 stage 11 open draw settles with the previous image's SQL" (draw update + ticket update) | AC 2 |
| schema-check › "47 columns and types" (information_schema: types, nullability, defaults of the 7 new columns) | Scope 1–3 |
| schema-check › "47 unique digit-set key is (org_id, draw_id, member_id, digit_set)" (`pg_get_indexdef`) and "47 new constraints are validated" (`convalidated`) | AC 3, locks |
| schema-check › "47 previous-image settle on an any_order draw refused (23514 lottery_draws_any_order_settled)"; "47 won_2 accepted from active with digits_matched 2" | AC 4, AC 5 |
| schema-check › stage-45 lists updated: settings + `lottery_settings_two_digit_prize_check`; draws + `lottery_draws_match_rule_check`, `lottery_draws_two_digit_prize_check`, `lottery_draws_two_digit_check`; tickets + `lottery_tickets_digit_set_check`, `lottery_tickets_digits_matched_check`, `lottery_tickets_org_draw_member_digit_set_key`. The index-name list (l.6080–6092) and trigger list stay unchanged: `_key` is filtered out and no trigger is added | AC 1 |

Domain focus: empty/null fields are covered by null `digit_set`, null 2-digit columns and nulls never colliding. Bounds are covered by 0/10000/-1/10001 and 0–3. Dates are not touched.

## Approach
1. Write the migration in the order of the Data model section, with the header. Check it with `pnpm migrate` on a fresh local DB (`docker compose -f compose.dev.yml up -d`).
2. Add the optional fields to the local `draw()` / `ticket()` helpers in `schema.db.test.ts`. Add each column only when its option is set, so existing tests send exactly the old column lists. Then write the new describe block. Copy the previous image's statements verbatim from `settle.ts:136-138`, `settle.ts:170-171`, `settle.ts:242-245` and `buy.ts:252-256`, with a comment naming the source lines.
3. Update `scripts/schema-check.mjs`: stage 11, the `laterOnly` entry and check, the stage-45 lists, and section 47.
4. Run `pnpm test:db` (all lottery DB tests unchanged and green is the R2 proof) and `pnpm schema:check`. Then run the Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules:
- R2: expand-only, a new file, no applied migration edited, and the previous image is proven compatible.
- R6: new columns sit on org tables keyed by `org_id`, and the trigger lookup is org-scoped.
- R3: the new errors carry no row data, and no secret is logged.
- R1: no layer change.
- R4: no app code.
- R5: new logic has DB tests.
- R7 does not apply (no route change).

## Specialist input used
Adopted from database-optimizer:
- Findings 1–3. The redefined guards keep the same names and errcodes, and `schema-check.mjs` is added to the file list.
- Rec 1, Rec 2 (column types, `bigint` total, consistency checks), Rec 3 (backstop on draws plus second layer on tickets), Rec 4 (sorted-digit check, insert backstop, unique key), Rec 5 (guards), Rec 6 (lock order, tickets last), Rec 7 (header, previous-image test) and Rec 8 (bigint).

Adapted from database-optimizer:
- The backstop is raised from the guard trigger with constraint `lottery_draws_any_order_settled` and a fixed message, following architect finding 4. The CHECK keeps the same rule as a structural invariant.
- The checks are added plainly, not `NOT VALID` then `validate`. The consult says plain is acceptable for tiny tables, and schema-check asserts they are validated.
- The unique key is a table constraint rather than `create unique index`. It is consistent with the existing `_key`s and still a unique index.

Adopted from software-architect:
- Rec A in full: nullable 2-digit columns with no default (the precondition for the backstop), the frozen-by-omission guard design, the insert backstop with not-found falling through to the FK, ticket checks that use only the ticket row, and the header content.
- The R2 proof is running `settle/buy/state.db.test.ts` unchanged.
- Finding 5: schema-check stage-45 lists plus a new stage.
- Column name: the architect proposed `two_digit_total`; the plan uses the spec's wording, `two_digit_total_paid`.

Not adopted:
- Architect's sorted-`number` + old-key alternative. Not used, because the spec wins (ticket technical note, DB consult finding 4).
- Modifying `src/test/db/lottery.ts`. Rejected: not needed here, and keeping it untouched keeps it the previous image's SQL (see Files).
- Architect section B (SIM-235/236 work) and the release-order note are out of scope. They are recorded for those tickets: SIM-235 maps both 23505 key names to `number_taken`, and SIM-236 writes 0/0 on exact draws and computes the total as bigint.

## Assumptions
- A1 Hotspots: none in the current file set. The open tickets are SIM-228 (IN_PROGRESS) and SIM-225 (DONE), and neither plan lists `schema-check.mjs`, `schema.db.test.ts` or a lottery migration. If SIM-228 adds a migration or a schema-check stage first, the implementer rebases, keeps the migration timestamp after the newest, and renumbers stage 11 and section 47 as needed.
- A2 The migration runner wraps each file in one transaction (the existing files rely on `set local`).
- A3 New CHECK violations on `lottery_draws` raised by a *CHECK* (not the trigger) include the row in the error DETAIL in the Postgres server log. This is the same exposure the SIM-214 checks already have. The app logs only SQLSTATE, and the one path that can fire after the deploy (the previous-image settle) is caught by the trigger first.
- A4 The digit-set key duplicates the number key in effect, because `digit_set = lpad(number)` is enforced. A duplicate `any_order` ticket may report either constraint name; Postgres does not promise an order. The test accepts either, and schema-check pins the digit-set key's definition. SIM-235 maps both names.

Decisions for Ming at the plan-approval gate. They are non-blocking, and the plan implements the proposed default:
- **Q1 Rollback stall.** Once an `any_order` draw exists (after SIM-236), rolling the app back to an image before SIM-235/236 makes that org's buys and settles fail loudly (23514) until a roll-forward. Nothing is paid wrongly and no cookies are lost.
  - *Default: accept this fail-closed stall.* The alternative is letting an old image settle `any_order` draws under the exact rule, which is silent and wrong.
- **Q2 2-digit count and total on `exact` draws: null or 0.** The spec says 0. The previous image (and every row already settled) leaves null, and settled rows can't be backfilled.
  - *Default: allow null or 0 on `exact` draws, and read null as 0 (`coalesce`).* SIM-236 writes 0 on exact draws it settles.
- **Q3 `digits_matched` on `exact` tickets.**
  - *Default: always null.* The exact rule does not count digits, and the previous image can't write it. The alternative is computing 0–3 for new exact settles too, which would make old and new exact rows differ.
- **Q4 Previous-image buys into an `any_order` draw.**
  - *Default: refused at the DB* (`lottery_tickets_match_rule`). Without that, a rolled-back image could sell 581 and 158 to one member.
- **Q5 Spec shape kept.** The plan uses a separate `digit_set` column + unique key, and `number` also stored sorted (spec §4). The extra unique index is small.
  - *Default: keep it as the spec says.*

## Blocking questions
None.

## Split proposal
None. The estimate is about 150 lines of migration, about 300 lines of DB tests and about 250 lines of schema-check, so the total is above the ~400-line guide. Most of that is tests, and the migration can't merge without its tests (R5) or with `schema:check` failing (AC 1). This is one indivisible slice.
