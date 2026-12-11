# Review — SIM-180

## Attempt 1 — 2026-12-10
Verdict: PASS

Diff reviewed: `git diff origin/main...HEAD` at `d793ebbb` (33 files, +2092/-10). The merge base includes SIM-179.1.
`origin/main` has since gained SIM-187 (#406) and board commits. They touch no file in this diff, and
`git merge-tree origin/main HEAD` merges cleanly.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0 / exit 0, "check-layers: 2048 files, no violations".
- `pnpm test`: exit 0, "Test Files 799 passed | 1 skipped (800)", "Tests 8141 passed | 7 skipped (8148)". This matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db`: CI-only; the diff has no DB or server change.

### Acceptance criteria
- [x] The banner shows at the top of the content area on every signed-in page, above the check-in map (pushing it down), not on sign-in or org-picker screens, and it survives reloads.
  - Evidence: `AppShellView.test.tsx` "renders the banner slot first inside main, before children, only with a session" (banner before children, `main` has `flex-col`, no banner signed out).
  - Evidence: `AppShellView.tsx` renders `{banner}{children}` only when `session` is set. The shell renders only in the gate's ready view.
  - Evidence: `CheckinView.tsx:91` changes `lg:h-full` to `lg:flex-1 lg:min-h-0`. The `page-content` utility has `width: 100%` (`globals.css:93`), so page roots still fill the width in the column flex `main`.
  - Evidence: `member-state.test.ts` "a fresh read with closed:false is visible, closed:true hidden".
  - Evidence: `flow.test.ts` "readMeResult passes announcement through, null as null, absent as absent" (seeded from the gate's `/api/me` read on every load).
  - Layout at lg, md and 320 px is a Ming check.
- [x] Closing hides the banner at once in this tab and other tabs; it does not show again for that announcement; a new announcement shows.
  - Evidence: `AnnouncementsProvider.tsx` `close()` runs `applyAnnouncementClose`, then `announceClosed(id)`, then the idempotent POST, with no revert.
  - Evidence: `member-state.test.ts` "local close hides; same id read with closed:false stays hidden; a new id is visible".
  - Evidence: `announcement-sync.test.ts` "closed for the same account and org calls onClosed; other account or org is ignored" and "changed forces a re-read even inside 5 minutes and aborts one in flight".
  - Evidence: `announcement-channel.test.ts` "a post reaches the other tab, not the sender".
  - Org switch remounts the shell (`AuthGate.tsx:633` keyed by generation), so state never leaks across orgs.
  - Browser cross-tab behaviour is a Ming check.
- [x] "Show more" expands in place and does not close; plain text only; "- " lines are list items; `https://` URLs are links.
  - Evidence: the `format-body.test.ts` suites (8 cases: lists, CR/CRLF, tags kept as text, other schemes as text, trailing punctuation, balanced parens).
  - Evidence: `AnnouncementBanner.test.tsx` "Show more is collapsed by default and Show less when expanded, with all lines" and "escapes markup; links open in a new tab without referrer".
  - The toggle only calls `setExpanded` (`AnnouncementBanner.tsx`), never `onClose`.
  - `grep -rn dangerouslySetInnerHTML src/ui/announcements src/ui/shell/AnnouncementBanner.tsx src/lib/announcements` finds nothing.
- [x] The help-button "What's new" entry opens the current announcement at any time without changing close state.
  - Evidence: `HelpFab.test.tsx` "What's new entry renders with onWhatsNew, absent without".
  - Evidence: `WhatsNewDialog.test.tsx` "shows title, chip and full body of a closed announcement" and "empty state".
  - `openWhatsNew` only sets `dialogOpen` (`AnnouncementsProvider.tsx`).
- [x] Accessibility per NTF-02.
  - Evidence: `AnnouncementBanner.test.tsx` "section labelled by the visible label; title is an h2", "no alert role and no live region", "close button is named and a plain button" (`Close What's new`), and the `aria-expanded`/`aria-controls` case.
  - The banner has no keydown handler and no timer. The toggle has a `focus-visible` outline.
  - Contrast and 200 % / 320 px reflow are Ming checks.
- [x] UI imports no server code.
  - Evidence: `pnpm check:layers` reports no violations. New lib files import only `@/lib/**`.
- [x] Checks are green (R5). See above. `snow-z.test.ts` and `page-container.test.ts` pass unedited, and the `HelpFab` root class string is unchanged.

**Ming verification after merge** (from plan.md, for the PR):
1. Publish, then open the app. The banner shows on check-in above the map (lg, md and 320 px) and on Devices above the DEV-10 banner. It is still there after a reload.
2. Use Show more / Show less. Close in tab A: tab B hides it at once, and it stays hidden after reloads.
3. Publish again: both tabs update at once and the banner shows again (via SIM-181).
4. Help → "What's new" shows the announcement, also after closing. After a withdraw it shows "Nothing new right now".
5. Contrast is readable in light, dark and one season palette. At 200 % zoom there is no horizontal scroll.

**Exports promised to SIM-181 (plan *Assumptions*): all present with the stated signatures.**
- `src/lib/announcements/format-body.ts`: `formatAnnouncementBody(body: string): BodyBlock[]`, `collapseAnnouncementBody(body: string, maxLines = 2): { blocks: BodyBlock[]; truncated: boolean }`, `linkifyLine(text: string): BodyPart[]`, and the types `BodyPart` and `BodyBlock` (shapes as in plan step 2).
- `src/ui/announcements/AnnouncementBody.tsx`: `AnnouncementBody({ blocks: BodyBlock[]; id?: string; className?: string })`.
- `src/ui/shell/AnnouncementBanner.tsx`: `AnnouncementBannerView` with props `{ title; versionLabel: string | null; body; onClose?; region? = true; initialExpanded? }`. With `region={false}` and no `onClose` there is no landmark and no close button (test "region={false} without onClose").
- `src/ui/copy/announcements.ts`: `announcementsCopy.banner` and `.help`, with the keys from plan step 1.
- `src/ui/announcements/AnnouncementsProvider.tsx`: `useAnnouncements(): { current; visible; close; openWhatsNew; announceChanged: () => void }`. The default context has no-ops, so it works without the provider.
- Also present as planned: the `member-state.ts` exports (7) and the `announcement-channel.ts` exports (4).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: new code lives in `src/ui/**` and `src/lib/**`, with no `@/server` import. check:layers is green.
- R3: nothing is logged and there is no new env.
- R6: the client sends no org. Cross-tab messages are filtered by `accountId` and `orgId`, both lower-cased: the parser lower-cases the message and `readMeResult` lower-cases the session org (`flow.ts:166`).
- R7: close is an idempotent POST that ignores its status and has no UI retry.
- D36: all copy is in `src/ui/copy/announcements.ts`.
- R4 (scope): every changed file is in the plan list. `CheckinView.test.tsx` is justified under impl-log *Out-of-plan files* (its regex follows the planned class change). No High path is touched.

### Blockers from review agents
None at the time of writing. `src/ui/auth/AuthGate.tsx` and `DevGate.tsx` match the `**/auth*` trigger, so the orchestrator should run `security-ai-generated-code-auditor`. Each file has a one-line optional-field spread.

### Nits (do not block)
- `AnnouncementBanner.tsx`: `collapseAnnouncementBody(body)` and `formatAnnouncementBody(body)` are recomputed on every render. They could be memoised on `body`, but the bodies are at most 2000 chars, so this is negligible.
- `AnnouncementsProvider.tsx`: the focus return queries `'[data-slot="help-fab"] > button'`. This depends on the trigger staying a direct child of the HelpFab root; a comment in `HelpFab.tsx` would guard it.
- `ticket.md` still shows `Attempts | 0` and an empty `## Handoff`. These are the orchestrator's bookkeeping.

### Follow-ups (out of scope)
- The branch is behind `origin/main` by SIM-187 (#406) and board commits. There is no overlap and it merges cleanly; rebase before opening the PR if the PR flow requires it.
