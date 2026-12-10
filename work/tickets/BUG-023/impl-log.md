# Impl log — BUG-023

## Attempt 1

### Regression test (written first, run on the unchanged tree)
`src/ui/announcements/AnnouncementsProvider.test.tsx` › "page load with an unclosed announcement renders it in a modal What's new dialog, not a strip" — RED before the fix:
```
× page load with an unclosed announcement renders it in a modal What's new dialog, not a strip
AssertionError: expected '<p>child</p>' to contain '<dialog'
Tests  1 failed | 1 passed (2)
```
Green after the fix (full suite below).

### Files touched
- `docs/spec-v1.md` — SHL-01, NTF-02 (heading, preview, confirmation quote, first-open, close, reaching tabs, presentation, shell placement, accessibility), §9 l.2553/2603, OQ-170 answered, change-log row. Required: spec wins.
- `src/lib/announcements/member-state.ts` (+test) — `announcementPopupId`, `isAnnouncementPopupOpen`. Required: mount-only rule.
- `src/lib/announcements/format-body.ts` (+test) — removed `collapseAnnouncementBody` (only caller deleted).
- `src/ui/announcements/AnnouncementCard.tsx` (+test, new) — shared card.
- `src/ui/announcements/WhatsNewDialog.tsx` (+test) — uses the card; `closeOnBackdrop` prop; `backdrop:bg-black/40`.
- `src/ui/announcements/AnnouncementsProvider.tsx` (+test, new) — popup id at mount, `open = dialogOpen || popupOpen`, exported `whatsNewCloseAction`.
- `src/ui/announcements/AnnouncementsView.tsx` (+test), `AnnouncementDialogs.tsx` (+test), `src/ui/copy/announcements.ts` — preview card, wording.
- `src/ui/AppShell.tsx`, `src/ui/AppShellView.tsx` (+test) — `banner` slot removed (`session ? children : ...`).
- Deleted `src/ui/shell/AnnouncementBanner.tsx` and its test.

### Tests added
AnnouncementsProvider (regression, no-dialog cases, close action), AnnouncementCard (4), member-state (4), WhatsNewDialog (+2), AnnouncementsView/Dialogs updated.

### Checks
- `pnpm format:check`: all matched files use the correct format
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: 2083 files, no violations
- `pnpm test`: Test Files 816 passed | 1 skipped; Tests 8333 passed | 7 skipped
- `pnpm build`: exit 0

### Out-of-plan files
None.

### Follow-ups
- `isBannerVisible` keeps its name (doc updated); rename optional.
- Not done: Playwright screenshot (optional); backdrop/focus-restore/Esc paths are not testable statically, need the local run in the plan's Ming verification.
- Orchestrator: record decision D184 in `work/decisions.md`.

### Scope self-check
Only plan files touched. Not committed (per orchestrator).
