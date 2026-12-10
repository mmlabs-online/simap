Status: READY

# Plan — BUG-023: Admin announcement ("What's new") shows as a top banner strip, not a popup dialog

## Scope summary
Bug report (ticket.md): "The current, unclosed announcement opens as a centred modal popup over a dimmed page (spec
OQ-170 alternative (1): 'a modal "What's new" dialog on the first open after publish, closed with a button'), showing the
'What's new' label, version chip, title and body; closing it stores the close as today (per org, `sub`, announcement)."

Ming's notes: "2026-12-10: popup, not banner (report above) = OQ-170 alternative (1)." and "The popup report answers
OQ-170 with alternative (1); the planner amends the spec as part of this fix."

Spec text this fix replaces (`docs/spec-v1.md`):
- l.1100–1101 SHL-01: "The org announcement banner (NTF-02) is a full-width strip at the top of the main content area
  on every signed-in page, for every tier, until the member closes it."
- l.1359–1361 NTF-02 *Presentation (OQ-170)*: "the banner shows the label, the version chip (when set), the title and
  the first two lines of the body; a 'Show more' button expands the full body in place …"
- l.1368–1375 *Shell placement*: "The banner is a full-width strip … A modal 'What's new' dialog on first open is the
  OQ-170 alternative, not the default."
- l.1378–1382 *Accessibility*: "The banner is a landmark region … Esc does not close it (it is not a dialog)."
- l.3154–3160 OQ-170: "Alternatives: (1) a modal 'What's new' dialog on the first open after publish, closed with a
  button (more visible, but it blocks the page until closed)".

Kept unchanged (ticket *Scope* / *Out of scope*): the API, DB, close/reset rules (l.1340–1352), the help-button
"What's new" entry (l.1362–1365), the admin publish form fields, seasonal banners, DEV-10 page banners.

