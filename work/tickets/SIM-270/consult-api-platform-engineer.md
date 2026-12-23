## SIM-270 consult: API (read-only; nothing run or edited)

### Findings
1. **429 shape in the repo.** The body is `{ error: { code } }`, plus an integer `Retry-After` header set on the response.
   - Chat: `src/server/chat/chat.ts:190` returns `refusal(429, "too_many_messages", retryAfterS)`, and `src/app/api/rooms/[id]/chat/route.ts:57` sets the header. Images do the same (`src/server/chat/images.ts:129,142`, `too_many_images`).
   - Emote and position use `too_many_emotes` and `too_many_moves` (`emote/route.ts:25-26`, `position/route.ts:25-26`). AI uses `aiRateLimited` (`src/server/ai/limits.ts:33`).
   - The chat client reads the header only (`src/ui/checkin/chat-api.ts:40`) through `parseRetryAfter`, which **clamps to 1..60** (`src/lib/chat/composer.ts:62-66`). That is wrong for a wait of up to 600 s.
2. **Check order today** (`src/server/pet-battle/challenge.ts:173-211`): super_admin, member row lock and active check, replay, org gate, presence and pet, `already_in_battle`, `arena_busy`, stake, insert, notify. The member lock (`:179`) already serialises one member's opens, so a count in the database is exact.
3. `apiFetch` re-sends only on 401/403 (`src/lib/api/fetch.ts:70`), so a 429 is sent once. `submitOutcome` treats 429 as `refused` (`src/ui/points/request-id.ts:4-13`), so the request id rotates and `lost` stays false (`battle-flow.ts:105-112`).
4. `battleResponse` cannot set `Retry-After` today (`src/server/pet-battle/respond.ts:14-27`). `errorOf` reads no headers (`src/ui/pet-battle/battle-api.ts:74-85`).
5. The room history query (`src/server/pet-battle/read.ts:76-78`) has no index for finished matches (`db/migrations/20261223120000_pet_battles.sql:80-87`).

### Recommendations
**Server (AC1-3)**
- Add the code `too_many_challenges`, in line with `too_many_*`. Add `{ ok:false; status:429; code; retryAfterS }` to `ChallengeRefusal`, and set the header in `battleResponse`. No `retryAfterS` in the body.
- Count in the database, not in process. It survives restarts and needs no new state: rows with `org_id`, `challenger_id = me`, `opened_at` inside 10 minutes, newest first, `limit 10`.
  - All statuses count: cancelled, expired, running, finished.
  - Put the decision in a pure function in `src/lib/pet-battle/`, using `dbNow`.
  - Refuse if `now - newest < 3 s` or if there are 10 rows within 600 s. `retryAfterS = max(1, ceil(...))`; if both apply, return the longer wait.
- **Placement:** after replay (D168), and I recommend just before the insert, after `stakeCheck` (`:200-201`).
  - Chat does the same: domain refusals first, rate check right before the write (`chat.ts:161-190`).
  - `already_in_battle` then still produces "Open it" within 3 s of an open.
  - The existing assertion at `challenge.db.test.ts:558` should keep passing. An earlier check would likely turn it into a 429.
  - This still satisfies the ticket's "after the replay lookup". Placing it directly after replay saves a few reads but hides the more useful refusal.
- **What counts:** only inserted rows. No refusal counts, including the 429 itself and the `23505` `arena_busy` race. Retrying never extends the wait. No new table and no write on refusal.
- R7: 429 is a domain refusal, not an auth code, and is returned before any write or `notifyRoom`.
- AC1 wording: `settleBattlesQuietly` (`src/app/api/pet-battles/route.ts:37`) runs before the service and may expire an overdue match and signal. That is existing settlement, not the refused open, so assert "nothing written, no signal" at service level.

**Migration (AC4-5)**
- `(org_id, room_id, ended_at) where status = 'finished'`. It matches the `read.ts:76-78` predicate.
- Also `(org_id, challenger_id, opened_at)` for the limit count. Without it the query uses the prefix of `pet_battles_open_request_key` and reads all of that member's history, which grows.

**Client**
- `battle-api.ts`: add `retryAfterS?` to `BattleFailure`. In `errorOf`, parse `Retry-After` as digits with no 60 s clamp.
- `src/ui/copy/pet-battle.ts`: add the code to `BattleRefusalCode` (`:7`), `retryAfterS?` to `Amounts`, and a message such as `You're opening challenges too fast. Try again in ${waitText(s)}.` (`waitText` is at `src/lib/format.ts:15`).
- Also add the code to `API_ERROR_CODES` (`src/lib/api/error.ts`) and `apiCopy.errors` (`src/ui/copy/api.ts`).
- **Do not block the button.** The existing `Alert` (`StakeViews.tsx:131`) shows the refusal. A block would need timer state that is lost when the sheet closes, and refused presses cost nothing. `battle-flow.ts` needs no change for the 429.

**Spec (AC6)**
- Add a GAM-09 bullet near `docs/spec-v1.md:3929-3951`: per member and org, 1 per 3 s and 10 per 10 minutes, counting challenges actually opened; a re-send does not count.
- Add `429 too_many_challenges` under *Refusals*, plus the decision row.

**Lost answer**
- Re-pressing Challenge sends the same id, so it replays with 200 even over the limit.
- Closing the open sheet runs `recover()` (`battle-flow.ts:74-79`), which rotates the id and cancels. A new open within 3 s of the original then gets 429. That is correct, because the challenge was created.

**Normal play**

| Case | Effect | Sheet |
|---|---|---|
| Close, reopen, change stake | Over 3 s only if the whole open, cancel, reopen takes under 3 s since the last open. The stake resets to 1 on close (`PetBattleHost.tsx:56-58`). | Show the message; the next press works |
| Expiry (2 min) | At most about 5 in 10 minutes from expiry alone | Nothing special |
| Reload | Resumes the waiting challenge or has already cancelled it; no open is sent | Nothing |
| Back-to-back short matches or give-ups | The only realistic way to reach 10 in 10 minutes, and rare | Message shows the minutes to wait |

### Risks
- DB tests that open twice for one member within 3 s will start failing. `challenge.db.test.ts` looks mostly safe (refused opens do not count), but I did not run it or check every case. Backdating `opened_at` on an ended row may be rejected by the trigger, so set up limit tests by inserting rows.
- `EXPLAIN` on a small table may choose a seq scan. Seed a long history and run `analyze` (AC4).
- The message is static and does not count down, so it can be stale until the next press.
- **Existing bug, found by reading (not reproduced):** if the open answer is lost, a read shows the waiting sheet and the user cancels, then `cancel()` sets `lost = false` without rotating `openId` (`battle-flow.ts:136-141`). The next Challenge replays the cancelled match, and the sheet seems to close with nothing happening (`sheet.ts:113-118`). The limit does not cause or worsen it, since a replay does not count. It is a one-line fix (rotate `openId` when `lost`); put it in follow-ups under R4 unless the planner takes it in.

### Open questions
- Should accepted and finished challenges count toward 10 in 10 minutes? I recommend yes: it matches "10 opens" as Ming approved it and is the simplest. No need to ask unless the planner wants to exempt them.

Ticket: `/home/user/simap/work/tickets/SIM-270/ticket.md`
