# SIM-128: Red dot badge on the favicon when something is unread (Messenger-style tab)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | api, ui, ux |
| Gate | none |
| Depends on | SIM-103 |
| Needs Ming | M-140 |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T15:16:33Z |
| PR | — |

## Goal
Members notice unread activity from the browser tab strip alone, as in Messenger: the simap favicon gets a red dot
while something is unread, next to the "(n) simap" title prefix from SIM-103.

## Scope reference
- `docs/spec-v1.md` PRE-08 *Read state and unread count*, "Browser tab title" bullet (D104). **Conflict:** that bullet
  says "No other room, nav item or favicon gets a count." This ticket needs Ming to amend D104 (M-140) before PLAN.
- `work/decisions.md` D104 (tab title count), D74 (no badges outside the shown room), D118 / NTF-01 (bell unread
  count), D105 / D106 (mentions and Web Push).
- Request: Ming, 2026-12-03, screenshot of a Messenger tab (favicon with a red dot, title "(1) …").

## Scope
- A red dot drawn over the favicon on every signed-in page while the badge count (see M-140) is above 0; the plain
  favicon returns at 0.
- The badge follows the same count and refresh rules as the SIM-103 title prefix (live on the visible check-in view,
  60 s refresh elsewhere and while the tab is hidden), extended to whatever sources M-140 adds.

## Out of scope
- A number inside the favicon dot (dot only, unless M-140 says otherwise).
- OS / PWA app-icon badges (Badging API), Web Push changes, notification sounds.
- A bell notification for chat mentions (mentions today notify by Web Push only; separate ticket if wanted).

## Acceptance criteria
- [ ] While the badge count is above 0, every signed-in page shows the simap favicon with a red dot in a corner; at 0
      the original favicon (`src/app/icon.svg`) is shown again.
- [ ] The dot appears and clears at the same moments as the "(n)" title prefix (same count, same refresh timing).
- [ ] What counts (M-140 = C): the badge is on, and the title prefix shows the sum, when any of these is above 0: the
      shown room's unread chat (SIM-103 count), unread chat messages that mention the viewer in any room of the org
      (after their read state for that room, within chat retention, not unsent), and unread bell notifications (NTF-01).
- [ ] Signed-out pages (sign-in, sign-up, password pages) never show the dot; signing out restores the plain icon.
- [ ] Works in Chromium and Firefox; in a browser where the favicon cannot be swapped the title prefix still works and
      nothing errors.
- [ ] Unit tests cover the count → badge state logic (0, 1, 99+, failed fetch keeps the last state).

## Technical notes
- Files: `src/ui/shell/useTabTitle.ts` (or a sibling `useFaviconBadge.ts` driven by the same count),
  `src/lib/tab-title.ts`, `src/ui/AppShell.tsx`; spec PRE-08 bullet and D104 amended per M-140.
- Approach: draw the base icon plus the dot on a canvas (or use a prebuilt `icon-badge.svg` in `public/`) and swap the
  `<link rel="icon">` href; keep the Next.js-generated icon link as the fallback. No new dependency.
- Risks / open questions: M-140 (spec conflict, and which sources count: chat of the shown room only, + unread
  mentions in any room, + unread bell notifications NTF-01). Counting more sources may need an API for a combined
  count; if so, re-size to M. Safari ignores dynamic favicon changes in some versions (title prefix covers it).

## Test plan
- Unit: badge state from count; link href swap and restore (jsdom).
- Manual: two accounts; post in the shown room from one, watch the other tab in the background: dot + "(1)" appear
  within 60 s; open the chat: both clear.

## Notes / answers from Ming
- 2026-12-03, Ming: wants the tab to look like Messenger (red dot on the icon plus "(1)" in the title).
- 2026-12-03, Ming (M-140): "chọn C" — amend D104 / PRE-08: the favicon dot and the "(n)" title count cover the shown
  room's unread chat + unread mentions of the viewer in any room + unread bell notifications. Size raised to M (needs
  an unread-mentions count from the server). "chạy luôn SIM-128".

## Handoff
- 2026-12-03 — /ticket — BACKLOG; created from Ming's request; next: Ming answers M-140, then /run SIM-128.
