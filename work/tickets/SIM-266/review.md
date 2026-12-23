## Attempt 1 — 2026-12-23
Verdict: REWORK

One small fault: a spectator's screen reader can hear "Pet battle started" again in the same match, which impl-log says
cannot happen. A one-line fix was tried in a throwaway copy and works. Everything else that was probed holds. The plan's
"0.0% of frames over 20 ms" line cannot be proved on this machine (see VIS-05).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2867 files
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 2721 files, no violations
- `pnpm test`: exit 0, 1067 files passed, 1 skipped; 11582 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0; `/dev/pet-battle` and `/dev/roommap-busy` answer 404 and the build has no demo strings
- `pnpm test:db`: exit 0, 103 files, 1803 tests, on a throwaway local Postgres 16 (UTF-8)

### Acceptance criteria
- [x] 1. Open challenge with name, pet and stake — evidence: `arena-scene.test.ts`, `ArenaBoard.test.tsx` pass; browser probe;
  `open.png`, `390-open.png`.
- [x] 2. Both pets on the arena and not beside their owners — evidence: `arena-painters`, `depth`, `placement` tests pass;
  browser probe by painter ids, static draw list and `drawImage` calls, for bundled, 32 x 48, Butterfly and uploaded pets.
- [x] 3. Moves after the round resolves, loser lies down, both return — evidence: same tests; browser probe.
- [x] 4. No stake after the start — evidence: no 737 or 1474 in any DOM mutation, also with a fighter's read.
- [x] 5. Arena removed mid-match — evidence: probe, removed in the read and in the layout; pets back, map works.
- [ ] 6. Reduced motion, flashes, VIS-05 — icons and text, no animation and no flashing are met. The announcer planned under
  this criterion FAILED, see Issue 1. VIS-05: see below.

### Browser probe (Chromium, `next dev`, Strict Mode)
Own harness in a copy of the branch: real `RoomMap`, `useRoomBattle`, `createBattleApi`, with `fetch` answered in the page.
The copy only adds a page and a read-out of the painters and the draw list.
- Runs: spectator, fighter, reduced motion (both), clock one day ahead and behind, Butterfly (both motions), 32 x 48 pets,
  overlay `getContext` null (both motions). In each full run: older, late, hung and lost reads, failing reads, match gone,
  arena removed and back, room change, hidden and shown, motion toggled, overlay failing mid-match.
- No animation frame had a pet missing or doubled (room changes not sampled per frame). Heart buttons were on the right pets.
- Fighter walking (remote, own, both), asleep, away, without a seat, in the lobby: each pet drawn once and restored.
- Uploaded pet: a late sheet appears on the arena once. A sheet that never loads or answers 404 draws nothing on the arena,
  as beside the owner; the other pet and the board are fine.
- Fighters are told nothing. No move word before its round resolved.
- `main` against branch: draw list and render counts the same without an arena, and with an idle arena; the only DOM
  difference is the empty announcer when a room has an arena.
- 390 px: no page scroll, no text cut except names. Contrast at least 7.6:1 in both themes. **Accept** never overlaps the
  open board (32 combinations of room, position and zoom 0.5 to 3).
- Effects switch on and off once per reveal. In a quiet room there are no repaints while hidden or with reduced motion.

### The small orange pet in `zoom-06.png`
Not a duplicate. It is Nguyễn Thu Hà's own pet: `MapDemo.tsx` gives her `pet.shiba`, the same as Minh's.
- During the match the pet painters are `arena:left` (black cat), `arena:right` (shiba) and `pet:s-ha` (shiba). With idle
  animation off, `s-ha`'s shiba is the only pet in the static draw list.
- The same at zoom 0.6 and 1, idle animation on and off. Before the match `pet:s-minh` is there; during it, it is not.
- The other shots use the small room, where her pet's tile is behind Minh's desk. Below zoom 1 the demo uses a larger room.

### VIS-05
Production builds of `main` and the branch (demo gate opened in the copies), 1600 x 1000, seeded walks, interleaved runs of
14 s, nothing else running. Medians per frame:

