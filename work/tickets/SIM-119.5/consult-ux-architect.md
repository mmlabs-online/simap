# Consult: ux-architect — SIM-119.5

## Consult: ArchitectUX, SIM-119.5 (Generate with AI dialog)

Sources read: ticket, spec LAY-08 (l.838-881), D110-D117 and D190, the SIM-119.4 api-platform consult, `LayoutEditor.tsx`, `EditorToolbar.tsx`, `EditorViews.tsx` (LeaveDialog, EditorStatusLine), `EntityFormDialog.tsx`, and the `EditorAction` and `EditorState` types in `src/lib/layout-editor/editor-state.ts`. I did not read the style guide or `roomlayout.ts` copy. I found no "Settings" or AI entry in `src/lib/nav.ts`; SIM-119.1 owns the Settings → AI route, and I did not confirm its path.

### Findings

1. The editor already has a modal pattern. `EntityFormDialog` wraps a native `<dialog>` with `showModal()`, so it traps focus, handles Esc and restores focus to the opener. It gives you `dismissible`, `submitting`, `submitDisabled`, `submitDescribedBy`, `initialFocusRef`, `error` (rendered as `role="alert"`), `showCancel`, `scrollable` and `wide`. `max-w-md` is the default and the dialog is already responsive (`calc(100% - 2*space-5)`).
2. It has two limits. Cancel is `disabled` when `dismissible=false`, and Esc and the scrim do nothing then. A dialog that stays open for up to 2 minutes therefore needs a custom "Stop waiting" action, not just `dismissible`. The form is a single `<form>` with one submit button, so a two-step flow must change `submitLabel` and `onSubmit` per step (or render its own footer with `showCancel={false}`).
3. The editor has no "load a whole draft" action. `EditorAction` has only resize, floor, place and similar steps, plus `saveDone` (which resets the baseline). The AI result needs a new action, for example `{ type: "loadDraft"; draft; ... }`. It should push onto `history` so that Undo returns to the pre-AI draft, and it should not touch `baseline`, so the editor stays dirty and Save diffs against the saved layout.
4. The Save flow is already correct for AI. `dirty` shows the "Unsaved" label, and `savePayload` and `runSave` use `baseVersion`. The AI response returns `baseVersion` and the new `grid`. The editor's `baseVersion` has to be updated after the size PUT (step 1), because that PUT bumps `layout_version` (119.4 consult). Otherwise the next Save returns `layout_stale`.
5. The size PUT changes the room before any draft exists. `onReload` makes the page refetch and remount `LayoutEditor` with a fresh `view`, and that wipes any unsaved edits. So the entry point must handle a dirty editor (see R1).
6. Trays and warnings:
   - The draft has `tray` items (seats not placed on the grid) shown in the inspector via `onArmTray`.
   - `EditorWarnings` shows `noDoor`, `unreachable` and `hiddenSets`.
   - The AI result carries `warnings` (dropped items), `unplacedSeatIds` and `removedSeatIds`. These are different from `draftWarnings`, which the editor recomputes live.
7. All error copy for the codes the ticket lists is already planned in `src/ui/copy/api.ts` (119.4 F), but the dialog needs its own, more specific wording, because the generic API copy has no recovery action. `ai_prompt_invalid` carries `reason` (plain text, untrusted) and `runId`.
8. There is no DOM test library (D2). Dialog behaviour therefore has to live in a pure reducer, for example `src/lib/layout-ai/dialog-state.ts`, with the error-to-copy mapping tested there.

### Recommendations

**R1. Entry point (AC1)**
- Put the button in `EditorToolbar`, next to Undo (secondary `tonal` variant), labelled "Generate with AI". Keep it always visible to Admins; this is the layout editor (Admin-only, I believe; confirm the tier) and the button is hidden for non-Admins.
- Use a disabled-with-reason pattern like `saveBlock` (`aria-describedby` to a `<p id>` below the toolbar). Do not use `title` tooltips; they fail on touch and for screen readers.
- Cases, in order of precedence:

  | Case | Behaviour | Text |
  |---|---|---|
  | AI not configured, or key needs re-entry | Not disabled: a link or button to Settings → AI | "Set up AI in Settings to generate layouts." |
  | Occupied room | Disabled | "Some seats in this room have an occupant. Move them out before generating a layout." |
  | `readOnly` (truncated view) or saving | Disabled | Reuses the existing editor reasons |
  | Run in progress | Disabled | "A layout is already being generated." |

  The settings link is shown only to an Admin. A non-Admin never sees the button.
