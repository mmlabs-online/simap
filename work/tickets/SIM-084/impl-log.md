## Attempt 1 — 2026-12-01

Plan approved by Ming 2026-12-01 (defaults A1–A15). Five commits in the plan's order: (a) `1c84b93`, (b) `08b120e`, (c) `d318688`, (d) `2ccae61`, (e) this docs commit. Each of (a)–(d) was green on format, typecheck + layers, test and build before committing; (a) and the final tree also on `pnpm test:db`.

### Files touched
| File | Required because |
|---|---|
| `src/lib/realtime/signal.ts` (+test) | (a) channel name, kinds, payload builder (AC1) |
| `src/lib/validate/room-signal.ts` (+test) | (a) hub drops malformed payloads; validators live in lib (R1) |
| `src/server/realtime/notify.ts` | (a) `notifyRoom`: `pg_notify` inside the caller's tx, org from the scope (R6) |
| `src/server/presence/presence.ts` | (a) notify in `checkIn`, `applyProviderCheckIn` (applied only), `checkOut` (codes query also returns `room_id`), `moveSeat` (`move` only) |
| `src/server/presence/end.ts` | (a) `endWhere` joins `seats` to return `room_id`; one notify per distinct room (D82 paths) |
| `src/server/chat/chat.ts` | (a) notify after the insert and after the real delete update |
| `src/server/realtime/notify.db.test.ts` | (a) DB tests, real LISTEN client on the test pool |
| `src/server/identity/verify.ts` (+test) | (b) High path: additive optional `exp` on `VerifiedIdentity` in both success returns |
| `src/server/http/with-auth.ts` (+test) | (b) High path: additive optional `ctx.expiresAt` (ms); set only when the identity has `exp` |
| `src/lib/sse/encode.ts` (+test) | (c) frame encoders |
| `src/lib/presence/work-date.ts` (+test) | (c) `msUntilNextWorkDate` for the midnight boundary signal (A1) |
| `src/server/realtime/hub.ts` (+test) | (c) fan-out, 250 ms merge, cap 500, midnight timer, `closeAll`, `size` |
| `src/server/realtime/listener.ts` (+test) | (c) one LISTEN client, backoff 1–30 s + jitter, 60 s ping, `ensureUp` |
| `src/server/realtime/stream.ts` (+test) | (c) SSE body: retry/ready, ping 25 s, close at `min(exp, 60 min)`, idempotent cleanup |
| `src/server/realtime/room.ts` | (c) `roomInOrg` via `orgQuery` (R6) |
| `src/server/realtime/index.ts` | (c) lazy `globalThis` singleton from `DATABASE_URL` (`application_name: simap-realtime`) |
| `src/app/api/rooms/[id]/events/route.ts` (+test) | (c) the route; only 404 / 503 itself (R7) |
| `src/lib/sse/parse.ts` (+test) | (d) client SSE parser |
| `src/lib/realtime/client.ts` (+test) | (d) connection state machine |
| `src/lib/presence/poll.ts` (+test) | (d) `SAFETY_NET_MS`, `livePollDelay`, `reschedule`, trailing re-run |
| `src/lib/chat/poll.ts` (+test) | (d) `live` option |
| `src/ui/checkin/useRoomEvents.ts` | (d) hook: fetch streaming through `apiFetch`, parser, client |
| `src/ui/checkin/usePresencePoll.ts`, `useChatPoll.ts`, `useChatPanel.ts`, `CheckinPage.tsx` | (d) `live` argument, `reschedule` on flip, wiring (a ref bridges the signal handlers to `poll.refreshNow` / `chatPanel.refreshNow`, which are created after the hook) |
| `work/decisions.md` | (e) D93 appended |
| `docs/spec-v1.md` | (e) PRE intro, PRE-06, PRE-08 *Polling* -> *Updates*, two wording fixes (A13), §12 row |

### Tests added / changed
- `signal.test.ts`, `room-signal.test.ts`, `encode.test.ts`, `parse.test.ts`, `hub.test.ts`, `listener.test.ts`, `stream.test.ts`, `client.test.ts`, `events/route.test.ts`: new (as listed in the plan's Tests table).
- `notify.db.test.ts`: one signal for checkIn (insert and D81 reopen), moveSeat, checkOut, provider applied, releaseSeat, setOccupant reassign, deactivateMember, deleteRoom force with two members present (exactly one), postMessage, deleteMessage; none for same-room checkIn, refusals (409/422), same-seat / refused move, provider skip, second checkOut, rolled-back tx, chat 429 / `not_checked_in_here`, `not_allowed`, repeated delete, markRead.
- Changed: `poll.test.ts` (presence) — the test "a refreshNow during a load joins it and does not start a second load" now asserts exactly one more load after it (plan: trailing re-run); `verify.test.ts` — two `toEqual` expectations gain `exp`, plus one new test; `with-auth.test.ts` — one new test; `work-date.test.ts`, `chat/poll.test.ts` — new cases.

### Checks (actual output summary)
- format:check: `All matched files use the correct format.`
- typecheck + check:layers: exit 0; `check-layers: 1153 files, no violations`
- test: `Test Files 447 passed | 1 skipped (448)`, `Tests 4435 passed | 7 skipped (4442)`
- build: exit 0
- test:db (local Postgres 16, `DATABASE_URL` in the shell only): `Test Files 26 passed (26)`, `Tests 416 passed (416)` (includes `notify.db.test.ts`)
- schema:check: not run (no migration, plan: R2 not applicable)

### Scripted smoke test (SSE path against the local DB, not committed)
A throwaway Vitest file (deleted afterwards) built the real `getRealtime()` singleton (pg.Client LISTEN) and `openRoomStream`, then sent `notifyRoom` for the stream's org/room and for another org with the same room id. Result: first frame `retry: 5000\nevent: ready\ndata: {}\n\n`; then exactly `event: signal\ndata: {"kind":"chat"}\n\n` (other org not delivered); NOTIFY to frame 260 ms (250 ms merge window + ~10 ms); `pg_stat_activity` where `application_name = 'simap-realtime'` = 1; after abort the hub `size()` = 0.
Not done here: the route through `pnpm dev` / curl, two-browser timings, tunnel buffering and idle > 100 s (no dev token; these are the manual steps in the plan, left for Ming's verification).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The stream body is not back-pressured: a stalled client only accumulates one ping per 25 s and is bounded by the 60-min cap; add a `desiredSize` check if it ever matters.
- Listener and midnight timers use plain `setTimeout` (not `unref`); fine for the standalone server.
- Seat assignment, layout and room edits send no signal (A14, stated in D93).

### Scope self-check
- Could the diff be smaller? No: each file is in the plan's list; code outside tests is about 1.1k lines.
- Diff size (src, vs plan commit): +2473 / -31 lines in 40 files, plus docs (+15 / -9) and `work/decisions.md` (+1).