Root cause: **confirmed** as in ticket.md. `src/ui/AppShell.tsx:58` passes `<AnnouncementBanner />` into the shell
`banner` slot, rendered first inside `main` at `src/ui/AppShellView.tsx:208`; `src/ui/shell/AnnouncementBanner.tsx:52-58`
renders a `section` strip (`w-full … border-b … bg-info-tint`). `AnnouncementsProvider.tsx:128-140` only renders
`WhatsNewDialog` for the help entry (`open={dialogOpen}`, false at load). It is the specified default, not a coding slip.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main` before the fix and passes after | `src/ui/announcements/AnnouncementsProvider.test.tsx` › "page load with an unclosed announcement renders it in a modal What's new dialog, not a strip". Reviewer runs it against `main`'s `src/ui/**` (e.g. `git stash` the src changes, or check impl-log, which must record the red run output): on `main` the markup has no `<dialog` → fails. |
| 2 | On page load/mount, the current unclosed announcement opens as a centred modal `<dialog>` (`showModal`, dimmed backdrop) showing icon tile, "What's new" label, version chip (when set), title (h2, `aria-labelledby`) and full body | Regression test (1); `AnnouncementCard.test.tsx`; `WhatsNewDialog.test.tsx`; local run: `pnpm dev`, publish as Admin, reload any signed-in page → centred popup over dimmed page, no strip in `main` |
| 3 | ×, "Got it" and Esc close it and store the close through the existing `close()` (one POST `/api/announcements/<id>/close`); a backdrop click does nothing on the auto popup | `AnnouncementsProvider.test.tsx` close-path cases (pure `whatsNewClose` decision) + `member-state.test.ts`; local run: each path → popup gone, reload → it does not come back; Network tab shows one close POST; backdrop click leaves it open |
| 4 | Auto-open only on provider mount (page load, sign-in, org switch remount); a new/changed announcement picked up later in an open tab (visibility re-read, other tab publish) does not pop up; a cross-tab close or withdraw closes an open popup | `member-state.test.ts` › `announcementPopupId` / `isAnnouncementPopupOpen` cases |
| 5 | Help-button "What's new" still opens the current announcement (closed or not) or "Nothing new right now"; none of its close paths (×, button, Esc, backdrop) calls `close()`; focus returns to the help button as today | `WhatsNewDialog.test.tsx` (kept + new cases); `AnnouncementsProvider.test.tsx` › help-path close decision; local run |
| 6 | No strip remains: `AnnouncementBanner` and the `AppShellView` `banner` slot are gone | `grep -rn "AnnouncementBanner\|announcement-banner\|banner=" src/ui/AppShell*.tsx src/ui/shell` returns nothing; `AppShellView.test.tsx` banner-slot test removed |
| 7 | Admin live preview shows the popup card look, static (no `<dialog>`, no × or "Got it", no landmark) | `AnnouncementsView.test.tsx` › updated preview cases |
| 8 | Admin copy no longer says "banner" where it now misleads (lead, preview hint, publish confirmation) | `AnnouncementDialogs.test.tsx` exact-string case updated; `announcements.ts` read |
| 9 | Spec text matches the popup (OQ-170 answered, NTF-02 Presentation / Shell placement / Accessibility / Reaching open tabs / publish confirmation quote, SHL-01, §9 non-goal wording, change-log row) | Reviewer reads the diff of `docs/spec-v1.md` against the list in *Approach* step 1 |
| 10 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- Look and feel on a real phone (320–400 px) and desktop: long body scrolls inside the card with the header and the
  "Got it" row visible; dim backdrop over every season palette.
- The defaults under *Needs Ming's decision for the PR* (below): confirm or change them in the PR review.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `docs/spec-v1.md` | Amend SHL-01 l.1100–1101, NTF-02 (heading l.1286, l.1320, l.1327–1328, l.1340/1348 wording, l.1353–1356, l.1359–1361, l.1368–1375, l.1378–1382), §9 l.2552, l.2602, OQ-170 l.3154–3160 answered; new change-log row on top of l.3358 | Spec wins; ticket scope | No |
| `src/lib/announcements/member-state.ts` | Add pure `announcementPopupId(state)` and `isAnnouncementPopupOpen(state, popupId)`; doc tweak on `isBannerVisible` ("unclosed current announcement"; name kept to avoid churn) | Pure logic for the mount-only auto-open rule (Rule 6) | No |
| `src/lib/announcements/member-state.test.ts` | Unit tests for the two new functions | R5 | No |
| `src/lib/announcements/format-body.ts` | Remove `collapseAnnouncementBody` (l.74 ff.), its only caller is deleted | No dead code after the strip goes | No |
| `src/lib/announcements/format-body.test.ts` | Remove the `collapseAnnouncementBody` describe block (l.71–92) and its import | Follows the removal | No |
| `src/ui/announcements/AnnouncementCard.tsx` (new) | Presentational card: × top right (optional), icon tile, label + chip, centred h2, full body in a scroll region, bottom "Got it" button (optional) | One look for popup, help re-read and admin preview | No |
| `src/ui/announcements/AnnouncementCard.test.tsx` (new) | Card markup tests (moved/adapted from `AnnouncementBanner.test.tsx`) | R5 | No |
| `src/ui/announcements/WhatsNewDialog.tsx` | Render `AnnouncementCard` for an announcement; keep empty state; add `closeOnBackdrop` prop (default `true`); full-height scroll layout | Single modal used by both auto popup and help entry | No |
| `src/ui/announcements/WhatsNewDialog.test.tsx` | Keep 3 cases; add × / "Got it" / backdrop-prop cases | R5 | No |
| `src/ui/announcements/AnnouncementsProvider.tsx` | Compute the popup id once at mount; open the dialog when `dialogOpen \|\| popupOpen`; route close via a pure helper; focus handling per path | The fix | No |
| `src/ui/announcements/AnnouncementsProvider.test.tsx` (new) | Regression test + close-path decision tests | Bug rule 9, R5 | No |
| `src/ui/announcements/AnnouncementsView.tsx` | Preview (l.259–281) renders `AnnouncementCard` without close controls, centred `max-w-md`; import from `./AnnouncementCard` | Ticket scope: adapt preview | No |
| `src/ui/announcements/AnnouncementsView.test.tsx` | Update l.86–99 preview cases | Follows preview change | No |
| `src/ui/announcements/AnnouncementDialogs.tsx` | Doc comment l.13 "banner" → "popup" | Wording | No |
| `src/ui/announcements/AnnouncementDialogs.test.tsx` | Update the exact confirmation string (l.12) | Follows copy change | No |
| `src/ui/copy/announcements.ts` | Rename group `banner` → `popup`; drop `showMore`/`showLess`; add `popup.ok: "Got it"`; reword `admin.lead`, `admin.preview.empty`, `admin.confirmPublish.body` | D36 copy home; wording | No |
| `src/ui/AppShell.tsx` | Delete import l.12 and the prop l.58 only | Strip removed | No |
| `src/ui/AppShellView.tsx` | Delete `banner` prop (l.39, l.60–61) and `{banner}` (l.208); nothing else | Dead slot | No |
| `src/ui/AppShellView.test.tsx` | Delete the banner-slot test l.658–676 | Slot removed | No |
| `src/ui/shell/AnnouncementBanner.tsx` | Delete | Replaced by card + dialog | No |
| `src/ui/shell/AnnouncementBanner.test.tsx` | Delete (cases move to `AnnouncementCard.test.tsx`) | File deleted | No |

No file matches a High path in `.claude/loop.config.md`.

## Data model / migration
None.

## API contract
None (no endpoint change; the existing idempotent `POST /api/announcements/<id>/close` is reused unchanged).

## Tests to write
All Vitest, `renderToStaticMarkup` (as the existing UI tests).

| Test (file › name) | Covers |
|---|---|
| `src/ui/announcements/AnnouncementsProvider.test.tsx` › "page load with an unclosed announcement renders it in a modal What's new dialog, not a strip" — **regression, first; fails on `main`** | Render `<SessionProvider value={{ tier: "user", email: "a@example.invalid", orgId: "o1", announcement: A /* closed:false */ }}><ApiFetchProvider value={stub}><AnnouncementsProvider><p>child</p></AnnouncementsProvider></ApiFetchProvider></SessionProvider>`. Expect `<dialog`, `aria-labelledby` id pointing at `<h2 …>Big news</h2>`, "What&#x27;s new", the chip, the last body line, and no `data-slot="announcement-banner"` / `<section`. On `main` the provider renders `WhatsNewDialog open={false}` → "" → fails. If `getAuthRuntime()` throws under Vitest, `vi.mock("../auth/runtime", () => ({ getAuthRuntime: () => ({ store: { accountId: () => "acc" } }) }))`. |
| same › "a closed announcement (closed: true), none (null) or no field (undefined) renders no dialog" | No auto-open when nothing is unclosed |
| same › `whatsNewCloseAction` cases (exported pure helper from the provider file or `member-state.ts`): popup open → `{ storeClose: true, focus: "restore" }`; help dialog only → `{ storeClose: false, focus: "help" }` | Close semantics per path (×, button, Esc all go through the same `onClose`) |
| `src/lib/announcements/member-state.test.ts` › `announcementPopupId`: unclosed current → its id; `closed: true` → null; current null → null | Mount decision |
| same › `isAnnouncementPopupOpen`: true for the mount id while unclosed; false after `applyAnnouncementClose` (this tab or cross-tab `onClosed`); false after a read with `null` (withdrawn); false after a read with a **new** id (no pop mid-task); false when popup id is null even if a later read makes one visible; true after a read that returns the same id unclosed | Mount-only rule, withdraw, replace, cross-tab |
| `src/ui/announcements/AnnouncementCard.test.tsx` › "h2 title with the given id; label, chip only with a version; full body (all lines, list, no `aria-expanded`, no Show more)" | Card content, no clamp |
| same › "× is a plain button named 'Close What's new' first in DOM; 'Got it' button; both only with `onClose`" | Controls, initial focus target |
| same › "no `role=\"alert\"`, no `aria-live`, no `<section`, no `data-slot=\"announcement-banner\"`" | Not an alert/landmark |
| same › "escapes markup; links open in a new tab with `rel=\"noopener noreferrer\"` and `referrerPolicy=\"no-referrer\"`; long title wraps (`[overflow-wrap:anywhere]`)" | Kept from old banner tests; Vietnamese diacritics title renders as-is (Domain focus) |
| `src/ui/announcements/WhatsNewDialog.test.tsx` › existing 3 cases kept; "announcement: × and 'Got it'; empty state: 'Close' button, no ×" | Help path unchanged in content |
| same › "`closeOnBackdrop={false}` still renders the dialog" (pointer handlers are not testable statically; the prop gate is checked in the implementation; local run covers the click) | Backdrop default |
| `src/ui/announcements/AnnouncementsView.test.tsx` › "preview shows the popup card without close controls, dialog or landmark" (replaces l.86–94: no `<dialog`, no "Close What&#x27;s new", no "Got it", still 4 `<section`) and "empty draft shows the preview hint and no card" (l.95–99) | Admin preview |
| `src/ui/announcements/AnnouncementDialogs.test.tsx` › l.12 string updated | Copy |

