## Attempt 1 — 2026-12-10
Verdict: PASS

Scope reviewed: BUG-023's commit `52420a5` (`git show HEAD`) against `plan.md`; checks run on the whole batch branch
`claude/brave-gauss-0uync0` (BUG-025 + BUG-023).

### Checks (run by reviewer)
- `pnpm format:check` — pass (exit 0, 2191 files)
- `pnpm typecheck` — pass (exit 0)
- `pnpm check:layers` — pass ("2083 files, no violations")
- `pnpm test` — pass ("Test Files 816 passed | 1 skipped (817)", "Tests 8333 passed | 7 skipped (8340)"); matches impl-log
- `pnpm build` — pass (exit 0)
- `pnpm test:db` — CI-only, not run (no DB change in this ticket)

### Regression evidence (bug rule)
`AnnouncementsProvider.test.tsx` copied onto a `git archive HEAD~1` tree (main's `src/` for these files, node_modules
symlinked), outside the repo: `× page load with an unclosed announcement renders it in a modal What's new dialog, not a
strip` — `AssertionError: expected '<p>child</p>' to contain '<dialog'` ("Tests 2 failed | 1 passed (3)"; the second
failure is `whatsNewCloseAction` not existing before the fix). Green on HEAD. Matches the red run in impl-log.

### Browser check (throwaway, outside the repo)
The real `AnnouncementsProvider` + `WhatsNewDialog` + `AnnouncementCard` bundled with esbuild (auth runtime stubbed,
`apiFetch` stub counting POSTs) and driven by playwright-core on Chrome for Testing 158, 360×640 viewport.
Script: `/tmp/claude-0/s/972799141425/scratchpad/pw/run.mjs`. Results:
| Case | dialog open / `:modal` | close POSTs | focus after |
|---|---|---|---|
| 1 load, unclosed | open, modal | 0 | × ("Close What's new") |
| 2 Esc with no prior interaction | gone | 1 | body |
| 2b then help entry | reopens, modal | 1 (no new POST) | × |
| 3 "Got it" | gone | 1 | body |
| 4 × | gone | 1 | body |
| 5 backdrop click (auto popup) | still open | 0 | dialog |
| 6 click inside card, then Esc | gone | 1 | body |
| 6b Tab, then Esc | gone | 1 | body |
| 7 load, `closed: true` | no dialog | 0 | — |
| 7a/7b help entry, Esc | opens / gone | 0 | — |
| 7c help entry, backdrop click | gone | 0 | — |
No page errors. The dim backdrop rule ships in the build CSS (`.backdrop\:bg-black\/40::backdrop{background-color:#0006}`).

### Acceptance criteria
- [x] 1 Regression test fails before the fix, passes after — evidence: run above; `src/ui/announcements/AnnouncementsProvider.test.tsx`.
- [x] 2 Page load opens the unclosed announcement as a centred modal `<dialog>` (showModal) with icon tile, label, chip, `h2` labelled title, full body — evidence: regression test; `AnnouncementCard.test.tsx`; browser case 1 (`:modal` true); `WhatsNewDialog.tsx:33,42`, `AnnouncementCard.tsx:33-57`.
- [x] 3 ×, "Got it", Esc store the close (one POST); backdrop does nothing on the auto popup — evidence: browser cases 2–6; `whatsNewCloseAction` test; `AnnouncementsProvider.tsx:145-147`, `WhatsNewDialog.tsx:51`.
- [x] 4 Mount-only auto-open; later new id does not pop; cross-tab close / withdraw / replacement closes it — evidence: `member-state.test.ts` › "announcement popup (mount-only)" (4 cases); `AnnouncementsProvider.tsx:70,116` (`popupId` from a `useState` initializer).
- [x] 5 Help entry still opens current or empty state, never calls `close()` — evidence: browser cases 2b, 7a–7c (0 POSTs); `WhatsNewDialog.test.tsx` (kept 3 + 2 new cases); help-FAB focus microtask kept for the help path (`AnnouncementsProvider.tsx:150-156`).
- [x] 6 No strip, no `banner` slot — evidence: `grep -rn "AnnouncementBanner\|announcement-banner\|banner=" src/ui/AppShell*.tsx src/ui/shell` returns nothing; `AppShellView.tsx:203-204`; banner-slot test removed.
- [x] 7 Admin preview shows the static card (no dialog, ×, "Got it", landmark) — evidence: `AnnouncementsView.test.tsx` › "preview shows the popup card without close controls, dialog or landmark"; `AnnouncementsView.tsx:270-276`.
- [x] 8 Admin copy no longer says "banner" — evidence: `src/ui/copy/announcements.ts` (lead, preview.empty, confirmPublish.body); `AnnouncementDialogs.test.tsx` string updated.
- [x] 9 Spec matches the popup — evidence: `docs/spec-v1.md` diff covers SHL-01 (l.1100), NTF-02 heading, preview, confirmation quote, first open, close, reaching open tabs, presentation, shell placement, accessibility, §9 l.2553 and l.2603, OQ-170 answered, change-log row; D184 recorded in `work/decisions.md:191`.
- [x] 10 All checks pass — evidence: Checks above.

Ming verification after merge (carry into the PR): look and feel on a real phone (320–400 px) and desktop (long body
scrolls with header and "Got it" visible; dim backdrop over every season palette); confirm or change the five defaults
listed under the plan's "Needs Ming's decision for the PR" (backdrop ignored on the auto popup; pops only on page
load / sign-in / org switch; "Got it"; "pop-up" admin wording; full body, no "Show more").

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean; ui files import ui and `@/lib` only; `AnnouncementCard.tsx` and the
provider stay in `src/ui/**`. R2/R6/R7: no schema, query or route change. R3: nothing new. R4: every changed file is in
the plan's file list (plus `work/` files and D184 by the orchestrator). R5: new logic (`announcementPopupId`,
`isAnnouncementPopupOpen`, `whatsNewCloseAction`, card) has tests. D36: copy in `src/ui/copy/announcements.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- Plan step 5 asked for a native `close`-event fallback (Chrome close-watcher closing without `cancel`); it was not
  added (`WhatsNewDialog.tsx:40-46`). Not reachable in practice: the browser check shows Esc fires `cancel` even with no
  prior user activation (case 2), and the handler never leaves the dialog open after a `cancel`. Worth adding if a
  later Chrome changes this, since a silent native close would leave `open` true and the help entry unable to reopen.
- Spec *Accessibility* says "focus returns to the previously focused element": the dialog unmounts before the effect
  cleanup calls `el.close()`, so native restore does not run; focus lands on `body` (cases 2–6). On a page load that is
  where focus was anyway; on an org-switch remount the previous element is gone too. Fine in practice; the spec
  wording is slightly stronger than the code.
- `AnnouncementCard.tsx:59` "Got it" is `fullWidth` at every width; the plan said full width on mobile. Inside a
  `max-w-md` card this looks fine.
- `isBannerVisible` keeps its old name (planned; rename is a follow-up).

### Follow-ups (out of scope)
- Optional: a Playwright/jsdom harness in the repo for dialog behaviour (showModal, Esc, backdrop, focus), which
  Vitest `renderToStaticMarkup` tests cannot cover.
