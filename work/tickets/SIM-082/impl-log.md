
## Attempt 1 — 2026-12-01

Slice A only (side panel, tabs, read-only chat). Composer, disabled state and delete are SIM-082.1.

### Files touched
| File | Required because |
|---|---|
| `src/lib/chat/ids.ts` (+test) | BigInt id compare and `maxId` |
| `src/lib/chat/merge.ts` (+test) | pure merge of initial/older/after pages and deletions |
| `src/lib/chat/days.ts` (+test) | UTC+7 day grouping with Today/Yesterday/date labels |
| `src/lib/chat/poll.ts` (+test) | `chatPollDelay` (4/5 s open, 45/60 s closed, null hidden) |
| `src/lib/chat/read.ts` (+test) | `shouldMarkRead`, `markReadWait` (3 s throttle, never for super-admin/unknown) |
| `src/lib/presence/poll.ts` (+test) | optional `delay` dep on `createPoller`, default unchanged |
| `src/ui/checkin/chat-api.ts` (+test) | client: `me`, `list`, `markRead`; never throws |
| `src/ui/checkin/useRoomChat.ts` | per-room data hook (initial, poll `after`+`deletedAfter`, older, markRead) |
| `src/ui/checkin/useChatPoll.ts` | one poller per room at the chat cadence; refresh on Chat tab open |
| `src/ui/checkin/useChatScroll.ts` | stick-to-bottom, anchor on older page, near-top load, New messages state (added beyond the plan list: needed to keep `RoomChat` a pure view) |
| `src/ui/checkin/useChatPanel.ts` | wires api, identity, poll, visibility, scroll, throttled read marking, announcements |
| `src/ui/checkin/RoomChat.tsx` (+test) | Chat tab body |
| `src/ui/checkin/CheckinSidePanel.tsx` (+test) | two-tab panel |
| `src/ui/TabBar.tsx` (+ `kit.test.tsx`) | additive `countLabel` (sr-only label, digit aria-hidden) |
| `src/ui/checkin/CheckinView.tsx` (+test) | `whosHere` prop replaced by `sidePanel`; sr-only h2; no section scroll; bottom clearance below lg |
| `src/ui/checkin/CheckinPage.tsx` | tab state, `useChatPanel`, `CheckinSidePanel` with the existing `WhosHere` |
| `src/ui/copy/chat.ts` | D36 strings |

### Tests added / changed
- ids.test, merge.test, days.test, poll.test (chat), read.test, chat-api.test, RoomChat.test, CheckinSidePanel.test (new)
- presence/poll.test › "custom delay is used by schedule and visibilityChanged"
- kit.test › "TabBar countLabel" (2 cases) + sample entry
- CheckinView.test: updated for `sidePanel`, sr-only h2, no `overflow-auto` on the section, clearance class
- Hooks (`useRoomChat`, `useChatPoll`, `useChatScroll`, `useChatPanel`) have no unit tests: Vitest runs in `node` without a DOM (as the plan says); their logic sits in the tested `lib` helpers.

### Checks (actual output summary)
- typecheck: `pnpm typecheck` clean (next typegen + tsc, no errors)
- check:layers: `check-layers: 1113 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 432 passed | 1 skipped (433); Tests 4285 passed | 7 skipped (4292)` (first run failed `check-tokens` on `pb-24`, off the spacing scale; fixed with `pb-[calc(--spacing(32)+env(safe-area-inset-bottom))]`)
- build: `pnpm build` exit 0

### Visual check
Not done. `pnpm dev` needs a dev token (`pnpm dev:token` signs in to Identity with real credentials) and a database; neither is available in this environment, so the check-in page cannot render past sign-in. Ming's post-merge check at 390 px and desktop width, and the two-browser manual test from plan.md, are still open. Layout classes (scroll regions, `hidden` panel relies on Tailwind preflight `[hidden]{display:none}`, `lg:` flex column fill) are untested in a browser.

### Out-of-plan files
`src/ui/checkin/useChatScroll.ts` (new, see above). `src/ui/kit.test.tsx` and `src/lib/presence/poll.test.ts` are test files named in the plan's test table.

### Follow-ups (noticed, not done)
- `CheckinPage` passes `now={new Date()}` on each render, so Today/Yesterday labels update only on re-render (fine at 4 s polling, stale only across UTC+7 midnight on an idle Who's here tab).
- Separator rows are `<li role="presentation">` inside the message `<ol>`; reviewer may prefer a different structure.
- Mark-read uses the newest loaded id; the server clamps.

### Scope self-check
- Could the diff be smaller? No: each file is in the plan, plus the scroll hook.
- Diff size: see the commit stat.

## Attempt 2 (REWORK) — 2026-12-01
Fixes review Attempt 1, Issue 1 only.

### Files touched
- `src/lib/chat/read.ts`: new pure helper `rollbackLastRead(current, optimistic, before)`; required because the rollback rule needed a testable home.
- `src/lib/chat/read.test.ts`: tests for the helper.
- `src/ui/checkin/useRoomChat.ts`: `markRead` now, on a failed `/read` (same room/epoch), restores `lastReadId` and `unread` to the pre-call values when `lastReadId` is still the optimistic value; a newer id from a poll is kept. The 3 s throttle is unchanged, so the next effect run retries.

### Checks
- format:check: exit 0, all files correct
- typecheck: exit 0
- check:layers: `check-layers: 1113 files, no violations`
- test: exit 0, `Test Files 432 passed | 1 skipped (433); Tests 4287 passed | 7 skipped (4294)`
- build: exit 0
- test:db: not run (CI-only, no server/SQL change)

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only the listed issue was changed.
