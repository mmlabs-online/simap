Status: READY

# Plan — SIM-194: Music costs schema: ledger sources, price settings and earned filters

Batch 2026-12-10-6 (SIM-194..SIM-198). SIM-194 is the foundation. It adds the schema, the shared source lists, the
earned and reversal filters, schema-check and tests. Charging (SIM-195), skip and refunds (SIM-196), the price
settings DTO/API/page (SIM-197) and the panel UI (SIM-198) build on it and are out of scope here (R4).

## Scope summary
- `docs/spec-v1.md` PTS-12 *Prices*: "Stored on the PointsSettings row (§4) by a forward-only expand migration (R2;
  OQ-199) … defaults 1, 1, 2; whole numbers 0–1000, 0 = free".
- PTS-12 *Not earnings*: "Music spend and refund rows count in the spend balance but never in "earned this month",
  "earned all time", the own cross-org earned total or the ranking (PTS-01, PTS-08), like `purchase`."
- PTS-01 (spec line 2232): "earned this month and earned all time (all rows except `purchase` and the PTS-12 music
  spend and refund rows)". Constraints (line 2206): "earned = sum of every row except spends and their refunds
  (`purchase` and the PTS-12 music rows, Ming 2026-12-10)".
- OQ-199 (answered, D183): "four new sources, `music_upload`, `music_queue` and `music_skip` (negative) and
  `music_refund` (positive) … plus three price columns on the settings row (defaults 1, 1, 2, check 0–1000). One
  forward-only expand migration (R2, High path, plan approval), ordered after the first check-in schema (SIM-191)".
- OQ-204 (answered, D183): "like purchases, music spend and refund rows are never reversed (PTS-03)".
- D182: "Music spend and refund rows never count as earned or toward the ranking."
- D183: "four new ledger sources … and three price columns in one expand migration; … music rows are never reversed."
- SIM-191 migration header (`20261211110000_points_checkin_rule.sql:8-9`): "any later migration that widens
  `points_ledger_source_check` must keep `checkin`."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The DB accepts the four music sources with the right sign and refuses the wrong sign; existing sources still work. | `pnpm test:db`: `points.db.test.ts › music sources: right sign inserts, wrong sign -> points_ledger_sign_check` and `idempotency key (db) › each source …` (loops over all 13 sources, `checkin` included). `pnpm schema:check`: section 33 cases "music source … right sign accepted / wrong sign refused". |
| 2 | A `reversal` that points at a music row is refused by the DB. | `pnpm test:db`: `points.db.test.ts › reversal of each music row -> points_ledger_reversal_rule` (all four, including the positive `music_refund`). `reversals.db.test.ts › music rows -> 422 not_reversible, nothing written`. `pnpm schema:check`: "reversal of a music_* row refused (reversal_rule)". |
| 3 | The three price columns exist with defaults 1, 1, 2 and refuse values outside 0–1000. | `pnpm test:db`: `points.db.test.ts › music price columns: defaults 1/1/2, 0 and 1000 accepted, -1 and 1001 refused`. `pnpm schema:check`: defaults check plus range cases with `points_settings_music_prices_check`. |
| 4 | A `music_refund` or music spend row changes the spend balance but not "earned this month", "earned all time" or the ranking. | `pnpm test:db`: `points.db.test.ts › music spend and refund rows change the spend balance only`, and `ranking.db.test.ts › music rows never change the rank; a member with only a music_refund is not listed`. `pnpm test`: `sources.test.ts` partition tests and `history-format.test.ts › canReverse … music`. |
| 5 | `pnpm schema:check` knows the new sources and columns; the previous image keeps working on the new schema. | `pnpm schema:check` is green with the new section-33 cases and "1 later run applies points_music_costs". Previous image: the migration is additive only (a superset source check, a sign check identical for the old sources, a trigger that refuses only music rows that the old image never writes, columns with constant defaults). The reviewer checks that no non-test `points_settings` statement in `src/` uses `select *` or a positional insert (`settings.ts:14`, `settings-write.ts:35,62,67,80` name their columns), and that the existing `test:db` points suites pass with only the edits listed below. |
| 6 | (index note, ticket technical notes) The new earned filter still uses `points_ledger_org_month_member_idx`. | `pnpm test:db`: `ranking.db.test.ts › EXPLAIN: earned-in-month query uses points_ledger_org_month_member_idx`. |

