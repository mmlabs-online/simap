## Attempt 1 — 2026-12-01
Verdict: REWORK

Scope: slice A only (ticket criteria 1, 2, 4, 5). Composer, disabled state and delete are SIM-082.1 and were not judged.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (route types generated, tsc clean)
- `pnpm check:layers` — exit 0, "check-layers: 1113 files, no violations"
- `pnpm test` — exit 0, "Test Files 432 passed | 1 skipped (433); Tests 4285 passed | 7 skipped (4292)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only, needs Postgres); no server or SQL change in this diff.

### Acceptance criteria
- [x] 1 Chat tab selected by default, Who's here keeps the list with the present count, Chat shows unread — evidence:
  `CheckinSidePanel.test.tsx` "Chat is selected by default…", "inactive panel is hidden, both stay mounted", "Chat tab
  shows unread with a spoken label, hidden at 0", "Who's here tab shows the present count, also 0"; `kit.test.tsx`
  "TabBar countLabel"; wiring `CheckinPage.tsx` (`useState<SidePanelTab>("chat")`, `present = members.length`,
  existing `WhosHere` moved unchanged). Tailwind 4.3.5 preflight has `[hidden]{display:none !important}`, so the
  `flex` class on the tabpanel does not defeat `hidden`.
- [x] 2 Latest 50, load older, UTC+7 day groups — evidence: `days.test.ts` (16:59:59Z / 17:00:00Z split, Today/Yesterday
  relative to UTC+7), `merge.test.ts` (prepend older page, BigInt order), `chat-api.test.ts` query strings,
  `RoomChat.test.tsx` "day separators…", "Load older button only when hasMore…". `useRoomChat.loadOlder` uses
  `before=<oldest>` and takes `hasMore` only from initial/`before` pages; server `listMessages`
  (`src/server/chat/chat.ts:213-224`) pages `after` ascending, which matches the client catch-up loop. Scroll anchoring
  (`useChatScroll.ts`) is code-read only, not run.
- [x] 4 New and deleted messages within one interval; room switch switches channel — evidence: `chat/poll.test.ts`
  (4 s / 5 s open, 45 s / 60 s closed, null hidden), `presence/poll.test.ts` "custom delay is used by schedule and
  visibilityChanged" (existing presence cases unchanged), `merge.test.ts` deletedIds cases, `RoomChat.test.tsx`
  deleted row. Room switch: `useRoomChat` epoch + roomId guard drops stale answers; `useChatPoll` recreates the poller
  per room. Timing is code-read only.
- [ ] 5 Reading with the Chat tab visible clears the unread count (throttled) — happy path met (`read.test.ts`
  `shouldMarkRead` / `markReadWait`; super-admin and unknown identity never call `/read`, `useChatPanel.ts` effect),
  but a failed `/read` leaves the count stuck, see Issue 1.

### Issues
#### Issue 1 — 🟡 should-fix — correctness (criterion 5, failure path)
- **Where**: `src/ui/checkin/useRoomChat.ts` `markRead` (the optimistic `commit({ ...before, unread: 0, lastReadId: maxId(before.lastReadId, upTo) })` and the `!r.ok` early return), together with `refresh` (`lastReadId: maxId(cur.lastReadId, v.lastReadId)`).
- **Expected**: if `POST /chat/read` fails (network blip, 5xx), the client keeps trying to mark read on a later
  poll/effect while the reader is still at the bottom of the open Chat tab, so the unread count clears.
- **Actual**: the optimistic `lastReadId = upTo` is never rolled back. The next poll sets `unread` back to the server
  value (> 0) but `maxId` keeps the optimistic `lastReadId`, so `shouldMarkRead` sees `newestId <= lastReadId` and
  stays false. The Chat tab shows "N unread" while the member is reading, until a newer message arrives or the page
  reloads.
- **Fix instruction**: in `markRead`, on `!r.ok` (and same room/epoch), restore the read state when nothing newer
  replaced it: if `ref.current.lastReadId` is still the optimistic value, commit `lastReadId: before.lastReadId` (and
  leave `unread` to the next poll, or restore `before.unread`). Alternatively do not set `lastReadId` optimistically at
  all (only `unread: 0`) and take `lastReadId` from the server answer. Keep the 3 s throttle as is. Note the fix in
  impl-log; no new test is required (hooks have no DOM test env), but if the rollback rule is put in a pure helper in
  `src/lib/chat/read.ts`, add a case to `read.test.ts`.

### Rules (CLAUDE.md)
No violations found. R1: new UI code imports only `@/lib/**` and `../` UI modules; `check:layers` clean. R3: no env.
R4: all changed files are in the plan except `src/ui/checkin/useChatScroll.ts`, justified in impl-log (keeps
`RoomChat` a pure view); accepted. R5: new pure logic has tests; hooks untested by plan decision (Vitest
`environment: "node"`). R6/R7: no server change; client only sends GET and the idempotent `/read`. D36: strings in
`src/ui/copy/chat.ts`. No High path changed; no review-agent trigger path changed.

### Blockers from review agents
None (no trigger path changed).

### Evidence gap: browser / 390 px check
The implementer could not run `pnpm dev` (no dev token, no DB). The unit evidence covers the pure rules (cadence,
merge, day grouping, read rules, markup, a11y attributes), and my code reading found the wiring consistent with the
plan. That is enough for the code review, but the layout and timing are unverified in a browser. These must go into
the PR as Ming's manual checks:
1. At 390 px and at desktop width: panel below the map on phone, beside it on lg; the Chat list scrolls inside its own
   region (not the page) on lg; the floating Check in button never covers the last message (bottom clearance).
2. Tabs: Chat selected on load, arrow keys switch tabs, Who's here list unchanged with the present count; unread count
   hidden at 0.
3. Two browsers, same org and room: a message posted via API appears within about 4 s with Chat open and the Who's
   here tab's Chat count rises within about 45 s; a hidden browser tab makes no requests.
4. Opening Chat at the bottom clears the count; the network panel shows at most one `/chat/read` per 3 s.
5. With more than 50 messages: scroll up loads older ones and the reading position stays put; "That is all from the
   last 7 days." at the end.
6. A message deleted by API turns into "Message deleted" within one interval; switching rooms shows the other room's
   history and count.
7. A Zalgo body (many combining marks) and a long unbroken string stay inside the bubble on a real phone.
8. Super-admin (D86): chat readable, no `/api/rooms/*/chat/read` call, no unread count.

### Nits (do not block)
- 💭 `RoomChat.tsx`: the scroll region and the `<ol>` both carry `aria-label="Messages"`; screen readers announce it
  twice. Drop one.
- 💭 `useChatPanel.ts`: the polite status keeps the same text ("1 new message") for two consecutive batches, so the
  second batch is not re-announced. Clear it before setting, or append a counter in a hidden way.
- 💭 `RoomChat.tsx`: day separators as `<li role="presentation">` inside the `<ol>` inflate nothing but are unusual;
  fine for now.
- 💭 `useChatScroll.ts`: the older-page anchor uses the `scrollHeight` recorded at the last message change; a late
  height change (atlas/heads loading) between pages can shift the anchor by a few px.

### Follow-ups (out of scope)
- `now={new Date()}` per render: Today/Yesterday labels refresh only on re-render (impl-log follow-up).
- Hooks (`useRoomChat`, `useChatPoll`, `useChatScroll`, `useChatPanel`) would benefit from a DOM test environment
  (jsdom/happy-dom project in Vitest); worth a separate ticket.