## Approach
1. **Spec first** (`docs/spec-v1.md`; keep every hunk local, do not reflow neighbouring lines):
   - SHL-01 l.1100–1101 → "The org announcement (NTF-02) opens as a modal 'What's new' popup on page load of any
     signed-in page, for every tier, until the member closes it." (BUG-024 edits SHL-01 right after l.1086; this hunk is
     14 lines lower and separate.)
   - NTF-02 heading l.1286 → "**NTF-02 Announcement popup ("What's new")**". l.1320 "live preview of the banner" →
     "of the popup". l.1327–1328 quote → the new `confirmPublish.body` text (step 4). l.1340 "The banner first shows" →
     "The popup first opens"; l.1348 "banner stays hidden" → "popup stays closed".
   - *Reaching open tabs* l.1353–1356: add "A tab that picks up a new announcement this way does not pop it up; it opens
     on the next page load (and is readable from the help entry). A cross-tab close or a withdraw closes an open popup."
   - *Presentation* l.1359–1361 → popup card: icon tile, label, chip, centred title, the full body in a scroll region,
     a × at the top right and a "Got it" button; no "Show more".
   - *Shell placement* l.1368–1375 → centred modal `<dialog>` over a dimmed page, opened on page load (provider mount:
     load, sign-in, org switch) only, never over active work in an already open tab; blocks the page until closed; sits
     in the top layer above menus, toasts and the snow layer; fits 320 px with the body scrolling; not on the sign-in,
     sign-up, password-reset or org-picker screens. Delete "A modal … is the OQ-170 alternative, not the default."
     DEV-10 bullet: keep, replace "the announcement is above the page header" with "the popup covers the page until
     closed and the page banner stays inside the page".
   - *Accessibility* l.1378–1382 → modal dialog labelled by its title (a heading); not an `alert`; native focus trap,
     focus starts on ×; ×, "Got it" and Esc close it and store the close; a backdrop click does nothing; focus returns
     to the previously focused element; no auto-close timer; keep the contrast/reflow sentence.
   - l.2552 "announcement banner" → "announcement popup"; l.2602 "the Admin text announcement banner is NTF-02" →
     "the Admin text announcement is NTF-02".
   - OQ-170 l.3154–3160: append "*Answered (Ming, 2026-12-10, BUG-023): alternative (1), a modal 'What's new' popup on
     the first open after publish.*" and keep the text fields part as is.
   - Change log: new top row (above l.3358) `| 2026-12-10 | BUG-023 (Ming: popup, not banner): OQ-170 answered with
     alternative (1). NTF-02 and SHL-01: the announcement opens as a modal "What's new" popup on page load … |`. The
     orchestrator records the decision number (next free is D184) in `work/decisions.md`; the planner does not edit it.
