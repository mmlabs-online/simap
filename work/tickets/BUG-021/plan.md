Status: READY

# Plan — BUG-021: "Back to my seat" sits under the chat beside Check out; "Export PNG" label should be "Capture"

## Scope summary
Bug ticket (fast lane, no consult). Scope reference is the bug report in `ticket.md`; root cause confirmed:

- "Back to my seat" is rendered inside the Check out slot: `src/ui/checkin/CheckinButton.tsx:38-47` (prop `onBackToSeat`, l.13), passed from `src/ui/checkin/CheckinPage.tsx:528-541` (condition `steer && showBackToSeat({ my, shownRoomId: roomId, checkoutShown, away })`, handler `backToSeat` l.370).
- The export button label is `roomlayoutCopy.exportPng` = "Export PNG" (`src/ui/copy/roomlayout.ts:15`), rendered in `exportControl` (`src/ui/roomlayout/RoomMap.tsx:602-623`).

Quoted from ticket, Scope: "Move the 'Back to my seat' control from `CheckinButton` to the row of the map's export button (RoomMap or RoomMapSection, check-in only), keeping its show condition (`showBackToSeat`) and its `aria-label`. Relabel the export button 'Capture' (copy in `src/ui/copy/roomlayout.ts`, D36). The download file name and behaviour stay the same. Amend spec PRE-09's placement sentence and add a decision row."

Out of scope (ticket): moving "Check out", "Sit here" in the seat detail, the export image, the zoom control.