- Reading AI-usable state needs a small client fetch. Use the 119.1 `readAiSettingView` (`GET` settings). While it loads or fails, show the button disabled, not hidden, with "Checking AI setup..." and a retry on failure. Never block the editor on it.
- Clicking the Settings link with a dirty draft must go through `guard.request(href)` (LeaveDialog), as Back does. A plain `<a>` would lose the draft.
- Dirty draft when opening the dialog: the size PUT and reload would discard edits. Pick one of two behaviours and decide it in the plan (Q1). I recommend that, if `flags.dirty`, step 2 asks first: "Generating replaces your unsaved edits. Undo brings them back." That works only if `loadDraft` is a history push and the size confirm does not remount the editor. So make the size confirm update the editor in place: dispatch `resize` or a new `setBaseline`-like action that applies `grid` and `layoutVersion` without `onReload`. If that is too invasive for an M ticket, the fallback is to disable the button while dirty with "Save or undo your changes first." That is simpler and safe. Recommend the fallback (disabled while dirty) for v1.

**R2. Dialog flow (state machine, one `<dialog>` via `EntityFormDialog`, `wide=false`, `scrollable`)**

States: `prompt` → `checking` → (`invalid` | `size`) → `confirming` → `ready` (size saved) → `generating` → `result`, with `error` reachable from checking, confirming and generating.

- **prompt**
  - Title "Generate a layout with AI". Subtitle: "Describe the room. We check it, suggest a size, then draw a draft you can edit."
  - A `<textarea>` (not `DialogField`, which is a single-line input) with a visible label, a counter `n / 2,000` (code points, as the server counts) and `maxLength` guard. The counter is not a live region (announce only at the limit: "Limit reached").
  - Submit "Check description", disabled when empty or over the limit.
  - `initialFocusRef` points at the textarea. The prompt is kept when going back from any later state.
- **checking**
  - The submit button gets `submitting` with `submittingLabel` "Checking...". The textarea gets `readOnly` (not `disabled`, so it stays readable and focus is not lost).
  - A status line (`role="status"`) says "Checking your description...". This normally lasts a few seconds.
  - Cancel is allowed here: aborting the fetch with an `AbortController`. 119.4 still records the run, so no state leaks.
- **invalid (`ai_prompt_invalid`)**
  - Show "This doesn't look like a room layout we can draw:" followed by the model's `reason` as plain text (React text node only, never `dangerouslySetInnerHTML`; wrap in a quote style with `break-words`).
  - Below: "Change the description and try again." No size, no layout, no further step. Focus returns to the textarea (via ref), and the message sits in a `role="alert"`.
  - The `reason: "prompt not checked"` variant from `generate` (119.4 B) should not appear in normal use. If it does, restart at `prompt` with the prompt intact.
- **size**
  - Show "Suggested size", two number inputs `w` and `h` ("Width (tiles)", "Height (tiles)"), the min and max hints ("3 to {cap}", "4 to {cap}"; use the real `LAYOUT_LIMITS.grid` and the 3x4 floor), a preview line "{w} × {h} tiles", and the model's `reason` as the helper text under it (plain text; label it "Why this size").
  - Show the current room size ("Now: 10 × 8") so the Admin sees what will change.
  - The "Confirm size" button needs a clear warning when the new size is smaller than the current one: "Items outside the new size will be refused. The room keeps the new size even if you cancel." Always show the sentence "Confirming saves the new size to the room right away." (D116). This is the main surprise, so keep it visible, not hidden in a tooltip.
  - Validate inline with `minW`/`minH` from the size response (the authoritative check is the PUT). Use `aria-invalid` plus an error `<p>` tied by `aria-describedby`.
  - Equal size means no write on the server (119.4), but the label should still say "Confirm size" and then continue.
- **confirming**: submit shows "Saving size..." (`submitting`). On success, dispatch the editor update (R1 and finding 4) and go to `ready`.
- **ready**: show "Room size saved: {w} × {h}". Primary button "Draw layout". Secondary "Change size" is not needed (the Admin can edit later in the editor, D116), but "Back" to edit the prompt (which restarts at `checking`) is. After a prompt change a new `runId` is needed.
- **generating**: see R3.
- **result**: see R4.

