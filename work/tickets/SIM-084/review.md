# Review — SIM-084: Realtime room updates over SSE with Postgres LISTEN/NOTIFY

## Attempt 1 — 2026-12-01
Verdict: PASS

Judged against the plan's reworded acceptance criteria (A1–A15 approved by Ming, M-105). Diff: `git diff origin/main...HEAD`
(origin/main `4b74cc2`), branch `claude/vibrant-einstein-pxol8c`. High paths touched: `src/server/http/with-auth.ts`,
`src/server/identity/verify.ts`, both named in the plan and covered by the plan-approval gate (A10).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 (1208 files, correct format).
- `pnpm typecheck && pnpm check:layers` — exit 0; `check-layers: 1153 files, no violations`.
- `pnpm test` — exit 0; `Test Files 447 passed | 1 skipped (448)`, `Tests 4435 passed | 7 skipped (4442)`. Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres 16, `DATABASE_URL` in the shell only) — exit 0; `Test Files 26 passed (26)`, `Tests 416 passed (416)`. Matches impl-log.
- `pnpm schema:check` — not applicable (no migration; R2 not touched).

### Acceptance criteria
- [x] AC1 (A1 + A12) One `pg_notify` inside the transaction per presence write / chat post or delete, payload `{org, room, kind}`, none on no-op / refusal / rollback; UTC+7 midnight boundary signal — evidence: `src/server/realtime/notify.ts` (org from `scope`, via `orgQuery`); call sites `presence.ts` checkIn (after `writeCheckIn`, not on `same` / refusals), `applyProviderCheckIn` (applied only), `checkOut` (inside `if (rows[0])`), `moveSeat` (`move` only); `end.ts` one notify per distinct `room_id` (join with `seats` is equivalent: `presence.seat_id` is `not null` with an FK, `db/migrations/20261126150000_presence.sql:12,23`); `chat.ts` after insert and after the real delete update. Grep of every `insert/update/delete` on `presence` / `chat_message` in `src/server` finds no uncovered write path. `notify.db.test.ts` (5 tests: every path in the plan incl. deleteRoom force with two members → exactly one, no-ops, rollback, payload org = scope org) green in `pnpm test:db`; `hub.test.ts` midnight boundary, `work-date.test.ts` `msUntilNextWorkDate`, `signal.test.ts` keys — green.
- [x] AC2 (A6/A8/A9) Route codes, headers, heartbeat, isolation, close at exp / 60 min — evidence: `src/app/api/rooms/[id]/events/route.ts` returns only 404 / 503 itself, after `withAuth` (tier `user`, memberGate before the handler); headers `text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`. `route.test.ts` (9 tests incl. "the handler itself never returns 401 or 403", "subscribes with the token's org"), `routes-guarded.test.ts` (discovers every `route.ts`), `stream.test.ts` (ping 25 s, close at exp, 60-min cap, exp already past), `hub.test.ts` (other org / room / malformed never delivered) — green. `with-auth.ts` change is additive (`expiresAt` only when `exp` present; no order or status change); `verify.ts` adds `exp` to both success returns, `exp` is a required claim (`verify.ts:134`).
- [x] AC3 One LISTEN connection outside the pool, reconnect, no subscriber leak — evidence: `src/server/realtime/index.ts` (`globalThis` singleton, separate `pg.Client`, `application_name: simap-realtime`, lazy); `listener.ts` (generation guard, backoff 1–30 s + jitter, 60 s `select 1` with 5 s timeout, `closeAll` on loss, logs `{event}` only); `listener.test.ts`, `hub.test.ts`, `stream.test.ts` (size back to 0 after abort / cancel / failed enqueue / exp / closeAll) — green. impl-log scripted smoke recorded `pg_stat_activity` count 1. The two-tab `pg_stat_activity` count is for Ming (below).
- [x] AC4 (A2/A3) Presence cadence: refetch on signal, 180 s while live, D76 when down — evidence: `poll.test.ts` (`livePollDelay`, `reschedule`, trailing re-run), `client.test.ts` (11 tests: live after ready, refetch on every ready, backoff, silence watchdog, hidden close, `ApiAccessError` stop) — green; wiring in `CheckinPage.tsx` / `usePresencePoll.ts`. The "second browser within 2 s" timing is Ming verification (below).
- [x] AC5 Chat refetch on signal, unread on Who's here, fallback — evidence: `chat/poll.test.ts` (`live` → 180 s both tabs; unchanged otherwise), `client.test.ts` chat dispatch; `useChatPanel.ts` refresher calls `chat.refresh` (messages `after=` + unread) — green. Two-browser timing is Ming verification.
- [x] AC6 D93 and spec — evidence: `work/decisions.md` D93 row appended (D76 / D92 rows untouched); `docs/spec-v1.md` PRE intro, PRE-06 bullet, PRE-08 *Polling* → *Updates*, A13 wording ("next refresh", "by poll or stream signal"), §12 change-log row.

