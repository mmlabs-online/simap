## SIM-294 UX consult (read-only)

### Findings
1. **Warnings last 0.7–0.8 s, not 3 s** (`src/lib/tug/rules.ts:84,92,100,108,113`, 50 ms ticks). Only the 3-2-1 is 3 s. A hold braces after 0.2 s (`rules.ts:76`), so the member has about 0.5 s to press. An unbraced yank is 140×10 = 1400, more than the 1000 to the line.
2. **"Hold when warned" is wrong for two of four kinds.** Nap has force 0, so pull. Heavier lasts until the next step (`schedule.ts:51-57`), so holding through it stalls the match. Only yank and burst mean hold.
3. Hold to play inverts the gesture: holding pulls, letting go braces (`match.ts:96-98`). The words must change with it.
4. Shared API copy is wrong here: `too_far` says "kiosk", `not_enough_points` says "item", `not_checked_in_here` says "post a message" (`src/ui/copy/api.ts:100,173,177`).
5. `LotteryDialog` can be closed natively by a second Escape, then calls `onClose` (`LotteryDialog.tsx:63-67`). If `onClose` only shows a confirm, the sheet stays closed mid-match.
6. The icon subset has `warning`, `lock`, `flag`, but no nap, hold or tap icon (`src/lib/icons.ts`).

### Recommendations

**Shell (AC1, AC7).** Reuse `LotteryDialog` size `md`, one column at both widths; at 390 px there is about 294 px of content. Body scrolls, main action sits in the footer.

**Choose.** Balance and fee; five radio rows (64 px pose, name, reward, state); Hold to play switch; one how-to line; fun line. Footer: pay button. Preselect the highest open, unbeaten opponent, never a beaten one. Locked rows are disabled with the reason. A beaten choice shows its "pays nothing" line directly above Pay.

**Match (AC2, AC7), top to bottom:**
- opponent name and close;
- time bar with seconds;
- scene: member left, opponent right at 2x (128 px);
- rope track with centre tick, "You" line left, opponent line right; marker x = centre − pos/1000 × half width;
- warning banner with reserved height, immediately above the button, never under the thumb;
- full-width button, about 140 px tall.

The warning is icon + word + thick banner border, and the button border thickens too. No blinking. Warning and act stages use different words. Keep it usable without scrolling at 480 px height, where the dialog footer otherwise scrolls (`LotteryDialog.tsx:82,91`).

**Input.** `touch-action:none`, `select-none`, no callout or context menu on the whole match body. Use pointer down/up/cancel with capture; Space keydown/keyup with `preventDefault` and `repeat` ignored. Block Enter repeat. Blur or hidden tab counts as release.

**Teaching (before 50 cookies).** The how-to line on Choose, a one-line tip for the selected opponent, and the same line large during 3-2-1 with the button already in place. Ignore countdown presses in tap mode; in hold mode a finger already down counts from tick 0.

**Member's side.** Use the member's own character (`useMyCharacter`), facing east, 32 px art at 2x, with no new art:
- pulling: the two `walk.e` frames;
- braced: `sit.e` (heels in);
- win: the `wave` frames;
- loss: `sit.s`.

Draw the rope in code to meet the opponent frame's rows 32–37 (`lib/sprites/tug.ts:21`). Check the hand height in screenshots. Drop held items and pets. Fall back to the derived look, as the hook already does.

**Feedback (AC6).**
- Press: button fills darker at once.
- Counted pull (on release, from `match.pulls`): marker steps and pull frame changes.
- Brace: "Braced" chip with icon, plus the sit frame.
- Reduced motion: drop button scale, frame cycling and marker easing. Keep the colour change, marker steps, chip and static pose swaps.

**Accessibility.**
- Choose focus order: radios (initial focus), switch, Pay. Lock the switch from Pay until the result.
- Focus the big button at countdown start, so Space never hits close.
- **Result: focus the heading, not a button, and ignore activation for about 1 s.** A player still hitting Space must not dismiss or pay again. "Play again" returns to Choose.
- One always-mounted sr-only region says: countdown once; "Go. 15 seconds." once; each warning word once at its start (assertive); result once. No tick, position or act-stage speech. Rope is `aria-hidden`.

**Leaving (AC4).** Escape, scrim or close during countdown or match shows an inline confirm, default "Keep playing"; scrim does nothing. The match keeps running, because pausing would give free thinking time. Reopen the dialog if the browser closed it. Add `beforeunload` for match and sending. Leave = send nothing. While sending, the sheet may close; the host keeps retrying.

