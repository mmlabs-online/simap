## Attempt 1 — 2026-12-30

SIM-304.1 is in the branch and does not touch `depth.ts`; the plan's line references in `depth.ts` (`:346`, `:353`)
and `RoomMap.tsx` (`:673-692`) still held.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/wave.ts` | `waveEmotes`: seat emotes plus lobby emotes by member id |
| `src/lib/sprites/depth.ts` | Remote and own wave key is `followKey`; `own.seatId` removed |
| `src/ui/roomlayout/WalkLayer.tsx` | Stops passing `own.seatId` |
| `src/ui/roomlayout/RoomMap.tsx` | Feeds lobby emotes into `waves`; `wavingKey` keeps seat keys only |
| `src/lib/sprites/wave.test.ts`, `depth.test.ts`, `src/ui/roomlayout/RoomMap.test.tsx` | R5 |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` | **Wave** button, third member sits on the sofa; `flex-wrap` on the button row (Wave and Pocketed door ran off a 390 px screen) |
| `work/tickets/SIM-249/screenshots/` | CLAUDE.md UI rule |

### Tests added / changed
- `wave.test.ts` › `waveEmotes` (2 tests)
- `depth.test.ts` › lobby characters (SIM-249): spawn frames and end; stand east / sit s / sit n; own at rest and walking; reduced motion
- `depth.test.ts` › a seated member at a scene spot or a xì dách chair waves under the seat id
- `depth.test.ts` › `own` objects pass `motion` instead of `seatId`. The plan expected only the helper to change; four pet and
  flier tests also passed `seatId` next to `motion`, so typecheck failed until it was dropped there.
- `RoomMap.test.tsx` › a lobby wave reaches `WalkLayer` under the member id; a heart does not

### The plan's claim: seated members away from the seat already wave
Holds, with one limit. The scene spot and chair test, and the existing remote standing rest test (seat id, away from
the seat), also pass against `depth.ts` from before this change. Limit: of the 7 xì dách chairs only the 3 facing `s`
play the seated wave; the chairs facing `e`, `w` and `n` show the badge only (PRE-11).

### Checks (actual output summary, final code)
- format:check: `All matched files use the correct format.` (3217 files)
- typecheck: exit 0; check:layers: `3048 files, no violations`
- build: exit 0; check:dev-bundle: `no dev-token strings in .next/static`
- test: `Test Files 1201 passed | 1 skipped (1202)`, `Tests 13409 passed | 7 skipped (13416)`; no snapshot file changed
- test:db: not run (not needed)

### Browser (Chromium, `next dev`, `/dev/roommap-lobby`, deviceScaleFactor 2)
- 1280 px: standing members and the one on the sofa wave; a second press waves again; after 1.2 s they return to the
  old pose and direction. The own character (pocket door) waves at rest, not while walking, and again after arriving.
- A member walking in during a wave and the one sitting sideways show the badge only. Checking a member out during a
  wave: it fades from where it stood without waving; the others keep waving.
- Outfit without wave frames (`uniform-red`): badge only. Checked with a temporary demo edit, then reverted, so the
  committed demo does not reproduce `lobby-wave-outfit.png`.
- Reduced motion: the still wave frame; screenshots at about 0.1, 0.5 and 2.5 s are identical.
- 390 px: the wave draws at 2x. At 1x the name tags cover the seated member on the sofa.
- No page errors.
- Media: `lobby-wave.gif`, `lobby-wave.png`, `lobby-wave-reduced.png`, `lobby-wave-390.png`, `lobby-own-wave.png`,
  `lobby-wave-outfit.png`.

### Not verified
- The real check-in page with two browsers (needs sign-in and a database): the plan's "Ming verification after merge".
- The seated-member claim in a browser (test only).
- A wave that outlasts a walk (walk ends inside 1.2 s) in the browser; the unit test covers the draw at 900 ms.
- A walk-out that walks to the door during a wave: the member checked out here faded instead.
- Room change during a wave.
- Browsers other than headless Chromium.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Wave frames for outfits (see the plan's Split proposal).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +186 / -32 lines (code, tests, demo)
