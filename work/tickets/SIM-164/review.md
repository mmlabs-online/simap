# Review — SIM-164

## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0.
- `pnpm typecheck && pnpm check:layers`: both exit 0; "check-layers: 1781 files, no violations".
- `pnpm test`: exit 0; Test Files 704 passed | 1 skipped (705); Tests 7257 passed | 7 skipped (7264).
- `pnpm build`: exit 0; `/api/rooms/[id]/music/playlist`, `…/playlist/[trackId]`, `…/playlist/order` listed as dynamic.
- `pnpm test:db` (local Postgres 16 via `pg_ctlcluster`, role `simap`): exit 0; Test Files 51 passed (51); Tests 792
  passed (792).
- These results match impl-log.md attempt 1 exactly.

### Acceptance criteria
- [x] AC1: an Admin adds, removes and reorders; a Manager or User gets 422 `not_allowed`; another org's room is 404;
  no jukebox is 409 `no_jukebox`. Evidence: `playlist-routes.test.ts` (all three routes, `describe.each`) "User and
  Manager get 422 not_allowed before the room id, pool and service", "Admin reaches the service with the token scope
  and sub", "the D86 super-admin reaches the service", "service refusals pass through"; `playlist.db.test.ts` "Admin
  add appends, remove closes the gap, reorder applies the order", "another org's room is 404; another org's track is
  404; no jukebox is 409 on all three, even for a hidden track". Check order: `edit.ts:21` (Admin before params, body,
  pool); `playlist.ts:42-54` (track lock held, then room 404 → `no_jukebox` → track refusal).
- [x] AC2: no-ops, cap, hidden, stale reorder. Evidence: `src/lib/music/playlist.test.ts` (add/remove/reorder rules,
  incl. duplicate at 100 is a no-op); `playlist.db.test.ts` "duplicate add, absent remove and the same order: 200, no
  row change, no audit, no signal", "100 entries: … 409 playlist_full, an existing one is a 200 no-op", "a hidden track
  is 422 track_hidden; hide then show does not restore its entry", "a stale reorder … is 409 playlist_changed".
  Validators: `validate/music.test.ts` › "playlist bodies".
- [x] AC3: dense positions under concurrent edits and hides. Evidence: `playlist.db.test.ts` › "concurrency" (add vs
  hide same track x5, remove vs reorder x5, two adds at 99, mixed burst over two rooms with hides), each asserting
  positions 0..n-1; `library.db.test.ts` "a hide waits on a held org lock … a show does not wait" proves the hide
  takes `simap.jukebox:<org>` (`library.ts:242`).
- [x] AC4: one audit row and one `music` signal per committed edit; removing the playing entry moves to the next.
  Evidence: `playlist.db.test.ts` "one audit row and one music signal per committed edit, stopped and playing" (actions,
  entity `room`, meta), "removing the playing entry plays the next one from now, with one signal" (also wrap and only
  entry → stopped with `resumeTrackId`), "reorder while playing keeps the current track and startedAtMs".

Ming verification after merge: none (plan).

### Scope
All changed source files are in plan.md's file list (`playlist-sql.ts` and `playback.ts` are named there). Other
changes are workflow files (`work/backlog.md`, SIM-157 and SIM-164 ticket files). No High path touched.

Deviations noted in impl-log, judged:
- `applyReconcile(..., forceSignal = false)` in `playback.ts`: the plan said "export unchanged", but its Approach 5
  also requires "signal once if `edited || rec.signal`" inside the same reconcile-and-store step. Adding an optional
  defaulted flag is the smallest way to do both without copying the step; existing SIM-157 callers pass nothing and
  behave identically (their db tests still pass). Accepted.
- `export type Loaded`: type-only export needed to type the in-transaction snapshot passed to `afterEdit`. No runtime
  change. Accepted.

### Code review notes
- Lock order matches plan Assumption 4: add takes track `for share` (`lockTrackForPlaylistAdd`) → advisory → room
  `for share`; remove/reorder advisory → room; hide track `for update` → advisory (only when hiding, after the
  early returns) → entries. No cycle among these paths.
- Every domain refusal returns before any write in the transaction; no 401/403 outside `withAuth` (R7).
- Every query goes through `orgQuery` with `org_id = $1`; the advisory key and store key include the org (R6).
- Post-commit step runs in the room queue, never throws, and falls back to the snapshot (`playlist.ts:125-153`).
- Reorder is one UPDATE relying on the deferrable position key; renumber is the moved, unchanged SQL.

### Rules (CLAUDE.md)
No violations found (R1 via check:layers, new server files start with `import "server-only"`; R2 no migration; R3 no
env; R4 in plan; R5 checks green and new logic tested; R6, R7 as above).

### Blockers from review agents
None. security-review.md attempt 1: no 🔴 or 🟡; only 🟢 confirmations and three optional 💭 notes.

### Nits (do not block)
- `playlist.ts:45-50`: the in-transaction room query drops the plan's `disabled` column; harmless, since the snapshot
  comes from `loadJukeboxRoom`. Plan text and code differ slightly.
- `playlist.ts:99`: `plan.kind === "reorder" ? plan.trackIds : []` is only there for type narrowing; a nested
  `switch` on `plan.kind` would read more clearly.
- `playlist.ts:53,120`: `as PlaylistRefusal` casts could be avoided with narrower return types.
- The post-commit fallback path (`afterEdit` catch) has no test; the plan did not require one.

### Follow-ups (out of scope)
- Hide vs room delete touching the same room's entries can still deadlock (plan Assumption 4, pre-existing).
- SIM-160 (lounge queue) must take the same lock order and reuse `playlist-sql.ts`.
