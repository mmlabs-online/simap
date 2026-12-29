# SIM-296 security review (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: PASS. No 🔴 and no 🟡. Three 💭 notes; none blocks the merge. I found no way to create cookies beyond the one weekly reward per opponent that the spec allows.**

This was a static read of the current files. I had no shell, so I ran no tests and did not see `git diff`. Test results come from `impl-log.md`. I read `history.db.test.ts` in full, the changed parts of `settings.db.test.ts` and `plays.db.test.ts`, and only the names of the other play tests. I read no .env file.

### Findings

**💭 1. Room reads now fan out in production (makes SIM-293 note 4 slightly worse; CWE-400, low)**
- **Where:** `src/ui/checkin/CheckinPage.tsx:677-686`, `src/server/tug/read.ts:45-112`, `src/server/db/pool.ts:15`
- **Scenario:** every start and every settled result sends a `tug` signal, and open room maps read `GET /api/tug` again. Each read holds one of the 5 pool connections for a transaction of several queries. In a lobby with 30 viewers and several busy machines, each start or end causes a burst of about 30 reads. Other requests can then wait, and fail after 3 s if the pool stays full.
- **Limits:** a play costs 50 cookies and a member has one match at a time. With the game off, a room with a machine is still read when the map opens, but interval polling stops.
- **Fix:** none needed for this ticket. Watch pool waits after the first org turns the game on. If they show up, share the room answer for a short time per org, room and tier, or add the per-member read limit SIM-293 proposed.

**💭 2. An Admin can now work out which opponent a member lost to**
- **Where:** `src/server/points/history.ts:110-113`, used by `listMemberHistory`
- **Scenario:** an Admin opens a member's history and sees "Tug-of-war play · Dragon" with no "won" row. That play was lost, left unfinished, still running, or a repeat win.
- **Assessment:** GAM-22 says "Only the member sees their own ladder and results". But PTS-05 lets an Admin open any member's history and says tug rows name the opponent. The plan records this under Assumptions. No result field is sent, so I read it as following the spec.
- **Fix:** no code change. Mention it in the PR so Ming accepts it knowingly. The alternative is to add the opponent only when `own` is true, as the lottery columns do.

**💭 3. "Off in every org" depends partly on production data I cannot see**
- **Where:** `src/lib/tug/settings.ts:3`
- **Scenario:** if a `tug_settings` row were already `enabled = true` (for example written by hand, or by a checkout run against production), the game would go live there on deploy without an Admin's action.
- **Assessment:** the code gives no such path. No row means off, the column default is false, the tug migration inserts no settings row, and `saveTugSettings` is the only production writer. It refused "on" while the constant was false.
- **Fix:** run the query already in plan step 3 before deploying: `select org_id, updated_by, updated_at from tug_settings where enabled;`. It must return no row.

### Checked, no problem found

**History join (R6)**
- The join requires the ledger row's `org_id`, the play id and the same `member_id`. A ref to another org's or another member's play gives no `tug` key, and a DB test covers both.
- The `uuid` cast sits inside a `case` on the source, so check-in dates are never cast. The join uses the primary key, so it cannot duplicate rows or break paging.
- The item gains only `tug: { opponent }`. The test asserts the exact key set: no ref, play id, seed, input, `hold` or result. The item's `id` is the ledger row id, as before.

**Who can turn it on**
- PUT requires the Admin tier through `withAuth`. The body accepts only `enabled`; an extra `available` key gives 400.
- A super-admin (D86) counts as Admin in the token's org only, and that write also gets the access audit row.
- Each change writes one audit row in the same transaction. Turning on is refused while cookies are off.

**Cookies off, event ranking on, switching off**
- A start checks cookies, the switch and the event ranking inside its own transaction and refuses before any write.
- A running play still finishes and pays, as GAM-18 *Stopping* says. A reward paid after an event hold stays with the member, as GAM-22 says.
- The accepted race at switch-off (SIM-293 note 3) is no worse: such a start pays its fee and can win at most its one normal reward.
- History returns 409 `points_off` while cookies are off. The Cookie rules row needs both the switch and cookies on.

**Making cookies**

| Attack | Why it fails |
|---|---|
| Forged result | The client sends only `hold` and `input`; the server replays them with the stored seed, opponent and rules version. Fee and reward come from constants, stored on the play |
| Replayed or duplicated result | The member row lock queues them. An ended play returns its first answer. The update needs `status = 'running'`, and the ledger is unique per member, source and play |
| Two tabs or two starts at once | Member lock, then machine lock, then a fresh read. A unique index allows one running play per member. The same request id returns the first play |
| Another member's or org's play | Looked up by org, own member id and play id, so 404 |
| Result after the limit | Refused by the database clock, and by a check constraint on the row |
| Result sent too early | 422, nothing written |
| Weekly reward paid twice | Checked under the member lock and by a unique index on member, week and opponent. Plays cannot be deleted, and a member who returns keeps the same row (`org_id, sub` is unique) |
| Reward without a fee | The play and its −50 row commit together. A result needs an existing play |
| Overspending against gifts or an event hold | All of them take the same member row lock |
| Reversing a tug row | Refused in the code and by the ledger trigger |

- A script that waits and sends perfect input can still win. The spec accepts this (OQ-381), limited to a net 900 cookies a week.
- Tug rewards are not earnings and do not count in Top Hoa Hậu.

**R7:** 401/403 come only from `withAuth`, before the handler. Tug services return 404, 409, 422 or 503, and the write gate adds 429. Refusals come before the first write.

**R3, logs and responses**
- The tug server code logs nothing. `withAuth` logs only an error code, so row details holding `input` or `hold` do not reach the logs.
- There are no secrets in the reviewed files. All tug answers are `no-store`.

**Dev pages:** `/dev/tug/cookies` and the other tug demos load only when `NODE_ENV === "development"` and otherwise return 404. The new page holds fixture data only and has a test for this.

**Tests for the constant:** the "not available" cases I read for settings and starts now pass `false` explicitly, so the refusal keeps its coverage. The default-flag and "stays off" cases are there.

### Follow-ups (out of scope)
- The still-open SIM-293 suggestions: a short lock timeout for tug writes and a shared per-member limit on game reads. The second would also cover note 1.
- Merge conditions I could not verify: SIM-290 and SIM-293 live one release earlier, and Ming having tried the match. Do not roll back below the SIM-290 release after the first play, because older images count rewards as earned.
