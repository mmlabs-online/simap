Status: READY

# Plan — SIM-220: SiLoteri kiosk art and the draw moment on the map (GAM-04)

This plan covers **slice 1**: the kiosk art, the living LED and lights, the rolling digits with the result bubble, and
the jackpot count-up. These meet all three acceptance criteria. The winner's character effect (confetti and the
"+1,234 cookies!" bubble) and the buying pose are **slice 2**, a follow-up. The reason and its file list are in
`## Split proposal`.

## Scope summary
Spec `docs/spec-v1.md` §6 GAM-04 (lines 3231–3250):
> - **Fixture.** `kiosk.lottery`, one per org … Art drawn by Claude to the sprite style guide and reviewed by Ming
>   (D138); a square placeholder until it exists.
> - **Living kiosk.** On the check-in view and room maps a code-drawn LED on the kiosk shows the jackpot (compact,
>   e.g. "1.2K") and the time to the draw, alternating; its lights blink faster in the last 5 minutes (VIS-05 furniture
>   state, at most 8 fps, stopped while the tab is hidden). Reduced motion: static LED and lights. SiLoteri off: while a
>   draw with tickets is still pending the LED keeps its countdown and the panel says "No new tickets. Draw #12 still
>   settles at 16:00"; after it the LED is dark and the panel says "SiLoteri is closed".
> - **Draw moment.** Everyone viewing the kiosk's room at draw time sees three rolling digits above the kiosk stop one
>   by one over 3–5 s, then a bubble "Draw #12: 4 7 2" for a few seconds. Viewers who arrive later see the last result in
>   the panel only. Reduced motion: the bubble appears at once without rolling.
> - **Winner moment.** When names are shown (OQ-265) and a winner's character is in that room, the character gets a
>   short pixel confetti burst and a bubble "+1,234 cookies!"; with names hidden there is no character effect, only "1
>   winner" in the result bubble. The LED then shows the reset jackpot; with no winner it counts up to the rolled-over
>   amount. Reduced motion: no confetti and no count-up.
> - Performance: the VIS-05 bar holds (8 walkers plus ambient animation).

LAY-07 *SiLoteri kiosk* (line 767–768): "1 × 1 footprint (art may overhang up to 32 px upward) … fixed size (not
resizable, so the code-drawn LED stays legible)."

VIS-05 (lines 2464–2467): "Ambient frames tick at 8 fps or less, the overlay canvas repaints only when a frame changes,
and everything stops while the browser tab is hidden. Reduced motion: static frames … The layout editor canvas stays
static (no ambient animation, no tint)."

OQ-265 default (line 4534): "winner display names shown on the kiosk bubble, the panel results …; the Admin can hide
names … then results show only the winner count."

D138: "Claude draws the missing frames … with pixel grids in code …, and Ming reviews every sheet. AI pixel-art
generators are not used." D210 (map presentation): "Claude-drawn kiosk (D138) with a code-drawn LED for jackpot and
countdown and lights blinking near the draw (static with reduced motion) … at draw time viewers of the kiosk room see
three rolling digits stop one by one and a bubble "Draw #N: 4 7 2" … the jackpot display resets or counts up."

Style guide `docs/art/style-guide.md` §8 (line 188–189): "Canvas height = tiles deep × 32 + 16 px headroom on top for
tall things." §8b: export PNGs in `assets/art/export/` override the placeholder; pack with `--keep-atlas`.

**Conflict flagged (spec wins, CLAUDE.md):** the ticket's Scope says "Rolling-digit animation keyed by draw id (late
viewers join mid-roll)". GAM-04 says "Viewers who arrive later see the last result in the panel only". This plan
follows the spec:
- A viewer who was viewing the kiosk room when the draw settled, but whose state read arrives during the moment
  (signal or poll lag), joins the shared timeline mid-roll.
- A viewer whose **first** read of the room already holds the result sees nothing on the map.

