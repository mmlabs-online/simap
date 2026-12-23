Status: READY

# Plan — SIM-265.1: Match and result sheet for the two fighters (GAM-10, GAM-11)

**In short**
- One PR, client only: no endpoint, migration or High path. Predicted tier: Medium.
- It replaces SIM-265's placeholder ("The battle has started.") with the real match and result sheet.
- It builds on SIM-264 and SIM-265. **Neither is built yet**, so names and shapes come from their plans.
- Members see nothing until battles can be turned on in production, which is after SIM-267.

## Scope summary
From `docs/spec-v1.md` §6:
- **GAM-11** *Fighter's sheet*: "Both pets, HP as hearts with a number, the round, the countdown, three move buttons with what each beats, the opponent's state ("Choosing" or "Ready", never the move), the moves of past rounds, the pot, and **Give up**. The end shows the result and the cookies won, lost or returned."
- **GAM-11** *Updates*: "While the signal stream is down the two fighters' browsers poll every 2 s". SIM-265 builds the reader; this ticket uses it.
- **GAM-11** *Reduced motion and accessibility*: "moves and results appear as still icons and text, with no shaking or flashing [...] Moves differ by icon and word, not colour alone. The sheet is keyboard-operable (keys 1, 2, 3 choose while it has focus), announces each round's start and result once and not every second, and works at 390 px."
- **GAM-10** *Rounds*: "After a 5 s "Get ready", each round gives 8 s to choose, then 2 s to show both moves. [...] A choice is final".
- **GAM-10** *Give up*: "A fighter may give up after a confirmation; the opponent wins at once."
- **GAM-10** *Leaving*: "A fighter who comes back sees the running match and can go on."
- D236, D36 (copy files), PTS-11 (cookie wording).

## Acceptance criteria → verification
Unit tests run with `pnpm test`. There is no jsdom, so logic is pure functions or controllers with fake timers, and views are static markup.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The match sheet shows both pets, HP as hearts with a number, the round, the countdown, three moves with what each beats, "Choosing" or "Ready" for the opponent, past moves, the pot and **Give up** with a confirmation. | `src/lib/pet-battle/phase.test.ts`; `src/ui/pet-battle/MatchView.test.tsx`, `Hearts.test.tsx`; `play-flow.test.ts` *give up*. Demo `?state=ready`, `choose`, `chosen`, `reveal`, `give-up`. |
| 2 | The end shows the result and the cookies won, lost or returned; a fighter who reloads during a match returns to it. | `src/ui/pet-battle/ResultView.test.tsx`; `src/lib/pet-battle/sheet.test.ts` *resume*. Demo `?state=win`, `lose`, `draw`, `void`. |
| 3 | Keys 1, 2, 3 choose a move while the sheet has focus; each round's start and result are announced once; moves differ by icon and word; it works at 390 px and with reduced motion. | `src/lib/pet-battle/keys.test.ts`, `announce.test.ts`; `MatchView.test.tsx` *icon and word*, *no animation*. In the demo: click an empty part of the sheet, then press 1. Screenshots at 390 px and with reduced motion. |

## Ming verification after merge
Needs two signed-in members: a local run (`pnpm dev`) with battles turned on, or production after SIM-267.
1. Play a full match, one member on a real phone. Both see the same rounds and result, and the balances match the result.
2. Reload one browser during a round: the match comes back and the member can still choose.
3. Give up once: the other member sees the win at once.

