# Consult — ux-architect (SIM-220)

**Findings**
- Spec GAM-04 (/home/user/wt-SIM-220/docs/spec-v1.md lines 3231-3250) already fixes the behaviour. LED alternates compact jackpot ("1.2K") and time to draw. Lights blink faster in the last 5 min. Three digits stop one by one over 3-5 s, then a bubble "Draw #12: 4 7 2" for a few seconds. Late viewers see the result in the panel only. Winner confetti and "+1,234 cookies!" appear only when names are shown and the winner's character is in the room. With names hidden the bubble says "1 winner". The jackpot counts up on rollover, or resets with no count-up. Reduced motion means a static LED and lights, an instant bubble, no confetti and no count-up.
- The ticket scope says "late viewers join mid-roll", keyed by draw id. This conflicts with GAM-04 "Viewers who arrive later see the last result in the panel only". The spec wins (CLAUDE.md), so flag the conflict.
- The VIS-05 bar (spec line 2464): ambient ticks at 8 fps or less, the overlay canvas repaints only when a frame changes, and everything stops while the tab is hidden. Reduced motion means static frames. The editor canvas stays static (line 2467).
- The existing ambient machinery is reusable:
  - `/home/user/wt-SIM-220/src/lib/sprites/ambient.ts` has `AMBIENT_TICK_MS = 125`, `ambientIndex`, `ambientFrameKey`, `ambientOn` (presence view only, not reduced) and `ambientTicking` (hidden stops it).
  - `useReducedMotion` is in `/home/user/wt-SIM-220/src/ui/roomlayout/useReducedMotion.ts`.
  - `RoomMap.tsx` uses `ambientOn` (about line 375) and an overlay canvas.
  - Bubbles come from `@/lib/chat/bubbles` (`SeatBubble`, keyed by seat).
- Ambient items are `AmbientItem` kinds `frame` and `pulse`. There is no draw-event or confetti code. `CookieCelebrationProvider.tsx` exists, but it is a DOM celebration and not a map effect.
- SIM-219 plans the panel, which shows results and the countdown from server time. I did not find a draw-result feed in the tree. SIM-220 needs the draw id, number, winner count, prize and winner list from the same poll or endpoint.

**Recommendations**
1. Put the pure logic in `src/lib/sprites/` or a new `src/lib/lottery/draw-fx.ts` (lib layer, R1), and unit test it (the ticket's test plan asks for this):
   - `drawPhase(now, settledAt)` returns roll, hold or idle.
   - `digitState(i, t)` returns rolling or stopped. Use a fixed 4 s total: digits stop at about 2.0, 2.9 and 3.8 s, with a roll step on the 125 ms tick. Hold the bubble for 6 s.
   - `ledFrame(now, jackpot, drawAt)` alternates jackpot and countdown every 3 s, using compact formatting (1.2K, 1.2M; 99,999,999 fits as "100M" or as the full number if it fits). Ticks run per second, not per frame.
   - `lightsRate(msToDraw)` returns a 500 ms toggle normally and 250 ms in the last 5 min. Both are multiples of the 125 ms tick.
   - `countUp(from, to, t)`.
2. Time source. Derive the animation purely from server `settled_at` and draw id. Correct the clock with the server offset the panel countdown already uses. Every viewer then sees the same result at the same instant, with no per-client randomness. The rolling digits are a cosmetic function of (draw id, tick), and the stop frames show the real digits. That satisfies the acceptance criterion "same result".
3. Join and dedupe. Play the roll only if `now - settled_at < ~10 s` AND the viewer has not already played that draw id (a session-level `lastPlayedDrawId`). A late viewer past the window sees nothing on the map, per GAM-04. Per the conflict above, do not join mid-roll beyond that window unless Ming says otherwise. Playing from the offset inside the window is fine, since it is the same time function.
4. Rendering. Draw the LED, lights and digits code-side on the existing overlay canvas as new painter ops (a `led` op and a `digits` op alongside `pulse`), so there is no atlas frame per digit. Add an ambient item kind for the kiosk. Make the item's frame key include the LED text, the light phase and the digit state, so the canvas repaints only on change. Keep the tick at 125 ms. Use a pixel font drawn from a small 3x5 glyph table in lib. Keep LED text legible at fixed size (the kiosk is not resizable, which is why).
5. Bubble. Reuse the chat bubble style, anchored at the kiosk tile rather than a seat. Add a kiosk bubble prop to RoomMap and keep it above the tint. Announce the result once via the map live region with plain text "Draw #12: 472".
6. Winner. When the room map shows the winner's character and names are shown, trigger a 0.8-1.2 s pixel confetti burst of at most 24 particles on the overlay canvas, plus a "+1,234 cookies!" bubble at the character. This is a one-shot, ticked at 125 ms and cancelled on hidden. With names hidden, only "1 winner" appears in the result bubble. Do not leak the winner identity through the effect (R6/privacy).
7. Jackpot count-up. Run it over 2 s with ease-out, integer steps, on the 125 ms tick. On reset, jump to the new value with no animation.
8. Reduced motion and editor. Pass `reduced` into `ambientOn`. Show a static LED (jackpot first, countdown text refreshed each minute; that is a text update, not motion), lights fixed on, and the bubble at once. The editor canvas passes `presenceView=false`, which already blocks ambient. The kiosk sprite shows as a static placeholder.
9. Perf test. Add a RoomMap or paint test that checks no repaint between ticks and that the timer stops when hidden. Reuse the patterns in `paint.test.ts` and `RoomMap.test.tsx`.
10. Art. Claude draws the sprite to the style guide, and the PR stays open for Ming's review (acceptance criterion 2). Record his approval in the ticket. Ship a placeholder first.

**Risks**
- The ticket and spec conflict on mid-roll joining (above).
- Clock skew between clients can shift the roll by a few hundred ms. That is acceptable, and the final number is always the server's.
- An LED overlay at 8 fps with 8 walkers: keep the drawing to a few rects.
- Several settled draws arriving at once (a backlog after downtime) could queue effects. Play only the latest.
- A winner leaving the room or switching org mid-burst. Make the effect fire-and-forget.
- SIM-219's data shape is unknown, so SIM-220 may need an endpoint field it does not provide.

**Open questions (default)**
1. Mid-roll join for late viewers? Default: follow the spec (panel only after a ~10 s window), and flag the ticket text.
2. Total roll length within 3-5 s? Default: 4 s, bubble held 6 s.
3. LED alternation period? Default: 3 s per face.
4. Confetti shown to everyone in the room or only the winner? Default: everyone in the room sees it on the winner's character (GAM-04 says the character gets it).
5. Is a draw event pushed or polled? Default: poll with the SIM-219 panel data, at most every 5 s while the kiosk's room is open and within 10 s of the draw time.
6. Compact format above 999,999? Default: "1.2M", with "100M" for 99,999,999.
7. Does the kiosk effect run in rooms that have no kiosk? Default: no.
