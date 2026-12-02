Status: READY

# Plan — BUG-010: `pnpm test:db` red on main: two chat.db tests still assume the pre-D100 chat rules

## Scope summary
Ticket Scope: "Fix the two tests only: space `y`'s second post past the 1 s window; make the 'refused post deletes nothing' step use a caller D100 still refuses (no member row -> 422 `not_allowed`) and keep its assertion that nothing is deleted." Out of scope: "Any change to chat rules, rate limits or retention code."

Root cause confirmed with file:line:
1. `src/server/chat/chat.db.test.ts:107-114`: `y` posts in R2 then R1, both at `NOW`. `src/lib/chat/rate.ts:21` refuses a post less than 1000 ms after the member's last post, across rooms (`perSecond: 1`, D92), so the second post is a correct 429.
2. `chat.db.test.ts:242-247`: `y` has a check-in in R1 and expects 422. `src/server/chat/chat.ts:115-117` (D100) no longer checks in; the only 422 left is `memberId === null` -> `not_allowed`. So `y` now succeeds.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression: the two named tests fail on `main`, pass after | Before the fix: `DATABASE_URL=postgres://simap@localhost:55433/simap pnpm test:db src/server/chat/chat.db.test.ts` (or the full `pnpm test:db`) shows the 2 failures (`post > any org member posts without a check-in or a seat; hasSeat follows the room's seats (D100)` and `retention > a post deletes at most 500 of the room's expired rows; others untouched`). After: both pass. |
| 2 | Tests still check what they were written for | Read the diff: hasSeat true (R2) / false (R1) asserted for `y`; the refused post is followed by `count(... r1 'old') == 600`; the accepted post leaves 100 in R1 and 3 in R2, then 0 and `msgCount(r1) == 3`. |
| 3 | `pnpm test:db` fully green; all checks pass | `pnpm test:db` with the DATABASE_URL above; `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:layers`. |

## Ming verification after merge
None (CI's DB integration check goes green on the PR).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/chat/chat.db.test.ts` | Edit two tests (below) | Stale after D100 (#209) | No |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `chat.db.test.ts` › post › "any org member posts without a check-in or a seat; hasSeat follows the room's seats (D100)" | Change the `y` R1 post (line 111) to use time `at(2000)` (the same offset the neighbouring test uses at line 92); keep the `NOW` post in R2 and both hasSeat assertions. The `post` helper takes no time argument, so add an optional third parameter `t = NOW` (or call `postMessage` directly for that one call). |
| `chat.db.test.ts` › retention › "a post deletes at most 500 of the room's expired rows; others untouched" | Replace the refused-post caller `w.ySub` (line 244) with a sub that has no member row in the org (for example the literal `"sub-no-member"`; confirm it matches no `members.sub`). Keep the 422 expectation, and tighten it to `{ ok: false, status: 422, code: "not_allowed" }` only if the refusal result exposes `code` (check the `refusal()` shape in `src/server/chat/chat.ts` near line 20). Keep the `600` assertion. The `seed(w.orgId, w.r1, w.y, at(-DAY))` call (line 242) no longer serves the refused step; remove it, or keep it only if some later line needs it. Nothing later uses `y`, so remove it and leave a comment that the refusal is the D100 "no member row" case. |

## Approach
1. Run `DATABASE_URL=postgres://simap@localhost:55433/simap pnpm test:db` and confirm the two failures (the "before" evidence).
2. Edit the two tests as described. Do not touch `src/server/chat/chat.ts`, `src/lib/chat/rate.ts` or any other file (R4).
3. The later posts in the retention test use `NOW` then `at(2000)` for `x`. The refused post must not count toward `x`'s rate limit. It uses a different sub with no member row, and `chat.ts:117` aborts before the rate check. Confirm by running the test. If the rate check turns out to run first, space the times instead.
4. Rerun `pnpm test:db` (all green), then `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:layers`.

## Specialist input used
None (no consult files).

## Assumptions
- No hotspot: no other open ticket is known to edit `chat.db.test.ts`. SIM-020.1 reviewed on `main` and found the failures but does not need to change this file.
- Test-only change, so no new tests beyond the two repaired ones. The ticket accepts the two named tests as the regression evidence.

## Blocking questions
None

## Split proposal
None
