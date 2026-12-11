# Review — SIM-152

## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1722 files, no violations"
- `pnpm test`: exit 0, "Test Files 686 passed | 1 skipped (687); Tests 7050 passed | 7 skipped (7057)"
- `pnpm build`: exit 0
- DB, run against a throwaway local Postgres 16 (new cluster, port 5499, deleted afterwards):
  - `pnpm migrate`: applied `20261208160000_presence_status_v2`
  - `pnpm migrate:smoke`: "migrate smoke ok"
  - `pnpm schema:check`: "schema check ok", including "pass: 14 presence.status_key accepts old and new keys and null" and "pass: 14 bad status_key refused (23514 presence_status_key_check)"
  - `pnpm test:db`: "Test Files 47 passed (47); Tests 744 passed (744)"
- My results match impl-log attempt 1.

### Acceptance criteria
- [x] 1. The dropdown offers busy, in call, chill, need help and Clear. The API accepts only these keys (otherwise 422 `invalid_status`), and the 409 rule is unchanged. Evidence: `src/lib/presence/status.ts:5` (keys in order); `PresenceStatusPicker.test.tsx`, `validate/presence.test.ts` ("refuses meeting/lunch/focus and others"); `route.test.ts` 422 list and 200 with `in_call`; the 409 tests in `route.test.ts` and `presence.db.test.ts` are unchanged and green. The validator, route and picker read `PRESENCE_STATUSES`, so their code did not change.
- [x] 2. The migration is forward-only and expand-safe. It is a new file only (`db/migrations/20261208160000_presence_status_v2.sql`, 7 lines; no applied migration was edited). It drops and re-adds the check with all seven keys. Old and new keys are accepted (schema:check 14). An old key reads as null: `toStatus` in `presence.ts:75` and `read.ts:50`, tested by `presence.db.test.ts` "an old key written by the previous image (raw SQL) reads as no status…" (green in my test:db run) and `status.test.ts` toStatus cases.
- [x] 3. The pill sits above the name tag with icon and lower-case label in the status colour. Evidence: `StatusPill.tsx` (tone map, `text-on-action`, `StatusIcon`, label); `StatusPill.test.tsx`; `SeatOverlay.test.tsx` "PRE-10 v2: … pill above its tag; the tag has no icon"; `tokens.test.ts` has AA pairs for the four tokens. The screenshots show icon and text on every pill, in light and dark themes.
- [x] 4. The pill follows seated and off-seat characters, stays readable at every zoom, and does not hide the bubble, the emote badge or a neighbour's tag. Evidence: `tag-layout.test.ts` pill block (no tag/pill overlap with Vietnamese names, row step, top clamp, obstacles, compact fallback, no-pill seats unchanged); `emote-layout.test.ts` "badge avoids own pill"; `follow.test.ts` pill/bubble/emote stacking; `FollowTags.test.tsx`; `SeatOverlay.test.tsx` zoom 0.5/1/3 class identity, bubble above block, neighbours' pills as emote obstacles. Stacking: the pill is z-10 like tags, bubbles are z-30 and the badge sits above both, so a pill can never cover a bubble or badge. The screenshots show the layout keeps pills clear of neighbour tags. See "390 px bubble overlap" below.
- [x] 5. The Who's here list and the seat label show the new labels, and the copy lives in `src/ui/copy/presence.ts:17-30`. Evidence: `WhosHere.test.tsx`; `SeatOverlay.test.tsx` aria-label "…, here, In call".
- [x] 6. All four screenshots exist in `/tmp/claude-0/s/530852725506/scratchpad/sim152/` (`pills-desktop.png`, `pills-desktop-dark.png`, `pills-390.png`, `pills-390-zoom3.png`), and I looked at each. The orchestrator attaches them to the PR.

#### 390 px bubble overlap (orchestrator's question)
In `pills-390.png` (zoom 1, crowded), two bubbles cover other people's labels:
- Khoa's off-seat "Coming!" bubble covers part of Trần Văn Bình's name tag.
- Trần Văn Bình's seated "Back in five minutes" bubble covers Khoa's pill and the top of Khoa's tag.

I judge this to be **existing bubble behaviour, not a regression from this ticket**, and not an AC 4 failure:
- AC 4 is about the pill hiding things. In this scene the pill hides nothing. The things doing the covering are bubbles (z-30, above every tag by design, PRE-08), and bubbles have never avoided other characters' tags: `bubbleRect` and `applyFollow` take no obstacles, before or after this change.
- Khoa's follower bubble now sits about 20 px higher (it stacks above the pill, as the plan says). By my geometry estimate it would also have overlapped Bình's tag before the change. Bình's tag is at about y 97-118 css px and the old bubble span is about y 101-185, at the same x range.
- Bình's seated bubble now drops below the seat. Its block top (the pill top, about 77 css px) leaves less than `BUBBLE_H + BUBBLE_GAP` (86 px) of room above. This is the planned fallback (plan Approach step 9: "above tag + pill when there is room, else below the seat as today"). Before the change, the bubble would have stayed above but crossed its own tag and, now, its own pill. Either way a bubble covers some label in this density. Making bubbles avoid other tags and pills is new behaviour, so it goes to Follow-ups.
- At desktop zoom 2 and at 390 px zoom 3, nothing overlaps.

### Issues
None.

### Rules (CLAUDE.md)
- R1: lib stays pure (`toStatus`, layout); server imports lib; `StatusPill` is in `src/ui/presence/` and imports lib and copy only. check:layers is clean.
- R2: one new forward-only expand migration; no applied migration was edited.
- R6: no query change; the reads still go through `orgQuery`.
- R7: codes unchanged.
- R3: no config.
- R4: every changed file is in the plan's file list. `focus-map-seat.test.ts` was listed as "if it uses one" and was not needed. Tickets/work files are loop files. The only High path is the migration, and its plan was approved (M-151).
- R5: green checks; new logic has tests.
- D36: copy is in `src/ui/copy/`.

No violations found.

### Blockers from review agents
None

### Nits (do not block)
- `src/ui/presence/StatusIcon.test.tsx:7`: the test name was concatenated with the old name ("four keys, four distinct shapes, currentColor, crispEdges; each key renders a different svg shape, …"), and nothing asserts crispEdges. Shorten the name or add the assertion.
- `src/ui/presence/StatusIcon.tsx:5`: the doc comment runs past the usual line width.
- Pill width uses 7 px per character like tags, so lower-case labels leave spare room at the right end ("in call" in the screenshots). This is already listed in the impl-log follow-ups.
- During rollout, a browser on the previous bundle that receives a new key renders an empty icon path and an `undefined` label in the seat aria-label until it reloads. This is transient and display-only, and the plan accepts it (D78).

### Follow-ups (out of scope)
- Contract migration: set `meeting`/`lunch`/`focus` to null and re-add the check with the four keys only, once this image is live (from impl-log).
- Chat bubbles (seated and off-seat) avoid other characters' name tags and pills where room allows. Today bubbles are always drawn above tags and never avoid them, which the crowded 390 px zoom 1 screenshot shows.
- `work/decisions.md` has two D172 rows that disagree (L179 maps the old keys, L180 reads them as none), and `work/backlog.md` has two SIM-152 rows (from the plan). Ming should keep one of each on `main`.
