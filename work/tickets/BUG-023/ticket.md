# BUG-023: Admin announcement ("What's new") shows as a top banner strip, not a popup dialog

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Found in | unknown (current `main`, after SIM-180) |
| Introduced in | SIM-180 (4f0879e, #407) — built as the NTF-02 / OQ-170 spec default |
| Depends on | — |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/418, https://github.com/mmlabs-online/simap/pull/421 |

## Report
Ming, 2026-12-10: "UI Annoument từ Admin gửi sẽ hiện dạng popup như thế này chứ k phải banner như hiện tại" (the
announcement an Admin sends should show as a popup like this, not as a banner as it does now).

Screenshot (reference mock-up, no personal data): a browser window whose page is dimmed behind a centred modal card.
The card has a close "×" at the top right, an icon tile at the top centre, a bold centred title, a text line under it,
and an action row at the bottom (the mock-up shows a generic newsletter form; only the layout is the reference: a
centred modal over a dimmed page, not a strip across the top).

## Environment
- Any signed-in page, every tier, desktop and mobile; any browser.

## Steps to reproduce
1. As an Admin, Configurations → Announcements: publish an announcement.
2. As any member of that org, open or reload any signed-in page.

## Expected
- The current, unclosed announcement opens as a centred modal popup over a dimmed page (spec OQ-170 alternative (1):
  "a modal 'What's new' dialog on the first open after publish, closed with a button"), showing the "What's new"
  label, version chip, title and body; closing it stores the close as today (per org, `sub`, announcement).

## Actual
- It renders as a full-width strip at the top of the main content area (`AnnouncementBannerView`), pushing the page
  down, until closed.

## Root cause
**Confirmed** (code read; the behaviour is the specified default, not a coding slip): `src/ui/AppShell.tsx:58` passes
`<AnnouncementBanner />` into the shell `banner` slot, rendered first inside `main` at `src/ui/AppShellView.tsx:208`;
`src/ui/shell/AnnouncementBanner.tsx:59-62` renders a `section` strip (`w-full border-b bg-info-tint`). This follows
`docs/spec-v1.md` NTF-02 *Shell placement* (l. 1368–1373, "A modal 'What's new' dialog on first open is the OQ-170
alternative, not the default"), SHL-01 (l. 1100) and OQ-170 (l. 3154). Ming's report chooses the alternative, so the
spec must be amended before or with the fix (spec wins, CLAUDE.md).

## Scope
- Amend the spec: OQ-170 answered (popup), NTF-02 *Presentation*, *Shell placement* and *Accessibility*, SHL-01 l. 1100.
- Replace the shell strip with a modal "What's new" popup for the member's current unclosed announcement, opened on
  page load; its close button (and Esc/backdrop per the amended spec) stores the close via the existing `close()`.
  Reuse `WhatsNewDialog` / the existing dialog pattern where it fits.
- Keep the help-button "What's new" entry, the API, the close/reset rules and the admin live preview (adapt the
  preview to the popup look).

## Out of scope
- Any API, DB or close-semantics change; seasonal banners; DEV-10 page banners; Admin publish form fields.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (e.g. an
  `AnnouncementBanner` / AppShell test asserting the current announcement renders inside a modal dialog, not a strip
  in `main`).
- [ ] The expected behaviour above holds; the spec text matches the popup.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/shell/AnnouncementBanner.tsx`, `src/ui/AppShell.tsx`, `src/ui/AppShellView.tsx`,
  `src/ui/announcements/WhatsNewDialog.tsx`, `src/ui/announcements/AnnouncementsProvider.tsx`,
  `src/ui/announcements/AnnouncementsView.tsx` (preview), `src/ui/copy/announcements.ts`, tests beside them,
  `docs/spec-v1.md`.
- Test level: the bug test level in `.claude/loop.config.md`; a one-off scripted check recorded in impl-log when that level cannot see the bug.

## Notes / answers from Ming
- 2026-12-10: popup, not banner (report above) = OQ-170 alternative (1).
- 2026-12-10: Ming chose "fix now" (option C) for the batch. The popup report answers OQ-170 with alternative (1); the planner amends the spec as part of this fix.
- 2026-12-10 (after PR #418): Ming on the built pop-up: "UX xấu quá. thiết kế cho hợp chủ đề simap. Cho tôi xem design trước". Three mock-ups shown (A office notice board, B pixel frame, C clean card); Ming chose **A** (pixel office scene header with window, whiteboard, lamp, plant, coffee counter from the office atlas; cream "arrival" card; tile strip with square mark, "What's new" and a pixel-outlined version chip; title in Be Vietnam Pro with the `.aw-serif` accent style available; square green list markers; footer hint "Read again: Help → What's new" and a pixel-green "Got it" button with `shadow-pixel`). Ming also asked for writing hints (placeholder / example) in the Admin publish form for the title and the "- " list body.

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: consult frontend-developer×1, ux-architect×1; planner×1; implementer×1; reviewer×1. Review attempts: 1 (attempt 1 PASS).
- Done: Modal pop-up replaces the shell strip; spec OQ-170/NTF-02/SHL-01 amended; D184. Batch fix PR https://github.com/mmlabs-online/simap/pull/418 (with the other BUG-023..025 fixes).
- In progress / next: Ming reviews and merges; post-merge visual checks listed in the PR.
- Gotchas: screenshots were static renders (no icon font); see impl-log.

### 2026-12-10 — claude — DONE (Ming's design feedback)
- Agent calls: implementer×2, reviewer×2 (attempt 2 REWORK: dark-theme contrast of the title accent; attempt 3 PASS).
- Done: design A (pixel office scene, cream card, tile strip, pixel chip, square list markers, "Read again" hint, pixel "Got it"); writing hints in the Admin publish form; spec NTF-02 updated. Same PR.
- In progress / next: Ming reviews PR; check the pop-up on a real phone, light and dark.
- Gotchas: the coffee counter sprite is clipped at the band bottom so it stays clear of ×; the dark accent uses text-pixel for AA.
- 2026-12-10 — claude — design A PR https://github.com/mmlabs-online/simap/pull/421 (branch claude/bug-023-design-a-179691560220932; #418 had merged before the design change).
