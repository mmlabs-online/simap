Status: READY

# Plan — SIM-220.2: SiLoteri winner moment on the map and the buying pose (GAM-04)

## Scope summary
Spec `docs/spec-v1.md` GAM-04 (line 3246–3249), *Winner moment*:
> When names are shown (OQ-265) and a winner's character is in that room, the character gets a short pixel confetti
> burst and a bubble "+1,234 cookies!"; with names hidden there is no character effect, only "1 winner" in the result
> bubble. … Reduced motion: no confetti and no count-up.

Ticket Scope: "`winnerSeats` (exact display-name match among room members; a name two present members share is
skipped), confetti one-shot per seat, prize bubble; buying pose via a `face` intent on the own move store."
SIM-220's `## Split proposal` (slice 2) lists the same pieces. SIM-219 deferred the buying pose here.

Ming's accepted default (batch 2026-12-16-4): the winner is found by exact display-name match among the room's
members; a name shared by two present members is skipped; no DTO change (`ResultDto.winners` stays `string[] | null`,
`src/lib/lottery/types.ts:46`; null while names are hidden).

Real code this builds on (all merged on `main`): `useKioskMoment` (`src/ui/gaming/useKioskMoment.ts`, gives
`KioskMoment { result, t0 }`, cleared at `momentEnd`), `kiosk-view.ts` (`ROLL_MS = 4000`, `MOMENT_MS = 10000`,
`momentPhase(m, serverMs, reduced)`: reduced puts the bubble at `t0`), `KioskDisplay`, `buyGate`
(`src/lib/lottery/panel.ts:33`), `CheckinPage.tsx:455-519` (`kioskMoment`, `lottery`, `kioskNear`, `ownTile`,
`moveHandle`, `bubbleText`, `presenceView`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | With names shown, the winner's character gets confetti and the prize bubble once; with names hidden, nothing reveals the winner. | `winner-moment.test.ts › winnerSeats: names shown, one present member with the name → { seatId: { cookies: prizePerTicket × occurrences } }`; `› winners null (names hidden) → {}`; `› winner not in the room → {}`; `› a name listed twice (two tickets) → cookies = 2 × prizePerTicket`; `› NFC vs NFD names match`; `› prizePerTicket 0 → {}`. `useWinnerPhase.test.ts › roll → bubble flips once at t0 + ROLL_MS; one draw id plays once; moment null → idle`. `SeatOverlay.test.tsx › a confetti entry renders one Confetti for that seat only, keyed by draw id`. `FollowTags.test.tsx › the same for a vacant (walking) seat`. `lottery.test.ts › kiosk.prize(1234) = "+1,234 cookies!"`. Local run (`pnpm seed:dev`, names shown, own member holds the winning ticket, draw due in 2 min): at draw time the bubble and a 1.2 s burst appear on the winner, once; with names hidden, only the kiosk bubble "1 winner". |
| 2 | Duplicate names never put the effect on the wrong person (test). | `winner-moment.test.ts › two present members share the winning name → skipped (no entry for either)`; `› the shared name and another unique winner → only the unique one`; `› one of the two same-name members is in another room (not in `members`) → matched to the only present one`; `› different case or trailing space ("an" vs "An") does not match (exact)`. |
| 3 | Reduced motion: no confetti, bubble only; the own character faces the kiosk while the Buy area is shown. | `CheckinPage` passes confetti only when not reduced: `winner-moment.test.ts › winnerEffects(…, reduced true) → bubbles present, confetti {}`; `globals.css` keyframes only inside `prefers-reduced-motion: no-preference` (CSS test pattern of `RoomMap.test.tsx:335-337`). Facing: `move-input.test.ts › dirToward`; `move.test.ts › face: a standing character at rest turns, rest.dir changes, walk null, no presence write; at the seat, walking, or walking out → ok and unchanged`; `ownMove.test.ts › face intent changes the pose with no onDestination call, no live-region text (also with reduced), and no said/saidN change`. Local run: stand beside the kiosk, open the panel with the Buy area shown: the character turns to the kiosk (also with "Emulate prefers-reduced-motion: reduce"). |

## Ming verification after merge
- Watch a real draw with two devices in the kiosk room, names shown on: the winner sees the burst and "+N cookies!" once; the other device sees the same on the winner.
- Buy tickets next to the kiosk: the character faces the kiosk while the Buy area is shown.

## Files to create / modify
No file matches a High path in `loop.config.md`.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/winner-moment.ts` (new) | `winnerSeats(result, members, seatIds)` → `Record<seatId, { cookies: number }>` (rule below); `confettiParticles(seed: string, n ≤ 24)` → `{ dx, dy, delay, colour }[]` (deterministic, §3 palette colours, `n` clamped to 24); `winnerEffects({ moment, phase, reduced, members, seatIds })` → `{ bubbles: Record<seatId, SeatBubble-like text>, confetti: Record<seatId, { drawId, seed }> }`, empty outside the bubble phase | Pure logic first (rule 6); AC1–AC3 | no |
| `src/lib/lottery/winner-moment.test.ts` (new) | Unit tests (table below) | R5 | no |
| `src/ui/gaming/useWinnerPhase.ts` (new) | `useWinnerPhase(moment, clock, reduced)` → `"roll" \| "bubble" \| null`. One `setTimeout` to `t0 + ROLL_MS` on the server clock (`serverNowMs`), none when reduced or already past; null when `moment` is null. Reuses `momentPhase` | The page has no tick; the winner bubble must start with the kiosk bubble | no |
| `src/ui/gaming/useWinnerPhase.test.ts` (new) | Hook test with fake timers (renderToStaticMarkup cannot run effects; use the test pattern of `src/ui/gaming/` hook tests if one exists, else extract the timer maths into a pure `phaseDelay(m, serverMs, reduced)` in `winner-moment.ts` and test that) | R5 | no |
| `src/ui/roomlayout/Confetti.tsx` (new) | One-shot burst: `aria-hidden`, `pointer-events-none`, about 20 square 3 px particles from `confettiParticles`, CSS animation about 1.2 s with `animation-fill-mode: forwards` (ends at opacity 0, so the mounted element never replays). Fixed screen-px box like `EmoteBadge` | Confetti component | no |
| `src/app/globals.css` | `@keyframes confetti-burst` and `.confetti-p` inside `@media (prefers-reduced-motion: no-preference)` (pattern of `emote-pop`, line 187–202). Without the media query the particles are `display: none` | Reduced motion (AC3), second guard besides the JS | no |
| `src/ui/roomlayout/SeatOverlay.tsx` | New optional prop `confetti?: Readonly<Record<string, { drawId: string }>>`; render `<Confetti key={`confetti:${seat.id}:${drawId}`}>` at the head anchor (`screenEdge(seat.spotX/headY)`) next to the emote block (line 430–466), same `always` and `placed` condition | Confetti follows a seated character | no |
| `src/ui/roomlayout/FollowTags.tsx` | `seats[].confetti?: { drawId: string }`; render a `data-follow-confetti` span like the emote one (line 108–125) and register it in `FollowEls.confetti` | Confetti follows an away or walking character (PRE-06) | no |
| `src/lib/sprites/follow.ts` | `FollowEls.confetti?: FollowEl \| null`; `applyFollow` puts it at the head point `p` (and hides it with the tag) | Same as above | no |
| `src/lib/sprites/follow.test.ts`, `src/ui/roomlayout/FollowTags.test.tsx`, `src/ui/roomlayout/SeatOverlay.test.tsx` | Add the cases in the table below | R5 | no |
| `src/ui/roomlayout/RoomMap.tsx` | `PresenceMapProps.confetti?: Readonly<Record<string, { drawId: string }>>`. Pass it to `SeatOverlay` (line 680–698) and into the `FollowTags` seats (line 711–720). Nothing else; the prize bubble rides the existing `bubbles` prop | Wiring | no |
| `src/lib/sprites/move-input.ts` | Add `{ kind: "face"; dir: Direction }` to `MoveIntent`; add `dirToward(from: Tile, to: Tile): Direction` (larger \|dx\| or \|dy\| wins; a tie turns vertically; same tile → `"s"`) | The `face` intent (ticket Scope) | no |
| `src/lib/sprites/move-input.test.ts` | `dirToward` cases | R5 | no |
| `src/lib/sprites/move.ts` | In `go` (line 160) handle `face` first: `walk?.mode === "out"` → refuse as today; a running walk, rest `seat`, or the same `dir` → `same()`; else `{ ...m, rest: { ...m.rest, dir } }` (stand or sit). Never builds a walk, never sets `held` or `latched`. The exhaustive `dest` ternary (line 176–186) must not see `face` | Buying pose | no |
| `src/lib/sprites/move.test.ts` | Face cases (table) | R5 | no |
| `src/ui/roomlayout/ownMove.ts` | In `intent` (line 207): `face` sets the motion with `set(...)` only. No `announce`, no `said`, no `say()` even under reduced motion, no `write()` (the server keeps no direction, so `onDestination` is never called) | Buying pose must not announce or write a position | no |
| `src/ui/roomlayout/ownMove.test.ts` | Face cases (table) | R5 | no |
| `src/ui/copy/lottery.ts` | `kiosk.prize(cookies)` → `+${cookies.toLocaleString("en-US")} cookies!` | D36 copy file | no |
| `src/ui/copy/lottery.test.ts` | `kiosk.prize` cases | R5 | no |
| `src/ui/checkin/CheckinPage.tsx` | (1) `const reduced = useReducedMotion()` (import from `../roomlayout/useReducedMotion`); (2) `const winnerPhase = useWinnerPhase(kioskMoment, lottery.snapshot?.clock ?? null, reduced)`; (3) `winnerEffects` memo keyed by moment id, phase, `memberKey`, reduced; (4) merge `effects.bubbles` over `bubbleText` (the prize bubble wins over a chat bubble while it shows); (5) `presenceView.confetti = effects.confetti`; (6) lift the panel `viewer` object (line 864–868) into a const used by both the panel and `buyGate`; (7) the facing effect (Approach step 5). About 40 lines | Wiring and the buying pose | no |

## Data model / migration
None.

## API contract
None. `GET /api/lottery` and `ResultDto` are unchanged. `winners` is still the list of display names, one entry per
winning ticket, and null while names are hidden (`src/server/lottery/state.ts:140-155`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `winner-moment.test.ts › winnerSeats: one match, two tickets under one name, prizePerTicket 0, winners null, empty winners, winner not present` | AC1 |
| `› two present members with the same name are both skipped; a unique winner beside them still matches` | AC2 |
| `› the same name held by one present member and one member not in the list matches the present one` | AC2, default accepted |
| `› exact match: case and surrounding spaces differ → no match; NFD "Bế" equals NFC "Bế" (both normalised)` | Domain focus (Vietnamese names) |
| `› members at seats outside `seatIds` are ignored (same filter as `bubbleSeats`)` | Parity with `emoteSeats` |
| `› confettiParticles: same seed → same output; length ≤ 24 even for n = 100; n 0 → []` | Deterministic, bounded |
| `› winnerEffects: roll phase → empty; bubble phase → bubble text "+1,234 cookies!" and confetti; reduced → bubble, confetti {}; phase null → empty; names hidden → empty` | AC1, AC3 |
| `› phaseDelay(m, serverMs, reduced): 4000 − elapsed; reduced → 0; past → 0` | Timer maths (if the hook is not tested directly) |
| `move-input.test.ts › dirToward: east, west, north, south, diagonal tie, same tile` | Facing |
| `move.test.ts › face turns a standing character (rest.dir changes, no walk)`; `› face at the seat is ok and unchanged`; `› face during a walk is ok and unchanged`; `› face during a walk-out is refused as today`; `› face on a sit rest turns the sit direction`; `› the same dir returns the same motion object` | Buying pose |
| `ownMove.test.ts › face: motion.rest.dir changes, onDestination not called, said and saidN unchanged, also with reduced true` | No write, no announcement |
| `SeatOverlay.test.tsx › confetti entry renders one burst at the seat, none for other seats; none without `tags="always"`` | AC1 |
| `FollowTags.test.tsx › a vacant seat with confetti renders data-follow-confetti` and `follow.test.ts › applyFollow positions the confetti at the head point and hides it without a point` | Away character |
| `src/ui/copy/lottery.test.ts › kiosk.prize: 5 → "+5 cookies!", 1234 → "+1,234 cookies!"` | Copy |
| A CSS guard test in `RoomMap.test.tsx` (or the existing CSS test): `confetti-burst` keyframes sit inside the `no-preference` media block | AC3 |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Approach
1. **Pure lib first** (`winner-moment.ts`, R1: lib imports lib only).
   - `winnerSeats(result, members, seatIds)`:
     - `result.winners === null` → `{}`; `prizePerTicket <= 0` → `{}`.
     - `names` = a map of NFC name → ticket count from `result.winners` (a name appears once per winning ticket, so a member with two winning tickets gets `2 × prizePerTicket`).
     - Group `members` (those whose `seatId` is in `seatIds`) by NFC `displayName`. A name with exactly one present member and a count in `names` gives `{ [seatId]: { cookies: count × prizePerTicket } }`. A name with two or more present members is skipped. No trimming, no case folding: "exact".
   - `winnerEffects` returns nothing unless phase is `"bubble"`; confetti is `{}` when `reduced`.
2. **Timing.** `useWinnerPhase` flips from roll to bubble at `t0 + ROLL_MS` on the server-corrected clock. The moment itself already ends at `momentEnd` (`useKioskMoment`), so the bubbles leave with it. The confetti is mounted at the flip, keyed by draw id, and its CSS animation runs once (1.2 s, fill forwards); re-renders never replay it. A viewer whose moment starts late (join mid-roll, SIM-220 rule) gets the flip at the same server time. A late viewer with no moment sees nothing on the characters.
3. **Wiring.** `CheckinPage` computes the effects only while `kioskHere`, from `kioskMoment` (so only viewers of the kiosk's room see it). `members` is the same list used for `bubbleText`. The prize bubble is merged into `bubbleText`, so `SeatOverlay` and `FollowTags` draw it with the existing bubble code (cloud, width, clamping), including for an away winner.
4. **Confetti draw.** `Confetti` is a small fixed-size span (not scaled by zoom, like `EmoteBadge`), z below name tags and bubbles. In `SeatOverlay` it uses the same `always`/`placed` gate as emotes (a present, tagged member). In `FollowTags` it follows the character's head point via `applyFollow`, so no React state per frame (same as the emote).
5. **Buying pose.**
   - In `CheckinPage`: `const gateShows = !!lottery.snapshot && buyGate(lottery.snapshot.state, viewer).show`. The Buy area shows when `lotteryOpen && kioskHere && gateShows` (matches `LotteryPanel` `OpenPanel` line 226).
   - `useEffect` on `[lotteryOpen, kioskHere, gateShows, kioskNear, kiosk?.tileX, kiosk?.tileY]`: when all hold and `ownTile.current` and `kiosk` exist, call `moveHandle.current?.intent({ kind: "face", dir: dirToward(roundTile(ownTile.current), { x: kiosk.tileX, y: kiosk.tileY }) })`. The handle exists only while steering, so a viewer or a super-admin does nothing.
   - The panel is a modal dialog, so the character cannot walk while it is open. Nothing restores the old direction afterwards (the next move sets it).
   - `go` ignores `face` at the seat rest (fixed seat pose), during a walk and while leaving; the effect re-runs on `kioskNear` and tile changes, so a character that arrives after the panel opened is turned once it stands still.
6. **Rules.** R1: `Confetti`, hooks and wiring import `@/lib/...` and UI modules only; `check:layers`. R3: no env. R4: stay in the file list. R6/PTS-10: client uses only DTO fields; winner names only from `results[0].winners` (null when hidden). R7: no endpoint touched. D36: copy in `src/ui/copy/lottery.ts`.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- **Prize amount.** `ResultDto` has no per-member prize. The bubble shows `prizePerTicket × (times the name appears in winners)`. This is exact when each winning ticket is a separate entry in `winners` (it is: `state.ts:145-151` returns one row per won ticket) and the name belongs to one present member. If the same name is also held by a member who is not in the room, that member's tickets are counted too and the number can be too high. This is an accepted edge of the "no DTO change" default; a `winnerMemberIds` field would remove it (follow-up).
- A winner who is present but with `prizePerTicket` 0 gets no effect.
- The effect needs the winner to be in `members` and at a seat of this room (same filter as emotes and bubbles). A winner who is checked out has no character, so nothing shows.
- With two winners sharing a name, neither gets the effect (default). The kiosk bubble still lists the names, as SIM-220 built it.
- The prize bubble replaces that seat's chat bubble for the window (bubble phase to moment end, about 6 s; under reduced motion about 10 s, same as the kiosk bubble).
- Buying pose: only the standing or sitting rest turns. A member at the own seat does not turn (the seat pose is fixed). The new direction is not sent to the server (no direction is stored), so other viewers do not see the turn. This matches the ticket: "buyer's character faces the kiosk" on the own map.
- **Hotspots.** `RoomMap.tsx`, `CheckinPage.tsx`, `SeatOverlay.tsx`, `src/ui/copy/lottery.ts`, `globals.css` are edited by other tickets of this chain/batch; expect a rebase. SIM-220 and SIM-219 are merged on `main`, so no open ticket edits `winner-moment.ts`, `Confetti.tsx`, `useWinnerPhase.ts`. I could not run `git`/`gh` here, so the orchestrator should confirm no other `IN_PROGRESS`/`REVIEW` ticket touches `move.ts`, `ownMove.ts`, `follow.ts` or `FollowTags.tsx`.
- Size: about 300 changed production lines plus about 250 test lines, within one cycle.

## Blocking questions
None.

## Split proposal
None.