| Zoom, page | Runs | Script ms | Main-thread task ms | rAF p95 ms | Overlay repaints | Over 20 ms, each run (%) |
|---|---|---|---|---|---|---|
| 1x main | 5 | 3.39 | 12.62 | 4.7 | 1.00 | 0 0 0 1.2 1.32 |
| 1x branch, no match | 5 | 3.21 | 12.43 | 4.5 | 1.00 | 0.24 0 0 0.96 0.6 |
| 1x branch, match | 5 | 3.22 | 12.22 | 4.4 | 1.01 | 0.24 0 0 0 0.12 |
| 2x main | 5 | 3.28 | 36.97 | 5.1 | 1.01 | 97 to 100 |
| 2x branch, match | 5 | 3.16 | 34.75 | 4.1 | 1.03 | 98 to 100 |
| 1x arena placed, no match | 7 | 3.47 | 12.50 | 4.9 | 1.00 | 0.24 4.86 0 0.12 0.12 0 0 |
| 1x same room, match | 7 | 3.40 | 12.66 | 4.8 | 1.01 | 0.12 0.6 0 0 1.2 0 0 |

- "0.0% over 20 ms in every reading": **not provable here**. As written it was not reached: 5 of 12 match runs were above 0,
  but so were 2 of 5 on `main` and 4 of 7 in the same room without a match.
- p50 16.7 ms at 1x: **met**. 2x p50 33.3 against 33.4 on `main`: **met**.
- Cost of the match: too small to measure (task time +0.16 ms a frame, well inside the spread between runs).
- Quiet room with a Butterfly: 11 to 12 repaints a second with a match, 11 to 14 without. Above 8 because the wing clock and
  the idle clock are separate; this is not new.
- The spec's own wording ("a busy room stays smooth") is supported. The 0.0% line needs a real device; the PR must say so.

### Size and the out-of-plan file
- Non-test lines: +956 product, +456 demo and fixtures. Product code is about 50% over the 550 to 650 planned. The files map
  to the plan and nothing unused was found, so this is not a blocker; the PR should state it.
- `useRoomBattle.ts`: justified. It only adds `snapshot` with the clock it used to drop; `state` is unchanged. Without it the
  map would need a second read, which the plan forbids.

### Issues
#### Issue 1 — 🔴 blocker — accessibility, impl-log mismatch
- **Where**: `src/ui/roomlayout/ArenaBoard.tsx:197` (`ArenaAnnouncer`)
- **Expected**: opened, started and result are said once each (plan, Approach 6). impl-log: "Each event of a match is said once
  even if the match leaves the answer and returns."
- **Actual**: `said` stays in state while the match is gone. The text becomes empty, and when the same match returns `stillTrue`
  is true again and the polite region is filled again. Seen in the browser when the arena is removed and put back, and when a
  page is offline past `STALE_MS` and reconnects mid-match. The unit test (`arena-scene.test.ts:246`) checks `announceStep`
  only, so it cannot see this.
- **Fix instruction**: drop an outdated announcement instead of keeping it: replace `if (step.said) setSaid(step.said);` with
  `setSaid((cur) => step.said ?? (stillTrue(cur, scene) ? cur : null));`. Better, put that rule in a pure function in
  `arena-scene.ts` and test the sequence match, null, same match: the spoken text must stay empty the second time. With this
  line in the copy, both cases said it once, and opened, started and result were still each said.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- `arenaBoardRect` reserves room for the button only while there is one. When a match ends, **Battle** returns for a near
  member, so with 96 to 143 px above the arena the board jumps from above to below as the result appears. In a 10 x 9 room at zoom
  0.6 to 0.8 the button then covers part of the result.
- With a long challenger name the pet's name on the open board shrinks to a letter or two ("P..").
- Giving Hà a different pet in `MapDemo.tsx` would avoid the question about `zoom-06.png`.

### Follow-ups (out of scope)
- `Ming verification after merge` (plan): two members and a spectator; one match on a real phone; an Admin removing the arena
  mid-match. Add: frame times of `/dev/roommap-busy?battle=1` on a real device.
- A fighter's pet in another room during the match (plan question 1).
