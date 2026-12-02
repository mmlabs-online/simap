# Security review — BUG-010

> Orchestrator note: the reviewer's limit ("could not run git diff") is covered: `git diff --shortstat origin/main...HEAD -- src` = 1 file changed (src/server/chat/chat.db.test.ts), 15 insertions, 5 deletions.

## Attempt 1

BUG-010 attempt 1 security review: PASS. No blockers. One optional tightening of the test.

**Limit:** I could only read and search files, with no Bash. So I could not run `git diff` to prove this is the only changed file in the product tree. That claim comes from impl-log.md ("Out-of-plan files: None", about +15/-4 lines) and from your brief. Please confirm it with `git diff --stat main...HEAD` before PASS.

**Findings**

- 🟢 `/home/user/simap/src/server/chat/chat.db.test.ts:97-114`: the D100 post test now posts y's R1 message at `at(2000)`, past the 1-second rate window. This weakens no rate-limit coverage. The limit is still tested on its own in the rate-limit block (lines 181-226):
  - 500 ms later → 429 `too_many_messages`, `retryAfterS: 1`, row count unchanged; 1000 ms later → ok
  - the 21st post in a minute is refused
  - two concurrent posts → one 201, one 429
  - the limit counts across rooms
- 🟢 `chat.db.test.ts:130-140`: the main D100 authorization test is intact. A super-admin grant, and a random uuid with no member row, are both refused with `422 not_allowed`, and no row is written.
- 🟡 `chat.db.test.ts:244-257` (should-fix, low risk): the retention test's refused post now uses a caller with no member row, which is correct under D100. But it only asserts `status: 422`, not `code: "not_allowed"`. Coverage holds because line 136 checks the code. Still, if any other 422 were returned here, the "a refused post deletes nothing" check would still pass. Fix: assert `{ ok: false, status: 422, code: "not_allowed" }`, or reuse the `NOT_ALLOWED` constant defined at line 378. The 600-row retention check (line 258) is kept.
- 🟢 Line 248, `"00000000-0000-4000-8000-000000000000"`: this is a fixed fake uuid used as a non-member caller. It is not a secret.
- 🟢 Nothing secret was added: no keys, tokens or connection strings, and no env values. Under R1, test files are allowed to use the server layer, and `check:layers` passed according to impl-log.

**Follow-ups:** none.
