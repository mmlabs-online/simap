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

## Attempt 2 — 2026-12-10
Verdict: REWORK

Scope: commit d39c25b (Ming's post-PR feedback: design A for the pop-up + writing hints in the Admin form). Checks run
on the whole branch.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2197 files)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "2089 files, no violations"
- `pnpm test` — exit 0, Tests 8346 passed | 7 skipped (8353); includes `src/lib/color/tokens.test.ts`
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only; no schema/query change in this attempt.

Matches impl-log Attempt 2.

### Acceptance criteria
- [x] Design A fidelity. Compared mock-ups (design/mobile-A.png, options.png column A) with impl/card-{light,dark}-{1200,390}.png:
  pixel office band (window, whiteboard, floor lamp, plant, coffee counter at 2x, wall/floor line), × at the top
  right on a light tile, tile strip with a square mark, uppercase "WHAT'S NEW", notched version chip, title with the
  serif accent on the last word, square green list markers, footer "Read again: Help → What's new" and a pixel-green
  "Got it" with the pixel shadow. Evidence: `AnnouncementCard.tsx`, `OfficeScene.tsx`, `officeScene.ts`,
  `globals.css` `.wn-scene/.wn-chip/.wn-notes`; tests `AnnouncementCard.test.tsx` "design A: …", "one-word title …".
- [x] Atlas frames match the real atlas: `officeScene.test.ts` checks `public/sprites/office.json` frames and the png
  width (1024), so a re-pack fails the test. Scene is `aria-hidden="true"` (test asserts it).
- [x] Behaviour/a11y as in attempt 1: × ("Close What's new") still first in DOM (`AnnouncementCard.tsx:38-42`); h2 still
  labels the dialog (Provider + WhatsNewDialog tests, regex updated only for the accent span); no alert/live region
  (test unchanged and green); close actions, backdrop rule and `whatsNewCloseAction` untouched; the attempt-1
  regression test (modal, not strip) still passes. Preview (no `onClose`) has no ×, no "Got it", no hint (test).
- [x] Read-again hint shown in the auto pop-up only (`AnnouncementsProvider.tsx` `showReadAgain={popupOpen}`;
  `WhatsNewDialog.test.tsx` "read-again hint …"). Documented in spec NTF-02.
- [x] Admin form hints: placeholders for title/version/body (`AnnouncementsView.tsx:227,238,247`) and the helper line;
  test "publish form has writing hints". Copy in `src/ui/copy/announcements.ts` (D36).
- [x] Spec: NTF-02 Presentation rewritten for design A + new Admin-form-hints bullet + change-log row
  (`docs/spec-v1.md:1364-1374`, 3371). No stale "Plain text. Lines starting with" text left in docs/src.
- [ ] Tokens/contrast: "the dark theme keeps the contrast pairs" (`docs/spec-v1.md:1371`) — FAILED, see Issue 1.

### Issues
#### Issue 1 — 🔴 blocker — accessibility (text contrast, dark theme)
- **Where**: `src/ui/announcements/AnnouncementCard.tsx:67` (`<span className="aw-serif">`), style from
  `src/app/globals.css:456-461` (`.aw-serif { color: var(--color-pixel-primary); font-weight: 400; italic }`).
- **Expected**: the last word of the title is real content text and must meet 4.5:1 (it is 18px / weight 400, so it
  is not "large text"). `tokens.test.ts:176` registers `pixel-primary` on `cream` only as a LARGE_TEXT pair (3:1),
  because `.aw-serif` was made for the display/hero `aw-headline` on the sign-in page (`AuthLayout.tsx:58`).
- **Actual**: dark theme `--color-pixel-primary #5e7a4e` on `--color-cream #15170f` = 3.76:1 (fails AA for normal
  text); visible in impl/card-dark-390.png and card-dark-1200.png ("here" is dim). Light theme is 5.81:1 (ok).
