# Security review: SIM-274, attempt 1 (pet battle request floods)

**Verdict: PASS. No 🔴, no 🟡, 6 💭.** Both SIM-270 findings are closed for the five battle writes. The remaining gaps are bounded or older than this ticket. Note 1 is the most useful small fix; note 2 needs a decision on the budget key.

This was a static, read-only review with Read, Grep and Glob. I ran nothing and had no `git diff`, so "existed before" comes from the plan, the impl log and the SIM-270 review. Paths are relative to `/tmp/claude-0/s/807463717237/scratchpad/wt274/`.

## Are the source findings closed?

| SIM-270 finding | Status | Why |
|---|---|---|
| 2. Parallel requests of one member hold several pool connections | **Closed for the five writes, per org and instance** | All five POST routes run the settlement sweep and the service inside `asBattleWrite`. One runs, four wait without a connection, the rest get 429. The retry paths are inside too and use one connection at a time. Notes 2 and 3 list what remains. |
| 3. Cancel, move and give up lock the match before checking the caller | **Closed** | `challenge.ts:270-273` and `play.ts:47-51` refuse on an unlocked read, then lock and check again. Accept of a match that is not open no longer takes the match lock (`challenge.ts:347`). |

## Findings

### 💭 1. A stranger's accept still locks the challenger's member row, even for an ended match
`src/server/pet-battle/challenge.ts:325-333` (the new refusal is at `:347`). **Existed before; the diff only moved the refusal ahead of the match lock.** CWE-400.
- **Scenario:** Mallory reads a match id from the room view and loops `POST /[id]/accept` with new request ids. It still works after the match has ended. Each call locks the challenger's member row `for no key update` until its transaction ends. The challenger's chat posts, cookie spending, openings and accepts lock the same row and queue behind it.
- **What limits it:**
  - The gate allows one such transaction at a time per org and instance, and each is short.
  - A running match's moves are not delayed: they do not take that lock, and the payout's `for key share` is compatible with it.
- **Fix (one line, before the member locks):** lock the challenger's row only when it can matter:
  `[peek?.status === "open" ? [myId, peek.challenger_id] : [myId]]`.
  This is safe because a non-open match never reopens, and `me`, the replay lookup and every answer stay as they are. `them` is only used after the locked status is `open`, which implies the peek was `open`.

### 💭 2. The budget is per org, so one account in several orgs gets several budgets
`src/server/pet-battle/in-flight.ts:64`. **A limit of the new gate; before the diff there was no cap at all.** CWE-770.
- **Scenario:** an account that belongs to five orgs loops battle writes with five tokens. Five run at once, which is the whole pool of 5 (`src/server/db/pool.ts:15`). Other requests then wait and can hit the 3 s connect timeout.
- This needs real membership in each org. The spec text says "in one org" (`docs/spec-v1.md:3957`), so the code matches the spec.
- The plan names colluding accounts and several instances as residual risk, but not this case.
- **Fix:** key by `ctx.sub` alone and change "in one org" in the spec. This reads no org data and only affects the account's own requests. The cost is that fights in two orgs share one queue. Otherwise, record it as accepted.

### 💭 3. Battle reads are not capped and still use the shared pool
`src/app/api/pet-battles/route.ts:16-27`, `me/route.ts:11-19`, `[id]/route.ts:12-22`. **Existed before; the ticket covers writes only.** CWE-770.
- **Scenario:** one member sends many `GET /me` calls in parallel. Each runs the due-match probe, then holds a connection for a snapshot of about ten queries, including the read of their whole match history. Five at once use the pool.
- They do not wait on row locks when nothing is due, so each connection is held much more briefly than in the old write flood.
- The ticket's goal says "many pet battle requests", which is wider than its scope. Do not report the goal as fully met for reads.
- **Fix (follow-up):** a separate small read gate, so reads never use up the budget for moves.

