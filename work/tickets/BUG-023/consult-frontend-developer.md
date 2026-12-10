# Consult: frontend-developer (BUG-023)

**Findings**
- Banner path: `AppShell.tsx:58` passes `<AnnouncementBanner />` to the `banner` slot, rendered in `AppShellView.tsx:208` (prop doc l.60). `AnnouncementBanner` (src/ui/shell/AnnouncementBanner.tsx) = `AnnouncementBannerView` (strip, section, line-clamp-2 + Show more/less, IconButton close) + a connected wrapper using `useAnnouncements()` `{current, visible, close}`. `visible` = unclosed current. Close already does an optimistic state update, cross-tab announce and an idempotent POST, so it needs no change.
- `AnnouncementBannerView` has two consumers: the connected banner and the admin preview (`AnnouncementsView.tsx:271`, `region={false}`, no `onClose`, inside a bordered box). `AnnouncementsView.test.tsx:98` asserts the preview has no `data-slot="announcement-banner"`.
- `WhatsNewDialog` (open/announcement/onClose) is a native `<dialog>`: `showModal()` in an effect, cleanup `el.close()`, `onCancel` preventDefault then onClose (Esc), scrim click via the pointerdown/up pattern, `popin` animation, `max-w-md`, `rounded-2xl`, `shadow-dialog`, full body, a "Close" button. It is owned by `AnnouncementsProvider` (`dialogOpen` state), and its onClose returns focus to the help FAB button. `open={false}` renders nothing.
- The screenshot only sets layout: centred card, "×" top right, icon tile top centre, bold centred title, action row at the bottom.

**Recommendations**
1. Extract a presentational `AnnouncementCard`: icon tile (`auto_awesome` in an `info-tint` rounded square), "What's new" label, version chip, h2 title, `AnnouncementBody` with the full body (no clamp / Show more; the dialog scrolls), top-right `IconButton close` (`copy.banner.close`) and a bottom "Close"/"Got it" button. Use it in `WhatsNewDialog` (help entry, keep empty state), a new auto-open path, and the admin preview (static card, no dialog, no close controls; keep `data-slot` out of the preview so the l.98 test holds).
2. Auto-open: in `AnnouncementsProvider`, drive the dialog by `open = visible && current != null && !dialogOpen` with `onClose = close` (or merge into one dialog: `open = dialogOpen || (visible && current)`, onClose calls `close()` only when visible, then `setDialogOpen(false)`; avoids two stacked dialogs). Delete `AnnouncementBanner`, the `banner` slot in `AppShellView` and its doc comment, and the `AppShell` import/prop.
3. Focus: native `showModal` focuses the first focusable. On close, return focus to the previously focused element, not the help FAB, for the auto path. Do not open while another modal `<dialog>` is open; guard or open only after mount. Check z-order vs the comment at `AppShellView.tsx:21`.
4. Copy in `src/ui/copy/announcements.ts`: add the primary-button label; remove `showMore`/`showLess` if unused.
5. Spec: OQ-170 answered (alternative 1), NTF-02 Presentation, Shell placement, Accessibility (modal `<dialog>` labelled by the title; Esc, backdrop, × and button all close and store; native focus trap; no auto-dismiss), SHL-01 l.1100.
6. Tests (Vitest, `renderToStaticMarkup`): regression — connected popup renders a `<dialog` with `aria-labelledby` → h2, label, chip, title, no `<section`/`data-slot="announcement-banner"` (fails on main). Card: × named "Close What's new", bottom button, full body without `aria-expanded`, escaping, link attrs, no `role="alert"`/`aria-live`. Preview: no `<dialog`, no close buttons. Close semantics: onClose calls `close()` once, or a pure `open` function tested. Update `AnnouncementBanner.test.tsx` and keep `WhatsNewDialog.test.tsx` cases.

**Risks**
- Two native dialogs at once, or opening over another modal on first load, breaks focus return.
- Failed close POST re-shows it on next load (documented).
- Esc/backdrop storing the close: confirm in spec text.
- Mobile: long body must scroll inside the card.
- Dead `banner` slot in `AppShellView` after removal; AppShellView tests may reference it.
- Cross-tab `onClosed` closes the popup; focus return must not throw.

**Open questions**
- Do Esc/backdrop count as closing (stored)? Recommend all four.
- Button label "Close" or "Got it"?
- Wait for shell/session/route dialogs? None found.
