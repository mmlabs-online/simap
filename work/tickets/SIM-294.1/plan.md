Status: READY

# Plan — SIM-294.1: Tug-of-war sheet on the real server: re-send, leaving and refusals (GAM-20, GAM-21)

**High path: none.** No file below matches `high:` in `.github/risk-tiers.yml`; the PR is Medium (default tier). No
dependency, no migration, nothing under `src/server` or `src/app/api`.

**Defaults Ming should see in the PR**
1. **The question about leaving.** The match goes on behind it. Close and a second Escape never leave: Escape or close on
   the question means "Keep playing", and a press beside the sheet does nothing. Opening it lets go of the button (in Hold
   to play that braces). "Leave" sends nothing and works only after 1 s; "Keep playing" is where the thumb is.
2. **The sheet can be closed while the result is sent** (after 1 s). simap keeps trying while the tab stays open, also on
   another page of simap. A reload or closing the tab loses it: no reward, no refund.
3. **A start that is confirmed late** is played from 3-2-1, without asking again, if at least 28 s remain to send the
   result; else the match is lost. The server's time has been running since the first try.
4. **After 2 minutes with no answer** the sheet says it could not confirm the result, not that it did not count: an
   earlier try may have arrived.
5. **Not guarded:** iOS Safari shows no warning on reload; the browser's Back button to another page loses a running match
   without asking; switching organization while a result is unsent can leave it uncounted; a start from another tab or
   device closes an unsent match (D261 (2)).

## Scope summary
- GAM-20 *Leaving*: "Closing or reloading the page, or losing the device, ends the match as lost, and the fee is not
  returned; [...] the match runs in the browser, which keeps sending the result for up to 2 minutes after the match."
- GAM-20 *Re-sends*: "Starting and sending the result carry a browser request id or the play id, so a re-send never charges
  or pays twice and returns the first answer."
- GAM-20 *Refusals*: "409: `tug_off`, `points_off`, `event_running`, `no_machine`, `machine_busy`, `not_checked_in`,
  `already_playing`, `play_closed`, `tug_rules_changed` [...]. 422: `not_checked_in_here`, `too_far`, `opponent_locked`,
  `not_enough_points`, `invalid_timeline`, `not_allowed` [...]. Another org's machine or play is 404."
- GAM-21 *Sheet*: "Leaving during a match asks first and says the fee is lost."
- D261 (1) "A member deactivated [...] loses the fee and any win", (2) "the sheet (SIM-294) offers no new start while a
  result is being sent", (3) "A tab with old game rules is asked to reload", (4) "if [maintenance] outlasts the 2 minutes
  [...] a Manager or User loses the fee and any win".
- D265: rules, timing and difficulty do not change. The slack rope is SIM-301. The map button is SIM-295.

## Acceptance criteria → verification
| # | Criterion (ticket.md) | How the reviewer verifies it |
|---|---|---|
| 1 | After a network loss the same input is sent again for up to 2 minutes; the result shown is the server's | `result-sender.test.ts` (same body, backoff, deadline, each stop); `play-flow.test.ts`; demo "Result answer lost" and "Result never answers" |
| 2 | A start with a lost answer is sent again with the same request id and is paid once | `play-flow.test.ts › lost start`; `demo-server.test.ts › same request id, same play`; demo "Start answer lost". Paid once is the server's rule (`plays.ts:146-148`, existing DB tests) |
| 3 | Leaving asks first and says the fee is lost; Escape twice does not close the match | `play-flow.test.ts › leave`, `TugLeave.test.tsx`, `dialog-close.test.ts`; Playwright: Escape, Escape, and Escape three times with no click in between: the dialog is open, the time goes on |
| 4 | No new start while a result is being sent, also when the sheet was closed | `play-flow.test.ts › reopened while sending`, also from a second flow with the same sender |
| 5 | Every refusal has words that fit the machine; `tug_rules_changed` offers a reload | `refusals.test.ts` (table over every code below); demo "Old version" shows Reload |

