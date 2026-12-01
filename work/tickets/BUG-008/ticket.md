# BUG-008: Tab bar shows its own vertical scrollbar (1 px overflow from the tabs' -mb-px)

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | v0.2.6 (production) |
| Introduced in | v0.2.0 or earlier (underline `TabBar` with `-mb-px`; first seen in the check-in side panel) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/201 |

## Report
Ming, 2026-12-01: "fix 2 thành scroll ở đây, thanh ở trên k nên có scroll" (there are two scrollbars here; the top
bar should not scroll). Screenshot (described, not committed): check-in side panel, Chat tab. A short scrollbar sits
at the right of the "Chat / Online 5" tab row, and a second, long one at the right of the message list. Only the
message list should scroll.

## Environment
- v0.2.6, desktop browser (≥ 1024 px, side panel layout), check-in view, Chat tab.
- Reproduced locally in Chromium (Playwright) with the built CSS and `CheckinSidePanel` markup from
  `renderToStaticMarkup`.

## Steps to reproduce
1. Open a room's check-in view on a desktop browser.
2. Look at the right edge of the "Chat / Online" tab row.

## Expected
- The tab row never shows a vertical scrollbar; only the message list (and the Online list) scroll vertically.
- The tab row may still scroll horizontally when tabs do not fit.

## Actual
- The tablist `div` (`flex w-full overflow-x-auto border-b border-divider`) has scrollHeight 44 px against
  clientHeight 43 px, so the browser shows a vertical scrollbar on it.

## Root cause
**Confirmed** (measured in Chromium). `src/ui/TabBar.tsx:46` gives the underline tablist `overflow-x-auto`; a
non-`visible` overflow-x makes overflow-y compute to `auto` as well. Each tab (`TabBar.tsx:80`) has `-mb-px` so its
2 px underline overlaps the tablist's bottom border, which makes the content 1 px taller than the box. The 1 px
vertical overflow gets a scrollbar. Every underline `TabBar` (5 users) is affected; it shows most in the side panel.

## Scope
- Fix the cause above in `TabBar` so the tablist never scrolls vertically; keep horizontal scrolling and the
  underline look; nothing else.

## Out of scope
- The message list scrolling, panel layout, tab styles.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test).
- [ ] The expected behaviour above holds: the underline tablist has no vertical scroll (overflow-y hidden or no
      vertical overflow), horizontal scroll still works, the selected underline looks as before.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/TabBar.tsx` (tablist class, ~line 46), its test.
- Test level: a Vitest test can assert the tablist class (e.g. `overflow-y-hidden`); a one-off Chromium check
  (scrollHeight vs clientHeight on the tablist, built CSS) recorded in impl-log.

## Notes / answers from Ming
2026-12-01 Ming asked to fix it now ("fix"), together with BUG-007 on the same branch / PR.

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 3, tokens ~80k total (planner×1 sonnet 22k, implementer×1 34k, reviewer×1 sonnet 23k)
- Done: recorded with confirmed root cause; plan READY (P2, no gate); implementer used the plan's fallback (`overflow-y-hidden` on the underline tablist; the inset-shadow design tripped the token guard); regression test failed before, passes after (reviewer re-verified); Chromium check: no vertical scrollbar, horizontal scroll and underline pixels unchanged. Own fix PR (#200 merged with BUG-007 only, before this fix was ready).
- In progress / next: Ming checks the check-in Chat / Online tab row on desktop, then merges.
- Gotchas: none.