### 💭 4. Work outside the gate remains
**Existed before.**
- **Auth query:** `src/server/http/with-auth.ts:95` runs one pool query per request before the gate, including requests that end in 429. A very large flood can still fill the pool queue. The plan and impl log say so.
- **Audit row:** a D86 super-admin write also writes its audit row first (`with-auth.ts:113-119`), so for those accounts a 429 is not strictly "writes nothing". Auditing the attempt is reasonable.
- **Other writes:** chat, gifts, music charges and other features lock the caller's own member row the same way. I did not check their own limits.
- **Fix (follow-up):** a general in-process limit per `sub` between token verification and the member query.

### 💭 5. A database connection that hangs now blocks that member's battle writes
`src/server/pet-battle/in-flight.ts:41-47`, `src/server/db/pool.ts:13-19`. **The pool setting existed before; the effect on the member's other writes is new.**
- **Scenario:** the network drops silently during a query. `statement_timeout` is enforced by the database server, so the client may wait until TCP gives up. The slot stays taken, and that member's battle writes on this instance get 429 during a match.
- It is rare, affects one member per hung connection, and the pool loses that connection anyway.
- **Fix (follow-up):** set a client-side `query_timeout` slightly above 5 s in the pool. Do not free the slot on a timer, because the work could still be running.

### 💭 6. An accept of an open challenge by someone who cannot play still locks the match
`src/server/pet-battle/challenge.ts:348-360`. **Existed before.**
- **Scenario:** a member far from the arena loops accept on an open challenge. Each call holds the match lock while check-in, distance, pet and stake are read. The challenger's cancel and a real accepter wait behind it.
- The gate limits this to one short transaction at a time, only while the challenge is open (2 minutes at most). It cannot delay moves, because the match is not running yet.
- **Fix (optional):** check the accepter's own presence and stake before `lockMatch`, then again under the lock. I would not do it in this ticket.

## What you asked me to check

| Question | Result |
|---|---|
| Delay of a match the member is not in | Cancel, move, give up, and accept of a running match no longer wait for or take its lock. The sweep only touches matches that are already due, and settling those is intended. |
| The sweep | It is inside the gate for writes. Cancel, move and give up skip locked matches. Open and accept may wait for a blocking match, at most 1 s per lock. |
| Gate logic | Correct by reading. The slot passes to the next waiter or is freed on success, throw or rejection. A timed-out waiter leaves the queue and never runs. I found no path that runs two at once or loses a slot. |
| Memory growth | Bounded. Entries exist only while a request is in progress, with at most 1 running and 4 waiting per key. The key comes from the verified token, so a caller cannot invent keys. |
| Using up someone else's budget | Not possible; `sub` and org come from the verified token. |
| Org scope of the unlocked reads (R6) | Good. `readMatch` filters on `org_id = $1` from the token scope, and the member is looked up by verified `sub` in that org. |
| Is the unlocked check safe? | Yes. The trigger (`db/migrations/20261223120000_pet_battles.sql:128-131`) fixes the challenger, a set opponent and ended rows. A stale `open` leads to the lock and the recheck. |
| Edge case | On another instance, a new opponent's move sent before their accept commits now gets 404 instead of waiting. The plan notes this, and the UI does not send it. |
| Leaks through answers | None new. Cancel still separates `not_found` from `not_allowed` within the org, as before. The 429 has only the code and a fixed `Retry-After: 1`. |
| Leaks through timing | Better than before: outsiders no longer see from the wait that a match is locked. |
| Late 401/403 (R7) | None. The gate adds only a 429, before the sweep and the service. Auth codes still come only from `withAuth`. |
| Client | A busy move is sent again only while the round is open. Give up tries five times, then shows the failure. Neither can loop without end. |
| Secrets, logs (R3) | Nothing found in the files I read. |

## What I could not verify
- **Test results:** they come from `impl-log.md`. It reports the four planned DB tests failing before the fix, and 61 passing in the three touched DB files after it. The full DB suite is left to CI.
- **Load:** notes 1, 2, 3 and 6 come from reading, not measurement.
- **Production:** I cannot see the number of app instances or how many accounts belong to several orgs.

## Follow-ups (out of scope)
- A gate for battle reads (note 3) and a general per-account limit before the member query (note 4).
- A client-side `query_timeout` on the pool (note 5).
