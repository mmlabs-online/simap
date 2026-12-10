# Consult: ux-architect (BUG-023)

## Findings
- Reference: centred card over a dimmed page, × top right, icon tile top centre, bold centred title, text line, action row. Layout only.
- `src/ui/announcements/WhatsNewDialog.tsx` already does most of it: native `<dialog>` + `showModal()` (focus trap, inert background, backdrop, focus restore), `aria-labelledby`, `onCancel` (Esc) → `onClose`, scrim click-to-close with a press-and-release guard, `max-w-md`, `max-h` cap, `overflow-auto`, `popin`; renders label, chip, title, `AnnouncementBody`. No × and no icon tile; only a footer "Close". Used only for the help entry via `AnnouncementsProvider`.
- `AnnouncementBanner.tsx` is the strip; `AnnouncementBannerView` also used by the admin preview.
- Provider owns `visible` and `close()`; close stored per (org, `sub`, id), synced across tabs.
- `CheckinWelcome` (D99) is an inline card, not a modal. No other first-load modal found in `src/ui`.

## Recommendations
**Layout**: one presentational popup view used for auto-open, help re-read (refactor `WhatsNewDialog` onto it) and the inline admin preview (no close). Card `max-w-md`: × IconButton top right ("Close What's new"); icon tile (`bg-info-tint`, `auto_awesome`); label + chip centred; bold centred h2 (`[overflow-wrap:anywhere]`); body left-aligned in a scroll region (`min-h-0`, `overflow-y-auto`, header/actions fixed); one primary "Got it"/"Close" button. Full body, no Show more (drops the collapse logic at this site; amend spec). `bg-surface`, `shadow-dialog`, `::backdrop` dim.

**Dismissal**: ×, action button and Esc call `close()`. Backdrop: decide in plan — close (as WhatsNewDialog does) or no-op for safety. Never store on display (OQ-166). Help re-open: every close path closes the view only, no `close()`. `close()` already guards double close.

**Accessibility**: modal dialog, `aria-labelledby` = title; not an alert; initial focus on × or action button; Esc closes (replaces "Esc does not close it"); focus returns to previous element; 4.5:1 contrast, reflow 320 px / 200 %, no timer, ≥44 px targets; `prefers-reduced-motion` disables `popin`.

**Other overlays**: open only when `visible && current` after the provider loaded; not on auth/org-picker screens. Top layer is above toasts/menus/snow; amend spec to "modal, blocks the page until closed". Do not pop over active work in an already-open tab (visibility refresh / new publish): auto-open only on page load/initial mount; otherwise next load or help entry. Avoid stacking over another open `<dialog>`. Popup over `CheckinWelcome` on first load is fine. Cross-tab close/withdraw closes the dialog.

**Mobile**: existing width/`100dvh` max fine; body scrolls, actions visible; test at 320 px.

**Spec amendments**: l.1100 SHL-01 → modal popup on page load until closed; NTF-02 Presentation l.1359–1361 → popup card, full scrollable body, ×, button; Shell placement l.1368–1375 → centred modal over dimmed page, blocks until closed, above toasts/menus, hidden on auth/org-picker; delete "A modal ... is the OQ-170 alternative"; keep DEV-10 bullet minus "announcement is above the page header"; Accessibility l.1378–1382 as above; wording "banner" at l.1286, 1320, 1327–1328 (publish confirmation), 1340–1348, 2552; copy in `src/ui/copy/announcements.ts`; Reaching open tabs l.1353–1356 (no mid-task pop, if adopted); OQ-170 l.3154–3160 answered (Ming 2026-12-10) alternative (1); change-log row.

## Risks
- Blocking modal every load until closed (accepted). Backdrop close irreversible except via help entry. Modal over toasts and mid-task. Tests for banner view and admin preview need rewriting; regression asserts dialog not a section; jsdom `showModal` may be missing. R1 layers, copy in `src/ui/copy`.

## Open questions
1. Backdrop click: close+store or ignore?
2. Already-open tab: pop on new publish or only on page load? (recommend load only)
3. Button label "Got it" vs "Close"?
4. Rename "banner" in Admin UI / publish confirmation?
