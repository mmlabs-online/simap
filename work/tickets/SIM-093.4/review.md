## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1296 files, no violations"
- `pnpm test` — exit 0; "Test Files 503 passed | 1 skipped (504)", "Tests 4955 passed | 7 skipped (4962)" (matches impl-log)
- `pnpm build` — exit 0; `ƒ /api/me/events` listed as dynamic
- `pnpm test:db` — CI-only (needs Postgres); this diff adds no SQL or migration, `myMemberId` query text is unchanged (only `export` added)

### Acceptance criteria
- [x] A notification for member X reaches X's open `/api/me/events` stream and no other member's — evidence:
  `hub.test.ts` › "member signal reaches only that member's subscribers"; `listener.test.ts` › "routes the member
  channel to deliverMember and the room channel to deliver"; `stream.test.ts` › openMemberStream "sends retry + ready,
  then a signal frame for its member only"; `route.test.ts` › "member lookup uses the token's org and sub, not client
  input" (subscribes `("o1","m1")`). Code: `src/server/realtime/listener.ts:100-109`, `src/server/realtime/hub.ts`
  `subscribeMember`/`deliverMember` keyed `${org}:${member}`. All green.
- [x] Ids and kind only; D93 limits — evidence: `member-signal.test.ts` (exact keys, canonical uuids, kind allow-list,
  512 cap); frame is `{ kind }` only (`stream.ts` shared `openSignalStream`, existing room stream tests unchanged and
  green); `route.test.ts` › 503 without pool / realtime null / listener down / cap reached, exact headers + ready frame,
  expired token closes after ready; `stream.test.ts` › "closes at exp and at 60 min, leaving nothing behind".
- [x] Other org / other `sub` never receives X's signal — evidence: `hub.test.ts` › "same member id in another org gets
  nothing; malformed payload dropped", "key spaces are separate"; `route.test.ts` › `x-org` header and `?member=` ignored,
  "no member row or super-admin grant: 404, nothing subscribed"; `read.test.ts` › `myMemberId` super_admin → null
  without query, query scoped by `scope` org and `sub`.
- [x] Connection-budget choice written and tested — evidence: plan.md "Connection-budget decision" (separate stream,
  own 500 member cap, hidden-tab close); `hub.test.ts` › "room and member caps are separate"; `client.test.ts` › "a
  member-kind client closes while hidden and reopens on visible, forwarding notification"; midnight timer counts rooms
  only (`hub.test.ts` › "midnight: member-only subscribers arm no timer…").

Ming verification after merge (not verified here; carry into the PR):
- Manual two-browser check: A's `/api/me/events` shows `event: signal` / `{"kind":"notification"}` after B approves;
  B's stream shows nothing.
- Public origin protocol (HTTP/2 vs HTTP/1.1); if HTTP/1.1, open a cross-tab sharing follow-up before SIM-093.2.

### Issues
None.

### Scope
All 14 changed source files are in the plan's file list; no out-of-plan files; no High path touched
(`src/server/http/**`, auth, config, env, migrations unchanged).

### Rules (CLAUDE.md)
No violations found. R1: route → server/lib, server files keep `import "server-only"`, parser in `src/lib/validate/`
(check:layers green). R6: org from `ctx.scope`, member from `ctx.sub`, hub key includes org. R7: handler returns only
404/503 before the stream; 401/403 from `withAuth` only (tested). R3: no env names added; listener logs unchanged.
R5: new logic has tests.

### Blockers from review agents
Review trigger applies (`src/server/` changed): `security-ai-generated-code-auditor` → `security-review.md`, run by the
orchestrator. None copied at the time of writing.

### Nits (do not block)
- `route.test.ts` "member lookup uses the token's org and sub" does not assert the `access` argument passed to
  `myMemberId` (super-admin semantics are covered in `read.test.ts` instead).
- `hub.size()` now returns room + member total; it has no non-test caller today, but a future caller wanting the room
  count (A8) should not use it.

### Follow-ups (out of scope)
- SIM-093.2 must treat a stream 404 as "poll only, no reconnect", refetch on every `ready`, and poll while down.
- Cross-tab stream sharing if the public origin turns out to be HTTP/1.1.

### Review agents (attempt 1)
- `security-ai-generated-code-auditor` → `security-review.md`: no 🔴. 🟡 one caller can fill the process-wide member-stream cap (per-member limit suggested; same gap exists on the room stream) → follow-up. 💭 no backpressure on a stalled reader (shared stream code) → follow-up.
