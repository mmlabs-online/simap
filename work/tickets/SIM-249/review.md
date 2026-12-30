## Attempt 1 — 2026-12-30
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, all files formatted (3217 files).
- `pnpm typecheck`: exit 0. `pnpm check:layers`: 3048 files, no violations.
- `pnpm build`: exit 0. `pnpm check:dev-bundle`: no dev-token strings.
- `pnpm test`: run 1 had 1 failure, `src/server/identity/verify.test.ts` › happy path (`exp` differs by 1 s: the test reads the clock twice across a second boundary; this branch changes nothing under `src/server`). Run 2 of the full suite: exit 0, 1201 files passed / 1 skipped, 13409 tests passed / 7 skipped. This matches impl-log.
- `pnpm test:db`: not run (not needed: no server or database change).

### Acceptance criteria
- [x] A lobby character plays the wave pose when its member sends the wave emote — evidence: `depth.test.ts` › lobby characters (SIM-249), `wave.test.ts` › `waveEmotes`, `RoomMap.test.tsx` › "gives the walk layer a lobby wave under the member id". Chromium on `/dev/roommap-lobby` at 1280 and 390 px: standing, sofa and own characters wave, then return to the old pose; no console errors.
- [x] Reduced motion shows the emote without the animation — evidence: `depth.test.ts` › reduced motion is frame 0 at 0, 300 and 4999 ms. Chromium with reduced motion (1280 px): the same still wave frame about 0.1, 0.4 and 1.9 s after the press.
- [x] Seated characters wave exactly as before — evidence: no snapshot file in the diff and the golden test passes. A scratch test compared `layerPainters` with the `origin/main` version for a seated member, own and remote, at every rest kind and direction (seat, standing, sitting, scene spot, xì dách chair), resting and walking, normal and reduced: 1224 comparisons, all equal.

### Extra checks
- **Own character:** `WalkLayer` passed `own.seatId` from the same motion it still passes as `motion`, so `followKey` gives the same key for a member with a seat.
- **Shared map:** a member is in `lobby` only when `seatId` is null and in the seat emotes only with a seat, so nobody appears under both keys. Both ids are UUIDs.
- **Static draw list:** with the demo's inline props held constant (served chunk rewritten in the browser), two lobby waves caused 0 repaints of the static canvas, with and without reduced motion. With the `wavingKey` filter removed, the first reduced-motion wave repainted it, so the filter is needed and works. The unmodified demo repaints the static canvas on every press because it passes new `items`, `seatViews` and `presence` objects.
- **Data to map (scratch test on the real functions, `fromSnapshot` to `layerPainters`):** a re-read keeps the start, a new `seq` restarts the wave, a heart ends it, a reload 3 s in does not replay it, and an empty read (room change) clears it. The server's `seq` is one counter for all rooms, so a wave in a new room is never mistaken for the old one. `CheckinPage` memoizes `lobby` on roster, chat and emotes.
- **Browser cases:** two waves in a row; a second press 0.7 s into a wave; a walk-in during a wave (badge only); leaving during a wave (fades, no wave); own walk during a wave (no wave while walking, the rest of it on arrival).
- **Cost (Node, 60 lobby characters):** 0.34 ms per draw without waves (0.33 on `origin/main`), 0.59 ms with all 60 waving. Without a walk or a flying pet, repaints happen only on a frame change.
- **Media:** the GIF and all five screenshots match the described behaviour.

### Not verified
- The signed-in check-in page, and a room change in a browser (needs sign-in and a database).
- Seated members in a browser (tests and the comparison above only).

### Ming verification after merge
- Two browsers in a lobby: a member without an outfit sends wave; the other browser sees the character wave once (about 1.2 s) and the badge stay about 5 s.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Every changed file is in the plan; no High path.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/roomlayout/RoomMap.tsx:689-694`: no test covers the seat-only filter of `wavingKey`; removing it would only bring back an extra static repaint under reduced motion.
- `src/ui/roomlayout/RoomMap.test.tsx`: the comment "A walk keeps the overlay layer mounted" is not needed for this case; a live wave alone mounts the layer (`RoomMap.tsx:1363`).

### Follow-ups (out of scope)
- Wave frames for outfits (known; question for Ming).
- `src/server/identity/verify.test.ts:102`: the happy path test fails when the clock crosses a second between its two reads; use one fixed time.