2. **Pure logic** (`src/lib/announcements/member-state.ts`): `announcementPopupId(s) = isBannerVisible(s) ? s.current!.id : null`;
   `isAnnouncementPopupOpen(s, id) = id !== null && isBannerVisible(s) && s.current?.id === id`. Remove
   `collapseAnnouncementBody` from `format-body.ts` + its tests. R1: lib imports lib only.
3. **Card** `src/ui/announcements/AnnouncementCard.tsx` ("use client" not needed if no hooks; it takes `titleId`):
   props `{ title, versionLabel, body, titleId?, onClose?, }`. Layout `flex flex-col min-h-0`: header row with `IconButton
   icon="close" label={copy.popup.close}` absolutely top-right (first in DOM so native `showModal` focuses it), centred
   `bg-info-tint` rounded tile with `Icon auto_awesome text-info`, centred label + chip (`title={copy.popup.version(v)}`),
   centred bold `h2 id={titleId}` with `[overflow-wrap:anywhere]`; body `AnnouncementBody blocks={formatAnnouncementBody(body)}`
   in `min-h-0 flex-1 overflow-y-auto` (left-aligned); footer `Button` (filled) `copy.popup.ok` full width on mobile.
   × and "Got it" only when `onClose` is given. Not a `section`, no `data-slot="announcement-banner"`, no live region.
   Tokens only (`bg-surface`, `text-text-primary`, `info`), as the existing dialog.
