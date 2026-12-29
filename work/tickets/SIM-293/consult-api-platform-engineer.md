## SIM-293 API contract consult (read-only)

### Findings
- The schema already fixes much of the contract (`db/migrations/20261229110000_tug.sql`): unique `(org, member, request_id)` :62, one running play per member :84, one paid win per member/week/opponent :86, and `ended_at` must be `<= result_until` for won/lost :72. A machine is room plus tile :41-43.
- The seed, rules version, opponent and mode fully determine a match (`src/lib/tug/match.ts:42-62`, `schedule.ts:36`). `tugReplay` returns `unknown_rules` or `invalid_timeline` and ignores entries after the end (`match.ts:140-158`). `TUG_MAX_EVENTS` is 1000, ticks are 0..299 (`rules.ts:8,14`).
- The repo has no general rate limiter. It has per-member in-flight gates returning 429 (`pet-battle/in-flight.ts:58-69`, `xidach/in-flight.ts:12-20`).
- Missing codes in `src/lib/api/error.ts`: `tug_off`, `no_machine`, `machine_busy`, `opponent_locked`, `play_closed`, `invalid_timeline`.

### Recommendations

**Routes** (all `withAuth` user tier, `no-store`)
- `GET /api/tug?roomId=` (map): `{serverNow, enabled, pointsOn, eventRunning, machines:[{x,y,player:{memberId,name,opponent,until}|null}], wins:[{x,y,name,opponent,at}]}`.
  - Busy means `running and match_ends_at > now()`. Wins are `status='won'` within a `WIN_SHOW_MS` constant.
  - No seed, play id, input, hold, reward_paid or losses (GAM-21, GAM-22).
  - All machines in the room, so SIM-295 needs no change (`findArena` returns only one, `arena.ts:30-36`). A room hidden from the caller is 404.
- `GET /api/tug/me` (sheet): `{serverNow, enabled, pointsOn, eventRunning, canPlay, balance, fee, opponents:[{id,reward,state}], play: Play|null}`.
  - `state` comes from `tugLadder` over this week's wins, paid or not. `balance` is null with points off. A D86 account gets `canPlay:false`.
- `POST /api/tug/plays`: `{requestId, roomId, x, y, opponent: TugOpponentId}`. 201 new, 200 re-send: `{serverNow, play: Play}`.
- `POST /api/tug/plays/[id]/result`: `{hold: boolean, input: number[]}`. 200: `{play:{id,opponent,status:"won"|"lost",endTick,rewardPaid,reward}}`. A non-UUID id is 404.
- `Play = {id, opponent, status, rulesVersion, seed, startedAt, matchEndsAt, resultUntil, fee, reward}`. `seed` is sent as a number (pg returns a string).

**Times** (AC "sent too early", "up to 2 minutes")
- `match_ends_at = started_at + TUG_COUNTDOWN_MS + 300 * TUG_TICK_MS + small grace` (about 2 s, spec silent); `result_until = match_ends_at + 120 s`.
- Too early means `now < started_at + 3000 + endTick*50`, else 422. An honest client starts its countdown after receiving the response, so it needs no tolerance.
- In the result transaction use the same `now()` for the deadline test and for `ended_at`, or the check at :72 can raise a 500.
- Compute `week` from the same instant as `started_at` (:65).

**Start: order of checks** (AC 1, 2, 5, 7; every refusal is a normal return before any write)
1. 400 shape.
2. 422 `not_allowed`: D86, missing or inactive member.
3. Lock own member row, then look up `requestId` and replay (200).
4. 404 `not_found`: room not visible in this org (`findVisibleRoom`, as `xidach/rounds.ts:160`).
5. 409 `points_off`, then `tug_off` (includes `!TUG_AVAILABLE`), then `event_running`.
6. 409 `no_machine`: no machine at x,y, or room disabled.
7. `checkKioskReach` (`lottery/near.ts:24`, w=2 h=1): 409 `not_checked_in`, 422 `not_checked_in_here`, 422 `too_far`.
8. 422 `opponent_locked`.
9. 409 `already_playing`: own running play with `match_ends_at > now()`. This comes before `machine_busy`.
10. Machine advisory lock, then in a later statement 409 `machine_busy`.
11. 422 `not_enough_points`.
12. Only now close the own overdue play, insert, write `tug_play`, `notifyRoom`.

