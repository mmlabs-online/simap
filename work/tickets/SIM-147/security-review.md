# SIM-147 security review (security-ai-generated-code-auditor)

(Saved by the orchestrator from the auditor's read-only report, 2026-12-09. Files read directly; no checks run by the auditor.)

**Verdict: no 🔴. Two 🟡.**

## Findings
- 🟡 **Admin can farm `device_return_on_time` by confirming their own returns** (`src/server/devices/handoffs.ts:620-626`; rule `src/lib/devices/handoff-rules.ts:119`). An Admin self-assigns a device with any expiry (`devices.ts:572-587`), starts the return as holder, confirms it as Admin; each cycle has a new handoff id and pays up to 1000 points (Admin sets the value). Sidesteps the PTS-03 `self_grant` ban; auto credits are not audited (OQ-147). PTS-04 as written pays any Admin-confirmed on-time return → **Ming decision**. One-line fix: pay only when the confirming Admin is not the holder (`me !== h.from_member_id`) + DB test. Leftover: Manager self-assign → return → unwitting Admin confirm (needs a second person; visible in the queue).
- 🟡 **Savepoint allowlist swallows all of class 42** incl. `42501 insufficient_privilege` and `42601` syntax errors (`src/lib/points/auto.ts:55`, used at `src/server/points/auto.ts:30-42`). Fails safe (no extra pay) but hides access-control/code defects. Fix: allow only `42P01`, `42703` (or exclude `42501`, `42601`) and test them as rethrown.
- 💭 `insertLedgerRow` `createdAt` is a general exported parameter (`src/server/points/ledger.ts:29,50,62`). Safe today: only caller `src/server/points/auto.ts:72` passes `workDateStartIso(g.ref)` for `checkin_early`, and `ref` is the server's `today` (`presence.ts:183,261`; the route never passes a time). Hardening later: `workDate?: string` computed inside, rejected for other sources.
- 💭 Provider `at` is trusted input, bounded to today UTC+7 and ≤ now (`provider-time.ts`, `pull.ts:71`), re-checked in `when` — accepted Q1 default.
- 💭 OQ-139 pays on the start date (spec definition).

## Checked and safe
- Repeat check-ins / reopen / same: hook only on `decision === "insert"` (`presence.ts:225`), `lockOwnMember` serializes, unique key backstop.
- Provider replays: insert only (`presence.ts:299`); same per-day key as self.
- Profile parts remove/re-add: ref `profile`, one-shot (`auto.ts:98`); no hook on reset/remove.
- Return re-confirm: 409 `handoff_not_pending` before writes (`handoffs.ts:607`, `handoff-rules.ts:124`).
- Take-back and transfer not hooked.
- R6: all new queries via `orgQuery` `org_id = $1` (`auto.ts:56-62, 89-96, 105-110`, `handoffs.ts:592-605`); ledger FK composite; member ids from scoped rows or verified `sub`; no `members.tier` (D127).
- R3 logs: event, source, SQLSTATE, constraint only (`auto.ts:34-41`); ledger id uuid v4; check-in `created_at` = start of work date (D164).
- `/api/points/profile-check` (`route.ts:9-17`): tier user via withAuth, no body, member from `ctx.sub`, super-admin without member row → no write, always 204 `no-store`, idempotent.
- R7: hooks never refuse; holder `for key share` lock (`handoffs.ts:592-597`) before writes; non-skippable errors → rollback → 500.
- Savepoint: try/catch only inside the savepoint; rollback then release; a dead connection's rollback error propagates.

## Follow-ups
- SIM-149: super-admin POST writes an `access.super_admin` audit row (`with-auth.ts:101-111`) — skip profile-check when access is super_admin / no member row.
- Ming/spec: auto credits from actions the beneficiary approved themselves (Admin self-confirm; Manager self-assign chain) — no self-confirm pay, minimum holding time, or monthly cap.
- Rate limiting of profile-check and no-op `PATCH /api/me` (same exposure as other user endpoints).
