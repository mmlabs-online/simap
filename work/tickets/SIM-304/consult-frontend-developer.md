# Consult: frontend-developer (SIM-304)

**SIM-304 frontend consult (read-only).** Size stays M, at its upper end. It does not hold if SIM-303 ships without the chair sit spots.

## Findings
1. **Trigger:** `flow.onShow` cannot start the walk, because it is skipped once the sheet is closed (`src/ui/xidach/round-flow.ts:217,276`). Acceptance happens at :210, :239, :270 and :292. It must not fire at :205 (cancelled meanwhile) or for an empty round about to be withdrawn (:218, :243). A lost answer recovered by the retry timer (:146) has no caller.
2. **No chairs yet:** `SIT_RULES` has no large set (`src/lib/sprites/sit-spots.ts:20`), so chairs are blocked. Their facings come from `XIDACH_CHAIRS` (`xidach.ts:23`), not the footprint-edge rule.
3. **Own chair "taken":** a leftover sitter's position stays in `takenSitSpots` (`CheckinPage.tsx:525`), so the owner's automatic walk would be refused locally.
4. **Refused write:** only `spot_taken` and asks reach the map (`position-answers.ts:14-18`). On `not_your_chair` the character stays drawn on the chair while the server does not hold it.
5. **Lost write:** clicking the chair again sends nothing, as the destination is unchanged (`ownMove.ts:138,263`), and "away" controls stay wrong. The spec's "may go later" fails.
6. **Layering:** cards are a canvas under `WalkLayer` (`XidachCards.tsx:33`). Real sitters are walk-layer characters, so hats and pets paint over cards; the seven-seated demo's still sitters do not prove otherwise. Lower card boxes start at y 90 (`table-art.ts:49-50`), just above the lower chairs.
7. **Lower tags:** `cards` moves a tag below only when it would overlap a card (`follow.ts:134`), and no boxes exist without a round (`RoomMap.tsx:993`). The spec wants below, always. The pill then sits between feet and tag, which is fine.
8. **Long names:** follow tags have no truncation, hover or focus (`FollowTags.tsx:65-91`). Swapping the place name for one loses "shortened, full on hover or focus".
9. **Modal sheet:** the sheet is a modal dialog (`XidachHost.tsx:247`) and is open when the walk runs. The map's live region (`RoomMap.tsx:1393`) is then inert, so the announcement is probably lost.
10. The unreachable cue is set only by click paths; `handle.intent` (`RoomMap.tsx:537`) shows none.

## Recommendations
**Walk (AC1, AC2)**
- Add `onAccepted(round)` to the flow, separate from `onShow`, deduped by round id in a ref, covering re-sends and `findLost` recovery while a request of this tab is pending. Never derive it from `followed` or the room read.
- Add `MoveHandle.toChair(tile)`: a `sit` intent that ignores `taken` for that tile and cues on no path. `moveTo` already re-routes a running walk (`move.ts:241`).
- Skip it unless the shown room is the round's room and the member can steer. No deferred retry.
- On `not_your_chair`, add it to `NO_REPEAT` (`usePositions.ts:43`) and move the character off the chair with the GAM-16 text.
- Let an explicit click or **Back to my chair** re-send even when the destination is unchanged.

**Chairs and controls (AC3, AC4)**
- Put the pure chair and owner helper in `src/lib`, shared with SIM-303.
- Other chairs: block them in the client's taken set for arrows and fallbacks. For clicks, check before `clickAction` and show and say "Chairs are for players...", not the bare cue. Exempt the chair the viewer already sits on.
- After the reveal, every chair counts as not theirs; use the same cut-off as the server.
- **Back to my chair:** in a live round, checked in here, not resting on or walking to the chair. Do not reuse `showBackToSeat` (`move-input.ts:148`), which needs a seat; lobby members need the button too.

**Names, tags, layers (AC5)**
- Drop a place name only when that participant (member id, not just any sitter) rests on the chair. This also stops the name swallowing the chair click. While they are away, hit-test name against chair: the pill takes the pointer (`XidachNames.tsx:62`) and must not overlap the own chair.
- Give chair rests a `below` flag in `follow.ts`, and a truncated, hoverable tag. Decide whether focus is needed, since tags are `aria-hidden`.
- Test character, hat, pet and pill boxes against `cardBoxes`. If a tall hat overlaps, erase the card areas from walk-layer pixels for chair rests only, or move the lower boxes.
- Upper and side tags stay above the head. Test them at 0.3 to 0.5 zoom; SIM-302.1 saw 4-5 px overlap at 0.4.
- Pets: `restTiles` uses free tiles only, so never the top. Check the `OVERLAP_DX` fallback beside furniture or a wall.

**Displaced member, reduced motion, phone (AC6, AC7)**
- Displaced: `adoptRemote` should walk them beside the chair, or reset them to their seat (a jump, no walk). Test both, plus the owner arriving before the old sitter's position updates.
- `skip`/reduced motion already places the character. Add a chair variant to `restLabel`/`say`, once per arrival. Speak it inside the open sheet, or hold it until the sheet closes.
- At 390 px, `mapActions` sits in a `flex-wrap` row, so both buttons should fit. Verify with Capture and the status picker. The camera follows the walker, so check the whole set can still be panned.

**Flag flip**
Set `OFFERED_XIDACH_TABLE` to the large key (`xidach.ts:13`). Five tests to update:
- `xidach.test.ts:38`
- `palette.test.ts:86` (default argument)
- `palette.test.ts:277`
- `XidachSection.test.tsx:79`
- `layout.db.test.ts:972` (plus the "shipped" label at :943)

**Files**
- `round-flow.ts`, `useXidach.ts`, `CheckinPage.tsx`, `usePositions.ts`, `position-answers.ts`
- `RoomMap.tsx`, `ownMove.ts`, `WalkLayer.tsx` or `paint.ts` (only if masking is needed), `FollowTags.tsx`, `XidachHost.tsx`
- `follow.ts`, `move.ts`, `move-input.ts`, `name-places.ts`, `xidach.ts`, copy files, the dev xidach demo

**Test cases**
- Open and bet accepted; re-send; recovered answer; sheet closed in flight.
- Refused bet; reload; second tab; followed state; other room shown.
- Running walk re-routed; no path; held chair; `not_your_chair`; lost write then click.
- Other chair by click and arrow; after the round ends; old table.
- Lobby member; reduced motion with one announcement; tag, pet and hat boxes.

**Screenshots and GIF**
- GIF of bet, walk, sit on the real `RoomMap`.
- Seven seated with long names, five cards and tall hats at 0.5x, 1x and 2x.
- 390 px with both buttons; refused-chair text; participant away with name at the place; displaced member.
- Two browsers at first release.

## Risks
- SIM-304 makes the set placeable, so it must not release before SIM-303.
- The SIM-295 and SIM-299 lines of work edit the same map files; build one at a time.
- A real screen reader and phone have not been checked.

## Open questions
1. Does SIM-303's plan add the chair sit spots to `walkGrid`, expose the chair mapping from `src/lib`, and define "reveal over"?
2. "Refused or lost: the character stays": seated locally, or moved back? I suggest moved off on a refusal, and left in place on a lost write with re-send on click.
3. If the sheet covers the walk on phones, is that acceptable? I suggest yes, keeping the sheet as it is.