**Sending (AC3).** Never show a local win or loss. Freeze the scene until the server answers. Retry network, 429 (honour Retry-After) and 5xx until `resultUntil`; stop on 404, `play_closed`, 422 (D261).

### Copy (`src/ui/copy/tug.ts`; AC1, AC4, AC6)

**Choose**
- "Tug-of-war" · "Choose an opponent"
- "Your balance: N cookies"
- "Pays N cookies" · "Beaten this week · pays nothing" · "Locked · beat the buffalo first"
- "You already beat the buffalo this week. This match pays nothing."
- "Pay 50 cookies" · "Starting…"
- "Just for fun. Cookies have no cash value."
- "Hold to play" / "Hold to pull, let go to brace. No fast tapping."
- How-to: "Tap to pull. Hold to stop a hard pull." / "Hold to pull. Let go to stop a hard pull."

**Tips**
- Cat: "Pull hard while it sleeps."
- Buffalo: "When its head goes down, brace."
- Monkey: "Brace when it bursts. Pull in the pauses."
- Elephant: "It gets heavier. Get ahead early."
- Dragon: "It sleeps, yanks and bursts. Watch the word."

**Match**
- "Get ready" · "Go!" · "N s" · "You"
- Button: "Tap to pull · hold to brace" / "Hold to pull · let go to brace"
- "Braced"

| Kind | Warning (tap / hold mode) | Act (tap / hold mode) |
|---|---|---|
| nap | "Falling asleep. Get ready to tap!" / "…to hold!" | "Asleep. Tap now!" / "Asleep. Hold now!" |
| yank | "Yank coming. Hold!" / "…Let go!" | "Yank! Hold!" / "Yank! Let go!" |
| burst | "Burst coming. Hold!" / "…Let go!" | "Burst! Hold!" / "Burst! Let go!" |
| heavier | "Getting heavier. Keep tapping!" / "…Keep holding!" | "Heavier. Keep tapping!" / "Heavier. Keep holding!" |

**Leave**
- "Leave this match?" / "You lose the match and the 50 cookies. The match goes on while you decide."
- "Keep playing" · "Leave"

**Sending**
- "Checking the result…"
- "No connection. Trying again. Keep this page open."

**Result**
- "You won! +N cookies"
- "You won! No cookies: you already beat the buffalo this week."
- "The buffalo won." / "50 cookies spent."
- "Play again" · "Done"

**Refusals**

| Code | Text |
|---|---|
| `tug_off`, `points_off`, `event_running`, `no_machine`, `tug_rules_changed`, `org_maintenance` | existing API text; add a Reload button for `tug_rules_changed` |
| `machine_busy` | existing API text |
| `already_playing` | "Your last match is not over yet. Try again in N s." (`busyUntil`) |
| `not_checked_in`, `not_checked_in_here` | "Check in to this room to play." |
| `too_far` | "Walk up to the machine." |
| `not_enough_points` | "You need 50 cookies to play." |
| `opponent_locked` | "Beat the previous opponent this week first." |
| `not_allowed` or `canPlay` false | "This account can't play." |
| `not_found` | "This machine is no longer available." |
| `play_closed` | "This match is closed. The result did not count." |
| `invalid_timeline` | "The result could not be accepted." |
| `too_many_tug_requests` | "Too many requests. Try again in a moment." |
| start unconfirmed (network, `unavailable`, `internal`) | "We could not confirm the start. Try again: you pay only once." (same request id) |
| `invalid_request`, other | existing generic text |
| load | "Loading…" · "We could not load this." · "Try again" |
| retry deadline passed | "We could not send the result. This match did not count and the fee is not returned." |

### Risks
- A screen reader probably cannot deliver a 0.7 s warning in time, and a screen reader "activate" gesture cannot hold. The yank and burst matches may be unplayable that way, even with Hold to play. Do not claim otherwise.
- Warning timing is the main feel risk for Ming's demo try (OQ-383). Changing it changes SIM-289 and its golden cases.
- A slow tap of 0.2 s or longer counts as a brace and gives no pull (`match.ts:84`). The "Braced" chip makes this visible.

### Open questions
1. A start is retried and confirmed late: play it from 3-2-1 if `resultUntil` still allows, or treat it as lost? I suggest playing it.
2. D261 does not cover 400, 401 or 403 on the result. I suggest stop on 400, and keep retrying 401/403 until the deadline.
3. May the demo page offer unpaid practice? A practice mode for members is not in the spec, so it stays out.
4. Are new icons (nap, hold, tap) added to the subset, or are `warning` and `flag` enough? I suggest adding them.
