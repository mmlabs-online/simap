# Consult: ux-architect (SIM-119.5b)

## Consult: ArchitectUX, SIM-119.5b (dialog UI, run hook, wiring)

Read: ticket, SIM-119.5 plan (Slice B contract), consult-ux-architect, `src/lib/ai/failure.ts`, `EntityFormDialog.tsx` props. The plan already settles most UX. Below is only what is still open.

### Findings
1. `src/lib/ai/failure.ts` holds provider codes only (`ai_key_invalid`, `ai_quota`, `ai_unavailable`, `ai_bad_output`, `invalid_model`). Its reasons (timeout, rate_limit, refusal and so on) are server-side and never reach the client. The client maps API codes through `aiErrorFor`, so the dialog needs no provider-reason copy.
2. `EntityFormDialog` calls `onClose` for Esc and scrim clicks only when `dismissible` is true (l.87, 93). The Cancel button is also disabled when it is false (l.131). So `dismissible={false}` during `confirming` blocks Esc, scrim and Cancel together. That fits a write in flight.
3. The dialog has one `<form>` and one submit. Every step must be a pure function of `step` (labels, `onSubmit`, `submitDisabled`). Children remount between steps, so focus must be set in an effect keyed on `step`.
4. D191 (button disabled while dirty) removes the dirty-draft branch in the dialog. The dialog still has to keep Ctrl+Z, Delete and Ctrl+S out of the editor while it is open (`dialogOpen`).

### Recommendations
- **Esc and scrim by step.**
  - Esc maps to `stop` in `sizing` and `drawing`.
  - Esc maps to `close` in `prompt`, `size`, `ready` and `result`.
  - Esc does nothing in `confirming`.
  - The scrim should do the same as Esc, except in `result` and `size` once options or a typed size exist. There a stray click would drop options. Default: the scrim is ignored in `result`; Esc closes it. This needs one `EntityFormDialog` change, or accept the loss, since the kit is "unchanged" per the plan. Default: do not touch the kit; accept that Esc and scrim behave the same.
- **Waiting.**
  - Keep the `role="status"` region always mounted. Change its text only at 0 s, 20 s and 60 s. Never put the elapsed time into the DOM.
  - Use `setTimeout` timers in the hook, cleared on stop, close and settle. Do not use `setInterval`.
  - Show a spinner only inside the submit button, via `submitting`. Add `motion-reduce` handling.
  - The "Stop waiting" help text, "The request may still finish in the background", is shown once the wait passes 20 s. It is not shown in the 3 s size call.
- **Focus map.**
  - `prompt`: textarea.
  - `size`: width input.
  - `ready`: the Draw button. Alternatively the status heading.
  - `result`: the "Draft summary" heading with `tabIndex={-1}`.
  - After a failed step, focus the error slot or the field in error.
  - After `stop`, focus the primary action of the step you return to.
  - The same effect also announces option switches, via the status region ("Showing option 2 of 3").
- **Errors by step** (all in the `role="alert"` slot, each with a next action):
  - Sizing: `prompt_invalid` shows the reason in a quote block, back to the textarea.
  - Confirm: `out_of_bounds` shows the minimum and a "Use W × H" button that fills the inputs and focuses width.
  - Draw `run_expired`: "This check has expired. Check your description again." Back to `prompt`.
  - `quota`, `unavailable`, `bad_output`: stay on `ready` or `result`, so Draw or Another option is the retry.
  - `key_invalid`, `not_configured`, `invalid_model`: add an "Open Settings → AI" link through `guard.request`. There is one subtlety. After a confirmed size, the room is already resized. Closing with `needsReloadOnClose` triggers `onReload` before navigation, so the link must close the dialog first.
  - `network`, `timeout`: "The request may still be running. Wait about a minute, then try again." No client cooldown, per Q3.
  - `room_occupied`, `layout_stale`, `size_unknown`, `seats_changed`: show "Reload room" (`onReload`). Hide the submit button, or disable it until reloaded.
  - `draft_invalid`: "We could not build a safe draft. Try another option." The submit stays enabled.
- **Another option.**
  - Submit reads "Another option" with `submittingLabel` "Drawing...".
  - The previous draft stays on the canvas while it runs.
  - A failure leaves the option list and active draft untouched. Show the error above the switcher.
  - Switcher buttons carry `aria-pressed` and each name includes the index: "Option 2 of 3". Use a `<ul>`, not a tablist.
  - Cap announcement: when the sixth option drops the first, say nothing extra. Keep it silent.
- **Draft apply vs preview.** The draft is applied on the canvas at once (D110). The modal covers it, so "Done" is the only way to look at it. The result step should say so: "The draft is loaded in the editor. Press Done to review it. Undo restores your previous layout." Do not add a hide-modal preview. Default: no preview toggle.
- **Cancel semantics.** "Done" closes and keeps the draft. Close or Esc on the result step also keeps the draft, since it is already applied. Only options and `tried` are dropped. Say this in the Done hint so nobody expects Cancel to undo.
- **Disabled button.** Use the `saveBlock` pattern: `disabled` plus `aria-describedby` on a `<p id>`. The ux consult wanted `aria-disabled`, but the plan chose `saveBlock`. A natively disabled button is not focusable. The reason text sits in document order, and the Settings link inside the reason is a real focusable button.
- **Mobile (390 px).** The editor mounts only on wide screens (A5). The Playwright 390 px check therefore covers the dialog on a narrow window of the editor, if reachable. If the page refuses narrow viewports, the check asserts that no AI button exists. Say which in the test notes.

### Risks
- Unmount while busy: closing via Esc during `sizing` and `drawing` aborts the fetch, but the server lease persists. A quick reopen then gets `run_in_progress`. This is intended (Q3), but the copy must say "Try again in a minute".
- The hook's `stateRef` is read after `await`. If the editor was resized by `aiResized` meanwhile, `planDraftApply` must read the latest baseline, not a captured one.
- Double-click on Draw: the `inFlight` ref must be set synchronously before the first `await`, not in the reducer, or two requests go out.
- `onReload` on close while a run is still being aborted: abort first, then reload.
- `reason` and `summary` are model text. Render them as text nodes only and assert with the B-7 test. Never put them in an `aria-label` or `title`.

### Open questions (default each)
1. Scrim click on `result` or `size`: ignore it (needs a kit change) or let it close? Default: let it close, with no kit change.
2. Should "Stop waiting" help text appear only after 20 s? Default: yes.
3. Is the 390 px Playwright case an AI dialog check or a "no button" check? Default: whichever the editor allows; record it in the test notes.
4. Reloadable errors: hide the submit or keep it? Default: hide it and show only "Reload room" and Done.

Files: /home/user/wt-SIM-119.5b/work/tickets/SIM-119.5b/ticket.md, /home/user/wt-SIM-119.5/work/tickets/SIM-119.5/plan.md, /home/user/wt-SIM-119.5b/src/ui/EntityFormDialog.tsx, /home/user/simap/src/lib/ai/failure.ts.