**Spec conflict (flagged, resolved by Ming's explicit request).** Spec PRE-09 (`docs/spec-v1.md:1576`) says: "The member returns to their own seat with "Sit here" in their own checked-in seat's detail, or with a "Back to my seat" control beside Check out that shows while they are away from it (OQ-122)." OQ-122 (`docs/spec-v1.md:2478-2479`, D152) says: "Default: "Sit here" in the detail of the member's own checked-in seat, a "Back to my seat" control beside Check out while they are away from it, and arrow keys onto the seat spot."
Ming, 2026-12-08 (ticket Notes): "Nút back to my seat đặt kế bên nút export PNG. Nút export PNG đổi thành "Capture"." This amends both sentences to "beside the map's Capture button"; recorded as a new decision (D169). Show condition and behaviour in the spec do not change.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main`, passes after | `RoomMap.test.tsx` › "map actions render next to Capture in the export row" (new, first test written); on `main` the `mapActions` prop does not exist and the button reads "Export PNG", so it fails. Run `pnpm test src/ui/roomlayout/RoomMap.test.tsx` on `main` (expect fail) and after (pass). |
| 2 | While checked in to the shown room and away, "Back to my seat" shows next to "Capture" under the map; pressing it walks back (same handler); hidden wherever it is hidden today | Code review of `CheckinPage.tsx`: the same `steer && showBackToSeat({...})` condition and the same `backToSeat` handler, now building `mapActions`; `move-input.test.ts` (existing `showBackToSeat` tables) stay green; `RoomMap.test.tsx` › "no map actions: row has only Capture" and "map actions alone do not render without exportName is a no-op" (see Tests). `CheckinButton.test.tsx` › "never renders Back to my seat" (it is gone from the Check out slot). Manual local run in Ming section. |
| 3 | Export button reads "Capture", still downloads `<room code>.png`, export-failed alert still shows | `RoomMap.test.tsx` › "is a labelled button when exportName is set" updated to "Capture" (uses `roomlayoutCopy.capture`); `roomlayout.ts` copy value asserted literally `>Capture<`; `exportPng.test.ts` unchanged and green (file name logic untouched); `exportFailed` branch in `RoomMap.tsx` unchanged. |
| 4 | "Check out" stays in its slot (sidebar from lg, floating below lg); mobile (390 px) map control row has no overlap or wrap problem | `CheckinView.tsx` slot (l.26-31) and `CheckinButton` Check out button untouched (diff review). Row classes in `RoomMap.tsx`: `flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center`; below sm both buttons are full width and stacked (as Capture is today), from sm they sit side by side. Reviewer checks the class string and that the floating Check out (`fixed right-4 bottom-20`) is a separate fixed element, so the row adds no overlap. The floating button covers the right edge near the bottom of the viewport only; the row is in normal flow under the map. |
| 5 | Spec PRE-09 wording and `work/decisions.md` updated | `git diff docs/spec-v1.md work/decisions.md`: lines 1576 and 2479 amended; new row D169 quoting Ming. |
| 6 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- Local `pnpm dev` or staging, desktop and a 390 px window: check in, walk the character off its seat. "Back to my seat" and "Capture" sit side by side under the map (stacked and full width at 390 px, not covered by the floating Check out); "Back to my seat" walks the character back; "Capture" downloads `<room code>.png`; "Check out" is unchanged. After returning to the seat, "Back to my seat" disappears.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/RoomMap.tsx` | Add generic prop `mapActions?: ReactNode` (l.~151, after `exportName`); in `exportControl` (l.602-623) render it right after the Capture button inside the same row; row becomes `flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center`; row shown when `exportName !== undefined && !fitting` as today (actions only render inside this row); button text `roomlayoutCopy.capture`; update the l.151 doc comment | Slot for the check-in page; relabel | No |
| `src/ui/roomlayout/RoomMapSection.tsx` | Add `mapActions?: ReactNode` prop (Props l.17-40) and pass to `RoomMap` (l.103-119); update l.38 comment ("Capture") | Passes the slot through | No |
| `src/ui/checkin/CheckinPage.tsx` | Pass `mapActions` to `RoomMapSection` (l.501-518): the pixel "Back to my seat" `Button` (`aria-label={movementCopy.backToSeatLabel}`, text `movementCopy.backToSeat`, `onClick={backToSeat}`) only when the existing condition holds (`steer && showBackToSeat({ my, shownRoomId: roomId, checkoutShown: flow.button.action.kind === "checkout", away })`), else `undefined`; remove `onBackToSeat` from `<CheckinButton>` (l.528-541); add imports (`Button`, `movementCopy`) if not already present | Moves the control | No |
| `src/ui/checkin/CheckinButton.tsx` | Remove `onBackToSeat` prop, the Back button block (l.38-47) and the now-unused `movementCopy` import; drop the PRE-09 comment (l.12) | Control no longer lives in the Check out slot | No |
| `src/ui/copy/roomlayout.ts` | Rename `exportPng: "Export PNG"` (l.15) to `capture: "Capture"` (D36) | Relabel | No |
| `src/ui/roomlayout/RoomMap.test.tsx` | New regression test first; update "RoomMap export button" tests (l.225-252) to `roomlayoutCopy.capture` | Tests | No |
| `src/ui/roomlayout/RoomMapSection.test.tsx` | Update l.182 to `roomlayoutCopy.capture`; add pass-through test | Tests | No |
| `src/ui/checkin/CheckinButton.test.tsx` | Replace the "Back to my seat shows only beside Check out" test (l.44-54) with one asserting Check out renders no Back control; drop the `back` arg of `render` (l.6-20) | Tests follow the move | No |
| `docs/spec-v1.md` | l.1576: "...or with a "Back to my seat" control beside the map's Capture button that shows while they are away from it (OQ-122)."; l.2479: "...a "Back to my seat" control beside the map's Capture button while they are away from it..."; grep the spec for any other "Export PNG" mention and rename to "Capture" (SIM-116b text) | Spec amended per Ming's request | No |
| `work/decisions.md` | Append row D169 after D168 (l.175) | Record the decision | No |

Draft D169: `| D169 | 2026-12-08 | PRE-09 / OQ-122 amended: the "Back to my seat" control sits beside the map's Capture button under the room map (check-in only), not beside Check out; Check out stays in its slot. The map's "Export PNG" button is renamed "Capture" (same download). Show condition and handler are unchanged. Supersedes the placement in D152 and the label from SIM-116b. | Ming, 2026-12-08: "Nút back to my seat đặt kế bên nút export PNG. Nút export PNG đổi thành "Capture"." (Ming) |` (implementer checks D152's wording and adjusts "Supersedes").

No High path files are touched. Do not touch files outside this list without recording why in impl-log.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `RoomMap.test.tsx` › "map actions render next to Capture in the export row" (FIRST; regression) | `renderToStaticMarkup(<RoomMap ... exportName="A-101" mapActions={<button type="button">Back to my seat</button>} />)` with `loaded.on = true`: html contains `>Capture<` and `>Back to my seat<`, both inside the same row element (regex over the row container), "Back to my seat" after "Capture"; html does not contain "Export PNG". Fails on `main`. |
| `RoomMap.test.tsx` › "is a labelled button when exportName is set" (updated) | Capture button label, `type="button"`, no alert |
| `RoomMap.test.tsx` › "without mapActions the row holds only Capture" | No stray wrapper or text when the slot is empty |
| `RoomMap.test.tsx` › "map actions are absent without exportName, while fitting and while the atlas loads" | Slot lives in the export row, so it follows the same gating (`loaded.on = false`, no `exportName`) |
| `RoomMapSection.test.tsx` › "passes mapActions to RoomMap" | Pass-through (use the existing `seen` mock if it records props, else a static-markup check) |
| `RoomMapSection.test.tsx` › "export gating" (updated) | Uses `roomlayoutCopy.capture` |
| `CheckinButton.test.tsx` › "Check out slot never renders Back to my seat" | The control is gone from the Check out slot in every action kind |
| existing `move-input.test.ts` `showBackToSeat` tables | Show condition unchanged (no edit) |

CheckinPage has no component test; its condition wiring is unchanged and is reviewed in the diff.

## Approach
1. Write the regression test in `RoomMap.test.tsx` first; run it on current code and confirm it fails.
2. Rename the copy key to `capture: "Capture"`; update every use (`RoomMap.tsx`, tests).
3. Add `mapActions` to `RoomMap` and `RoomMapSection`; render inside the export row after Capture; keep `exportFailed` alert after the buttons. Keep RoomMap generic: it knows nothing about seats or steering.
4. In `CheckinPage`, build the Back button element under the unchanged condition and pass it as `mapActions`; remove the prop and block from `CheckinButton`. Back button keeps `variant="pixel"` as today; if `Button` has no `size="sm"` for `pixel`, use the default size and let the row align by `sm:items-center`. On mobile the row stacks full width: give the slot's button `className="w-full sm:w-auto"`.
5. Amend spec lines 1576 and 2479 and append D169.
6. Run all checks. Rules: R1 (ui imports only lib/ui; no server imports), D36 (copy in `src/ui/copy/`), R4 (nothing beyond this list).

## Specialist input used
None (fast lane, Size S, Gate none).

## Assumptions
- Chosen design: a generic `mapActions` ReactNode slot on `RoomMap` / `RoomMapSection`, rendered inside the existing export row. Consequence: the Back button shows only when the export row shows (`exportName` set and the map not fitting, i.e. after the fit pass at room open). Since "away" cannot happen before the fit finishes and the atlas loads, this is not a visible regression; noted so the reviewer does not flag it.
- The copy key is renamed (`exportPng` to `capture`) so the name does not lie; only `RoomMap.tsx` and two test files use it (grep above).
- "Back to my seat" stays a pixel-style button (as today) next to the tonal Capture button; Ming asked only for placement and label.
- Hotspots: `CheckinPage.tsx`, `RoomMap.tsx`, `docs/spec-v1.md` and `work/decisions.md` (append) may also be edited by other open tickets; I did not check the board for IN_PROGRESS/REVIEW tickets, so the orchestrator should expect a rebase on `work/decisions.md` (D169 numbering: last row is D168; renumber if another decision lands first).

## Blocking questions
None.

## Split proposal
None. Estimated change well under 150 lines.
