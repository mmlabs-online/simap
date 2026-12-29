## Attempt 1

# SIM-290 security review (attempt 1): no blocker, 1 should-fix, 4 notes

This review is from reading only. I had no shell, so I did not run any SQL, tests or `git diff`. I compared the migrations by reading both files in full.

## Findings

🟡 **1. Deleting a play reopens its paid win** (CWE-841). `db/migrations/20261229110000_tug.sql:94-113`
- **Risk:** The guard fires on insert and update only. The rule "one paid win per member, week and opponent" (line 86) holds only while the paid row exists. After a `delete` or `truncate` of that row, the member can win again under a new play id. The ledger's unique `ref` does not stop it, because the `ref` is the play id. The deletion also removes the evidence for a ledger row that stays.
- **Reach:** I found no app code that deletes plays, so this is not exploitable today. It would take a later purge, a bug or manual SQL.
- **Precedent:** `lottery_tickets`, `lottery_draws`, `kudos`, `cookie_gifts` and `points_ledger` all refuse delete and truncate (e.g. `20261216110000_lottery_schema.sql:137-140`). `xidach_*` has no such guard either.
- **Plan status:** The plan does not mention it or leave it to SIM-293. It is cheapest to fix now, because an applied migration cannot be edited (R2).
- **Fix:** Put this branch first in `tug_plays_guard()`, so `new` is never read when it is unset, and turn the existing `if tg_op = 'INSERT'` into `elsif`:
  ```sql
  if tg_op in ('DELETE', 'TRUNCATE') then
    raise exception 'tug_plays: plays are never deleted'
      using errcode = '55000', constraint = 'tug_plays_fixed';
  elsif tg_op = 'INSERT' then
  ```
  Then change the row trigger to `after insert or update or delete`, and add:
  ```sql
  create trigger tug_plays_no_truncate_trg before truncate on tug_plays
    for each statement execute function tug_plays_guard();
  ```
  Add a delete case and a truncate case to `src/server/tug/schema.db.test.ts` › "guard", and update the trigger, rollback and README wording.

💭 **2. The database does not tie a ledger row to a play.** `20261229110000_tug.sql:244-258`
- A `tug_reward` row is accepted with any `ref`, any positive amount, and no won play. A play can also be `reward_paid` with no ledger row.
- The plan's Assumptions leave the amounts and the win decision to SIM-293, so this is not a gap here.
- For SIM-293: update the play with `where status = 'running'`, and write the reward only if that update returned a row with `reward_paid = true`. Take the member, amount and `ref` from that row, in the same transaction. Test that each paid play has exactly one matching reward row and that no reward row lacks a play.

💭 **3. The deadline check trusts the `ended_at` it is given.** `20261229110000_tug.sql:70-73`
- A late result with a backdated `ended_at` would pass. The plan already requires the database `now()` for this.
- For SIM-293: never take `ended_at` from the request or the Node clock. An early `won` is also accepted (`ended_at >= started_at`). That is right for a win over the line, but `invalid_timeline` is then the only check against instant results.

💭 **4. `room_id` is not checked against the org.** `20261229110000_tug.sql:41`
- This is deliberate, so a play survives room deletion. The member foreign key does include `org_id`, and every key and index leads with it.
- SIM-293 must look up the room and machine by the token's org before inserting (already an acceptance criterion: 404).

💭 **5. One player per machine is not a database rule.** This is plan decision 3 and is documented by a test. If the SIM-293 lock failed, two members could share a machine, but neither could be paid twice.

## Checked, no gap found
- **Paying twice:** The partial unique index covers `(org_id, member_id, week, opponent)` where `reward_paid`. `week` is tied to `started_at` in UTC+7, and neither can change. The ledger allows one row per member, source and `ref`.
- **Paying without a win, on the play row:** `reward_paid` requires `won`, which requires stored input and `ended_at <= result_until`. A play cannot be inserted already ended.
- **Changes after the end:** Any update of an ended row is refused, including turning an unpaid win into a paid one. While a play runs, all 16 setup columns are fixed. The columns left out of the guard are `status`, `reward_paid`, `hold`, `input` and `ended_at`, and the checks limit those.
- **Reversal:** Both sources are refused by the trigger and by `NOT_REVERSIBLE_SOURCES`, and both paths have tests.
- **`sources.ts`:** It matches the SQL source and sign lists. `tug_play` is a spend and negative; `tug_reward` is only not-earned. The board and balance queries behave as GAM-22 says.
- **Xì dách rules:** Nothing is lost.
  - All 24 earlier sources remain, and `xidach_hold` is in both sign lists.
  - Both xì dách sources are still refused for reversal, and the `earn_month` logic is unchanged.
  - The seed keeps all 102 rows, including `table.xidach` 3 x 2, and adds only `machine.tug`.
  - No xì dách table, guard or trigger is touched.
- **AI generator:** `src/lib/layout-ai/brief.ts:35` drops the machine from the palette. The compiler builds from the same brief and refuses a plan that names it (`compile.test.ts:440`).
- **Map item:** `machine.tug` is 2 x 1, blocking and fixed size.
- **Secrets:** None in the files I read.

## Follow-ups (out of scope)
- `xidach_rounds` and `xidach_hands` have no delete or truncate guard either. Consider adding one in a later migration before xì dách is switched on.
- Until SIM-292 ships, nothing limits machines per room (accepted in plan question 4).

## Attempt 1b

**Finding 1: closed.** I confirmed this by reading only; I ran no SQL or tests.

- **Guard:** `db/migrations/20261229110000_tug.sql:98-100` refuses `DELETE` and `TRUNCATE` first, before `new` or `old` is read, with 55000 `tug_plays_fixed`. The insert and update rules are unchanged.
- **Triggers:** Line 117 adds `or delete` to the row trigger. Lines 119-120 add the `before truncate` statement trigger. The delete check runs after the row is removed, but the exception rolls the statement back.
- **Tests:** `src/server/tug/schema.db.test.ts:357-380` refuses deleting a paid win and a running play, refuses truncate, and checks that both rows remain.
- **Header:** The trigger count and the rollback note are updated. The comment at lines 94-95 says a future org purge must drop or disable the guard.

**New issues from the change:** none.
- No app code or script I searched deletes or truncates `tug_plays`.
- Deleting a member who has plays was already refused by `tug_plays_member_fkey`, so that behaviour is the same.
- `now()` handling and the unique indexes are untouched.

💭 Optional: section 53 of `scripts/schema-check.mjs` has a check for changed setup (line 8654), but my search found none for delete or truncate there. The DB test covers both, so this does not block.

Notes 2 to 5 of my first report stand as guidance for SIM-293. No blocker or should-fix remains from my review.