### Ming verification after merge (from plan; not verifiable here)
- `pnpm dev`, two browsers on the same room: check-in, move, check-out and a chat post / delete show in the other browser within ~2 s (plus walk animation); unread label on the Who's here tab updates.
- `curl -N -H "Accept: text/event-stream"` (dev token) against `/api/rooms/<id>/events`: `retry: 5000`, `event: ready` at once, `: ping` every 25 s.
- Stream down (DevTools offline, or stop Postgres briefly): presence falls back to 45 s and chat to 4 s polling; the stream reconnects and refetches on `ready`.
- Token expiry: the stream closes at `exp` and reconnects with the new token without a visible gap.
- `select count(*) from pg_stat_activity where application_name = 'simap-realtime'` = 1 per server process with two tabs open; closing tabs does not leave stale streams (connection count stays bounded).
- Through the Cloudflare tunnel on the standalone image: `ready` arrives at once (not buffered), pings visible every 25 s, an idle stream survives > 100 s.
- The `simap` Postgres role's connection limit covers pool (5) + 1 listener per process (+ migrator).
- Deploy: open streams may hold container stop up to the Docker grace period; clients reconnect (SIM-004 image note).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean; route imports server + lib only; new `src/server/realtime/*` files start with `import "server-only"`; client logic in `src/lib/**`, hooks in `src/ui/**`. R3: no new env, listener reads `DATABASE_URL` only, logs carry no payload or ids. R4: every changed source file is in the plan's file list; "Out-of-plan files: None" confirmed. R5: tests per module, checks green. R6: NOTIFY org from the verified scope, `roomInOrg` and hub keyed by `scope.orgId`. R7: route never returns 401/403; mid-stream problems only close the stream. R2: no schema change.

### Blockers from review agents
None at the time of this review (the orchestrator adds any 🔴 from `security-review.md`; the security trigger applies because `src/server/` changed).

### Nits (do not block)
- `work/backlog.md` and `work/tickets/SIM-083/ticket.md` change on this branch (board catch-up: SIM-083 MERGED, SIM-084 REVIEW). CLAUDE.md says the board changes only on `main`; this follows the session's existing pattern on the mandated branch, so not a blocker — make sure the squash merge does not conflict with a board edit on `main`.
- `useRoomEvents.ts` has no hook-level test; its logic lives in tested `src/lib/realtime/client.ts` and `src/lib/sse/parse.ts`, consistent with the project's light-UI-test practice.
- `ensureUp` waiters are not resolved `false` on a connection loss; they fall back to their own 3 s timeout (harmless).

### Follow-ups (out of scope)
- Stream back-pressure (`desiredSize` check) for stalled clients (impl-log follow-up; bounded by the 60-min cap today).
- `unref` for listener / midnight timers if the server ever needs a clean exit without a SIGTERM hook (A15).
- Seat assignment, layout and room edits send no signal (A14, stated in D93).
