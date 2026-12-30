# Consult: ux-architect (SIM-304)

**Findings**
1. The sheet is a native modal (`XidachHost` → `LotteryDialog`, `showModal`). A phone member will barely see the walk, and RoomMap's live region outside the dialog is inert, so arrival would not be heard.
2. A move from the server goes through `applyRemote` (`ownMove.ts`), silently. A displaced member gets no reason.
3. Controls: `mapActions` wraps beside Capture; zoom overlays bottom-left; the xì dách chip is fixed bottom-centre.
4. In `large-reveal-2x.png`, side names sit outward of the chairs and the state label is just above the top chairs. A centred seated tag on a side chair would reach the cards; a top tag with a status pill can hit the label.
5. `OFFERED_XIDACH_TABLE` still offers the old table.

**Recommendations**
- **Button (AC3, AC7):** Capture, Back to my seat, **Back to my chair** (`aria-label` "Walk back to my chair"), status, emotes; same desktop and 390 px, wrapping. Show it in lobbies too (no seat button there). Zoom, chips and overlays stay put. When it disappears after a press, focus the map.
- **After a bet (AC1, AC2):** don't delay, close the sheet, pan or add a toast. Announce "You are at the xì dách table" from inside the sheet if open, otherwise from the map, never both (AC6). It replaces "You are in the room", also for click and arrow arrival; never on reload or another tab's move.
- **Others' chairs (AC4):** show the GAM-16 string in the existing `role="status"` notice under the map; clear on the next action; re-announce on repeat. Arrows just block.
- **No path:** cue on the chair, label "Can't reach your chair", for the automatic walk, click and button. The button stays.
- **Displaced:** "A player in the new round has this chair, so you stood up." Same notice, once, only when the new snapshot shows that chair is another player's (not for another tab's walk).
- **Names (AC5):** seated tags use the place-name box's max width and horizontal anchor (side chairs grow outward), top above, lower below; status pill stacks away from the table. Place name and character tag never both show. State label or Open/Join moves above the tallest top tag. `title` gives the full name; the table list is the keyboard and screen-reader route. Below zoom 0.5, hide both kinds.
- **Order:** map, Capture, the two Back buttons, status, emotes. No chair tab stops.
- **Admin:** flip the constant; the palette then shows only the large set, and the existing Gaming hint (`tables.small`) appears. Append "It cannot be placed again once removed." Change the limit error (`roomlayout.ts`, `api.ts`) to "A room can have only one xì dách table. Remove the one that is there first." Keep the existing banker-chair warning.

**Risks**
- Client-inferred displacement depends on whether the position or the round update arrives first; wait for the snapshot.
- Lower tags and pills extend below the 7 x 5 footprint; check a set against the bottom wall.
- Test tag boxes with status pills, the reveal label and zoom 0.5, not just bare names.
- Removing an old table mid-round triggers GAM-13 *Stopping*.
- SIM-295, SIM-298 and SIM-299 touch the same map code.

**Open questions for Ming**
1. Tell a displaced member why (copy beyond the spec)? Default: yes.
2. A player clicking another player's chair reads "Open or join a round", which is wrong for them. Add "That chair is another player's."? Default: yes, as a small spec amendment; spectators keep the spec text.

Sources are `/home/user/simap/src/ui/xidach/XidachHost.tsx`, `/home/user/simap/src/ui/roomlayout/ownMove.ts`, `/home/user/simap/src/lib/sprites/xidach.ts` and `/home/user/simap/src/ui/copy/xidach.ts`. This was read from code and screenshots; nothing was run.