## Files to create / modify
No file is on a High path.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/pet-battle/phase.ts` | Create (pure): `BattlePhase`, `phaseAt`, `roundResult` | AC 1, 2; one timing rule for the sheet and the map | No |
| `src/lib/pet-battle/keys.ts` | Create (pure): `moveForKey` | AC 3 | No |
| `src/lib/pet-battle/announce.ts` | Create (pure): `dueAnnouncements` | AC 3 | No |
| `src/lib/pet-battle/sheet.ts` | Extend `sheetFor` with `match` and `result`, resume of a live match, dismissed ids | AC 2 | No |
| `src/lib/icons.ts` | Add `bolt`, `favorite`, `shield`, `swords` in alphabetical order (`icons.test.ts:7` checks it) | Hearts and move icons | No |
| `src/ui/pet-battle/play-flow.ts` | Create: controller for choosing a move and giving up | AC 1, 3; testable outside React | No |
| `src/ui/pet-battle/battle-api.ts` | Only if SIM-265 did not: an optional abort signal on the moves and give-up calls | A hung request must not use up a round | No |
| `src/ui/pet-battle/usePetBattle.ts` | Use `play-flow`; open a live match once per id; remember dismissed ids | AC 2 | No |
| `src/ui/pet-battle/PetBattleHost.tsx` | Render the match and result; tick the clock; keys, focus and live region | AC 1 to 3 | No |
| `src/ui/pet-battle/MatchView.tsx` | Create: pure view of every running phase and the final reveal | AC 1 | No |
| `src/ui/pet-battle/ResultView.tsx` | Create: pure view | AC 2 | No |
| `src/ui/pet-battle/FighterCard.tsx` | Create: pet, name, HP, "Choosing" or "Ready" | AC 1 | No |
| `src/ui/pet-battle/Hearts.tsx`, `MoveIcon.tsx` | Create, in their own files so SIM-266 can import them without the sheet | AC 1, 3 | No |
| `src/ui/pet-battle/MoveButtons.tsx` | Create: the three buttons | AC 1, 3 | No |
| `src/ui/pet-battle/StakeViews.tsx` | Remove `StartedView` and its copy | Replaced | No |
| `src/ui/pet-battle/battle-fixtures.ts` | Add running and finished fixtures | Tests, demo | No |
| `src/ui/gaming/LotteryDialog.tsx` | Optional `onKeyDown`; when given, the inner wrapper (`:60`) gets it and `tabIndex={-1}`. On short screens the footer scrolls with the body | AC 3 (Approach 4) | No |
| `src/ui/gaming/useServerNow.ts` | Optional interval, default 1000 ms | 8 s rounds need 250 ms | No |
| `src/ui/copy/pet-battle.ts` | Add `moves`, `match`, `result`, `announce` | D36 | No |
| `src/app/dev/pet-battle/page.tsx`, `PetBattleDemo.tsx` | Add states `ready`, `choose`, `chosen`, `reveal`, `give-up`, `win`, `lose`, `draw`, `void` | Screenshots | No |
| Test files under **Tests to write** | Create or extend | R5 | No |
| `work/tickets/SIM-265.1/screenshots/*` | Add | UI PR rule in `CLAUDE.md` | No |

Not touched: `src/server/**`, `src/app/api/**`, `src/ui/checkin/**`, `src/ui/roomlayout/**`, `src/ui/gaming/GamingSettingsPage.tsx`.

## Data model / migration
None.

## API contract
No endpoint change. Used from SIM-264, as its plan defines them:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/pet-battles/[id]/moves` | `{round, move}` | `BattleAnswer`, also for the same choice again | 404; 409 `already_picked`, `round_closed` | fighter |
| POST | `/api/pet-battles/[id]/give-up` | no body | `BattleAnswer`, also when already finished | 404; 409 `challenge_gone` | fighter |
| GET | `/api/pet-battles/me`, `/api/pet-battles/[id]` | — | `MyBattleState`, `BattleAnswer` | 404 | fighter; read through SIM-265's hook |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/pet-battle/phase.test.ts` › *each row of the phase table, and the exact instant of each boundary* | AC 1, 2 |
| … › *a give-up after resolved rounds goes straight to the result*; *a late reload skips the final reveal* | AC 2 |
| … › *a spectator view gives the same phases* | SIM-266 |
| … › *roundResult*: all nine move pairs, one side missed, both missed | AC 1 |
| `src/lib/pet-battle/keys.test.ts` › *1, 2, 3 by key; `Digit` and `Numpad` codes as fallback; repeat, Ctrl, Alt, Meta and text inputs ignored; other keys give null* | AC 3 |
| `src/lib/pet-battle/announce.test.ts` › *start and result once each over repeated ticks and polls* | AC 3 |
| … › *result and next start due together come as one message*; *after a reload only the current state*; *several missed rounds announce only the latest*; *the end once* | AC 3 |
| `src/lib/pet-battle/sheet.test.ts` › extend *resume*: a running match on load opens the match; a dismissed one stays closed; a hidden match that ends opens its result once | AC 2 |
| … › extend *sheetFor*: accepted while waiting → match; **Done** closes for good | AC 2 |
| `src/ui/pet-battle/play-flow.test.ts` › *choose*: shows at once; a second choice in the round is ignored; refusal reverts; network error re-sends the same move; `already_picked` re-reads | AC 1, 3 |
| … › *`round_closed`*: round still open → sent once more; round over → message | AC 1 |
| … › *a pending move is dropped when the round changes* | AC 1 |
| … › *give up*: only after the confirmation; a lost answer is re-sent; nothing is sent on close, hide or `stop` | AC 1 |
| `src/ui/pet-battle/MatchView.test.tsx` › *pets, names, round, countdown, pot, past rounds newest first* | AC 1 |
| … › *"Choosing" and "Ready", and no opponent move before the round resolves* | AC 1, GAM-12 |
| … › *icon and word*: every move button has its icon, word, key number and what it beats; the chosen one has a check and "Your choice" | AC 3 |
| … › *unavailable moves use `aria-disabled`, never `disabled`*; *give-up question keeps the moves usable*; *no animation class or style* | AC 1, 3 |
| `src/ui/pet-battle/Hearts.test.tsx` › *3, 2, 1 and 0 HP: filled count, visible number, accessible name* | AC 1 |
| `src/ui/pet-battle/ResultView.test.tsx` › *win, loss, won by forfeit, lost by forfeit, draw, void; 1 cookie and 2 cookies* | AC 2 |
| `src/ui/copy/pet-battle.test.ts` › extend: *"Beats" lines match `BEATS`; 1 heart and 2 hearts* | AC 1 |
| `src/app/dev/pet-battle/page.test.tsx` (from SIM-265) stays green | Demo not in production |

## Approach
**1. Phases.** `phaseAt(battle: BattleView, serverMs: number): BattlePhase` uses server instants only.

| Status and time | `kind` |
|---|---|
| open | `open` |
| cancelled, expired | `ended` |
| running, before `round.opensAt`, `past` empty | `ready` |
| running, before `round.opensAt`, `past` not empty | `reveal` of `past.at(-1)`, `final: false` |
| running, from `opensAt`, before `deadlineAt` | `choose` |
| running, from `deadlineAt` | `resolving`, until the next read |
| finished, last round's `resolvedAt` equals `result.endedAt`, before `endedAt + SHOW_MS` | `reveal`, `final: true` |
| finished, otherwise | `result` |

- "Chosen" is not a phase: the view derives it from `yourMove` or the pending move. This keeps `phaseAt` usable for spectators.
- Checked in `match.ts`: a deciding round ends the match at its own `resolvedAt` (`:99`), while a give-up ends it at the time of the request (`:164`). The equality test tells the two apart.
- The next round opens at `resolvedAt + SHOW_MS` (`:50,103`), so the 2 s reveal needs no extra field.

**2. Choosing (`play-flow.ts`).**
- The tap shows as "Your choice" at once and the other buttons become unavailable.
- Each request is aborted after 4 s. On a network error, send the same move again while the round is open. This is safe: the same choice returns the first result.
- `already_picked`: re-read; the server's `yourMove` wins.
- `round_closed`: re-read. If the same round is still open on the server clock (a tap a little early), send once more. Otherwise show "Too late for this round."
- Every answer goes through SIM-265's `mergeBattle`.

**3. Give up.** A text button under the moves, at least 16 px away. Pressing it replaces only that button with the question, **Yes, give up** and **Keep fighting** (focused). Moves and keys 1 to 3 keep working. Escape closes the question first. If the match ends meanwhile, the result shows.

**4. Keys and focus.**
- `keydown` is handled on the dialog's inner wrapper, which gets `tabIndex={-1}`. Without it, a click on an empty part of the sheet moves focus to the page body and the keys stop. The attribute goes on the wrapper because HTML does not allow `tabindex` on `<dialog>`.
- Unavailable moves use `aria-disabled`: a focused button that becomes `disabled` can lose focus.
- When the content changes and the focused element is gone, focus the wrapper.
- 1 is Attack, 2 Guard, 3 Special (the `PET_MOVES` order).

**5. Announcements.** One polite live region stays mounted for the dialog's life. `dueAnnouncements` returns items keyed by match, round and type, and the host keeps the seen keys. The countdown has `role="timer"` and is not live. "Ready" is not announced.

**6. Opening, hiding, coming back.**
- A live match opens by itself once per match id after the `/me` read.
- X and Escape hide a running match; a scrim press is ignored. Nothing gives up automatically. SIM-265's "Return to your battle" chip brings it back.
- If a hidden match ends while the page is open, its result opens once, because battles send no notification (OQ-355).
- **Done**, X, Escape or a scrim press closes the result for good.

**7. Clock.** `useServerNow(clock, active, 250)` is called in `PetBattleHost`, never in `CheckinPage`, so ticks do not re-render the map. Seconds round up.

**8. Layout at 390 px.** Header, two fighter columns with truncated names, round with countdown and pot, last round, then a pinned footer with three equal move columns and **Give up**. Only past rounds scroll. Controls are at least 44 px high. At heights under 480 px the footer scrolls with the body.

**9. Motion.** The sheet has no animation, shake, flash or draining bar, so reduced motion needs no separate branch. The dialog's opening effect is already removed by `globals.css:359-367`.

**10. Copy.** The UX consult's texts for these states, with three choices:
- Win: "You won! You take the pot of 20 cookies." The API's `cookies` is net (+10), so only the pot is named.
- Loss: "You lost. You lose your stake of 10 cookies." A draw or void match says the stake was returned.
- `forfeit` covers giving up and two missed rounds, so both read "forfeited".

**11. Demo.** `/dev/pet-battle` gains the states listed under Files, with a fixed server time. Screenshots: choose, chosen, reveal, give-up, win, lose and draw; choose and reveal also at 390 px; one with reduced motion.

**Rules:** R1 (types and rules from `src/lib`, no server import), R4, R5, D36.

**Order of work:** phase, keys, announce → `sheet.ts` → play flow → icons, hearts, moves → views and copy → host → demo and screenshots.

### What SIM-266 can reuse
"Fixed" means the name is written in that ticket's plan. "Proposed" means this plan suggests it; the first implementer keeps it.

**From SIM-265**

| Name | File | Use on the map |
|---|---|---|
| `onBattle` (fixed), `refetch.battle` (fixed) | `useRoomEvents.ts`, `CheckinPage.tsx` | Already re-reads the room; add no second handler |
| `useRoomBattle` (fixed) | `src/ui/pet-battle/useRoomBattle.ts` | Room state for every viewer. Called once in `CheckinPage`; pass its result down. Return value proposed as `{ snapshot: { state, clock } \| null, status, refresh }`, like `useLotteryState` |
| `createBattleSync` (fixed), `mergeBattle` (fixed) | `battle-sync.ts`, `sheet.ts` | Used inside the hooks; no direct call needed |
| `arenaRect`, `ARENA_HEADROOM` (fixed) | `src/lib/sprites/arena.ts` | Arena tiles and headroom |
| `art.arena` → `list.arena` (fixed) | `src/lib/sprites/placement.ts` | Footprint box for label, pets and effects |
| `ArenaOverlay`, `presenceView.arena` with `lift` (fixed) | `ArenaOverlay.tsx`, `RoomMap.tsx` | Keeps the button clear of the challenge label; extend this prop |
| `PetFigure` (fixed) | `src/ui/pet-battle/PetFigure.tsx` | Sheets only. The map draws pets on its own canvas |
| `petBattleCopy.map` (fixed) | `src/ui/copy/pet-battle.ts` | Add the challenge label and result line here |
| `battle-fixtures.ts` (file fixed) | `src/ui/pet-battle/` | Proposed names: `roomBattleState`, `spectatorBattle`, `fighterBattle`, each taking overrides |
| `/dev/pet-battle` (fixed) | `src/app/dev/pet-battle/` | Add map states here; the production guard and its test exist |

**From SIM-265.1** (all fixed by this plan)

| Name | File | Use on the map |
|---|---|---|
| `phaseAt(battle, serverMs)`, `BattlePhase` | `src/lib/pet-battle/phase.ts` | When to show get ready, each reveal and the result; accepts `SpectatorBattle` |
| `roundResult(round)` | same | Who was hit, for how much, and who missed |
| `Hearts` (`hp`, `name`) | `src/ui/pet-battle/Hearts.tsx` | HP over the arena |
| `MoveIcon` (`move`, `size`) | `src/ui/pet-battle/MoveIcon.tsx` | Moves after a round resolves |
| `petBattleCopy.moves` | `src/ui/copy/pet-battle.ts` | Attack, Guard, Special |
| `useServerNow(clock, active, intervalMs)` | `src/ui/gaming/useServerNow.ts` | Map timing |
| Icons `bolt`, `favorite`, `shield`, `swords` | `src/lib/icons.ts` | No further icon work |

**Already in the code:** `ARENA_KEY`, `ARENA_FIGHTERS` (`arena.ts`), `BEATS`, `MAX_HP`, `MAX_ROUNDS` (`rules.ts`), `SHOW_MS` (`match.ts`), `clockFrom`, `serverNowMs` (`lottery/clock.ts`), `useReducedMotion`.

**SIM-266 builds itself:**
- drawing the pets on the arena and hiding them beside their owners
- move effects and the losing pet lying down
- the challenge label
- third-person texts ("Lan's Shiba wins!"); this ticket's outcome and result lines speak to a fighter ("You ...")

HP in an answer already includes the round being revealed. If the map should show the old HP until the hit lands, SIM-266 works it out from `past`.

## Specialist input used
Both consults are in `work/tickets/SIM-265/`.

**Frontend consult**
- Adopted: phase rules, `aria-disabled`, re-sending the same move, final reveal only for a deciding round, seeding announcements after a reload.
- Changed: keys keep working while the give-up question is open. `chosen` is not a phase.

**UX consult**
- Adopted: 390 px layout, pinned moves, inline give-up question, icons, hearts with a number, `Digit` and `Numpad` fallback, copy.
- Changed: the win text names the pot as the pot. No `motion-safe` gate is needed.

**Added here:** the focusable wrapper (Approach 4), the clock in the host (7), and opening the result of a hidden match (6).

## Assumptions
1. **SIM-264 and SIM-265 are not implemented.** Their plans are the contract. After both merge, compare the real names with this plan before coding, and update it if they differ.
2. SIM-265 mounts the host in all three returns of `CheckinPage`. This ticket relies on it: a fighter who checked out and reloads sees the welcome card.
3. A reload within 10 s after the end may show the result again. After that, `/me` no longer returns the match and nothing opens.
4. A hidden tab does not poll. It reads once when shown again, and missed rounds count as missed (GAM-10 *Leaving*).
5. A choice is final, so a wrong tap cannot be undone. Button spacing is the only guard.

**Hotspots:** SIM-266 edits `copy/pet-battle.ts`, `battle-fixtures.ts` and the demo too. Run it after this ticket. If SIM-266 must go first, `phase.ts`, `Hearts`, `MoveIcon`, the icons and the `useServerNow` interval move into it and leave this plan.

**Questions for Ming** (not blocking; the default applies if there is no answer)

| # | Question | Default |
|---|---|---|
| 1 | Does closing the sheet during a match only hide it, with the match going on? | Yes; only **Give up** ends it |
| 2 | If a hidden match ends while the page is open, should the result open by itself? | Yes, once |
| 3 | Should the winner's text name the whole pot (20 cookies for a stake of 10)? | Yes, as "the pot" |

## Blocking questions
None.

## Split proposal
None. I estimate 650 to 750 non-test lines, above the 400-line guide. A further cut would separate the match from its result, and a fighter would then see no end to a match.