Keep one dialog instance mounted for the whole flow (state in the reducer), so history survives step changes. "Another option" history lives in the reducer and is dropped on close (AC4).

**R3. Long waits (up to about 2 minutes)**
- During `generating`: the button reads "Drawing..." with `aria-busy`, a spinner, and an elapsed-time line that updates about every 5 s (not every second, so screen readers are not flooded) such as "Still drawing... this can take up to 2 minutes." Put it in one `role="status"` region (`aria-live="polite"`). Rotate between at most 3 short messages at 20 s and 60 s: "Drawing the layout...", "Checking the result...", "Taking longer than usual...". Avoid a fake progress bar; the server gives no progress.
- Cancel semantics matter here. The server lease, the run row and the audit row all still land even if the browser aborts (119.4 D). So the label should be "Stop waiting", not "Cancel", and the help text: "The AI request may still finish in the background. Wait a minute before trying again." On stop: abort the fetch, return to `ready` and keep the "A layout is already being generated" lock for the 409 case.
- Esc is the same as "Stop waiting" while generating, with no confirm dialog. Esc elsewhere closes the dialog (dropping options). Use `onClose` mapping by state. Do not use `dismissible=false` during `generating`; it would trap the user for 2 minutes. If `dismissible` stays true, make sure closing mid-run does not leave the button enabled (the in-memory "run in progress" flag outlives the dialog for the lease TTL, see below).
- The editor's own lock: while `generating`, the editor behind the dialog is inert because of the modal; also pass a flag so `Ctrl+S` does not start a save (the existing `dialogOpen` key context covers shortcuts; extend `dialogOpen` to include the AI dialog; currently it is only `guard.pending !== null`).
- Network drop or a proxy cut at 60-100 s (119.4 risk): the browser sees a network error while the run may continue. Map to the `network` copy: "We lost the connection. The request may still be running. Wait about a minute, then try again." Lock the button for ~60 s with a countdown-free hint, and treat `ai_run_in_progress` the same way ("A layout is already being generated for this room. Try again in a minute.").
- Add `beforeunload` or the existing `useLeaveGuard` consideration: leaving the page mid-run aborts the fetch; nothing else is lost since the draft is unsaved anyway.
- Use `AbortSignal.timeout` on the client at about 130 s (above the server's T_total of 120 s) so the UI never waits forever.

**R4. Result, draft, tray and warnings (AC3, AC4)**
- On success: close the dialog or keep it? Recommend keeping it open in a `result` state, because "Another option" must be one click away. A modal dialog covers the canvas, so the Admin cannot judge the draft. Better: **use a non-modal side panel** after the first draft. Concretely: the `<dialog>` closes when the draft loads, and a compact "AI draft" panel appears in the editor sidebar (next to `EditorWarnings`/Palette) with the summary, the option switcher, "Another option" and "Dismiss". This shows the draft on the canvas while the controls stay available. If that is too large for M, keep the modal but make the result state compact and add "View draft" (closes the dialog, shows a banner with "Another option" reopening it at `result`). Decide in the plan (Q2). I recommend the sidebar panel, which is also better on mobile (see R7).
- The draft loads through the new `loadDraft` action as one history entry: `Undo` returns to the pre-AI draft (say so in the status line: "AI draft loaded. Undo restores your previous layout."). Update `EditorStatusLine` copy and `notice.done.what` with "aiDraft".
- Show the model's `summary` as plain text under the title "Draft summary". It is also what goes into `tried` for the next option.
- Warnings, in a dedicated list `role="status"` (not `alert`; the draft loaded fine) titled "Some items were left out":
  - `dropped_item` warnings, one per item with a human sentence ("A plant could not be placed and was left out"), capped at about 5 with "and N more" (expand button).
  - `unplacedSeatIds` (seats now in the tray): "N seats are in the tray. Drag or place them on the grid, or delete them." Link/arm the first tray item through the existing `onArmTray`.
  - `removedSeatIds`: "N unused seats will be deleted when you save." This is destructive on Save, so make it visible and keep it next to the Save button's context, not only in the dialog.
  - `degraded`: "Part of this layout could not be fully repaired in time" (`deadline` / `repair_failed`), neutral wording.
  - These warnings must persist after the dialog closes (they live in the AI panel or in `EditorWarnings`), and they must disappear when the panel is dismissed or the draft is saved. They are advisory; none blocks Save.
- Do not merge AI warnings into `draftWarnings` (those recompute from the draft); add a second list.
- "Another option": the button label "Another option" (secondary). It sends `tried` (≤5 summaries, last ones) with the same `runId`. While generating, the previous draft stays loaded on the canvas, so a failed attempt loses nothing.
- Option history: keep up to 4 or 5 options in memory as `{ id, summary, draft, warnings, degraded }`, shown as a switcher "Option 1 of 3" with Previous/Next buttons (or radio-like `role="tablist"` with labels "Option 1", "Option 2"). Switching dispatches `loadDraft` with the stored draft; it does not call the API. The draft that the Admin edited manually after loading is lost when switching; warn once: "Switching options replaces edits made to this draft" (or simply store the edited draft back on switch; recommended: do not, keep it simple, and show the warning only if `dirty` since the last load).
  - Announce the switch in the polite status region: "Showing option 2 of 3: {summary}".
  - The AI panel's options and the room's real size must stay consistent: all options share the saved grid size. If the Admin resizes manually, options stored with the old size could be inconsistent. Resizing in the editor should clear the options (or `loadDraft` applies the option's own `w,h`; the AI result's `w,h` equal the saved grid, and a manual resize in between breaks that). Say so in the plan.
- Closing the dialog or panel drops the options (AC4: "until the dialog closes"). If the panel design is chosen, "Dismiss" does the same and asks for confirmation only if the options number more than one.
- `layout_stale` / `layout_seats_changed` on Save after an AI draft use the existing `SaveErrorBanner`; no AI-specific change is needed. Just ensure `baseVersion` from the generate response matches the editor's.

**R5. Error copy (plain English; the dialog's `error` slot is `role="alert"`, and each message has a next action)**

| Code or case | Copy | State after |
|---|---|---|
| `ai_prompt_invalid` | "This doesn't look like a room we can draw: {reason}" + "Change the description and try again." | prompt |
| `ai_not_configured` | "AI isn't set up for your organization, or its key needs to be entered again." + link "Open Settings → AI" | closed or prompt, link button |
| `ai_key_invalid` | "The AI provider didn't accept your API key. Check or replace it in Settings → AI." + link | prompt |
| `ai_quota` | "Your AI provider says the quota or rate limit is used up. Try again later or check your plan with the provider." | prompt or ready, retry enabled |
| `ai_unavailable` | "The AI provider isn't responding. Try again in a moment." | retry |
| `ai_bad_output` | "The AI gave an answer we couldn't use. Try again, or change the description." | retry |
| `room_occupied` | "Someone now sits in this room, so a layout can't be generated. Close this and reload the room." | closed, `onReload` |
| `ai_run_in_progress` | "A layout is already being generated for this room, maybe by another admin. Try again in a minute." | prompt or ready, button locked briefly |
| `layout_out_of_bounds` (PUT size) | "That size is too small for what's already in the room. The smallest size is {min.w} × {min.h}." with the input pre-filled to the minimum (one tap "Use {w} × {h}") | size |
| `layout_stale` (PUT size) | "The room changed since you opened the editor. Reload to continue." with a Reload button (`onReload`; warn that unsaved edits are lost) | reload |
| network or timeout | see R3 | ready or prompt |
| `invalid_request` | "Check the description: it must be 1 to 2,000 characters and can't contain control characters." | prompt |
| `internal` / unknown | "Something went wrong. Try again." | retry |

- Keep all of these in `src/ui/copy/layout-ai.ts` as a `Record<ErrorCase, string>` with `satisfies`, mirroring `copy/api.ts`, so a new code is a type error. Do not show `reason` from anything except `ai_prompt_invalid`.
- No raw provider messages are ever shown. Plain text only.
- Never use 401/403 handling here (R7 is server-side); the `apiFetch` single re-send on 401/403 is fine.

**R6. Accessibility**
- Use the native `<dialog>`; focus lands on the textarea (prompt), the size input (size), and the status or heading (generating/result), set via `initialFocusRef` plus a manual `focus()` on step change. On every step change, move focus to the new step's first control or its heading (`tabIndex={-1}`), so keyboard users aren't left on a removed button.
- `EntityFormDialog` renders its child as one `<form>`: step changes remount children, so the focused element disappears. Handle focus in an effect keyed on `step`.
- Live regions: one persistent `role="status"` container (always mounted, content swapped) for checking, generating, option switches and "saved size"; errors use the dialog's `role="alert"`. Do not put the elapsed timer into `role="alert"`.
- Esc: closes the dialog in prompt, size and result; during checking and generating it means "stop waiting". Never closes silently while a size PUT is in flight (a short window; use `dismissible=false` only for `confirming`).
- The textarea has a programmatic label, `aria-describedby` for the counter and error. The size inputs have `aria-describedby` for the range hint, the reason and the current size.
- The model's `reason` and `summary` are rendered inside `<blockquote>` or with `<q>` and an `lang`-neutral class; no HTML. Truncate very long reasons visually (`line-clamp` with a "Show more" button), since the server caps at 200 chars (reason) and 200 (summary), this is minor.
- Option switcher: buttons are real `<button>`s with `aria-pressed` or `aria-current`; arrow keys optional.
- Buttons use the existing `Button` component. Respect `prefers-reduced-motion` for any spinner (use the existing pattern; the dialog uses a `popin` animation).
- The disabled "Generate with AI" button uses `aria-disabled` plus `aria-describedby` (as `saveBlock` does with `disabled` + `aria-describedby`). A natively disabled button is not focusable, so a keyboard or screen-reader user cannot reach the reason via focus; the reason `<p>` is still read in document order, which is how the Save reason works today. Prefer matching that pattern.
- Keyboard shortcuts: `keyAction` ignores keys in text fields, and the editor's `dialogOpen` flag must be true while the AI dialog is open, or Ctrl+Z and Delete would hit the draft behind the dialog. In practice `showModal()` already blocks focus behind it, but key events bubble from the dialog (rendered inside the editor `div`), so pass the open state in.

**R7. Mobile**
- The existing layout is a desktop two-column grid (`minmax(0,1fr) 18rem`); the editor itself has no mobile story here, so the AI entry only has to degrade gracefully. The `<dialog>` is `calc(100% - 2*space-5)` wide and, with `scrollable`, fits `100dvh`, so use `scrollable` and a sticky footer.
- Textarea min 4 rows; the on-screen keyboard shrinks `dvh`, and `scrollable` plus `min-h-0` handles it. Number inputs get `inputMode="numeric"`.
- Touch targets: the existing `Button` size (`min-h-control`) is enough; make the option switcher buttons at least that size.
- The AI result panel should stack under the canvas on narrow screens (same behaviour as the sidebar). A modal result state would hide the canvas on mobile, which is another reason for the panel (R4).
- Long waits on mobile: the tab can sleep or the network can switch. The client timeout (R3) plus the "may still be running" copy cover this. Do not rely on `visibilitychange`.

**R8. State helpers and tests (D2: no DOM tests)**
Put these in `src/lib/layout-ai/dialog-state.ts` (pure, used by UI) with Vitest tests:
- `dialogReducer(state, event)` for the steps above, including: the button lock (`busy` true in checking, confirming, generating, and for a "cooldown" after a network error), stale-response guarding with a request counter (ignore a response for an old `requestId`, so Stop-waiting then a late response doesn't change state), and prompt edit resetting `runId` and options.
- `optionHistory`: push (cap at 5, drop oldest), select by index, current summary list for `tried` (≤5, cleaned lengths), clear on close.
- `errorCopyKey(code, body)`: maps API codes and network cases to the copy key, with an exhaustive `switch` and a test that every `ApiErrorCode` the AI routes can return has an entry.
- `canGenerate({ aiSetting, occupied, readOnly, dirty, busy })` returning `{ enabled, reason }`: the AC1 and AC5 logic, test every precedence case.
- `sizeValidation(w, h, limits, min)` returning a field error key.
- A `loadDraft` reducer case in `editor-state.ts` tests: history push, baseline untouched, dirty true, `baseVersion` updated, tray and selection reset, undo restores.
- The Playwright check at review (the ticket's plan): with a fake provider (a dev flag/env in 119.2; `SIM-119.5` should not add its own), cover: happy path; invalid prompt (no size shown); size too small (409, min prefilled); another option and switching back; double-click start (only one request; second blocked); Esc/Stop during generating; non-configured link; occupied room disabled; mobile viewport at about 390 px.

### Risks

- The size PUT changes the room before there is a draft and bumps `layout_version`. If the editor remounts via `onReload`, unsaved edits are lost; if it doesn't, `baseVersion` goes stale and the next Save fails with `layout_stale`. R1 resolves it with "disable while dirty" (simple) or an in-place `baseVersion` and grid update (bigger).
- The in-memory "run in progress" lock only exists in this tab. Another tab or admin gets `ai_run_in_progress` from the server, so the UI must treat it as a normal state, not an error screen, and the button must not trap the user (the lease expires on its own within about 2.5 minutes).
- Closing the dialog during a run (Esc, scrim click) must not enable a second run in the same tab. Keep the "busy" flag in the editor-level state (not the dialog's), cleared when the request settles or after the cooldown.
- A 2-minute modal wait is easy to get wrong: a trap (no Esc), an alert flood from the timer, or a silent proxy cut. R3 covers each.
- Warnings that exist only inside the dialog vanish when it closes, and the Admin may then Save without seeing that seats will be deleted (`removedSeatIds`) or that seats are in the tray. Keep them in the editor surface.
- `EntityFormDialog`'s single-form shape tempts a hack (a submit button doing two jobs). If it gets awkward, a small dedicated `AiLayoutDialog` built on the same `<dialog>` classes is cleaner, but it must keep the same focus and scrim behaviour; reuse is preferable.
- The model's `reason`, `summary` and warning texts are untrusted: render as text only, cap the height, and never put them into `aria-label` of anything that gets re-read repeatedly.
- Spec and ticket mismatch: the ticket scope says "Draw" and the errors list omits `ai_not_configured`, `ai_run_in_progress` and `ai_bad_output`, which 119.4 returns. They need copy anyway (R5). The ticket lists "button locked while a run is in progress", which I read as UI lock plus the server 409.
- Hotspots shared with 119.1 and 119.4 (rebase expected): `src/ui/copy/api.ts`, `src/lib/api/error.ts`, `EditorToolbar.tsx`, `editor-state.ts`.
- Size: new reducer action, dialog, panel, settings fetch, copy and tests are probably at the top of M. A fallback is to ship the modal-only result (no sidebar panel), and the "disabled while dirty" rule.

### Open questions

1. Q1: Dirty editor when opening the dialog: disable the button while dirty (recommended), or support in-place resize that keeps edits and asks before replacing them?
2. Q2: After the first draft, a sidebar panel for "Another option", option switching and warnings (recommended), or keep everything in the modal?
3. Q3: Where does the "usable AI setting" come from on the client: a dedicated lightweight status call from 119.1, or the full settings view? Does a non-Admin (Manager) ever reach this editor? Are the 119.1 route path and its "needs re-entry" flag exposed to the layout editor page?
4. Q4: Is the exact copy style guide (UI copy in `src/ui/copy/<feature>.ts`, D36) strict about wording such as "tiles" versus "cells" and "Draw"? I did not read `roomlayout.ts` or the style guide, so confirm the terms.
5. Q5: Do manual resizes in the editor after an AI draft discard the stored options (recommended) or keep them?
6. Q6: Client wait limit: should the client timeout follow the server `T_total` (120 s, 119.4 Q4) plus a margin (about 130 s)? Depends on Ming's answer about the production proxy timeout.
7. Q7: Should "Stop waiting" lock the button for a cooldown (about 60 s, matching the lease) or just rely on the server's 409?

Files (absolute): /home/user/wt-SIM-119.5/work/tickets/SIM-119.5/ticket.md, /home/user/wt-SIM-119.5/docs/spec-v1.md (l.838-881), /home/user/wt-SIM-119.5/src/ui/roomlayout/LayoutEditor.tsx, /home/user/wt-SIM-119.5/src/ui/roomlayout/EditorToolbar.tsx, /home/user/wt-SIM-119.5/src/ui/roomlayout/EditorViews.tsx, /home/user/wt-SIM-119.5/src/ui/EntityFormDialog.tsx, /home/user/wt-SIM-119.5/src/lib/layout-editor/editor-state.ts, /home/user/wt-SIM-119.4/work/tickets/SIM-119.4/consult-api-platform-engineer.md.