4. **Copy** `src/ui/copy/announcements.ts`: `popup: { label: "What's new", close: "Close What's new", ok: "Got it",
   version }`; `help` unchanged; `admin.lead` → "Publish a What's new message that every member of your organization
   sees in a pop-up the next time they open simap."; `admin.preview.empty` → "Start typing to see the pop-up.";
   `admin.confirmPublish.body` → `` `Every member of ${org} will see this in a pop-up, including members who closed an earlier one.` ``.
   Update every `copy.banner` reference.
5. **Dialog** `WhatsNewDialog.tsx`: keep the native `<dialog>`, `showModal()` effect, `onCancel` (Esc) → `onClose`.
   Add `closeOnBackdrop = true`; the pointerup scrim close runs only when it is true. Announcement → `<AnnouncementCard
   titleId={titleId} onClose={onClose} …/>`; empty state as today with the "Close" button. Layout: dialog keeps
   `m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[…] max-w-md rounded-2xl shadow-dialog`, switches to
   `overflow-hidden` with an inner `flex max-h-[inherit] flex-col` so only the body scrolls. Add a `backdrop:bg-black/40`
   (or the project's existing scrim token if one exists; grep `backdrop:` first) for the dim. Robustness: also handle
   the native `close` event (Chrome close-watcher can close without `cancel` on a repeated Esc) by calling `onClose`
   once when `open` is still true (guard with a ref so the effect cleanup `el.close()` does not double-call; `close()`
   is idempotent anyway). `popin` stays; the global `prefers-reduced-motion` rule (`globals.css:307`) already disables it.
6. **Provider** `AnnouncementsProvider.tsx`: `const [popupId] = useState(() => announcementPopupId(initialAnnouncementState(seed)))`
   (same seed as the state initializer; computed once per mount, so the AuthGate `generation` remount on sign-in/org
   switch re-evaluates it). `const popupOpen = isAnnouncementPopupOpen(state, popupId)`. Render one
   `<WhatsNewDialog open={dialogOpen || popupOpen} announcement={current} closeOnBackdrop={!popupOpen} onClose={…}>`.
   `onClose` uses the exported pure `whatsNewCloseAction({ popupOpen })`: popup → `close()` (existing optimistic close,
   cross-tab announce, POST; unchanged) and `setDialogOpen(false)`, no manual focus (native dialog close restores focus
   to the previously focused element); help → `setDialogOpen(false)` + the existing help-FAB focus microtask. A cross-tab
   `onClosed` or a withdraw read makes `popupOpen` false → the dialog unmounts (cleanup `el.close()`), no `close()` call.
   Update the `visible` doc comment and the l.110 comment ("shows the popup again on the next load").
   R1: provider is `src/ui/**` → imports ui and `@/lib` only.
7. **Shell**: delete `AnnouncementBanner.tsx` + test; in `AppShell.tsx` delete only l.12 and l.58; in `AppShellView.tsx`
   delete l.39, l.60–61 and l.208 (`{banner}`; keep the fragment around `{children}` or collapse it to `children` only
   inside that ternary — smallest diff); delete the `AppShellView.test.tsx` l.658–676 test. No other edits in these two
   files (BUG-024 follows on the same branch and edits the header).
8. **Preview** `AnnouncementsView.tsx` l.270–277: `<div className="mx-auto w-full max-w-md overflow-hidden rounded-2xl
   border border-divider bg-surface"><AnnouncementCard title=… versionLabel=… body=… /></div>` (no `onClose` → no ×,
   no "Got it"; no `titleId` needed; the card's h2 sits under the page's h2 "Preview", acceptable as today).
9. Write the regression test first, run it on the unchanged tree and paste the red output into `impl-log.md`; then
   implement; run all Checks. R5: new logic tested; R4: nothing outside this list without a note in impl-log.

## Specialist input used
- frontend-developer 1 (shared presentational card for popup, help, preview): adopted.
- frontend-developer 2 (single dialog, `open = dialogOpen || popup`, delete strip + slot): adopted.
- frontend-developer 3 (focus: restore previous element on the auto path; no stacking): adopted; native `<dialog>`
  restore is used instead of manual tracking. No other first-load modal exists (both consults), so no guard.
- frontend-developer 4 (copy: button label, drop showMore/showLess): adopted ("Got it").
- frontend-developer 5 (spec sections): adopted, but with backdrop **ignored** on the auto popup (orchestrator default)
  instead of "all four close".
- frontend-developer 6 (tests incl. regression on the connected component): adopted, at provider level since the
  connected banner is deleted.
- ux-architect Layout (card with ×, tile, centred title, scroll body, one primary button): adopted.
- ux-architect Dismissal (help path never calls `close()`; never store on display): adopted; backdrop no-op chosen.
- ux-architect Other overlays (mount only, never mid-task; cross-tab close/withdraw closes it): adopted.
- ux-architect `prefers-reduced-motion` on `popin`: already met by `globals.css:307`; no change.
- ux-architect spec amendments list: adopted, plus l.2602; Ming's historical quotes (l.1291, l.3130–3131) are kept
  verbatim as history.

## Assumptions
- Provider mount = "page load" for the popup: the `(app)` layout mounts `AppShell` once per load, and `AuthGate`
  re-mounts children on a new `generation` (sign-in, org switch, `AuthGate.tsx:633`), which re-evaluates the popup for
  the new org (spec "switching org shows the new org's current announcement"). Client-side navigation does not re-open it.
- If the session seed has no `announcement` field (`undefined`), there is no popup on that load; a later read shows it on
  the next load or via the help entry. Acceptable under "never pop mid-task".
- The help entry cannot be opened while the popup is open (the modal makes the page inert), so the two paths never stack.
- Keeping the internal name `isBannerVisible` (doc updated) avoids churn in `member-state.test.ts`; renaming is a follow-up if wanted.
- Hotspots: `src/ui/AppShell.tsx`, `src/ui/AppShellView.tsx` and `docs/spec-v1.md` SHL-01 are also edited by BUG-024 on
  the same branch right after this ticket; edits here are limited to the lines named above. BUG-025 (WhosHere rows) has
  no overlap. No other ticket is `IN_PROGRESS`, `REVIEW` or `DONE`.
- Size: roughly 450–550 changed lines, about half deletions (strip, its tests, collapse helper). One cycle; no split.

### Needs Ming's decision for the PR (defaults applied, list them in the PR body)
1. Which actions store the close: ×, "Got it" and Esc store it; a backdrop click is ignored on the auto popup (safer;
   the help-entry dialog keeps backdrop-to-close since it stores nothing).
2. When it pops: only on page load / sign-in / org switch; never over active work in an already open tab (a newly
   picked-up announcement waits for the next load or the help entry).
3. Button label: "Got it" (empty help state keeps "Close").
4. Admin wording: "banner" → "pop-up" in the page lead, the preview hint and the publish confirmation only.
5. The body is shown in full (scrolls inside the popup); "Show more" is dropped.

## Blocking questions
None.

## Split proposal
None.
