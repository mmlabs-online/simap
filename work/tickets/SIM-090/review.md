## Attempt 1 — 2026-12-08
Verdict: PASS

Scope reviewed: slice 1 of the approved split (palette, API, in-memory store and limiter, `emotes` signal, badge). The `wave` art and animation are SIM-090.2 (split approved by Ming, batch 2026-12-08-2).

### Checks (run by reviewer)
- format: `pnpm format:check` — exit 0, "All matched files use the correct format."
- lint / typecheck: `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, "check-layers: 1710 files, no violations"
- test: `pnpm test` — exit 0, "Test Files 681 passed | 1 skipped (682)", "Tests 7000 passed | 7 skipped (7007)" (matches impl-log)
- build: `pnpm build` — exit 0
- db integration: `pnpm test:db` — not run (CI-only, needs Postgres); the diff has no SQL schema change and no `db/` change.

### Acceptance criteria
- [x] 1. A checked-in member sends one emote; everyone viewing the room sees it over the sender's character for about 5 s; a newer one replaces it. Evidence: `src/server/realtime/emotes.test.ts` › "an entry lives 5 s, then list drops it", "a newer emote replaces the member's entry and gets a higher seq"; `src/server/emotes/emotes.unit.test.ts` › "sends: stores and signals emotes once; every query passes the scope org as $1"; `src/ui/roomlayout/SeatOverlay.test.tsx` › emotes block; `src/ui/roomlayout/FollowTags.test.tsx` › "renders the emote element for a follower with an emote"; `src/ui/checkin/EmotePalette.test.tsx`. Wiring read in `src/ui/checkin/CheckinPage.tsx` (refetch on `onEmotes` and `onReady`, `emoteSeats` into `presenceView.emotes`). The two-browser manual run was not done (see Ming verification).
- [x] 2. (slice 1 part) Reduced motion: no pop. `.emote-pop` is defined only inside `@media (prefers-reduced-motion: no-preference)` (`src/app/globals.css` l.171-186); the badge has no exit transition. The wave animation and its static frame belong to SIM-090.2.
- [x] 3. Palette hidden when not checked in; API refuses 409 `not_checked_in` / 422 `not_checked_in_here`; unknown emote 422; no 401/403 after the wrapper (R7). Evidence: palette renders only under `steer` (`CheckinPage.tsx`, `notice` slot); `src/app/api/rooms/[id]/emote/route.test.ts` › "maps service refusals to 404/409/422, never 401/403", "unknown emote is 422 invalid_emote without a service call and without using the rate budget"; `emotes.unit.test.ts` › "super_admin, no member row, no active check-in: 409", "checked in to another room: 422". The route returns no 401/403 itself (`emote/route.ts`).
- [x] 4. Rate limit 1 per 2 s and 10 per minute; 429 `too_many_emotes`, nothing shown. Evidence: `src/lib/realtime/emote-rate.test.ts` (gap boundary 1999/2000 ms, 11th within 60 s, retry seconds); `route.test.ts` › "a second emote within 2 s is 429 too_many_emotes with Retry-After; the service is not called"; `src/server/realtime/emotes.test.ts` › "records only accepted attempts". The limiter runs before any DB work (`emote/route.ts` l.23-28).
- [x] 5. No DB table, migration, audit row, export/search/Dashboard/log entry; org-scoped; another org's room 404. Evidence: `git diff --stat origin/main...HEAD -- db/` is empty; grep of the four new server/route files for `console|insert|update|audit|log(` finds only two doc comments; store keys are `${org}:${room}` and limiter keys `${org}:${sub}`; `emotes.test.ts` › "entries of one org are not listed for another org with the same room id"; `emotes.unit.test.ts` › "room not visible in the token's org: 404, nothing stored, no signal" (all queries via `orgQuery` with `r.org_id = $1`).
- [x] 6. Does not hide a chat bubble or the name tag; readable at every zoom. Evidence: `src/lib/sprites/emote-layout.test.ts` (no overlap with own tag or bubble, side fallback, clamping); badge is a fixed 28 px screen box at `z-[5]` below tags (`z-10`) and bubbles (`z-30`) (`src/ui/roomlayout/EmoteBadge.tsx`). Reviewer also rendered `SeatOverlay` with two present members, live bubbles of 2/23/53 characters and emotes at zoom 0.5, 1, 2 and 3 (scratch test outside the repo): in every case the badge sat right of its own tag and clear of its own bubble; at zoom 0.5 one badge touches a neighbour's tag by 1 px and is drawn under it (does not hide it).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: new server files start with `import "server-only"`; UI imports only `@/lib` and `src/ui`; `check:layers` green. R2: no schema change. R3: no config added. R4: every changed file is in the plan's file list (`BUBBLE_H` export and `bubbleH` on `FollowEls` are within the listed `SeatOverlay.tsx` / `follow.ts` changes). R5: checks green, new logic tested. R6: store, limiter and queries keyed or scoped by the token org. R7: auth codes only from `withAuth`; domain refusals 404/409/422/429.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/checkin/CheckinPage.tsx` (`emoteBySeat` memo): an `eslint-disable-next-line react-hooks/exhaustive-deps` comment in a repo without ESLint (D2). The file already uses this pattern elsewhere, so it is consistent.
- `sendEmote` takes an extra `now: Date` parameter compared with the plan's signature (needed for `workDateUtc7`; recorded in impl-log, same shape as `setOwnPosition`).
- No test of `useEmotes` (stale-answer and room-change guards); logic is small and the pure helpers are covered.

### Ming verification after merge
- Two real devices in one room on the deployed server: emotes arrive within about a second and vanish after about 5 s (hosted single instance, signal stream path). The local two-browser run was not done by the implementer.
- Reduced motion on at OS level: the badge appears with no pop.
- Slice 2 (wave animation) after SIM-090.2 merges.

### Follow-ups (out of scope)
- SIM-090.2 (wave art and animation, AC 2 remainder) is not on `work/backlog.md` yet; the orchestrator should add it on `main` so the split is tracked.
- Extract the shared check-in gate used by `setOwnPosition` and `sendEmote` (~20 duplicated lines in `src/server/emotes/emotes.ts`).
