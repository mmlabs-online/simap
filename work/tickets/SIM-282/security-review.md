Attempt 1, commit 5a973176

**SIM-282 security review: no 🔴 or 🟡 findings, three 💭 notes. Nothing here blocks PASS.**

This was a static read of the current files. I had no shell, so I ran no tests and did not see the git diff.

## Findings

**💭 1. Turning points off at the same moment can leave the game stored "on" (CWE-362, no impact today)**
- **Where:** `/home/user/simap/src/server/xidach/settings.ts:81`
- **Risk:** the save reads `points_settings` without a row lock, and its advisory lock covers only xì dách saves. `savePointsSettings` (`/home/user/simap/src/server/points/settings-write.ts:59-92`) locks the points row, not that advisory key. An Admin can turn points off between the points check and the commit, leaving `enabled = true` with points off.
- **Why it is only a note:**
  - Turning points off after xì dách is on gives the same state, and the plan accepts it (Assumptions).
  - `savePetBattleSettings` has the same pattern.
- **Fix:** none here. SIM-283 must check points inside its own transaction before opening a round or taking a bet, and not rely on `readXidachEnabled` alone. Locking the points row here would not remove the accepted state.

**💭 2. `XIDACH_AVAILABLE` guards only the off → on change**
- **Where:** `/home/user/simap/src/server/xidach/settings.ts:78-80`, and `readXidachEnabled` at line 14
- **Risk:** if a row is already on, for example after rolling back from SIM-288, `readXidachEnabled` returns true even though the constant is false. A PUT of `true` then returns 200 and writes nothing. No round code exists yet, so nothing can be exploited. An image with the SIM-283 routes and the flag still false would accept rounds for that org.
- **Fix:** none here. In SIM-283, either require `XIDACH_AVAILABLE` as well when opening a round, or record in its plan that the rollback case is accepted.

**💭 3. The `available` override is a parameter of the exported production function**
- **Where:** `/home/user/simap/src/server/xidach/settings.ts:68`
- **Risk:** a future server caller could pass `true`. It is not reachable today: the only production caller is `route.ts:33`, which passes four arguments, and `route.test.ts:126` asserts that count.
- **Fix:** optional. Add "tests only; routes never pass it" to the doc comment. The plan chose this design.

## Checked, no problem found

- **Only Admins write:** PUT uses `withAuth` with `{ tier: "admin" }`. The 403 comes before the body is read or any service call, and is tested for Manager and User. Super-admin writes also get the access audit row. 401/403 come only from the wrapper (R7); domain refusals are 409.
- **Org isolation (R6):**
  - Every query uses `orgQuery` with the token's scope.
  - The rooms join matches on `org_id` as well as `room_id`.
  - The advisory lock key includes the org.
  - The upsert takes `org_id` from the scope only.
  - The DB test covers another org's row, tables and audit.
- **Refusal to turn the game on:**
  - The validator accepts exactly `{ enabled: boolean }`, so an `available` key in the body gives 400.
  - The constant is a literal, not read from env or the request.
  - `saveXidachSettings` is the only production code that writes `xidach_settings`. The migration creates the table and inserts no rows.
  - The default-flag refusal is tested against the DB with points on and off.
- **Parallel saves:** the lock is taken in its own statement before the read, so under Postgres's default isolation level the second save sees the first one's commit. Tested.
- **Audit:** written in the same transaction, with old and new values and the actor's sub. Refused or unchanged saves write none.
- **Room visibility:** Users never get disabled rooms; Manager and Admin get them flagged. Both GET and the PUT response pass `ctx.tier`. Tested.
- **Leaks:** the response has only the switch, two flags, and room codes and names, sent with `no-store`. It does not include `updated_by`. Unhandled errors return a generic `internal`, and the log gets only the error code. I found no secrets in the reviewed files.
- **One table per room:** the check is in `/home/user/simap/src/lib/validate/layout.ts:180`, inside `checkGridSpritesRotations`. It runs again in `saveRoomLayout` under the room's row lock, which is the only production insert into `layout_fixtures`, so parallel saves cannot place two.

**Not checked:** the UI files and the tier on the existing layout route, which the plan lists as unchanged.

## Follow-ups (out of scope)
- **SIM-283:** check points and the event ranking inside the round transaction (note 1), and decide how rounds treat `XIDACH_AVAILABLE` (note 2).
- **SIM-288:** when the constant becomes `true`, the default-flag DB test must pass `false` explicitly, as the plan says; otherwise the refusal loses its coverage.