## Ming verification after merge
- On the release that carries this migration, check that `schema_migrations` lists `20261211120000_points_music_costs`
  on the hosted DB and that Points (balance, history, ranking) still loads for an org with points on.
- Sequencing (rollback risk, DB consult): do not release SIM-195 (the first code that writes music rows) until this
  migration and the new image are live and stable. If the app rolls back to a pre-SIM-194 image after music rows
  exist, that image counts `music_refund` as earned and shows a Reverse button on refund rows. The DB trigger still
  refuses the reversal.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261211120000_points_music_costs.sql` | New expand migration (see Data model). | AC1–AC3, R2 | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | One entry after line 331 in the style of the SIM-191 entry, with a rollback note and the "keep `checkin` and the music sources" rule. | Migration log convention | **Yes** (`db/migrations/**`) |
| `src/lib/points/sources.ts` | Append the four sources to `POINTS_SOURCES` (lines 2-12) in SQL order. Add `SPEND_SOURCES`, `NOT_EARNED_SOURCES`, `NEGATIVE_SOURCES`, `NOT_REVERSIBLE_SOURCES`, `isNotReversible()`. Derive `EARNING_SOURCES` (lines 23-26) from `NOT_EARNED_SOURCES`. | The shared list (ticket scope), AC4 | No |
| `src/lib/points/sources.test.ts` | Read the latest migration that defines each rule (instead of the fixed file at line 7). Add parity and partition tests. | R5, drift guard | No |
| `src/server/points/balance.ts` | Export `NOT_EARNED_SQL`, a trusted literal list built from `NOT_EARNED_SOURCES` (pattern of `history.ts:28`). Use `source not in (${NOT_EARNED_SQL})` at lines 24-25 and update the doc comment at lines 10-11. | AC4 | No |
| `src/server/points/ranking.ts` | Line 42 uses `NOT_EARNED_SQL`. Move the query (lines 40-46) into an exported `RANKING_SQL` constant so the EXPLAIN test runs the same text. Update the doc comment at lines 22-23. | AC4, AC6 | No |
| `src/server/points/reversals.ts` | Line 60: `if (isNotReversible(original.source))` → 422 `not_reversible`. Update the comment at line 95 ("non-purchase" → "earned"). | OQ-204. The app refusal comes before the trigger backstop (R7). The architect's finding 2 calls the line 96 path a defence-only path. | No |
| `src/ui/points/history-format.ts` | `canReverse` (lines 54-58) uses `isNotReversible`. Update its comment. | Without it, a Reverse button would show on positive `music_refund` rows (architect finding 2). | No |
| `src/ui/copy/points.ts` | Four labels in `sources` (lines 119-129). Type the object as `satisfies Record<PointsSource, string>` (import type from `@/lib/points/sources`; ui→lib is allowed by R1). | Ticket scope "History labels", D36 | No |
| `src/ui/points/history-format.test.ts` | Labels are never "Other" for known sources. `canReverse` is false for each music source. Add the music sources to the `granterText` null list (lines 60-69). | R5 | No |
| `scripts/schema-check.mjs` | Line 3408: literal `NEG` list. Add `points_settings_music_prices_check` to `wantConstraints` (3457-3477). Add new section-33 cases, defaults (3719-3732), range cases (3737-3752) and "later run applies points_music_costs" (after line 275). | AC5 | No |
| `src/server/points/points.db.test.ts` | Line 26: `NEGATIVE` = `NEGATIVE_SOURCES`. Line 252 uses it. Rename the "9 sources" test (line 228). Exclude the three price columns in the column-map test (lines 344-356, see Assumptions A2). Add new tests. | AC1–AC4, R5 | No |
| `src/server/points/ranking.db.test.ts` | New music-rows test and EXPLAIN test. | AC4, AC6 | No |
| `src/server/points/reversals.db.test.ts` | New test: music rows → 422 `not_reversible`, nothing written. | AC2, R7 | No |
| `src/server/points/history.db.test.ts` | Line 50: the sign default uses `NEGATIVE_SOURCES` (no new test). | Keeps the helper correct | No |

`src/lib/points/cross-org.ts` needs no change. It only adds each org's `earnedAllTime` (architect finding 3).

## Data model / migration
New file `db/migrations/20261211120000_points_music_costs.sql`. It runs in the migrator's single transaction, with no
`begin`/`commit` and no `concurrently` (`db/migrations/README.md:8`). Intended content:

```sql
-- SIM-194 (PTS-12; D182, D183; OQ-199, OQ-204): music cost ledger sources and the three music prices.
-- Expand-only: the source check accepts a superset (four music sources appended; `checkin` kept, SIM-191); the sign
-- check is unchanged for every existing source (music_upload/queue/skip negative, music_refund positive); the
-- before-insert function also refuses a reversal of any music row (OQ-204); three price columns with constant
-- defaults (1, 1, 2; 0 = free; no table rewrite). The previous image never writes a music source, never reads the
-- price columns, and its settings update names its columns, so it leaves them untouched.
-- Rollback: none (forward-only). If withdrawn, a later migration drops the three columns and the range check. The
-- source and sign checks must stay wide while music rows exist (the append-only trigger blocks deleting them), so any
-- later migration that widens `points_ledger_source_check` must keep `checkin` and the four music sources.
set local lock_timeout = '5s';

alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase',
  'music_upload', 'music_queue', 'music_skip', 'music_refund'));

alter table points_ledger drop constraint points_ledger_sign_check;
alter table points_ledger add constraint points_ledger_sign_check check (
  (source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip') and amount < 0)
  or (source not in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip') and amount > 0));

-- Same body as 20261209120000_points_ledger.sql:52-69; only the refused source list and the message change.
create or replace function points_ledger_before_insert() returns trigger language plpgsql as $$
declare r points_ledger%rowtype;
begin
  if new.source = 'reversal' and new.reverses is not null then
    select * into r from points_ledger where org_id = new.org_id and id = new.reverses;
    if not found then
      raise exception 'reversed row not found' using errcode = '23503', constraint = 'points_ledger_reverses_fkey';
    end if;
    if r.member_id <> new.member_id
       or r.source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'music_refund')
       or new.amount <> -r.amount then
      raise exception 'a reversal reverses one whole earned row of the same member'
        using errcode = '23514', constraint = 'points_ledger_reversal_rule';
    end if;
    new.earn_month := r.earn_month;
  else   -- a reversal without `reverses` falls through; points_ledger_reversal_check refuses it
    new.earn_month := date_trunc('month', new.created_at at time zone 'Asia/Ho_Chi_Minh')::date;
  end if;
  return new;
end $$;

alter table points_settings add column music_upload_price integer not null default 1;
alter table points_settings add column music_queue_price integer not null default 1;
alter table points_settings add column music_skip_price integer not null default 2;
alter table points_settings add constraint points_settings_music_prices_check check (
  music_upload_price between 0 and 1000 and music_queue_price between 0 and 1000
  and music_skip_price between 0 and 1000);
```

- The constraint names stay the same, so `reversals.ts:96` and every existing test keep matching them. The trigger
  `points_ledger_before_insert_trg` binds by function name and is not recreated. Errcode 23514 and constraint
  `points_ledger_reversal_rule` are kept.
- Locks: each drop/add takes a short ACCESS EXCLUSIVE lock and scans the small ledger once, as SIM-191 did, under
  `lock_timeout = '5s'`. `not valid` + `validate` is not used. Existing rows satisfy the superset (DB consult rec. 1).
- `ADD COLUMN … default <constant>` is a fast default, so there is no rewrite. Existing rows read 1/1/2.
- Index: `points_ledger_org_month_member_idx … include (amount) where source <> 'purchase'` (ledger.sql:49-50) is
  **kept unchanged** (ticket technical note; default of Q1). Music rows will sit in it. The ranking filter
  `source not in (<5 literals>)` is still proven to imply `source <> 'purchase'`, so the index is usable, but each
  row is re-checked on the heap. Results stay correct. The EXPLAIN test (AC6) guards index use.
- `music_refund` needs no `reason` (reason check unchanged), and the actor `system` is already allowed. The ref
  semantics of OQ-199 (request id / queue item id) need no schema change: `points_ledger_org_member_source_ref_key`
  covers them.
- Downgrade: none (forward-only, R2). See the header rollback note.

## API contract
None. There is no endpoint change. `reversals.ts` keeps its existing 422 `not_reversible` and now reaches it for music
rows from the app check.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/sources.test.ts › POINTS_SOURCES equals the list in the latest points_ledger_source_check` | Reads `db/migrations/*.sql`, sorted by name, and takes the last file containing `add constraint points_ledger_source_check` (or the create-table definition). Exact order match. Replaces the fixed-file read at line 7. |
| `sources.test.ts › NEGATIVE_SOURCES equals the negative list in the latest points_ledger_sign_check` | Parses the first `source in (…)` of the latest sign check. Compares as sorted sets. |
| `sources.test.ts › NOT_REVERSIBLE_SOURCES equals the trigger's refused list in the latest points_ledger_before_insert` | Parses `r.source in (…)` from the latest file defining `function points_ledger_before_insert()`. Compares as sorted sets. |
| `sources.test.ts › EARNING_SOURCES and NOT_EARNED_SOURCES partition POINTS_SOURCES` | Disjoint. Union = all sources. `reversal`, `checkin`, `grant` earn. `purchase` and the four music sources do not. |
| `sources.test.ts › SPEND_SOURCES are purchase and the three negative music sources; music_refund is not-earned but not a spend` | Naming and sign semantics (architect R-1). |
| `sources.test.ts › isNotReversible: reversal, purchase and all music sources; grant, checkin, kudos are reversible` | Shared guard. |
| `sources.test.ts › every source name is a safe SQL literal (/^[a-z_]+$/)` | `NOT_EARNED_SQL` is built from constants only. |
| `src/ui/points/history-format.test.ts › every known source has its own label (not Other)` | Tightens line 44 (architect R-6). |
| `history-format.test.ts › canReverse is false for every music source, including a positive music_refund` | Added to the existing `canReverse` test. |
| `src/server/points/points.db.test.ts › music sources: right sign inserts, wrong sign -> points_ledger_sign_check` | AC1. upload/queue/skip with −1 accepted and +1 refused; refund with +1 accepted and −1 refused. |
| `points.db.test.ts › reversal of each music row -> points_ledger_reversal_rule` | AC2. Four rows, each reversed with `amount = -original`. |
| `points.db.test.ts › idempotency key (db) › each source …` (renamed from "each of the 9 sources") | AC1 "existing sources still work". All 13 sources go through `NEGATIVE_SOURCES`. |
| `points.db.test.ts › music price columns: defaults 1/1/2, 0 and 1000 accepted, -1 and 1001 refused` | AC3. Each column, constraint `points_settings_music_prices_check`. |
| `points.db.test.ts › music spend and refund rows change the spend balance only` | AC4. grant +10, purchase −3, music_upload −1, music_queue −1, music_skip −2, music_refund +1 (all in DEC) → `{ spend: 4, earnedAllTime: 10, earnedThisMonth: 10 }`. |
| `src/server/points/ranking.db.test.ts › music rows never change the rank; a member with only a music_refund is not listed` | AC4. A: grant 50 + music_queue −1 + music_skip −2 → 50. B: only music_refund +1 → not in items, own `{ rank: null, points: 0 }`. |
| `ranking.db.test.ts › EXPLAIN: earned-in-month query uses points_ledger_org_month_member_idx` | AC6. Seed about 300 rows (mixed sources and months, music included) in one org and run `analyze points_ledger`. On one client: `begin; set local enable_seqscan = off;` then `explain` `RANKING_SQL` with real params, then `rollback`. Expect the plan text to contain `points_ledger_org_month_member_idx`. |
| `src/server/points/reversals.db.test.ts › music rows -> 422 not_reversible, nothing written` | AC2 and R7 at the app level. Insert one row of each music source and call `reversePoints` → `{ ok:false, status:422, code:"not_reversible" }`. Ledger, audit and notification counts are unchanged. |
| `scripts/schema-check.mjs` section 33 additions | AC5. Each music source right sign accepted and wrong sign refused (`points_ledger_sign_check`). Reversal of each music row refused (`points_ledger_reversal_rule`). Price defaults 1/1/2 in the defaults block. `music_*_price` −1 and 1001 refused, 0 and 1000 accepted. New constraint name in `wantConstraints`. "1 later run applies points_music_costs". |

## Approach
1. **Migration** as above. Copy the function body exactly from `20261209120000_points_ledger.sql:52-69`; change only
   the list and the message. Add the README entry.
2. **`src/lib/points/sources.ts`** (pure lib):
   ```ts
   POINTS_SOURCES = [...existing 9..., "music_upload", "music_queue", "music_skip", "music_refund"] as const;
   /** Negative spend rows (PTS-09 shop, PTS-12 music). */
   export const SPEND_SOURCES: readonly PointsSource[] = ["purchase", "music_upload", "music_queue", "music_skip"];
   /** Rows that never count as earned or in the ranking: spends and their refunds (PTS-01, PTS-12 Not earnings). */
   export const NOT_EARNED_SOURCES: readonly PointsSource[] = [...SPEND_SOURCES, "music_refund"];
   /** Negative rows (points_ledger_sign_check). */
   export const NEGATIVE_SOURCES: readonly PointsSource[] = [...SPEND_SOURCES, "reversal"];
   /** Rows a reversal may not point at (PTS-03, OQ-204; the DB trigger is the backstop). */
   export const NOT_REVERSIBLE_SOURCES: readonly PointsSource[] = [...NOT_EARNED_SOURCES, "reversal"];
   export const EARNING_SOURCES = POINTS_SOURCES.filter((s) => !NOT_EARNED_SOURCES.includes(s));
   export function isNotReversible(source: string): boolean { … }
   ```
   The ticket's "one shared list of spend sources (`purchase` + the four music sources)" is `NOT_EARNED_SOURCES`. It
   is named by what it means because `music_refund` is positive (architect R-1).
3. **Earned filters**: in `balance.ts`,
   `export const NOT_EARNED_SQL = NOT_EARNED_SOURCES.map((s) => \`'${s}'\`).join(", ");`, from trusted constants
   only, never input, the same way as `history.ts:28`. `balance.ts` lines 24-25 and `ranking.ts` line 42 use
   `source not in (${NOT_EARNED_SQL})`. Never use a bound `$n::text[]`: the planner can prove the partial-index
   predicate only from a constant list (both consults). In `ranking.ts`, the query becomes an exported `RANKING_SQL`
   with the same text, so the EXPLAIN test runs exactly what production runs. The balance query sums with `filter`
   over the member's rows and uses `points_ledger_org_member_created_idx`. The partial index does not apply to it, so
   only the ranking query gets the EXPLAIN test.
4. **Reversal guard**: `reversals.ts:60` and `history-format.ts` `canReverse` use `isNotReversible`. The 422 still
   comes after the replay lookup and before any write (R7 is unchanged: no auth code, no late refusal).
5. **Copy**: four labels in `pointsCopy.sources`, with `satisfies Record<PointsSource, string>` so a missing label
   fails `pnpm typecheck`. Defaults (Q2): `music_upload: "Track upload"`, `music_queue: "Track queued"`,
   `music_skip: "Skipped a track"` (OQ-202 wording), `music_refund: "Track refund"`.
6. **Tests and schema-check** as listed. Then run the Checks (`pnpm format:check`, `pnpm typecheck && pnpm
   check:layers`, `pnpm test`, `pnpm build`), plus `pnpm migrate`, `pnpm schema:check` and `pnpm test:db` against the
   local compose DB.
7. Afterwards, grep `src/` and `scripts/` for `'purchase'` / `"purchase"` used as an earned or reversal rule. The
   only remaining hits should be the source itself (`unlock.ts`), test fixtures and the literal list in
   schema-check.mjs.

Rules:
- R1: `sources.ts` stays pure lib. `copy/points.ts` imports only a type from lib. Server SQL lives in `src/server`.
- R2: one new forward-only expand migration. No applied migration is edited.
- R6: queries stay org-scoped through `orgQuery`. No cross-org sum is added.
- R7: the domain refusal is 422 and comes before side effects.
- R5: new logic has unit and DB tests.

## Specialist input used
- DB consult rec. 1 (migration shape: drop and add, `create or replace function`, appended order, one named price
  check, `lock_timeout`, no `not valid`): **adopted**.
- DB consult rec. 2 (replace the partial index, option a): **not adopted by default**. The ticket's technical note
  and the architect (R-2) say keep it, guarded by EXPLAIN. The cost is a heap re-check, which only matters at a
  scale the ledger has not reached. Put to Ming as Q1.
- DB consult rec. 3 / architect R-1 (shared lists): **adopted, with the architect's names**. Spend = negative. Not
  earned = spend + `music_refund`. Not reversible = not earned + `reversal`. `NEGATIVE_SOURCES` drives the sign map.
- DB consult rec. 4 (refund counts in spend, not in earned): **adopted** (AC4 test).
- DB consult rec. 5 / architect R-5 (schema-check cases, `NEG` literal list): **adopted**. The index count `=== 3` at
  line 3490 stays because the index is kept.
- DB consult "previous-image compatibility" and rollback risk: **adopted**, in the AC5 verification and the Ming
  sequencing note.
- DB consult "a row inserted before the migration gets the defaults": **covered by Postgres semantics** (constant
  fast default). It is not tested separately, because `test:db` applies all migrations before any test row exists.
- Architect R-2 (literal SQL from the constant, EXPLAIN in test:db, fallback `source <> 'purchase' and source not
  in (…)`): **adopted**. The fallback is used only if EXPLAIN fails (see Assumptions A3).
- Architect R-3 (`reversals.ts:60` and `canReverse` use the shared list; `reversals.ts` in scope): **adopted**. I
  agree: without it a music-row reversal reaches the DB trigger and only the defence catch at line 96 maps it to 422.
  The result is the same, but the app check should come first. `canReverse` would also show Reverse on a positive
  `music_refund`.
- Architect R-6 (`satisfies Record<PointsSource,string>`, tighten the label test): **adopted**.
- Architect R-7 (`sources.test.ts` reads the newest migration that defines the check, plus partition tests):
  **adopted**, and extended to the sign-check and trigger lists.
- Architect open question "settings DTO/readers in SIM-194?": **no**. That is SIM-197 (caller's instruction, R4).
  See A2.
- Architect "EXPLAIN for both the ranking and the earned-month query": **narrowed** to the ranking query. The
  balance query cannot use the partial index (its source filter is inside `filter (…)`, not in `where`).

## Assumptions
- A1. SIM-191 is merged: `20261211110000_points_checkin_rule.sql` is present on this branch. The new file sorts after
  it.
- A2. **Settings DTO untouched (SIM-197).** `PointsSettings`, `POINTS_DEFAULTS` and `POINTS_SETTINGS_COLUMNS`
  (`src/lib/points/settings.ts`) do not learn the price columns here. The test
  `points.db.test.ts › insert (org_id) returning *: columns equal … the column map` (lines 344-356) compares every
  column to the map and would fail. It gets an explicit exclusion
  `["music_upload_price", "music_queue_price", "music_skip_price"]` with the comment "mapped by SIM-197". SIM-197
  removes the exclusion when it adds the keys. Readers select named columns, so nothing else changes.
- A3. If the EXPLAIN test shows the planner does not use `points_ledger_org_month_member_idx` with the plain
  `not in` list, the implementer uses the architect's fallback (`source <> 'purchase' and source not in (…)` in
  `RANKING_SQL`, which matches the predicate exactly) and records it in impl-log. Changing the index is not allowed
  without Ming's answer to Q1.
- A4. The history labels are static per source. Context-specific wording (for example "Your track was skipped" with
  the track title, PTS-12 *Refund*, OQ-202) is SIM-196/SIM-198 work.
- A5. Hotspots: no ticket is IN_PROGRESS, REVIEW or DONE on the board. Within this batch, SIM-195..SIM-198 will touch
  `src/lib/points/sources.ts` (reads only), `src/ui/copy/points.ts` (SIM-197, SIM-198),
  `src/lib/points/settings.ts` and `points.db.test.ts` (SIM-197, A2). They run after SIM-194 and rebase on it.
- A6. Size: about 50 SQL lines and about 60 lib/server/ui lines. The rest is tests and schema-check, roughly 450
  changed lines in total, mostly tests. One cycle, no split.

## Blocking questions
None block the plan. The ticket is gated (Ming approves the plan, High path), so these are **questions for the
approval round**. The plan follows the default if Ming approves without comment.

1. **Partial index `points_ledger_org_month_member_idx` (`where source <> 'purchase'`).**
   (a) Keep it unchanged. The ranking query re-checks `source` on the heap, and an EXPLAIN test guards index use.
   (b) Replace it in this migration with a new index whose predicate is
   `source not in ('purchase','music_upload','music_queue','music_skip','music_refund')`, and drop the old one. The
   index stays index-only-friendly, but the previous image's `<> 'purchase'` query loses its index (slower only).
   (c) Add the new index now and drop the old one in a later contract migration.
   **Default: (a)**, as the ticket's technical note and the architect recommend. The DB consult prefers (b).
2. **History labels for the four new sources** (English copy, D36).
   **Default:** `music_upload` "Track upload", `music_queue` "Track queued", `music_skip` "Skipped a track",
   `music_refund` "Track refund".
   PTS-12 wants "Your track was skipped" for a skip refund, but `music_refund` rows also come from Admin remove, day
   end and similar cases (OQ-195), so one static label cannot say "skipped". Per-case wording is left to
   SIM-196/SIM-198.

## Split proposal
None.
