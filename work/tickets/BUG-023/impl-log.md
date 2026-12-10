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

---

## Attempt 2 (REWORK: Ming chose design A; Admin form hints)

The regression test from attempt 1 (AnnouncementsProvider, modal dialog not strip) stays and passes (its title regex was updated for the serif accent markup).

### Files touched
- `src/ui/announcements/AnnouncementCard.tsx` (+test): design A card (scene band, tile strip with square mark + label + notched version chip, title with serif accent on the last word, `.wn-notes` body, footer hint + pixel "Got it"). Behaviour, a11y (h2 labelled dialog, x "Close What's new" first in DOM, no alert/live) unchanged; preview (no `onClose`) has no controls and no hint.
- `src/ui/announcements/OfficeScene.tsx`, `officeScene.ts` (+`officeScene.test.ts`), new: decorative aria-hidden band; CSS background-position from fixed atlas frames at 2x, `image-rendering: pixelated`. No existing sprite helper fits (they are canvas based); a test checks the frame constants against `public/sprites/office.json` and the png width. Right props use `right:`, so none sits under the x on 390 px.
- `src/app/globals.css`: `.wn-scene`, `.wn-chip`, `.wn-notes` (tokens only; placed before the aw block so `tokens.test.ts` aw rule slice is unaffected).
- `src/ui/announcements/WhatsNewDialog.tsx` (+test): `showReadAgain` prop; dialog background cream. `AnnouncementsProvider.tsx` (+test): passes `showReadAgain={popupOpen}`. Decision: the hint is hidden in the help-entry dialog (reads oddly where the reader already is), shown in the auto popup.
- `src/ui/announcements/AnnouncementsView.tsx` (+test), `src/ui/copy/announcements.ts`: placeholders (title "simap 1.4 is here", version "v1.4", body of "- " lines), helper line `Start a line with "- " for a list item; https:// links open in a new tab.`, `readAgain` copy.
- `docs/spec-v1.md`: NTF-02 Presentation (design A) + form-hints bullet + change-log row. OQ-170/D184 text needed no change.

### Tests added
AnnouncementCard (design A markup, serif accent, hint on/off), WhatsNewDialog (showReadAgain), AnnouncementsView (form hints), officeScene (atlas frames).

### Checks
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: 2089 files, no violations
- `pnpm test`: Test Files 818 passed | 1 skipped; Tests 8346 passed | 7 skipped (includes `src/lib/color/tokens.test.ts` contrast, `check-tokens`)
- `pnpm build`: exit 0

### Screenshots (static render of the real AnnouncementCard + built CSS; the icon font is absent so the x shows the word "close")
/tmp/claude-0/s/972799141425/scratchpad/impl/card-light-1200.png, card-light-390.png, card-dark-1200.png, card-dark-390.png

### Out-of-plan files
None beyond the rework brief (globals.css, spec, Provider).

### Follow-ups
None. Not committed.

### Scope self-check
Only design restyle, hints, spec and tests.

---

## Attempt 3 (REWORK: review attempt 2 blocker + nits)

### Files touched
- `src/app/globals.css`: `[data-theme="dark"] .wn-title .aw-serif { color: var(--color-text-pixel); }`, placed right after the `.aw-serif` rule (the `tokens.test.ts` `rule(".aw-serif")` slice needs the real rule first). Light keeps the green (5.81:1).
- `src/ui/announcements/AnnouncementCard.tsx`: `wn-title` on the h2; `wn-notes` className is now a plain string (nit).
- `src/ui/announcements/officeScene.ts`: `counter.coffee` `top: 20 -> 52`, so the x tile (top 10-50) no longer covers it; the bottom ~16 px of the sprite is clipped by the 132 px band. Spec sentence ("none sits under the x") is now true; no spec change.
- `src/ui/announcements/AnnouncementCard.test.tsx`: h2 asserts the `wn-title` class; new test that the dark rule uses the text-pixel token.

### Checks
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: 2089 files, no violations
- `pnpm test`: Test Files 818 passed | 1 skipped; Tests 8347 passed | 7 skipped (includes `tokens.test.ts`)
- `pnpm build`: exit 0

### Screenshots (same static render, rebuilt CSS)
/tmp/claude-0/s/972799141425/scratchpad/impl/card-{light,dark}-{390,1200}.png. Dark 390: accent "here" now readable; coffee machine below the x.

### Out-of-plan files
None. Follow-ups: none. Not committed.

### Scope self-check
Only the listed review issues.
