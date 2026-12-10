# Consult — ux-architect — SIM-198 (2026-12-10)

**Findings**
- Lounge panel: `src/ui/music/LoungePanel.tsx` (`LoungePanelView`, pure view; `useLoungePanel.ts`, `lounge-actions.ts`, `lounge-api.ts`). Copy: `src/ui/copy/music.ts` → `musicCopy.lounge`. Cookie helpers: `src/ui/copy/cookies.ts` (`cookies(n)`, `cookieWord`, `cookieNumber`), `src/ui/CookieIcon.tsx` (decorative, `aria-hidden`, always beside amount+word, size 1 = 16px).
- There is no price, balance or points state anywhere in `src/ui/music` yet (grep for `not_enough_points`/`price_changed`/`balance` is empty). SIM-196/197 supply it.
- Add track: the toggle button (`copy.addOpen`) opens `TrackPicker`; each track row is the real action button (`actionLabel` = "Add {title} to the queue"). So the Add price belongs on the row buttons and on the toggle's panel header, not on the toggle itself.
- Upload: the form submit button (`LoungeUploadForm.tsx` ~l.134) uses `upload.submit` ("Upload") and already has the disabled-with-reason pattern: `aria-disabled` + `aria-describedby` to a hint `<p id>`. `TrackPicker` does the same with `disabledNote` (`aria-disabled` + `aria-describedby`, onClick guarded). Reuse both; do not use native `disabled`.
- Now-playing row: the `<li>` for the head item is `flex flex-wrap`. The text span is `flex-1 basis-40`, and Remove (`variant="text"`) sits at the end, only for `v.canRemove` (Admin). The separate "Now playing" section has no actions.
- Confirm pattern to copy: `OwnRow` (inline confirm `role="group"` + `aria-labelledby`, Escape via `cancelOnEscape`, focus moves to the safe button "Keep", focus returns to the trigger on cancel). The wardrobe unlock dialog (`WardrobeUnlockDialog.tsx`) shows price and "balance after" with CookieIcon, but it is a modal.

**Recommendations**
1. Balance and price header: one line at the top of the Add/Upload section, "Your balance: 🍪 12 cookies", as a text node that is not live. Render it only when points are on. After a spend, announce the new balance through the existing `p.announce` live region (e.g. "Added X. 11 cookies left."), not through the balance line.
2. Add: keep the toggle label as is. Put the price in the picker, with a section note "Each track costs 1 cookie" (or "free") rather than in every row, so rows stay short at 390 px. Give the `actionLabel` the price ("Add {title} to the queue, 1 cookie"). Spec wording "Add · 1 cookie" fits the visible text if a row-level label is wanted. Use `cookies(n)`. A price of 0 reads "free": "Add · free".
3. Upload: submit label "Upload and queue · 2 cookies" ("Upload and queue · free" at 0). The total is upload price + queue price, computed in one helper in `src/lib` or a small pure module. Show the two parts in the hint only if cheap; the total is enough.
4. Disabled-with-reason: when balance < price, set `aria-disabled` and `aria-describedby` to a hint, "You need 2 cookies; you have 1." Use `cookies()` and place the hint above the button, not as a tooltip. Keep the onClick guard. For `TrackPicker`, extend `disabledNote` (already linked per row); a short balance can reuse it. Order of reasons: queue full and not checked in first (server order), balance last.
5. Skip button: put it in the head `<li>`, in the same slot as Remove. Admins keep Remove only (spec: Admins remove instead of skipping). Show Skip only for a member checked in here, with the shape: `variant="text"`, `min-h-11`, visible text "Skip (free)" or "Skip · 2 cookies" with CookieIcon, and `aria-label` "Skip {title}, free" / "Skip {title}, costs 2 cookies" (never the owner name in the label for another's track beyond the existing "added by", and never the skipper). Own item is detected by comparing `item.addedBy` with the viewer; check how the DTO exposes the viewer id (not seen here, confirm). Hidden on another's item while points are off; own item stays "Skip (free)" (OQ-203 default).
6. Confirm for paid skip only (inline, like `OwnRow`): body "Skip {title} for 2 cookies? You have 12; 10 left after." Buttons "Skip for 2 cookies" (primary) and "Keep playing" (focus lands here, the safe default). Escape cancels without closing the dialog (`cancelOnEscape`). The copy must not hint that the owner is told or paid; do not mention a refund to the owner. Free own skip: no confirm, announce "Skipped {title}."
7. 390 px: buttons wrap under the text (`flex-wrap` already); use `fullWidth` on the confirm buttons, `break-words` for hints, keep the 44 px target. The balance line must wrap, not truncate.
8. Errors: `not_enough_points` goes to the `role="alert"` block with the same wording as the hint, and refreshes the balance. `price_changed`: reload prices and balance, then show "Prices changed. Check the new price and try again." and do not auto-retry; keep the confirm closed, so the new price is seen. Stale-skip 200 (nothing skipped): announce "That track already ended." with no charge text, and refresh state.
9. Points off: price, balance and hints are not rendered. Labels fall back to today's strings ("Add track", "Upload", Remove). Skip: own only, "Skip (free)" label is optional there; fine to keep "Skip".
10. Copy goes in `musicCopy.lounge` (new `price`/`skip` groups) built on `cookies()`; the file `cookie-copy.test.ts` guards cookie wording, so add the new strings to its scan if it enumerates copy files. Use "cookie/cookies", never "points" in UI.
11. History: labels live in `src/ui/points/history-format.ts` (+ test). Add "Your track was skipped: {title}" (refund), music spend rows ("Queued {title}", "Uploaded {title}", "Skipped a track"), with the skipper's own spend row not naming the owner? Spec only bars the skipper's name; showing the title is fine.
12. Tests: pure label/disabled helper per (price, balance, pointsOn, own/other, admin) table, plus `LoungePanel.test.tsx` cases for the confirm focus and `aria-disabled`.

**Risks**
- The viewer's identity and balance must reach `LoungePanelView` as props; `loungeView` (`src/lib/music/lounge-view`) may need `canSkip`/`ownItem` additions (layering R1: keep it pure in lib).
- `aria-label` overriding visible text: keep the visible words inside the label so voice control still works.
- `apiFetch` re-sends once on 401/403; keep the request id (D168) stable across that re-send so a skip or add is not charged twice.
- Showing a cached balance after a spend can disagree with the server; refresh it after every music action.
- The Skip text is longer than Remove; the head row can wrap awkwardly at 390 px with long titles (CLIP handles the title only).

**Open questions**
- Does the confirm show "balance after" (as the wardrobe dialog does)? Recommended yes; not stated in the spec.
- Own-item skip while points are off: keep the button visible (OQ-203 default says yes)?
- Upload hint when only the upload part is short vs. the total: one total is simpler; confirm.
- Where does the balance come from for the panel (SIM-196 endpoint or points tab cache)? Needs the SIM-196/197 contract before planning.