## Ming verification after merge
None. Nothing in production opens the sheet and the server refuses to switch the game on (D258). The reload warning on a
real phone is checked with SIM-295.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/tug/play-api.ts` + `.test.ts` | New. `TugPlayApi` over `apiFetch` | real server | no |
| `src/ui/tug/result-sender.ts` + `.test.ts` | New. Module-level sender of results | AC1, 4 | no |
| `src/ui/tug/play-flow.ts` + `.test.ts` | Start re-send, leave, sender, busy countdown, drop on unmount | AC1 to 4 | no |
| `src/ui/tug/useTug.ts` | New options and actions, timer phases, key capture off during the question, `beforeunload` | AC3, 4 | no |
| `src/ui/tug/TugHost.tsx` | Question, scrim rule, forced close, reload | AC3, 5 | no |
| `src/ui/tug/TugLeave.tsx` + `.test.tsx` | New. The question | AC3 | no |
| `src/ui/tug/refusals.ts` + `.test.ts` | New. Code to words, one place | AC5 | no |
| `src/ui/tug/TugChoose.tsx` + `.test.tsx` | Words from `refusals`, seconds left, unconfirmed start, Reload | AC2, 5 | no |
| `src/ui/tug/TugResult.tsx` + `.test.tsx` | Sending again, Close while sending, new failures | AC1, 4 | no |
| `src/ui/tug/announce.ts` + `.test.ts` | Words for the new states | GAM-21 *Accessibility* | no |
| `src/ui/tug/tug-fixtures.ts` | New state fields | tests | no |
| `src/ui/copy/tug.ts` | New words, demo control | D36 | no |
| `src/ui/gaming/LotteryDialog.tsx` | Optional `onForcedClose` | AC3 | no; **shared** by xì dách, SiLoteri, pet battle |
| `src/ui/gaming/dialog-close.ts` + `.test.ts` | New. The native `close` handler as a pure function | testable without a DOM | no |
| `src/app/dev/tug/demo-server.ts` + `.test.ts` | Same request id gives the same play; network states | demo, AC2 | no |
| `src/app/dev/tug/TugDemo.tsx`, `page.tsx` | "Connection" select; `owner`; state list in the comment | demo | no |
| `README.md` | Update the `?state=` list | findable | no |
| `work/tickets/SIM-294.1/screenshots/*` | 390 px and desktop | UI PR rule | no |

PR 619 is merged and in the tree, so there is no parallel edit of `LotteryDialog`. `XidachHost` passes none of the new
prop and is not touched.

## Data model / migration
None.

## API contract
No endpoint change. What the client calls, and every code it can receive (`src/server/tug/plays.ts`, the three route
files, `with-auth.ts`, `lottery/near.ts`, `tug/store.ts`, `tug/in-flight.ts`):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/tug/me` | none | `TugMyState` | wrapper codes, 500, 503 | user |
| POST | `/api/tug/plays` | exactly `requestId, roomId, x, y, opponent, rulesVersion` | `TugStartAnswer`, 201, or 200 for a re-send | 400 `invalid_request`; 404 `not_found`; 409 `points_off`, `tug_off`, `event_running`, `tug_rules_changed`, `no_machine`, `not_checked_in`, `already_playing`, `machine_busy`; 422 `not_allowed`, `not_checked_in_here`, `too_far`, `opponent_locked`, `not_enough_points`; 429 `too_many_tug_requests`; 500; 503 | user |
| POST | `/api/tug/plays/[id]/result` | exactly `hold, input` | `TugResultAnswer` | 400 `invalid_request`; 404 `not_found`; 409 `play_closed`; 422 `invalid_timeline`, `not_allowed`; 429; 500; 503 | user |

Wrapper codes: 401 `unauthenticated`; 403 `org_required`, `forbidden`, `member_deactivated`, `org_maintenance`; 500
`internal`; 503 `unavailable`. `apiFetch` throws the 401/403 ones (`signed_out` is mapped to `unauthenticated`). A network
error or a try over 10 s is `unavailable` with status null; an unreadable body is `internal` with the HTTP status.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| play-api › paths, methods, exact body keys; shape check; code, status and `Retry-After`; thrown access errors; a fetcher that never answers is `unavailable` after 10 s | contract |
| result-sender › same body and id on every try; waits 1, 2, 4, 8, 10, 10 s; longer `Retry-After` wins | AC1 |
| result-sender › retries network, 429, 500, 503, unreadable 200, `unauthenticated`, `org_maintenance`, `org_required`, `forbidden` | AC1, D261 (4) |
| result-sender › stops on 400, 404, 409 `play_closed`, 422, `member_deactivated`, and on a result | D261 |
| result-sender › last try at the deadline; a server answer there is used; none gives `unconfirmed` | AC1 |
| result-sender › `online` and a visible page try at once, never two at a time; `beforeunload` only while pending | AC1 |
| result-sender › jobs of two owners are apart; `clear` removes only a settled one | org switch |
| play-flow › lost start: same body and `requestId` after 1, 2, 4 s, then "Try again" with the same one | AC2 |
| play-flow › 429 or an auth error after a lost try keeps it unconfirmed; 409/422/404 ends it; 429 on the first try is a refusal | AC2 |
| play-flow › late start with 28 s left plays; with less, or a status that is not `running`, shows lost and sends nothing | default 3 |
| play-flow › leave: asked in playing and unconfirmed paying; the match ticks on; asking releases the button; `leave` is off for 1 s, then sends nothing; a match that ends drops the question and sends | AC3 |
| play-flow › `close` never closes paying or playing; `ask` twice leaves the question up | AC3 |
| play-flow › closed while sending, reopened (same flow and a new one): sending, then the result, no `start`; another owner sees the choose list | AC4 |
| play-flow › `drop` stops start re-sends and the match; nothing is sent | page change |
| play-flow › busy seconds count down, then `mine` is read again; `already_playing` and `opponent_locked` re-read and keep the message | refusals |
| refusals › every code of the contract has a non-empty text; none says kiosk, item or post; `tug_rules_changed` offers reload | AC5 |
| TugLeave › title, the 50 cookies, "goes on" line, Keep playing marked first, Leave disabled until ready; the unconfirmed words | AC3 |
| TugChoose / TugResult › new states and buttons | AC1, 2, 5 |
| announce › nothing while the question is up; "trying again" once; unchanged for the old states | a11y |
| dialog-close › forced close with the handler: `showModal` again, handler runs, `onClose` not; without it: `onClose`; disconnected or open: nothing | AC3 |
| demo-server › each state; same `requestId`, same play | demo |

## Approach
1. **`play-api.ts`.** `createTugPlayApi(fetcher, perfNow)` in the style of `src/ui/xidach/table-api.ts` (own shape checks
   and `errorOf`, `BattleResult` type). Each call races the fetcher against a 10 s timer and aborts it, so a hanging token
   renewal cannot freeze the sender. SIM-295 builds it from `useApiFetch()`.
2. **`result-sender.ts`** (where the sender lives). `createResultSender({ perfNow, page })` and one module instance
   `tugResultSender`. It is outside React, so it goes on when the sheet closes, the check-in page unmounts or the
   maintenance screen replaces it. It keeps one job per `owner`: the match snapshot (`TugGame`), the body built once, the
   bound `result` call, the deadline, `retrying` and the outcome. An outcome stays until the member has seen it.
   - Deadline: `resultUntil` on the server clock (`clockFrom` and `msUntil`, `src/lib/lottery/clock.ts`), turned into a
     `performance.now` value at the start answer. The server's `result_until` is start + 18 s + 120 s (`plays.ts:284`), so
     it is a little over 2 minutes after an early win.
   - Waits 1, 2, 4, 8, then 10 s, or `Retry-After` when longer, cut to the deadline. One try at a time. The try at the
     deadline is the last. A stored won or lost is answered before the deadline check (`plays.ts:281`), so it can still
     arrive then.
   - Stop: a result, status 400, 404 or 422, `play_closed`, `member_deactivated`. Everything else retries.
   - `apiFetch`'s own single re-send on 401/403 happens inside one try; R7 and the idempotent routes make it safe. The
     server limit is one running and four waiting tug writes per member, 5 s wait, then 429 with `Retry-After: 1`; one
     sender with one try at a time does not reach it.
   - A reload loses the job: nothing is stored (GAM-20 *Leaving*). The play stays `running` on the server until the next
     start marks it unfinished; `mine().busyUntil` only covers the match time.
   - Organization switch: `apiFetch` uses the current org's token, so the next try gets 404 and stops. The job is under the
     old owner, so the other org's sheet does not show it and can start its own match.
3. **Flow.**
   - `createTugFlow` also takes `owner` and `sender`. `TugState` gets `net: "ok" | "retrying" | "stuck"`, `leaving`,
     `leaveReady`, `busySeconds`.
   - `open()`: a job of this owner shows sending or its result instead of the choose list. This is why no start can be
     offered. `close()` in sending or result unsubscribes; in a result it also clears the job.
   - Start: the body is built once. It is unconfirmed after status null `unavailable`, a 5xx or an unreadable 2xx; after
     that, only a success or a 400, 404, 409 or 422 settles it (the server looks up the `requestId` before any check).
     Re-send after 1, 2 and 4 s, timed by `tick()`, then `stuck` with a "Try again" button using the same body.
   - Late start: `resultUntil - serverNow >= 28 s` and status `running` play from 3-2-1 (`goAt` = answer + 3000 as now);
     else `failed` with `late_start` (no `game`, so the body is empty and the footer carries the words).
   - `close()` in playing, or in unconfirmed paying, shows the question; on the question it dismisses it. In paying before
     any failure it does nothing, as today. `ask()` only shows it. `stay()`, `leave()`, and `drop()` for unmount.
   - `ready` also becomes true 1 s after sending begins.
4. **The question** (`TugLeave`, in the footer instead of the button and warning word; the scene, rope and time go on).
   - `role="alertdialog"` with title and text as its name and description. Large "Keep playing" at the bottom, focused;
     smaller "Leave" above it. Plain buttons: touch and keyboard work alike. No animation, so nothing changes for reduced
     motion.
   - While it is up, `useTug` removes the Space capture, so Space and Enter press the focused button. A stray Space keeps
     playing. Dismissing remounts the big button, which focuses itself (`TugMatch.tsx:202`).
   - Words: "Leave this match?" / "You lose the match and the 50 cookies. The match goes on while you decide." For an
     unconfirmed start: "Stop trying?" / "If the match started, the 50 cookies are lost."
5. **Forced close.** `LotteryDialog` gets `onForcedClose?: (dialog) => void`: when the browser closed a still-connected
   dialog despite `preventDefault`, call `showModal()` again and run it instead of `onClose`. Without the prop nothing
   changes. `TugHost` passes it only in paying, playing, and sending or result within the 1 s guard; it calls `tug.ask()`
   and focuses the button marked `data-tug-first`. `onCancel` stays. Result of every order of `cancel` and `close` events:
   the sheet is open and, in a match, at most toggled back to the match. Android Back is a close request too.
6. **Other sheet changes.** `scrimCloses` false in paying and playing. Gesture lock as today, off in sending once ready.
   `useTug` adds `beforeunload` (`onBeforeUnload`, `src/ui/roomlayout/leave-guard.ts:43`) in paying and playing; the sender
   adds its own. Its unmount cleanup calls `drop()` (harmless in StrictMode: the phase is closed then). `useTug(api,
   { newId, owner, sender? })`; SIM-295 passes `crypto.randomUUID` and `owner` from the session's org id and email.
7. **Words** (`refusals.ts`, texts in `copy/tug.ts`; `apiErrorMessage` where it fits).

| Code | Words |
|---|---|
| `tug_off`, `points_off`, `event_running`, `no_machine`, `machine_busy`, `opponent_locked`, `org_maintenance`, `too_many_tug_requests`, `unauthenticated`, `forbidden`, `org_required`, `member_deactivated`, `invalid_request`, `unavailable`, `internal` | existing API text |
| `tug_rules_changed` | existing API text and a "Reload" button (`window.location.reload()`) |
| `not_enough_points`, `not_allowed` | the sheet's existing texts |
| `already_playing` | "Your last match is not over yet. Try again in N s." (N from `busyUntil`; without it, no second sentence) |
| `not_checked_in`, `not_checked_in_here` | "Check in to this room to play." |
| `too_far` | "Walk up to the machine." |
| `not_found` on a start | "This machine is no longer available." |
| `not_found` on a result | "We could not find this match. Check your cookie history." |
| `play_closed`, `invalid_timeline` | existing API text, with "The fee is not returned." under it |
| other stops on a result | API text of the code |
| `unconfirmed` (client, deadline) | "We could not confirm the result." / "If it did not reach us, the match did not count and the fee is not returned. Check your cookie history." (replaces `notSent`) |
| `late_start` (client) | "The start was confirmed too late." / "This match is lost and the 50 cookies are not returned." |
| unconfirmed start (client) | "We could not confirm the start. Trying again…", then "Try again: you pay only once." |
| sending again (client) | "No answer yet. Trying again. Do not close or reload simap." and "You can close this sheet." |

8. **Demo**, still in memory with no network. The server keeps plays by `requestId`, and takes the state as a getter so the
   "Connection" select on the page (also in the single file, which has no query on a phone) works without a remount. States
   beside the old ones: `lost-start` (first answer lost), `late-start` (lost, and the re-sent answer has under 28 s left),
   `lost-result` (two 503s, then the result), `no-result` (always 503), `outdated` (409 `tug_rules_changed`), `busy`
   (`busyUntil` 8 s ahead, first read only). `failed` now answers 409 `play_closed`, since a 503 is retried. `owner` is
   `"demo"`. Check with `pnpm demo:tug`, offline: no request, no console error.
9. **Evidence.** 390 px and desktop: question (also in the countdown), unconfirmed start, sending again, unconfirmed result,
   Reload. Look at 320x568 and 844x390 too: both question buttons in view. Run `no-result` to the deadline with Playwright's
   clock.

Rules: R1 (ui and lib only), R4, R5, R7 (see step 2), D36. Run all checks of `loop.config.md`.

## Specialist input used
From `work/tickets/SIM-294/`:
- Frontend: sender kept out of the dialog, 10 s per try, backoff, `online`/visible, stop list, keep retrying
  `unauthenticated`, no persistence, small `LotteryDialog` change. Changed: the sender is module-level, not in the hook,
  because a hook dies with the page; `forbidden` and `org_required` keep retrying, as the SIM-294 plan settled.
- UX: inline question with "Keep playing" default, match keeps running, scrim does nothing, `beforeunload`, refusal table,
  close allowed while sending. Changed: "No connection" became "No answer yet" (a server error is not a lost network), and
  the deadline words no longer claim the match did not count.

## Assumptions
- The browsers that force-close a dialog fire `close`; the handler does not depend on `cancel` being fired or cancelable.
- Escape on the question keeps playing (usual meaning of Escape on a confirm).
- SIM-301 (slack rope) may touch `src/lib/sprites/tug.ts` or `TugStage.tsx`; this plan edits neither. SIM-295 builds on
  `useTug`'s new options. `copy/tug.ts` is the only likely overlap with them.
- A match that ends while the device slept can get `play_closed`; the server decides.

## Blocking questions
None.

## Split proposal
None. About 550 lines of product code plus tests, over the ~400 guide; kept as one PR because the re-send and the question
share the same flow states, and a half would still leave the sheet unfit for SIM-295.
