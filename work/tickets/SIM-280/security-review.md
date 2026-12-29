Attempt 1, commit 12de67c1

# SIM-280 security review

**Result: no 🔴 blockers, one 🟡, seven 💭.** I only read files. I had no shell or database, so none of the suggested SQL has been run.

## Findings

### 🟡 1. `bet_total` can be written directly, so the bank limit and "no cancel with bets" can be bypassed
`db/migrations/20261229100000_xidach.sql:134-139` (the comment at line 36 and the checks at 60 and 69 rely on it)

**Risk:** The header says `bet_total` is written only by the hands trigger, but nothing enforces that. `xidach_rounds_guard` leaves it out of the fixed columns. Two single statements pass every check and trigger:
- `update xidach_rounds set bet_total = 0 where …` during betting. New bets are then accepted beyond what the bank covers, so settlement cannot pay everyone.
- `update xidach_rounds set status='cancelled', bet_total=0, ended_at=now(), deadline_at=null where …` on a round with bets. This gets past `state_check`, frees the member slots and makes the round immutable. The players' 2 x bet holds have no round left to settle them.

An insert with a non-zero `bet_total` and no hands is also accepted. No code does this today. SIM-283's `closeEmptyRound` is planned with `where bet_total = 0`, but the schema is meant to be the backstop. The migration has not shipped, so this is the cheap moment to fix it; later it needs a new migration (R2).

**Fix:** in `xidach_rounds_guard`, before the status branch:
```sql
if pg_trigger_depth() < 2
   and new.bet_total is distinct from (case when tg_op = 'INSERT' then 0 else old.bet_total end) then
  raise exception 'xidach_rounds: only a bet changes bet_total'
    using errcode = '55000', constraint = 'xidach_rounds_fixed';
end if;
```
- The hands trigger's own update runs this guard at depth 2, so it still works.
- Add three tests to `schema.db.test.ts`: a direct lowering, a cancel with `bet_total = 0` on a round with a bet, and an insert with `bet_total > 0`. The current tests cover none of these.
- From reading, no existing test or schema-check case writes `bet_total` directly.
- SIM-283's plan ("finished round (rows inserted by SQL with a deck)") would have to go open, bet, deal, finish instead of inserting a finished row.

### 💭 2. A round can finish with unsettled hands, and hands ignore the round's status
Same file, lines 144-145 and 166-174

**Risk:** `finished` is accepted while hands still have `result is null`. That frees the members and freezes the round, so a missed hand keeps its hold. A hand update never looks at the round, so cards or a result can be written while it is still `betting`, or after it ended. The test at `schema.db.test.ts:468-473` writes a result on a betting round. `banker` back to `players` is also allowed.

**Fix (SIM-284 at the latest):** settle under the round lock, write all results and ledger rows, then set `finished` last. Throw if the number of settled hands differs from the number of hands. To enforce it here instead, refuse `finished` in the rounds guard when a hand has no result. That means changing the current `finish()` helper and several tests, so I would not require it.

### 💭 3. A failed check can put deck cards in the Postgres server log
Same file, lines 10-11, 62-72, 108-110

**What is safe:**
- Both `raise` texts are fixed strings.
- Unique and FK errors show only key columns.
- The expected `bet_total_check` failure happens while `deck` is null. Its DETAIL does show the bank and bet total, so never pass it on.
- `with-auth.ts:127-129` logs only the SQLSTATE and answers `internal`.

**Risk:** The header covers only the app log. On a bug path (a bad draw or state change after the deal), Postgres writes "Failing row contains (…)" to its own log. It truncates each column to about 64 bytes, which is still roughly the first 20 cards, enough for most or all of the cards in play. The failed statement rolls back, so that deck stays live. Statement or parameter logging would also record the deck when it is dealt.

**Fix:**
- Extend the header note to the server log.
- SIM-284 validates cards and state in code before each write, and never logs or rethrows `detail`, `where` or the parameters.
- Ops: confirm that role `simap` has no statement or parameter logging. `work/tickets/SIM-215/review-security.md:83-85` raised the same point.

### 💭 4. `room_id` is not checked against the org
Same file, line 40

**Risk:** Having no FK is correct by spec, but an insert with another org's room id is accepted. It leaks nothing and cannot block the other org, because the live key starts with `org_id`. The test at `schema.db.test.ts:156` relies on this behaviour.

**Fix:** none here. SIM-283 must look the room up by `(org_id, id)` before the insert. Its plan does (Open step 4, 404), so keep that test.

### 💭 5. The member slot can be bypassed by direct writes
Same file, lines 121-128 and 154-178

**Risk:** "Filled only by the triggers" is a convention. A direct delete from `xidach_participants` lets a member join a second round. Deleting a hand succeeds, leaves `bet_total` and the slot in place, and orphans the ledger ref. The plan knowingly declined no-delete triggers.

**Fix:** the SIM-283 and SIM-284 reviews grep for writes to `xidach_participants` and `delete from xidach_hands` in `src/server/**`. Both must be absent.

### 💭 6. Duplicate cards inside one hand are accepted
Same file, lines 72 and 108-110

**Risk:** `<@` ignores repeats, so `{AS,AS}` is a valid hand (a false xì bàng) or valid banker cards. The plan's assumption covers only the same card in two different hands.

**Fix:** SIM-284's planned test (dealt cards are distinct and equal the start of the deck) must include repeats within one hand and in the banker's cards.

### 💭 7. The ledger does not link a return to its hold
Same file, lines 308-323

**Risk:** The unique key stops a second return for the same member and ref. The database does not check that a hold exists, that the ref is a real round or hand, or that the amount is right. `ref` is text, so the same uuid in upper case counts as a different ref.

**Fix:** SIM-284 takes `ref` from the locked database row, never from the URL or body, and tests that each round's rows sum to 0.

### 💭 8. The trigger functions set no `search_path`
Same file, lines 131, 155, 182, 326

**Risk:** low. All are SECURITY INVOKER, so they give no extra privilege. No migration in `db/` uses `security definer`, `search_path`, `grant` or `revoke`, so this matches the repo. Shadowing a table needs a session that can already create objects as, or for, the app role.

**Fix:** none in this ticket. If wanted, harden all functions in one repo-wide migration.

## Checked and sound
- **Org isolation:** `org_id` leads every primary key, unique key, FK and index. Both triggers filter on `org_id`. Banker, player and round from another org are refused by FKs, with tests.
- **One round per member:** the `(org_id, member_id)` primary key covers banker and player in all four combinations. There is no `on conflict`, and parallel cases are tested.
- **Bank limit under parallel bets:** the trigger's update takes the round's row lock and re-reads status and total after waiting. The check then refuses the excess, and a bet waiting on a cancel is refused. Finding 1 is the only way round it.
- **Integer size:** dividing the bank avoids overflow and is right for odd banks. The largest return, 2,000,000,000, fits.
- **Never earned:** both sources are in `NOT_EARNED_SOURCES` and not in `SPEND_SOURCES`. The balance query builds from those lists, and the earners, spenders, event earners and celebration queries do not pick them up.
- **Never reversed:** blocked in `NOT_REVERSIBLE_SOURCES` and in the database trigger, with tests.
- **SQL and TypeScript agree:** the source list, both sign lists and the trigger list match `sources.ts`. The earlier event hold and battle entries are kept.

## Follow-ups (out of scope)
- **SIM-283 / SIM-284:** carry the obligations in findings 2 to 7 into their plans.
- **SIM-288:** keep the rule that SIM-280 and SIM-284 are both live one release earlier. An older image counts `xidach_return` as earned.
