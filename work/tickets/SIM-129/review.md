## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
Branch `claude/peaceful-noether-8ez9cp`, diff vs `origin/main`, clean working tree.
- `pnpm format:check` — exit 0 (1430 files checked, no diffs).
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1374 files, no violations".
- `pnpm test` — exit 0; "Test Files 534 passed | 1 skipped (535)", "Tests 5326 passed | 7 skipped (5333)" (matches impl-log).
  The 6 new or changed unit test files run on their own: 6 files, 28 tests passed.
- `pnpm build` — exit 0.
- `pnpm test:db` — NOT RUN (no Postgres/Docker in this container; CI runs it). `src/server/chat/unread-mentions.db.test.ts`
  is **unverified**, not failed. I checked by reading it against the schema: the inserts match `chat_message` (body/deleted
  checks, `chat_message_del_seq`), `chat_message_mention` (PK `(org_id, message_id, start_cp)`, so the "mentioned twice"
  rows with different `start_cp` are valid) and `rooms.disabled_at/disabled_by` (`db/migrations/20261201120000_room_chat.sql`,
  `20261202150000_chat_mentions.sql`, `20261201150000_room_disable.sql`). CI must be green on `test:db` before merge.

### Acceptance criteria
- [x] Red dot on every signed-in page while the count is above 0; original icon at 0 — evidence: `favicon-badge.test.ts` › "on swaps every icon link to the badge and remembers the original", "off restores the original href and forgets it…", svg drift test (`public/icon-badge.svg` holds the `src/app/icon.svg` path + `#E5252A` circle); `useFaviconBadge` called from `useTabTitle` (`src/ui/shell/useTabTitle.ts`), which runs in the (app) shell. The visual check in a real browser is listed for Ming below.
- [x] Dot and "(n)" change together — evidence: one `total` drives both the title effect (`[total]` deps) and `useFaviconBadge(faviconBadgeOn(total))` in `useTabTitle.ts`; `tab-title.test.ts` › "faviconBadgeOn is true exactly when formatUnread is non-empty"; `unread-summary-poll.test.ts` › "loads at once and every TITLE_POLL_MS, also while hidden".
- [x] What counts (M-141 = C) — evidence: `tab-title.test.ts` › "tabUnreadTotal sums room, mentions and bell…", "bellForTab…"; `route.test.ts` › "200 {mentions, notifications} no-store; passes scope, sub, access, tier, excludeRoom"; query in `src/server/chat/unread-mentions.ts` checked by reading it: org-scoped joins, `last_read_id`, `windowWhere`, `author_id <> me`, `deleted_at is null`, `visibleRoomSql`, `excludeRoom`, distinct via `exists`. It matches `unreadState` in `src/server/chat/chat.ts`. The DB-level cases are in `unread-mentions.db.test.ts` (unverified locally, CI).
- [x] Signed-out pages never show the dot; sign-out restores — evidence: hook cleanup calls `applyFaviconBadge(document.head, false)` on unmount (`useFaviconBadge.ts`); test "off restores the original href…"; the shell only mounts under the signed-in (app) layout.
- [x] Chromium/Firefox; no error where the swap is impossible — evidence: `favicon-badge.test.ts` › "no icon link: does nothing; a throwing head is swallowed"; the whole applier is in try/catch and never creates a link. I did not run a real browser; this is carried to Ming's check.
- [x] Unit tests for count → badge state (0, 1, 99+, failed fetch keeps last) — evidence: `tab-title.test.ts` › faviconBadgeOn case (0, 1, 99, 150, NaN, -1); `unread-summary-poll.test.ts` › "a failed or thrown load keeps the last summary and keeps polling".

**Ming verification after merge** (from plan.md, for the PR):
- Safari (any version), plus a real two-account test on the hosted app: account A mentions B in a room B does not have shown. B's background tab shows the dot and "(1)" within 60 s. Opening that room clears both.
- Check that the dot is readable at 16 px in the tab strip, in light and dark browser themes. Also check Chromium and Firefox.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the route imports only `@/server/*` and `@/lib/*`; `unread-mentions.ts` starts with `import "server-only"`; the DOM applier is in `src/ui/shell`; pure logic is in `src/lib`; `check:layers` is clean.
- R6: every join repeats `org_id`; the member comes from `myMemberId` (super-admin → 0); the tier comes from ctx.
- R7: the endpoint is read-only; 400 `invalid_request` comes before the pool or any DB access; 401/403 come only from `withAuth`.
- R2: no schema change.
- R3: no env.
- R4: every source file is in the plan's file list.
- R5: checks are green and the new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `work/backlog.md` and `work/ming-todo.md` are in the diff but not in the plan's file list. This is orchestrator bookkeeping (SIM-129 row, M-141 answered), not implementation, so I accept it.
- `src/app/api/me/unread-summary/route.ts`: the two counts are awaited one after the other; `Promise.all` would save one round trip.
- `unread-mentions.db.test.ts` `post()`: no test uses the `deleted` option (the impl-log notes this too).
- The spec bullet (`docs/spec-v1.md` PRE-08 tab bullet) says what (c) does while hidden and on the visible check-in view. It does not say "follows the bell" for visible pages off the check-in view, although the code does that.

### Follow-ups (out of scope)
- A member SSE kind `mention` so mentions in other rooms update live instead of every 60 s (plan A1).
- A `chat_message_mention (org_id, member_id, message_id)` index if EXPLAIN on real data shows the `exists` probe is slow.
