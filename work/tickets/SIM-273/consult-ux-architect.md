# SIM-273 UX consult

## Findings
- **The HP before the hit cannot be derived from the current scene.** `damage` is the raw `roundDamage`, but HP clamps at 0 (`rules.ts:53`). Special beating Guard on 1 HP gives `hp 0` and `damage 2`, so `hp + damage` would show 2 hearts before the hit. `MatchScene` carries only `last`.
- **The scene already holds the final state at t=0 of the reveal.** `fighters.hp` is the new HP, and the board prints "-1" at once (`ArenaBoard.tsx:89`).
- **The final hit already has its own reveal.** The `phase.final` reveal lasts 2 s with `result: null`, then the result phase sets `loser` and the pet lies down. Give up has no reveal.
- **Canvas hearts would be unreadable on phones.** At zoom 0.4 a 7 px room heart is about 3 css px, and DOM name tags would cover it.
- **The fighters are close at small zoom.** Their centres are 48 room px apart, which is 19 css px at 0.4.
- **Name tags already treat the board as an obstacle** (`RoomMap.tsx:972`). M-266 is the case where a tag has no free place. The board has no z-index and tags are `z-10`.
- **The scroll frame is already `isolate`** (`RoomMap.tsx:856`). Raising the board therefore cannot cover the zoom stepper or the top-right controls.

## Recommendations

### 1. Timeline (AC1, AC4)
Make every position a pure function of `elapsed = now - t0`, with `t0 = resolvedAt`, as today. A late viewer then lands mid-sequence or on the end state, and nothing replays. Distances are whole room px.

| ms | What happens |
|---|---|
| 0 | Board shows both moves. Pets at rest, hearts show the old HP. |
| 0-300 | Wind-up. Attack pulls back 3 px. Special pulls back 5 px and its star appears, small or still. Guard shows its arc. |
| 300-650 | Lunge: one attacker moves 16 px, two move 8 px each. Walk frames 1-3, about 90 ms each. |
| 650-750 | Contact hold. |
| 700 | **Hit:** hearts change, floater appears, "-N" appears on the board, the beaten move's shape is removed. |
| 750-1000 | Loser of the round recoils 4 px (1 damage) or 8 px (2 damage), still facing the opponent. Attacker returns (750-1050). |
| 1000-1300 | Recoiled pet walks back. |
| 700-1500 | "-1" or "-2" rises 8 css px, then is gone. |
| 1500-2000 | Rest, new hearts. |

A 50 ms step for `arenaFrameKey` is enough.

**Move pairs** (challenger on the left / opponent on the right):

| Pair | Who moves | Who is hit |
|---|---|---|
| Attack / Attack | both lunge 8, meet, step back | nobody, "No damage" |
| Guard / Guard | neither, both arcs | nobody |
| Special / Special | both crouch, lunge 8, meet, step back | nobody |
| Attack / Guard | left lunges into the arc; right stays | left recoils 4, -1 |
| Guard / Attack | mirror | right, -1 |
| Attack / Special | left lunges; right never leaves its crouch | right recoils 4, -1 |
| Special / Attack | mirror | left, -1 |
| Special / Guard | left crouches and lunges; the arc disappears at contact | right recoils 8, -2 |
| Guard / Special | mirror | left, -2 |
| Missed / Attack or Special | chooser lunges 16; misser stands still with no shape | misser, -1 |
| Missed / Guard | guard shoves forward 8 with its arc (a miss costs 1 HP whatever the other move is, so someone must visibly do it) | misser, -1 |
| Missed / Missed | nothing | nobody, "No choice" twice |

- **No violence, no flashing:** no white or red tint, screen shake, blinking, stars over the loser or blood. Each shape appears once and disappears once, far below 3 flashes a second.
- **HP before the hit:** add `hpBefore` to each contestant in `arenaScene`, computed from all past rounds except the last, clamped at 0. Test Special on 1 HP.
- **Floater number:** show hearts actually lost (`hpBefore - hp`) on both floater and board, so "-2" never accompanies one heart.