Service takes a test-only `available` parameter, as `tug/settings.ts:79`.

**Result**
- Order: 400 shape; D86 422 `not_allowed`; lock own member row; read the play by org, id and own member id (else 404).
- `won` or `lost`: 200 with the first answer, rebuilt from stored columns (`endTick` by replaying stored input). The new body is ignored. This applies even after `result_until`.
- `unfinished`, or `now > result_until`: 409 `play_closed`, no write. The next start closes the overdue row.
- Then replay: `invalid_timeline` is 422 with no write; too early is the same.
- Stored `unknown_rules` (rollback after a bump): 503, not 500 or a throw.
- Do not check the switch, points, event, check-in or distance here (AC 5).
- Update `where status='running'`, set `reward_paid` when won and no paid row exists for that member, **play week** and opponent. Write `tug_reward` from the returned row only, with `ref = play id`. Then `notifyRoom`.
- The member lock makes the result and a new start (which closes the old play) serial. The unique index is the backstop.

**Re-send of start** (D168): same immutable fields in every state, with the current `status`, always 200. The client plays only if `status='running'`. A reused `requestId` with a different body returns the first play. Refused starts store nothing, so a retry is evaluated afresh.

**Input and body limit**
- Validator checks only `hold` is boolean and `input` is an array (400 otherwise). Leave length and content to `tugReplay` so they give 422.
- `readJsonBody(req, 8_192)`: 1000 entries are about 4 KB. Map reason `too_large` to 422 `invalid_timeline` (ticket AC 3); plain `readJson` would make it 400.

**Concurrency and limits**: reuse the in-flight gate shape for both POSTs, with its own key, 429 and `Retry-After: 1`. The 50-cookie fee already limits successful starts.

**Signal**: add `"tug"` to `ROOM_SIGNAL_KINDS` (`src/lib/realtime/signal.ts:4-13`); send inside the transaction on a new start and a stored result only. Nothing fires on expiry, so SIM-295 must use `until` and `at`.

**For SIM-294**: retry the same body on network error, 5xx and 429; stop on 409 `play_closed`, 404 and 422. Lock the Hold switch during a match. Do not start a new play while a result is still pending.

### Risks
- Starting again after match time closes the old play, so a still-retrying win is refused inside its 2 minutes. This follows GAM-20 *One at a time* but qualifies AC 5.
- Maintenance or deactivation makes `withAuth` refuse the result with 403 (`with-auth.ts:100-101`). Maintenance longer than the window loses fee and win. GAM-20 is silent; spec :1664 requires the refusal.
- The client gets the seed, so it can precompute a perfect input. Accepted (OQ-381); the weekly cap is the protection.
- A tab left open across a rules bump cannot play a version 2 match it has already paid for.
- `apiFetch` re-sends on 401/403 (`src/lib/api/fetch.ts:70-86`). Both POSTs are idempotent, so this is safe.

### Open questions (spec silent or differs from `src/lib/tug`)
1. GAM-20 refuses input "longer than the match". `tugReplay` accepts entries after an early end as long as ticks are under 300 (`match.ts:131-141`). Suggest the lib reading.
2. GAM-20 *Leaving* says the match "ends as lost", but the stored row ends `unfinished`, or stays `running` until the next start. No player-visible difference; confirm.
3. Is an invalid or early result final? Suggest not: no write, play stays running.
4. Should the start body carry the client's `rulesVersion` so a stale tab is refused before the fee? It needs a code outside the GAM-20 list. It is cheapest to decide now, so SIM-294 need not change the route.
5. Disabled room: for a User this draft gives 404 (hidden room), for an Admin 409 `no_machine`. Confirm.
6. Another member's play in the same org: spec covers only another org. Suggest 404.
7. How long a win shows ("a few seconds"), and the grace on `match_ends_at`.
8. The ticket's lock order omits `lockEventHoldShared`, which xidach takes first (`xidach/rounds.ts:154`). `points/event-hold.ts:16-17` suggests the member lock is enough; the database or architecture consult should confirm.

Paths are relative to `/home/user/simap/`. Ticket: `/home/user/simap/work/tickets/SIM-293/ticket.md`.
