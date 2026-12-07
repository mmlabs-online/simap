# BUG-013: /checkin on desktop scrolls the whole page (chat's sr-only spans stretch `main`), leaving empty space under Chat and Map

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P1 |
| Size | S |
| Areas | ui, ux |
| Gate | plan-approval |
| Found in | v0.2.17 (Ming, 2026-12-05) |
| Introduced in | about v0.2.12 (per-message sr-only author line from chat grouping by author, SIM-088; first seen in commit d39489e) |
| Depends on | — |
| Needs Ming | M-146 |
| Attempts | 0 |
| Created | 2026-12-05 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/313 |

## Report
Ming, 2026-12-05 (summary of his report, measured in the browser):
- `/checkin` on desktop (`lg:`) is two columns: left = room picker + Chat/Online panel + "Check out"; right = Map + zoom
  control.
- `<main id="main" class="flex-1 min-h-0 overflow-auto relative">` scrolls the whole page: clientHeight 1142,
  scrollHeight 3975. `.page-content` inside is exactly 1142 px, so the two-column layout is locked to the viewport;
  the extra height does not come from the layout.
- Each chat message has a `<span class="sr-only">` (position absolute, 1 px). The chat scroller
  (`div.overflow-y-auto`) has no `position: relative`, so these spans are positioned against `main` (which is
  `relative`). Spread along a ~3800 px chat list, they stretch `main` to ~3975 px and a page-level scroll appears;
  scrolling down shows a large empty area under Chat and Map.
- The chat panel also scrolls on its own, so there are two nested scroll layers.

## Environment
- Production v0.2.17, desktop browser at the `lg` breakpoint, a room with a long chat history.

## Steps to reproduce
1. Sign in, open `/checkin` on a desktop window (≥ `lg`) for a room with many chat messages (enough that the chat list
   is far taller than the viewport, e.g. load older messages).
2. Scroll with the mouse outside the chat list, or read `#main.scrollHeight` vs `#main.clientHeight` in devtools.

## Expected
1. `/checkin` is exactly the viewport height (100dvh minus the header); no scroll at page / `main` level on desktop.
2. Only two independent scroll areas: the chat message list (and the Online list when long), and the Map (zoom control
   stays fixed).
3. Room picker, tab header, composer + Send and "Check out" are always visible.
4. The Map fills the remaining height of the right column.
5. Below `lg` the current scrolling behaviour may stay.

## Actual
- `#main` scrolls (scrollHeight 3975 vs clientHeight 1142); scrolling shows a large empty area under Chat and Map;
  two nested scroll layers.

## Root cause
**Confirmed** (code read, matches Ming's browser measurements):
- `src/ui/checkin/RoomChat.tsx:137-139`: every non-first message of a run renders `<span className="sr-only">`
  (Tailwind `sr-only` = `position: absolute`). Also `RoomChat.tsx:110` and `:164`.
- `src/ui/checkin/RoomChat.tsx:265`: the chat scroller (`min-h-48 max-h-[60dvh] overflow-x-hidden overflow-y-auto …
  lg:max-h-none lg:flex-1`) is not positioned, so it is not the containing block of those spans.
- `src/ui/AppShellView.tsx:217-220`: `main` is `overflow-auto relative`, so it is the containing block; the absolute
  spans, laid out at their static positions down the long list, extend `main`'s scrollable overflow.

## Scope
- Main fix: make the chat scroller (or its `<ol>`) the containing block (`relative`) so the sr-only spans stay inside it.
- At `lg` on `/checkin`: no page-level scroll (`main` does not scroll for this route, e.g. `overflow-hidden` via the
  check-in layout, without changing other pages); `h-full min-h-0` through layout → grid → section → chat / map.
- Chat: message list `flex-1 min-h-0 overflow-y-auto`, tab header and composer `shrink-0`; `max-h-[60dvh]` only below
  `lg`. Online list scrolls inside its panel when long.
- Map: container `h-full min-h-0` with its own scroll / pan; zoom control absolute to that container.
- Audit other long lists that contain `sr-only` children inside an unpositioned scroller (same bug elsewhere); fix the
  ones found or list them as follow-ups.

## Out of scope
- Behaviour below `lg`.
- Any other change to the chat, map or shell.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test) — e.g. a
  RoomChat render test asserting the message scroller is a positioned containing block, plus a one-off Playwright check
  recorded in impl-log measuring `#main.scrollHeight === #main.clientHeight` with a long chat.
- [ ] At 1366×768, 1440×900 and 1920×1080, `#main.scrollHeight === #main.clientHeight` on `/checkin` with a long chat;
  no scrollbar on window or `main`.
- [ ] Wheel inside the chat scrolls only the messages; inside the map only scrolls / pans the map.
- [ ] "Check out" and the composer are always in the viewport; no empty space under the map.
- [ ] Other pages that share the app shell still scroll normally.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/checkin/RoomChat.tsx`, `src/ui/checkin/CheckinView.tsx`, `src/ui/checkin/CheckinSidePanel.tsx` (Online
  list), the map container component, possibly `src/ui/AppShellView.tsx` or the `/checkin` page/layout.
- Test level: Vitest unit (render test); the scroll measurement needs a real browser → one-off Playwright script in
  impl-log (sign-in via dev token / seed:dev).

## Notes / answers from Ming
- 2026-12-05 Ming: full report above (current state, expected, fix direction, acceptance at three desktop sizes).

- Waiting for Ming: plan approval (P1, gate policy high-paths+P1).
- Plan approved (2026-12-07, Ming: "duyệt plan BUG-013").

## Handoff
- 2026-12-05 — claude — recorded; record PR https://github.com/mmlabs-online/simap/pull/294

### 2026-12-07 — claude — BLOCKED
- Agent calls: 1 (planner×1 sonnet)
- Done: plan READY (fix = `relative` on the chat scroller, RoomChat.tsx:265; AppShellView untouched; regression test + one-off Playwright check at 3 viewports).
- In progress / next: Ming approves the plan (M-146), then implement.
- Gotchas: P1 → plan-approval gate even though no High path.

### 2026-12-07 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 35k, implementer×1 42k, reviewer×1 sonnet 29k)
- Done: `relative` on the chat scroller; regression test (failed before, passes after); Playwright measurements at 3 viewports; PR https://github.com/mmlabs-online/simap/pull/313.
- In progress / next: Ming merges; verify on production (map pan/zoom, long pages still scroll).
- Gotchas: main CI red since #305 (scripts/ci-workflows.test.ts, D84 runner expression for release.yml) — not caused by this ticket.