The orchestrator should amend the ticket text to match (see `## Assumptions`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Every viewer of the kiosk's room sees the same result at the same draw. | `kiosk-view.test.ts › digitsAt: two viewers with different receive times show identical digits at every 125 ms step and both stop on result.number at the same server ms`; `› nextMoment: first state → null (late viewer, panel only); new results[0] within 10 s → moment with t0 = settledAt; ≥ 10 s → null; same id twice → null; two new results at once → only results[0]`; `› momentPhase roll/bubble/done boundaries`; `KioskDisplay.test.tsx › bubble "Draw #12: 4 7 2" from the result DTO; "1 winner" / "2 winners" with names hidden; names with names shown`. The digits always come from `results[0].number` and the timeline from the server-corrected clock (`serverNowMs`, SIM-219). Local run: two browsers in the kiosk room with a 1-hour draw interval (or `pnpm seed:dev` and a draw due in 2 min); at draw time both show the same digits stopping together and the same bubble; a third browser opened 15 s later shows no roll and sees the result in the panel. |
| 2 | Ming approves the kiosk art (recorded in the ticket). | **Merge condition, not a reviewer check** (see `## Ming verification after merge`). The reviewer checks that `work/tickets/SIM-220/kiosk-contact.png` is committed and linked in the PR. The reviewer also checks that `scripts/sprites/kiosk-art.test.ts` passes: size, palette, outline, the LED window and lamp housings at the code constants, and `office.json` carrying the export. |
| 3 | Reduced motion shows no animation; performance bar holds. | `kiosk-view.test.ts › reduced: open → jackpot face only, pending → draw time "16:00" (UTC+7), lamps steady, no digits, bubble at once, no count-up`; `› kioskTicking false when reduced, hidden, or closed with no moment`; `› kioskViewKey is equal for two times inside one 125 ms step` (repaint only on change, ≤ 8 fps); `KioskDisplay.test.tsx › reduced: no board canvas, bubble in the roll phase`; `RoomMap.test.tsx › no kiosk display without presenceView` (editor and static maps stay static). Local run: DevTools "Emulate prefers-reduced-motion: reduce" shows a still LED and lamps and an instant bubble. Performance tab, 10 s idle in the kiosk room: the kiosk canvases repaint ≤ 8×/s and do not repaint while the tab is hidden. |

## Ming verification after merge
- **Art review (merge condition, before merge):**
  - Ming opens `work/tickets/SIM-220/kiosk-contact.png`, linked in the PR. It is a copy of `.cache/sprites/kiosk-contact.png`.
  - The sheet shows the kiosk at 4×: the art alone, next to the old placeholder, with sample LED faces ("1.2K", "59:59", "99.9M", dark), lamps lit and unlit, under the night tint, and next to a desk and a standing character for scale.
  - Ming approves or asks for changes. The orchestrator records his answer in `ticket.md` → Handoff (AC2). The PR is not merged without that record.
  - Fallback so the PR never blocks forever: see `## Assumptions` (art-only revision, or ship with the placeholder and move the art to a follow-up).
- Watch a real draw on two devices in the kiosk room (ticket Test plan "Manual (Ming): watch a draw").
- A busy room (8 walkers) with the kiosk on the reference laptop: it stays smooth (VIS-05 bar).

## Files to create / modify
No file matches a High path in `loop.config.md`.

| File | Change | Required because | High path? |
|---|---|---|---|
| `assets/art/derive/kiosk-lottery.json` (new) | Derive recipe, as in `assets/art/derive/fx-steam-0.json`. `out.export: "kiosk.lottery"`. One 32×48 cell from `assets/art/sources/2dpig-office/PixelOfficeAssets.png`, fully `clear`ed, then one `paint` grid of 48 rows × 32 chars in §3 palette colours. No source pixels remain. | D138 art by pixel grid in code, reproducible | no |
| `assets/art/export/kiosk.lottery.png` (new, generated) | Output of `pnpm sprites:derive assets/art/derive/kiosk-lottery.json` | Export overrides the placeholder (style guide §8b) | no |
| `public/sprites/office.png`, `public/sprites/office.json` (regenerated) | `pnpm sprites:pack --keep-atlas` | Atlas carries the new frame (`meta.sources["kiosk.lottery"] = "export"`) | no |
| `src/ui/announcements/officeScene.ts` (only if needed) | Re-sync `x/y/w/h` from the new `office.json` **only if** `officeScene.test.ts` fails after the pack | The art keeps the placeholder size 32×48, so the shelf layout and these offsets should not move. If the frame size changes, they move | no |
| `scripts/sprites/committed-atlas.test.ts` | Update the `SIM_218_KEYS` comment (line 53) to say SIM-220 replaced the art. Add `it("kiosk.lottery is an export frame 32x48 with anchor [0,-16]")` | R5; pins the frame the LED constants assume | no |
| `scripts/sprites/kiosk-art.test.ts` (new) | Art checks (list below). Writes `.cache/sprites/kiosk-contact.png`, like `seated.test.ts:276-277` | AC2 review sheet; R5 | no |
| `work/tickets/SIM-220/kiosk-contact.png` (new) | Copy of the generated sheet for the PR (precedent: SIM-144 `stocking-contact.png`) | AC2: Ming reviews it in the PR | no |
| `docs/art/style-guide.md` | New subsection "SiLoteri kiosk (SIM-220)" after §8b *Ambient frames* (line 366). It covers: the derive file; canvas 32×48 with anchor `[0,-16]`; the LED window and lamp housings and that code paints over them (`KIOSK_FACE`, `KIOSK_LED`, `KIOSK_LAMPS`); the regenerate commands; the review sheet | Keeps the art recipe findable, like the steam and wardrobe sections | no |
| `src/lib/sprites/kiosk.ts` | Add art-relative constants: `KIOSK_HEADROOM = 16`; `KIOSK_FACE = { x: 0, y: 0, w: 32, h: 14 }` (the painted region); `KIOSK_LED = { x: 5, y: 5, w: 22, h: 7 }`; `KIOSK_LAMPS` (three 2×2 rects at y = 1). The exact numbers are the implementer's, but the art and `kiosk-art.test.ts` must agree with them | One source for the art test, the painter and the contact sheet | no |
| `src/lib/lottery/led.ts` (new) | `GLYPHS` (3×5; `.` and `:` 1×5) for `0-9 . : K M h -`; `textPixels`; `compactJackpot`; `countdownText`; `utc7Clock`; `LED_COLOURS`; `facePixels(face)` → `{ x, y, colour }[]` over `KIOSK_FACE` | Code-drawn LED (GAM-04), pure and shared by the UI and the contact sheet | no |
| `src/lib/lottery/led.test.ts` (new) | Unit tests | R5 | no |
| `src/lib/lottery/kiosk-view.ts` (new) | Timing constants; `KioskMoment`; `nextMoment`; `momentPhase`; `momentEnd`; `rollDigit`; `digitsAt`; `countUp`; `lampsLit`; `kioskView`; `kioskViewKey`; `kioskTicking` | Animation timing helpers (ticket Test plan "Unit: animation timing helpers") | no |
| `src/lib/lottery/kiosk-view.test.ts` (new) | Unit tests | R5, AC1, AC3 | no |
| `src/ui/gaming/useKioskMoment.ts` (new) | `useKioskMoment(snapshot, active)` → `KioskMoment \| null`. It keeps the previous state, the played draw id and the end timer | Draw-moment trigger, once per draw per viewer | no |
| `src/ui/roomlayout/KioskDisplay.tsx` (new) | `aria-hidden` pointer-events-none layer over `list.kiosk`. It holds the face canvas (LED and lamps), the digit board canvas (roll phase only) and the result bubble (`CloudBody`/`CloudTail`/`BUBBLE_H`/`bubbleWidth` from `SeatOverlay.tsx`, as `FollowTags.tsx:14` does). It has its own 125 ms timer, paints only on a key change, and stops when the tab is hidden or `kioskTicking` is false | Living kiosk and draw moment | no |
| `src/ui/roomlayout/KioskDisplay.test.tsx` (new) | `renderToStaticMarkup` tests (pattern `JukeboxOverlay.test.tsx`) | R5, AC1, AC3 | no |
| `src/ui/roomlayout/RoomMap.tsx` | `PresenceMapProps.kiosk` (from SIM-219 `{ onOpen }`) gains `display?: KioskDisplayData \| null`. Render `<KioskDisplay list zoom reduced data>` when `presenceView?.kiosk?.display`. Place it after the tint `<div>` (line 636–643) and **before** `<SeatOverlay>` (line 665), so name tags and bubbles stay above it | Map wiring; editor and static maps get no `presenceView`, so they stay static | no |
| `src/ui/roomlayout/RoomMap.test.tsx` | `describe("RoomMap kiosk display")` next to SIM-219's kiosk block | R5, AC3 | no |
| `src/ui/checkin/CheckinPage.tsx` | `const moment = useKioskMoment(lottery.snapshot, kioskHere)`. `presenceView.kiosk.display = lottery.snapshot && lottery.snapshot.state.kiosk?.roomId === roomId ? { state, clock, moment } : null`. About 8 lines | Wiring | no |
| `src/ui/copy/lottery.ts` (SIM-219 creates it) | `kiosk.result(drawNo, number, winners, count)` → e.g. "Draw #12: 4 7 2", "Draw #12: 4 7 2 · 1 winner", "Draw #12: 4 7 2 · An, Bình"; `kiosk.winners(n)` | D36 copy file | no |
| `src/ui/copy/lottery.test.ts` (new, or append if SIM-219 creates it) | Copy function tests | R5 | no |

## Data model / migration
None.

## API contract
None. The plan uses `GET /api/lottery` (`LotteryStateDto`, `src/lib/lottery/types.ts:66`) through SIM-219's
`useLotteryState`, unchanged. Fields used: `enabled`, `pointsOn`, `kiosk.roomId`, `selling`/`closing`
(`drawAt`, `salesCloseAt`, `jackpot`, `jackpotPending`), `settling`, and `results[0]` (`id`, `drawNo`, `settledAt`,
`number`, `jackpot`, `winningTicketCount`, `winners`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/lottery/led.test.ts › compactJackpot: 0→"0", 999→"999", 1000→"1K", 1250→"1.2K", 1299→"1.2K" (floor, never overstates), 99_999→"99.9K", 100_000→"100K", 999_999→"999K", 1_000_000→"1M", 12_345_678→"12.3M", 99_999_999→"99.9M"; NaN or negative → "0"` | GAM-04 compact, D210 ceiling |
| `led.test.ts › countdownText: ceil seconds; 65_000→"1:05", 400→"0:01", ≤0→"0:00", 3_599_500→"1h00", 14_340_000→"3h59", 86_400_000→"24h00"` | LED countdown |
| `led.test.ts › utc7Clock: 09:00Z→"16:00"; 17:30Z→"00:30" (across UTC+7 midnight)` | Domain focus UTC vs UTC+7 |
| `led.test.ts › textPixels: each glyph is 3 wide (":" and "." 1 wide), 1 px gap, height 5; the widest faces ("99.9M", "23h59", "24h00", "16:00", "0:00") fit KIOSK_LED.w - 2; an unknown character throws` | Legibility, fixed size |
| `led.test.ts › facePixels: LED text centred in KIOSK_LED; dark face = LED background only; lamp pixels only inside KIOSK_LAMPS; every colour in LED_COLOURS (§3 palette)` | Code-drawn LED |
| `src/lib/lottery/kiosk-view.test.ts › nextMoment: first state → null; new results[0] at settledAt + 1 s → { result, t0: settledAt }; at settledAt + 10 s → null; same id as played → null; unparseable settledAt → null; prev with the same results[0] → null` | AC1 join rule (spec wins) |
| `kiosk-view.test.ts › momentPhase: roll until t0 + 4000, bubble until t0 + 10000, then done; reduced: bubble from t0` | GAM-04 3–5 s, a few seconds |
| `kiosk-view.test.ts › digitsAt: digit i rolls before t0 + [2000, 2900, 3800][i] and shows result.number[i] after; rollDigit is a pure function of (draw id, i, server ms) and changes at most once per 125 ms; two viewers sampled at the same server ms match` | AC1, ≤ 8 fps |
| `kiosk-view.test.ts › countUp: from → to over 2000 ms ease-out, integer, ends exactly at to; to ≤ from → to at once` | Jackpot count-up |
| `kiosk-view.test.ts › kioskView open: LED alternates jackpot/countdown every 3000 ms by server time; headline closing over selling; jackpotPending → countdown face` | Living kiosk |
| `kiosk-view.test.ts › kioskView pending (off, draw still pending): countdown only; closed: LED dark, lamps off` | OQ-263 switched-off LED |
| `kiosk-view.test.ts › kioskView during a moment: LED shows the jackpot face. In roll: result.jackpot. After roll with no winner: countUp(result.jackpot, headline.jackpot). After roll with a winner: headline.jackpot (reset, no count-up)` | Winner moment LED rule |
| `kiosk-view.test.ts › lampsLit: slow 1000 ms toggle, 250 ms in the last 5 min (exactly 300_000 ms is fast, 300_001 slow), 125 ms chase while rolling, all off when closed` | Lights faster near the draw |
| `kiosk-view.test.ts › reduced: open → jackpot face only; pending → utc7Clock(drawAt); lamps all on (off when closed); digits null; bubble at once; no count-up` | AC3 |
| `kiosk-view.test.ts › kioskViewKey equal for two times inside one 125 ms step and one LED second; differs when a lamp or face changes` | VIS-05 repaint only on change |
| `kiosk-view.test.ts › kioskTicking: false when hidden, when reduced, or when closed with no moment; true otherwise` | VIS-05 stop when hidden |
| `src/ui/roomlayout/KioskDisplay.test.tsx › null without list.kiosk; aria-hidden and pointer-events-none; face canvas at screenRect of the face rect for zoom 1 and 2` | Placement |
| `KioskDisplay.test.tsx › roll phase: board canvas present; bubble absent. Bubble phase: "Draw #12: 4 7 2". Names hidden: "· 1 winner". Names shown: the names. No moment: neither` | AC1 |
| `KioskDisplay.test.tsx › reduced in the roll phase: no board, bubble shown` | AC3 |
| `KioskDisplay.test.tsx › a kiosk on the top row clamps the board and bubble top to ≥ 0` | Edge |
| `src/ui/roomlayout/RoomMap.test.tsx › kiosk display renders only with presenceView.kiosk.display; none without presenceView` | Editor/static maps stay static |
| `src/ui/copy/lottery.test.ts › kiosk.result: digits spaced; 1 winner / 2 winners; names joined; Vietnamese names kept (NFC); long names cut by bubbleText to 40 code points` | Copy, domain focus |
| `scripts/sprites/kiosk-art.test.ts › export is 32x48, alpha only 0 or 255, colours only §3 palette + outline` | D138, style guide §3 |
| `kiosk-art.test.ts › every opaque pixel touching transparency is the outline #2a3140; the bottom row has opaque pixels` | Style guide §4 |
| `kiosk-art.test.ts › every pixel in KIOSK_LED is the LED background #262b33; every pixel in KIOSK_LAMPS is the lamp housing #4a515d` | Art and code agree |
| `kiosk-art.test.ts › office.json kiosk.lottery: source "export", 32x48, anchor [0,-16] (= -KIOSK_HEADROOM), frameDigest equals the export PNG` | Packed correctly |
| `kiosk-art.test.ts › writes .cache/sprites/kiosk-contact.png (non-empty PNG)` | AC2 review tooling |
| `scripts/sprites/committed-atlas.test.ts › kiosk.lottery is an export frame 32x48 with anchor [0,-16]` | Pin |
| `src/ui/announcements/officeScene.test.ts` (existing, unchanged) | Offsets still match after the pack |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Approach
1. **Art (D138).**
   - Write `assets/art/derive/kiosk-lottery.json` as a 32×48 pixel grid. Bottom 32 rows: the footprint. Top 16 rows: headroom.
   - Shape: a lottery terminal cabinet. Outline `#2a3140`. Body in two or three §3 tones (for example the soft-furniture blues `#5a7bd6` / `#4462b5` / `#7d98e3`, with accent warm `#e86a5a` / `#f2c14e` details). Light from the top-left. No dithering and no text (style guide §4).
   - Leave a flat LED window of `#262b33` exactly at `KIOSK_LED`, and three lamp housings of `#4a515d` at `KIOSK_LAMPS`. Code paints the lit state over them.
   - Keep the canvas **32×48**, the size of the placeholder (`placeholders.test.ts:26`). The shelf packer sorts by height and then key (`pack.mjs:195`), so the frame stays in the same 48 px row and no other frame moves. The hard-coded offsets in `officeScene.ts` stay valid.
   - Run `pnpm sprites:derive assets/art/derive/kiosk-lottery.json`, then `pnpm sprites:pack --keep-atlas`, then `pnpm test src/ui/announcements/officeScene.test.ts scripts/sprites`.
   - If `officeScene.test.ts` fails (the size changed), copy the new `x/y/w/h` of the five props from `office.json` into `SCENE_PROPS` and record it in impl-log.
   - The placeholder drawer stays untouched. It remains the fallback when the export is absent.
2. **Pure lib (R1: lib → lib).**
   - `led.ts`:
     - glyph rows as strings;
     - `textPixels(text)` → `{ w, on: [x, y][] }`;
     - `compactJackpot(n)`: under 1000 exact; else unit K (< 1e6) or M; `v < 100` → floor to one decimal, drop ".0"; else floor;
     - `countdownText(ms)`: `s = ceil(ms/1000)`; `s ≥ 3600` → `${h}h${mm}`; else `${m}:${ss}`; ≤ 0 → "0:00";
     - `utc7Clock(iso)`: `new Date(t + 7h).toISOString().slice(11, 16)`, no Intl;
     - `facePixels({ led: string | null, lamps: boolean[] })`: LED background over `KIOSK_LED`, then the centred text in the lit colour, then each lamp lit or unlit.
     - Colours from §3: LED background `#262b33`, lit text `#f2c14e`, lamps lit alternating `#e86a5a` / `#f2c14e`, unlit `#4a515d`.
   - `kiosk-view.ts`:
     - Constants: `ROLL_STOPS_MS = [2000, 2900, 3800]`, `ROLL_MS = 4000`, `BUBBLE_MS = 6000`, `MOMENT_MS = 10000`, `LED_FACE_MS = 3000`, `LAMP_SLOW_MS = 1000`, `LAMP_FAST_MS = 250`, `LAMP_ROLL_MS = 125`, `LAST_MINUTES_MS = 300_000`, `COUNT_MS = 2000`. All are multiples of `AMBIENT_TICK_MS` (`src/lib/sprites/ambient.ts:10`).
     - `nextMoment(prev, next, serverMs, playedId)` uses SIM-219's `newResult(prev, next)` (null on the first state). It returns `{ result, t0: Date.parse(settledAt) }` only for a new id that is not yet played and only while `serverMs - t0 < MOMENT_MS`.
     - `rollDigit(drawId, i, serverMs)` = `(fnv1a(drawId) + 3i + 7·floor(serverMs/125)) % 10`: cosmetic and the same for every viewer.
     - `kioskView({ state, serverMs, moment, reduced })` → `{ led, lamps, digits, bubble, phase }`. It uses SIM-219's `panelMode`, `headlineDraw` and `drawPhase`, all with server ms.
     - `kioskViewKey` joins `led | lamps | digits | phase`.
3. **Hook** `useKioskMoment(snapshot, active)`.
   - On each new snapshot: compute `serverNowMs(snapshot.clock, performance.now())`, call `nextMoment`, then store `prev`.
   - On `!active` or a null snapshot: reset `prev` to null. A viewer who comes back to the kiosk room later is then a "late viewer".
   - The played id lives in a ref, so a draw plays once.
   - One `setTimeout` clears the moment at `momentEnd(m)`, computed from the server clock.
4. **KioskDisplay.**
   - World rects:
     - face = `{ x: k.x + KIOSK_FACE.x, y: k.y - KIOSK_HEADROOM + KIOSK_FACE.y, w, h }`;
     - board = 26×14 centred above the art top, 2 px gap;
     - bubble = above the board.
   - Each world rect goes through `screenRect(..., list.bounds, zoom)`, with the top clamped to ≥ 0.
   - Canvases have their art size as internal resolution, CSS size = rect × zoom, `imageRendering: "pixelated"` and `imageSmoothingEnabled = false`. The face canvas paints `facePixels`. The board paints `textPixels` of the three digits at 2× on `#262b33`.
   - Timer and repaint:
     - a `latest` ref plus one `setInterval(AMBIENT_TICK_MS)` while `kioskTicking(...)`;
     - hidden is read with the same `useSyncExternalStore` visibility pattern as `WalkLayer.tsx:54-57, 217-221`;
     - each tick computes the view, paints only when `kioskViewKey` changed, and sets React state only when `phase` changes (at most about 3 renders per draw);
     - `useLayoutEffect` paints once on data, zoom or reduced change, so reduced motion has no interval at all.
   - The whole layer is `aria-hidden`. The result is announced once by SIM-219's panel live region; the map adds none.
5. **Wiring.** `RoomMap` renders `KioskDisplay` between the tint and `SeatOverlay`, with RoomMap's own `reduced` (`useReducedMotion`, line 222). `CheckinPage` passes `display` only for the kiosk's own room.
6. **Copy** in `src/ui/copy/lottery.ts`:
   - The result text runs through `bubbleText` (`src/lib/chat/bubbles.ts:14`: NFC, 40 code points).
   - The suffix depends on the winners:
     - `winners === null` and `winningTicketCount > 0` → "· N winner(s)";
     - names → "· " + names joined with ", ";
     - no winner → no suffix.
   - This follows the spec text, which shows only "Draw #12: 4 7 2".
7. **Review sheet.**
   - `kiosk-art.test.ts` composes the 4× sheet with `blit`/`create` from `scripts/sprites/raster.mjs`, `encodePng` from `png.mjs` and `drawPlaceholder` from `placeholders.mjs`. It overlays `facePixels` for the sample faces, tints a copy with the night tint (`#202a3a` at 20%), and places `desk.single.s` and `avatar.body.stand.s` + head from the committed atlas.
   - Copy the output to `work/tickets/SIM-220/kiosk-contact.png` and link it in the PR body.

Rules:
- R1: `KioskDisplay` and `useKioskMoment` import `@/lib/...` and SIM-219 UI modules only. `led.ts` and `kiosk-view.ts` import only lib. Checked by `pnpm check:layers`.
- R3: no env, no secrets.
- R4: confetti, the prize bubble on a character and the buying pose are out (slice 2). Sounds and the ticket prop are out (ticket).
- R5: tests above.
- R6 / PTS-10: the client shows only DTO fields; winner names only from `results[].winners`, which is null when hidden.
- R7: untouched.
- D36: copy file. D138: art by grid, reviewed by Ming.

## Specialist input used
- **Adopted (both):**
  - Pure timing helpers in `src/lib/lottery/` with unit tests.
  - The roll is a deterministic function of server `settledAt`, draw id and server time, using SIM-219's skew-corrected clock.
  - Play once per draw id.
  - Only `results[0]` plays when several settle at once (UX risk).
  - The LED alternates every 3 s by server time.
  - Lights 500 ms (FD) or 1000 ms are both allowed by the 125 ms grid. I chose 1000 ms calm and 250 ms in the last 5 min (UX), because a calm blink at 500 ms is close to the fast one.
  - 3×5 glyph table in lib.
  - Compact format "99.9M" at the ceiling (FD default; UX's "100M" would overstate a capped jackpot).
  - Count-up about 2 s ease-out, integer, none on reset (UX).
  - Roll 4 s with stops at 2.0 / 2.9 / 3.8 s and a 6 s bubble (UX).
  - Editor static because it has no `presenceView`.
  - Art by a Claude pixel grid at 32×48, packed with `--keep-atlas`, contact sheet for Ming, approval in the ticket. Run `officeScene.test.ts` after the pack.
- **Late viewers:** both flagged the conflict. Adopted UX's "follow the spec": a 10 s window, and only for a result that is new to this viewer.
- **Rendering (they differed: FD on the WalkLayer canvas, UX as new painter ops):** neither. I use a separate small DOM-positioned canvas pair in `KioskDisplay`.
  - It keeps `WalkLayer`, `depth.ts` and `placement.ts` untouched (busy shared files).
  - Its own key-gated 125 ms tick meets the same VIS-05 rules.
  - The LED sits in the art's headroom, which only a character standing behind the kiosk (already occluded by it) can overlap.
- **Lights as `anim` atlas variants (FD rec. 2):** rejected. `anim` has one `ms` per key, so "faster in the last 5 minutes" needs code switching anyway. Extra `fx.kiosk.*` frames would repack the atlas and move `officeScene.ts` offsets. Code-drawn lamps over art housings avoid both and stay correct over the placeholder too.
- **Count-up start:** neither said where it starts. It runs from `results[0].jackpot` to the new headline jackpot.
- **Rejected:**
  - UX's map live region for the result: SIM-219's panel announces it once, and a second announcement would double it.
  - UX's "countdown refreshed each minute" under reduced motion: replaced by the static draw time "16:00" on the pending face and the jackpot on the open face, which is literally static (spec "static LED").
  - FD's "poll every 5 s near the draw": SIM-219 already re-reads at draw time + 1 s and on the `lottery` signal. No new fetch path.
- **Moved to slice 2:** FD 5 and UX 6, the confetti and the "+1,234 cookies!" bubble on the winner's character, including the winner lookup (below).

## Assumptions
- **SIM-219 base.** SIM-219 merges first. I could not run `git fetch`/`git show origin/ticket/SIM-219:…` in this session (no shell tool). I read the READY plan from the sibling worktree `/home/user/wt-SIM-219/work/tickets/SIM-219/plan.md`. The orchestrator should confirm it equals `origin/ticket/SIM-219`. Parts this plan builds on:
  - `useLotteryState(api, { active, live })` → `{ snapshot: { state: LotteryStateDto; clock: ServerClock } | null; … }`, with the one `lottery` instance in `CheckinPage` that is active only in the kiosk room (`kioskHere`).
  - `ServerClock` and `serverNowMs(clock, perfNow)` from `src/lib/lottery/clock.ts`.
  - `newResult(prev, next)` (null on the first state), `panelMode`, `headlineDraw` and `drawPhase` from `src/lib/lottery/panel.ts`.
  - `art.kiosk: true` → `DrawList.kiosk` (footprint box in world px) in `placement.ts`.
  - `KioskOverlay` (the click target; unchanged here).
  - `PresenceMapProps.kiosk = { onOpen }`, which this plan extends with `display`.
  - The `lottery` signal and the boundary re-read at draw time + 1 s (SIM-219 `lottery-sync`), which deliver the result within the 10 s window.
  - If SIM-219 lands with different names, the implementer adapts the imports. The behaviour stays the same.
- **Late-viewer rule** (spec wins over ticket text, flagged above): the orchestrator should change the ticket Scope bullet to "viewers already in the room whose read arrives during the moment join mid-roll; later arrivals see the panel only".
- **Art approval without blocking forever.** The PR opens with the art committed and the contact sheet linked. The orchestrator adds a `work/ming-todo.md` entry. Outcomes:
  1. Ming approves: the approval goes into Handoff and Ming merges.
  2. Ming asks for changes: an art-only revision on the same branch. Edit the derive JSON, re-derive, re-pack, regenerate the sheet. No code change, because the code depends only on the `KIOSK_*` rects, which the art test pins. This is not counted as a code REWORK attempt.
  3. Ming wants the motion without the art: remove `assets/art/export/kiosk.lottery.png` and re-pack. The placeholder returns, and the code-drawn LED and lamps paint their own background, so they still look right. AC2 then moves to a follow-up art ticket.
- "Room maps" in GAM-04 means the check-in view. Only it has lottery state (SIM-219 fetches only there). Other maps (rooms admin, export PNG, editor) draw the static sprite.
- The LED and the digit board sit above the time-of-day tint. A lit display is not tinted, which is intended. Name tags and bubbles stay above them (render order).
- The roll timeline starts at `settledAt`, not `drawAt`. The number exists only from settlement. While anyone is viewing, settlement happens at about draw time + 1 s (SIM-219 boundary read, GAM-02).
- Under reduced motion the countdown is not shown on the LED. The open face shows the jackpot and the pending face shows the draw time. The live countdown is in the panel.
- **Hotspots:**
  - `src/ui/roomlayout/RoomMap.tsx`, `src/ui/checkin/CheckinPage.tsx`, `src/lib/sprites/kiosk.ts` and `src/ui/copy/lottery.ts` are also edited by SIM-219 (PLANNING, same chain; merges first).
  - `RoomMap.tsx` and `CheckinPage.tsx` were also edited by SIM-222 (DONE).
  - Expect a rebase. `public/sprites/office.png/json` conflict with any other ticket that re-packs the atlas: re-pack after the rebase, never merge the binary by hand.
  - SIM-221 (PLANNING) touches no file in this plan.

## Blocking questions
None.

## Split proposal
Slice 1 (this plan) is about 550 changed production lines plus about 70 lines of art grid and about 600 test lines.
That is over the ~400-line guide, but most of it is pure lib with its tests. The art, LED and moment must ship
together for AC1–AC3.

- **Slice 1 (SIM-220, this plan):** kiosk art and review sheet, LED and lamps, rolling digits and result bubble, jackpot count-up, reduced motion, VIS-05 gating.
- **Slice 2 (new follow-up, e.g. "SiLoteri winner moment and buying pose", depends on SIM-220, about 250 lines plus tests):**
  - *Winner moment* (GAM-04, OQ-266 phase-1 default):
    - `src/lib/lottery/winner-moment.ts`: `winnerSeats(winners, members)` matches `RoomPresenceMember.displayName` exactly (NFC) against `results[0].winners`. A name held by two present members is skipped, so the effect never lands on the wrong person. `ResultDto` carries names, not member ids (`src/server/lottery/state.ts:140-155`). The alternative, adding `winnerMemberIds` to the DTO, is an API change for that ticket to weigh. The file also has `confettiParticles(seed, n ≤ 24)`.
    - `src/ui/roomlayout/Confetti.tsx`: CSS one-shot, about 1.2 s.
    - `confetti` per seat in `SeatOverlay.tsx` and `FollowTags.tsx` (like `emotes`), so it follows seated and away characters.
    - `CheckinPage` merges a "+1,234 cookies!" `SeatBubble` into `bubbleText` for winner seats from `t0 + ROLL_MS` to `momentEnd`.
    - Reduced motion: no confetti, the bubble only.
  - *Buying pose* (GAM-04; SIM-219 deferred it here, but the SIM-220 ticket Scope does not list it):
    - a `face` intent on the own move store (`src/lib/sprites/move.ts` rest `dir`, `MoveHandle`);
    - `CheckinPage` faces the kiosk while `lotteryOpen && buyGate(...).show`.