- **Fix instruction**: keep the serif italic accent but give it a colour that passes 4.5:1 on cream in both themes.
  Simplest: add a class to the title (e.g. `wn-title` on the `<h2>`) and a rule in `globals.css` next to the `.wn-*`
  block: `.wn-title .aw-serif { color: var(--color-text-pixel); }` (text-pixel/cream is a registered normal-text pair),
  or scope it to dark only with `[data-theme="dark"] .wn-title .aw-serif { … }` if you want to keep the green in light
  (light 5.81:1 passes). Add a unit assertion that the card title carries the class, and check that
  `tokens.test.ts` stays green. Update the dark screenshot.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean; `OfficeScene.tsx`/`officeScene.ts` are in `src/ui/**` and import only
local ui files; no server import. R2/R3/R6/R7: no schema, env, query or route change. R4: changed files are the rework
brief's (card, scene, dialog, provider, admin view, copy, globals.css, spec, tests, work files). R5: new logic
(`splitAccent`, scene frames, `showReadAgain`, hints) has tests. D36: all new copy in `src/ui/copy/announcements.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- Spec `docs/spec-v1.md:1366` says right-hand props are placed "so none sits under the ×", but in all four screenshots
  the × tile covers the top of the coffee machine (`officeScene.ts:24`, `counter.coffee` at `right: 6, top: 20`; the
  × spans top 10–50 px). In mock-up A the machine sits fully below the ×. Either nudge the counter (e.g. larger `top`,
  accepting some clipping at the 132 px band bottom, or `right` slightly larger) or soften the spec wording. The ×
  stays readable thanks to its `bg-surface/85` tile.
- The title now scrolls with the body (it was outside the scroll region in attempt 1); fine per spec ("the title and
  the full body in a scroll region"), and the × and "Got it" stay fixed.
- `AnnouncementCard.tsx:76` `className={\`wn-notes …\`}` is a template literal with no interpolation.

### Follow-ups (out of scope)
- None new.

## Attempt 3 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
Whole branch at `8964a04`, diff base `origin/main`.
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "2089 files, no violations"
- `pnpm test` — exit 0, Test Files 818 passed | 1 skipped; Tests 8347 passed | 7 skipped (8354); includes
  `src/lib/color/tokens.test.ts`
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only; no schema or query change on this branch.

Matches impl-log Attempt 3 (8346 → 8347 tests: one new test).

### Acceptance criteria
- [x] Attempt-2 Issue 1 (dark contrast of the title accent): `src/app/globals.css:462-465` adds
  `[data-theme="dark"] .wn-title .aw-serif { color: var(--color-text-pixel); }`, and `AnnouncementCard.tsx:62` puts
  `wn-title` on the h2. The theme is applied through `<html data-theme>` (`globals.css:8,15`), so the selector is
  correct. `text-pixel` on `cream` is a registered normal-text (4.5:1) pair in `tokens.test.ts:140`, and that test is
  green. In light mode the accent stays `pixel-primary`, which is 5.81:1 on cream. Tests: `AnnouncementCard.test.tsx`
  checks that the h2 has the `wn-title` class, and the new test "dark theme: the title accent uses the text-pixel
  token" checks the CSS rule. Screenshot card-dark-390.png shows "here" in light text that reads clearly.
- [x] Nit from attempt 2 (× covering the coffee machine): `officeScene.ts:24` moves `counter.coffee` from `top: 20`
  to `top: 52`. In card-light-1200.png and card-dark-390.png the machine is fully below the × tile, so spec
  `docs/spec-v1.md:1366` ("none sits under the ×") is now true. The bottom of the sprite is clipped by the band, which
  is acceptable.
- [x] Nit from attempt 2 (template literal): `AnnouncementCard.tsx:76` is now a plain string.
- [x] All attempt-1/2 criteria (design A fidelity, atlas frames, behaviour/a11y, read-again hint, Admin form hints,
  spec) are unchanged by this commit. Only the h2 class, the CSS rule and one scene coordinate changed, and all
  their tests are green.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: check:layers is clean. R2/R3/R6/R7: no schema, env, query or route change. R4: the commit
touches only the files named in the rework brief (globals.css, AnnouncementCard, its test, officeScene, work files).
R5: the new rule has a test.

### Blockers from review agents
None. No trigger path changed.

### Nits (do not block)
- The new CSS test matches the source text of `globals.css` with a regex, so a reformat would break it while the
  behaviour stays the same. It is acceptable at this test level.

### Follow-ups (out of scope)
- None.