### 2. Hearts (AC2)
- **Draw them in a DOM layer at fixed css sizes**, placed with `screenRect`. Then they never become too small, and no number fallback is needed on the board.
- **Art:** 9x8 pixel heart (SVG, `crispEdges`), 1 px between hearts. Scale by whole numbers: ×1 below zoom 1.5, ×2 from 1.5, ×3 from 2.5. A group is 29x8 at ×1.
- **Contrast:** each group sits on a `bg-surface` pill with 2 px padding and a 1 px `text-primary` border, about 33x14. Hearts are ink (`text-primary`), so they do not depend on the teal mat, the ropes or the floor.
- **Full and empty:** full is solid; lost is a 1 px outline with a hollow interior. A lost heart never disappears, and colour carries nothing.
- **Position:** pill bottom at `screenY(rect.y - 10)`, one fixed line for both pets. This clears a hovering 32x48 flier (top at -9) and does not jump with pet size.
- **Small zoom:** centre each group on its pet, but keep at least 3 css px from the arena's mid line: the left group grows leftwards, the right one rightwards. They then cannot overlap at 0.4, and overhang the arena there.
- **Top wall:** clamp the top to 0, even if it then overlaps a tall pet's head.
- **Board and tags:** `arenaBoardRect` must treat the hearts' top as the arena's top, for both `above` and `lift`. Otherwise they collide, mostly at small zoom. Add the two pills to the SeatOverlay obstacles.
- **Floater:** 12 px bold ink on paper, on the outer side of the pet. It rises from mid-pet to just under the hearts, so it never reaches the board.
- **Hit timing:** use a CSS `animation-delay` of `700 - elapsed` (negative when late), so there are no per-frame React renders (AC6).
- **Naming:** use `ArenaHearts`; `PetHearts` already exists for petting.

### 3. Board (AC3, AC4)
Width stays 200, `ARENA_BOARD_H.match` goes from 92 to **56**, open stays 28. Three fixed rows: names 16, moves 20, status 16, plus the border. Names are `truncate` in two columns of about 95 px, so they stay legible.

| Phase | Row 2 (per column) | Row 3 |
|---|---|---|
| ready | empty | Get ready! |
| choose, round 1 | empty | Round 1 · Choosing |
| choose, later | "Last: [icon] Attack", secondary colour, no -N | Round 3 · Choosing |
| reveal | [icon] Attack, then "-1" from 700 ms | Round 2 (· No damage) |
| result, win | last moves and -N | Lan's Black cat wins! |
| forfeit | full width: "Minh forfeited." | Lan's Black cat wins! |
| draw | last moves | It's a draw! |
| void | last moves | Battle called off |

- The "Last: Round N" second status line goes; "Last:" moves into row 2.
- The result line appears at 2000 ms (result phase), so it never gets ahead of the final hit.

### 4. Reduced motion (AC5)
- At t=0: new hearts, moves and "-N", with no delay.
- No wind-up, lunge, recoil or floater, and no walk-frame cycling.
- Move shapes stand still at their end position for the reveal, as today.
- Fliers stay on a still frame. The loser still switches to `sleep` at the result.
- Disable the CSS delays under `prefers-reduced-motion`.

### 5. Name tags (M-266)
**Recommend the board above the tags:** `z-20` on the board and the hearts layer. Hovered tags are also `z-20` and later in the DOM, so they still win.
- **Cost:** about one class each plus a test. A name behind the board is hidden for the length of the match, at most about 2 minutes including the result. Clicks still pass through (`pointer-events-none`).
- **Not covered:** speech and cheer bubbles (`z-30`) can still cover the result line for a moment.
- **Alternative (tags kept off the board):** tags already try to. Guaranteeing it means changing the placement algorithm to move tags far from their owners or hide them, which costs much more and risks other tag layouts.

### 6. Final hit and loser (AC1, AC4)
- Play the last hit like any other: all hearts empty at 700 ms, recoil, back to standing by 1300.
- At 2000 ms the result phase switches the loser to `sleep`, with a plain frame change (no fall, fade or effect), and the board shows the winner line.
- A late viewer sees the loser lying with three empty hearts. A forfeit, round-10 or give-up loser may lie down with hearts left, which is correct.
- The winner does nothing (idle bouncing is out of scope).

## Risks
- **Late arrival is the normal case.** Signal plus re-read takes some time, so the wind-up is often skipped. With 2 s polling (stream down), many viewers see only the end state. AC4 allows this.
- **Small zoom:** at 0.4 a 16 px lunge is about 6 css px and a 4 px recoil under 2. Hearts, floater and board carry the meaning there.
- **Sprite overlap:** a lunging 32 px pet touches a large defender, so check this with `pets-large`.
- **Top-edge arena:** board below and hearts clamped is the tightest layout; screenshot it at 0.4 and 1.

## Open questions (for Ming)
1. M-266: may the board cover name tags while a match is on? Recommended: yes.
2. On 1 HP, should Special against Guard read "-1" (hearts lost, recommended) or "-2" (rule damage)? Check what the fighters' sheet shows, for consistency.
