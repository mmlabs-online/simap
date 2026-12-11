## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
Run on branch `claude/affectionate-babbage-22o0gc` at 82f9fca (code commit 4ef9cb8), code diff `9b53553..HEAD -- . ':!work'` (22 files, +269/-1).
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1742 files, no violations"
- `pnpm test`: exit 0, Tests 7103 passed | 7 skipped (impl-log "7102+ passed, 7 skipped": consistent)
- `pnpm build`: exit 0
- `pnpm test:db` (local PG 16 cluster, `simap` role, throwaway DB by `scripts/test-db.mjs`): exit 0, Test Files 49 passed; Tests 765 passed, 0 skipped, so the new `layout.db.test.ts` case ran and passed (the implementer could not run it).

### Acceptance criteria
- [x] 1. Admin places, moves, removes a jukebox; it renders on the check-in map — evidence: `palette.test.ts › the music group lists jukebox`, `place-tool.test.ts › placing a second jukebox is refused jukebox_limit; placing after removing the first works`, `draft.test.ts › a jukebox moves and is removed`; `RoomMap.test.tsx › the jukebox button renders only with presenceView.jukebox`; generic catalog drawing from SIM-153 (`committed-atlas.test.ts` green). Manual `pnpm dev` walk-through not done by reviewer.
- [x] 2. Two jukeboxes refused 422 `jukebox_limit`, nothing saved — evidence: rule at `src/lib/validate/layout.ts:170-171` (inside `checkGridSpritesRotations`, so both `checkLayoutBasics` in the route and `checkLayoutRulesSpec` in `save.ts:164` and `draft.ts:99`); `layout.test.ts › jukebox limit (SIM-156)`; `route.test.ts › PUT with two jukeboxes gives 422 jukebox_limit, saveRoomLayout not called`; `layout.db.test.ts › two jukeboxes: 422 jukebox_limit, layout_version and fixtures unchanged` (passed in my test:db run).
- [x] 3. Blocking for walking, not sittable — evidence: `walk-path.test.ts › a jukebox blocks its tiles and adds no sit spot`.
- [x] 4. Click/Enter calls the open hook; playing flag switches drawn state, static under reduced motion — evidence: `JukeboxOverlay.tsx` is a native `<button type="button">` with `onClick={onOpen}` (Enter/Space are native activation); `JukeboxOverlay.test.tsx` (labels, onClick calls onOpen, null without a jukebox); `placement.test.ts › playing adds the lit screen op; a pulse only with ambient on`; `RoomMap.tsx:343` `ambientOn({... reduced ...})` gates the pulse, so reduced motion gives only the static lit op. Key steering (`useKeySteer.ts:25` frame-only) and drag-pan (`useDragPan.ts:225` `spaceBelongsTo`) do not swallow keys on the button; stage click ignores buttons (`RoomMap.tsx:492` `insideControl`).

Ming verification after merge: none (per plan).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: new lib file `src/lib/sprites/jukebox.ts` is pure; `JukeboxOverlay.tsx` imports only lib and ui copy; check:layers green. R7: `jukebox_limit` is a 422 domain refusal from the pure validator before any write. R4: all changed files are in the plan's file list; no High path touched. R5: checks green, new logic tested. D36: copy in `src/ui/copy/music.ts`, `api.ts`, `roomlayout.ts`.

### Blockers from review agents
None

### Nits (do not block)
- Plan listed a RoomMap case "a click on it sends no walk intent"; it was not added. Covered by the existing generic `insideControl` (`closest("button, a, [role=button]")`) at `RoomMap.tsx:492`, but impl-log did not mention the omission.
- `placement.ts:917-926`: the `(jukeboxBox as Rect)` casts are needed because TS narrows the closure-assigned `let` to `null`; a small `const box = jukeboxBox as Rect | null` once would read cleaner.
- If a room saved before this ticket already holds two jukeboxes (possible since SIM-153, A10), every editor change on it is refused `jukebox_limit` until one is deleted; deleting works and the copy says why, so acceptable.

### Follow-ups (out of scope)
- SIM-159 replaces the no-op `openMusicPanel` in `CheckinPage.tsx`; SIM-157 supplies `playing`. Real playing frames come with the drawn sprite (D45, D138).
