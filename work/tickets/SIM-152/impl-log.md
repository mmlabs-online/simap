## Attempt 1 — 2026-12-08

### Files touched
All files in plan.md's list, each for the reason given there (AC 1-6). Additionally created `src/ui/presence/StatusPill.tsx` (+ test) and
`db/migrations/20261208160000_presence_status_v2.sql` as planned. `StatusPill` takes optional `className`/`ref`/`data-*`
so `FollowTags` reuses it (no second pill markup). No edits to `PresenceStatusPicker.tsx`, `WhosHere.tsx`, `validate/presence.ts`,
the route or `CheckinPage.tsx` (they read `PRESENCE_STATUSES` / copy).

### Tests added / changed
- status.test.ts (keys, toStatus), validate/presence.test.ts, route.test.ts (422 list + 200 in_call), presence.db.test.ts (new keys + old-key-reads-as-none)
- schema-check.mjs "14 presence.status_key accepts old and new keys and null"; tokens.test.ts four AA pairs
- StatusIcon.test.tsx, StatusPill.test.tsx (new), tag-layout.test.ts (pill block), emote-layout.test.ts, follow.test.ts
- SeatOverlay.test.tsx (pill above tag, no icon in tag, no pill for away/vacant, zoom-identical classes, bubble above block, neighbour pills), FollowTags.test.tsx
- PresenceStatusPicker.test.tsx, WhosHere.test.tsx, presence-api.test.ts, whos-here.test.ts (key renames)

### Checks (actual output summary)
- typecheck: pass (`pnpm typecheck`), `pnpm check:layers`: 1722 files, no violations
- format:check: All matched files use the correct format
- test: Test Files 686 passed | 1 skipped; Tests 7050 passed | 7 skipped
- build: exit 0
- DB (throwaway local Postgres 16): `pnpm migrate` applied 20261208160000_presence_status_v2; `pnpm migrate:smoke` ok;
  `pnpm schema:check` ok (14 accepts old and new keys and null, bad key refused); `pnpm test:db` 47 files, 744 tests passed

### Screenshots (scratch only, outside the repo; Vitest SSR of SeatOverlay + FollowTags, Playwright Chromium, deviceScaleFactor 2)
In /tmp/claude-0/s/530852725506/scratchpad/sim152/:
- /tmp/claude-0/s/530852725506/scratchpad/sim152/pills-desktop.png (1280 px, zoom 2, light)
- /tmp/claude-0/s/530852725506/scratchpad/sim152/pills-desktop-dark.png (1280 px, zoom 2, dark)
- /tmp/claude-0/s/530852725506/scratchpad/sim152/pills-390.png (390 px viewport, zoom 1, full page)
- /tmp/claude-0/s/530852725506/scratchpad/sim152/pills-390-zoom3.png (390 px viewport, zoom 3)
Scenes: four pills, one seated bubble, one emote, one off-seat follower with need help + bubble. Scratch sources: pills.shot.tsx, shots.config.mts, shoot.cjs (same folder).
Note: scene characters are drawn without tint; the follower is a grey placeholder.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Contract migration: null `meeting`/`lunch`/`focus`, re-add the check with the four keys only (after this image is live).
- Pill width is estimated at 7 px/char like tags, so lower-case labels leave a little spare room at the pill's right end (visible on "in call"); could use a narrower per-char width for pills.
- Greedy layout can still overlap in extreme density (forced path, as for tags before).

### Scope self-check
- Could the diff be smaller? No; about half is test updates and key renames.
- Diff size: see `git diff --shortstat main...`
