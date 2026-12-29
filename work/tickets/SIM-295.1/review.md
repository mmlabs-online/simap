## Attempt 1 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0
- `pnpm typecheck && pnpm check:layers`: exit 0; 3003 files, no violations
- `pnpm test` (alone): 1182 files passed, 1 skipped; 13041 tests passed, 7 skipped
- `pnpm build`: exit 0; `check:dev-bundle`: no dev-token strings
- `pnpm demo:tug`: exit 0
- `pnpm test:db`: not run (`src/server` untouched)

The numbers match impl-log.md.

**Method.** A copy of the branch outside the repo, with `TUG_AVAILABLE` on and a temporary page, rendered the real
`CheckinPage` over a stubbed `apiFetch` and signal stream (Chromium, `next dev`). So `CheckinPageInner`'s wiring was run,
not only read. No product file was changed.

### Acceptance criteria
- [x] Play only for the near member, on the nearest free machine: `map-scene.test.ts`, `RoomMap.tug.test.tsx`; on the
  real page the button moved along three machines side by side with the arrows; none for a super admin.
- [x] Busy offers no Play, it moves or goes: machine taken under the focused button: moved to the next one and kept the
  focus; all busy: gone, focus on the map.
- [x] Nothing on the map or in another room ends a match or loses a result: during one match on the real page: changed
  session object, room change, check-out (welcome card), failing room list and presence, room change back. The match ran
  on and its result showed. Result with a 503 server: sheet closed while sending, room changed and back, **Play** showed
  the same result, one start in total. The start body has the six keys, the machine's own tile and the shown room.
- [x] Focus after closing: on **Play** after Done and Escape; on the map after Leave, and the arrows walk.
- [x] Nothing while the game is off: branch against `origin/main` on the same page, `TUG_AVAILABLE` false, with and
  without machines: no tug request, 5 sprite requests on both, the same map markup length, no dialog or button. Commits:
  30 on both with machines; without, 28 and 31 (branch), 30 and 32 (`main`), which is run-to-run noise.

Also played: a whole won match by touch at 390 px and a whole lost match by keyboard at 1280 px, both from the map. No
page error.

### Issues
#### Issue 1 — 🔴 blocker — **Play** can lie exactly on top of the kiosk's **Buy** button
- **Where**: `src/lib/sprites/tug-board.ts`, `liftAbove` and `tugButtonAt`; used in `RoomMap.tsx` ("**Play** stays off
  what the other things hold").
- **Expected**: Play stays off the boxes in `avoid` (plan step 4). A member near both the kiosk and a machine can use both.
- **Actual**: the button only moves up, and stops at the map's top although it still overlaps. At 390 px and the fit zoom
  (0.6 for a room 16 tiles wide):
  | Layout | Buy | Play | Buy covered |
  |---|---|---|---|
  | Kiosk (1,3), machine (1,5), member (1,4) | 7,0 64x44 | 7,0 64x44 | 100 % |
  | Kiosk (1,1), machine (3,1) beside it, member (3,2) | 7,0 | 45,0 | 41 % |
  | Machine (1,1), arena (3,1): **Battle**, drawn over Play | 51,0 72x44 | 7,0 | 28 % of Battle's box |

  In the first case Buy cannot be seen, 0 of 176 sampled points reach it, and a tap on it opens the tug-of-war sheet.
  Without the lift the two overlapped by about 4 px, so the lift makes it worse. Desktop at 1.6 is fine.
- **Fix instruction**: when lifting does not clear `avoid`, try other places inside the map and take the first that is
  free, else the one that covers least, as `xidachPlaces` does. Candidates, in order: above the art (as now), lifted, on
  the cabinet (`s.top`), under the art, under each `avoid` box (`y + h + GAP`), and those moved sideways past an `avoid` box.
  Keep the current place whenever it is already free. Add unit tests at zoom 0.6 for the three layouts above: no overlap
  with any box in `avoid`, and inside the map.

#### Issue 2 — 🟡 should-fix — **Play** covers half of the Tết corner on a phone
- **Where**: `RoomMap.tsx`, the `avoid` list given to `tugButtonAt`.
- **Expected**: a press on the corner steps into it (PRE-17).
- **Actual**: with a machine in front of the corner, Play covers 51 % of its press area at zoom 0.6, 27 % at 0.9 and 9 %
  at 1.6. A press there opens the tug-of-war sheet. This alone does not block: the rest of the corner, its keyboard
  button, zooming in and stepping out of reach all work, and nothing is paid by opening the sheet.
- **Fix instruction**: with Issue 1 solved, also give `tugButtonAt` (only that call) the scene's box,
  `screenRect(place, list.bounds, effective)`. Then the button goes to the cabinet or below. Do not add it to the shared
  `avoid`, so that the xì dách table and the win bubbles do not move. Do not lift Play above the corner: it would no
  longer look like the machine's button. One unit test with a scene box behind the machine.

### Points asked for
- **Remounts**: only the plan's cases remove the sheet (leaving the page, maintenance screen, sign-out, organization
  switch). A maintenance re-check that answers "ready" keeps the same session generation, email and organization.
- **`PetBattleHost` hidden**: safe. The Accept sheet asked for by a walk to the arena, "Challenge closed" for one that went
  meanwhile, a finished match's result and the chip of a running match all showed after the tug sheet closed. A pet match
  cannot start in this tab while the tug sheet is open, as both need a modal sheet; one that runs is one whose sheet the member
  had closed. A match started in another tab does not open by itself here, also without tug-of-war. After the remount
  only the present round or result is said, once. With the game off the host is always rendered, as before.
- **Merge of main**: nothing of SIM-298 or SIM-295 is lost in the diff against `origin/main`. `main` has since moved by
  two docs commits; `git merge-tree` finds no conflict.

### What a player would notice
- Play appears above the machine, and a win shows over it after Done, with Play still there.
- On a phone, beside the kiosk, Buy can be missing (Issue 1).
- With the focus on Play the arrow keys do not walk until the map has the focus, as for the other map buttons.
- After leaving a match there is no Play until the match time is over (plan default).

### Rules (CLAUDE.md)
No violations found. Changed files outside the plan (`hook-harness.ts`, `PetBattleHost.remount.test.tsx`) are test-only
and justified in impl-log.md. No High path.

### Blockers from review agents
None.

### Not verified
Real server, sign-in and stream; iOS Safari, Android Back, a screen reader. Organization switch, sign-out and maintenance
during a match were read in the code only.

### Ming verification after merge
Nothing now (the game is off). After SIM-296, the device checks listed in plan.md.

### Nits (do not block)
- `TugSheet.tsx`: the two `eslint-disable-next-line` comments have no effect here (D2, no ESLint); the repo uses them elsewhere.

### Follow-ups (out of scope)
- None.
