## Attempt 1 — 2026-12-03
Verdict: PASS

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track, D142). 13 source/test files plus GAME-002 work files.
No High path touched. `public/sprites/*`, `keys.json`, `registry.ts`, `RoomMap.tsx` untouched, as planned.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1335 files, no violations"
- `pnpm test` — exit 0, "Test Files 519 passed | 1 skipped (520)", "Tests 5157 passed | 7 skipped (5164)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only (no DB change in this ticket)

### Acceptance criteria
- [x] Walks start and end on `stand` and cycle 4 frames per direction — evidence: `walk.ts:221-224` (stand when no
  start/end pose, `floor(pos × 4 + 0.5) % 4`); `walk.test.ts › walkFrame starts and ends on stand…`, `› the frame index is
  0 in the first and last eighth of a tile and cycles 0,1,2,3 per tile in n/e/s/w (STEP_MS stays 357)`, `› walkerOps with
  the committed manifest draws today's 2-step walk keys`, `› walkerOps with a 4-frame fixture draws walk.e.<frame>`;
  `character.test.ts › walkKeyFrame…` — all pass. (A walk-in still ends on the seat's rest pose `sit`, the stand → sit
  snap is GAME-011, as the plan states.)
- [x] A side-facing chair shows `sit.e`/`sit.w`, not the front pose — evidence: `character.ts:113-116` (sit.<d> → stand.<d>
  → legacy `walk.<d>.0` → front); `character.test.ts › sit e/w…`; `placement.test.ts › a character at an e/w chair uses the
  side frame (walk.<d>.0 with today's atlas), not the front`, `› … uses sit.e when the manifest has it` — pass.
- [x] Typing and blinking are out of sync between characters in one room — evidence: `idle.ts:24-37` (seeded
  burst/pause/phase, seeded blink interval/phase via `mix`); `idle.test.ts › 8 subs in one room: typeFrame sequences are
  pairwise different and their first blink times differ`, `› typeFrame types in bursts…`, `› blinkOn is on for 150 ms
  once every 3-6 s`; `placement.test.ts › two present seats in one room get different idle seeds` — pass.
- [x] Desk-only seats stand and blink; chair-only seats sit and blink — evidence: `idle.ts:39-43`; `idle.test.ts ›
  idlePose: desk_chair = type + blink, chair = sit + blink (never type), desk = stand + blink`, `› idlePainters draws
  type.<d>.1 and head.blink.<d> keys at the right times…`; `placement.test.ts › per seat shape: desk-only present seats
  stand…; chair-only draws sit` — pass. Live check waits for SIM-109 (A1), listed for Ming.
- [x] With `prefers-reduced-motion` only static frames are drawn — evidence: `placement.test.ts › idle off (reduced motion):
  present seats draw only rest-pose keys and no idle field`, `› idle off: no type.* or head.blink.* key even when the
  manifest has them`; `idleOn` / `startWalks` reduced cases kept; `RoomMap.tsx:142,157` passes `idle: idleEnabled` and
  mounts `WalkLayer` only with walks or idle seats (line 242).
- [x] Scope: seated draw order (chair `s` before the desk, `n` after) — evidence: `placement.ts:504-579` (pending ops
  emitted before the seat's desk group with furniture rank, `rank` override at 612-614); `placement.test.ts › a chair
  facing s draws the character after its chair and before its desk; n after the desk; e/w after all furniture`, `› an
  idle seat facing s carries its desk (not shadows) as mask…`; `paint.test.ts › erases a painter's mask with
  destination-out…` — pass.
- [x] Risk: overlay repaints only on frame change — evidence: `WalkLayer.tsx:96-105` (50 ms tick, `draw()` only when
  `idleFrameKey` differs from the last painted key); `idle.test.ts › idleFrameKey changes only at type/blink boundaries;
  a 50 ms tick over 60 s with 10 seats repaints as often as the key changes` — pass.

Ming verification after merge (not verified here, carry into the PR): the browser checks listed in plan.md
"Ming verification after merge" (side view at e/w chairs, character behind the desk at `s` chairs also while present,
no bob, walk speed unchanged, reduce-motion toggle live; desk-only/chair-only after SIM-109; stand → sit snap expected
until GAME-011).

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found. R1: changed lib files stay pure (no DOM/timers); canvas compositing only in
`src/ui/roomlayout/paint.ts`, timer only in `WalkLayer.tsx`; `check:layers` green. R2/R3/R6/R7: no schema, config, query
or route change. R4: every changed source file is in the plan's file list; `seat-view.ts` (named in the ticket) is
justified as untouched in plan.md. R5: checks green, new logic has tests.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- Planned test `placement.test.ts › desk-only seat facing s (art.shapes) also draws the standing character before the
  desk` was not written; the desk-only draw-order case runs through the same branch (`s.dir === "s" && s.desk`,
  `placement.ts:521`) as the tested desk_chair case, and the desk-only test only covers dir `n`. Worth adding when this
  code is next touched.
- `walkKeyFrame` with 2-key art flips the leg frame at a different phase (an eighth of a tile earlier) than the old
  `floor(pos × 2)`; plan.md says "exactly today's step", impl-log correctly notes the shift. Same speed, not visible as a
  regression.
- With today's atlas (no `type.<d>.1` / `head.blink.<d>` frames) the overlay still repaints on every type/blink key change
  and draws identical pixels; bounded and cheap, but a manifest check could skip it until GAME-006/007 art lands.
- The overlay mask (`paint.ts` `eraseMask`) also erases pixels of idle painters drawn earlier that overlap the masked
  desk box (accepted in plan A9); a walker arriving at an `s` chair is drawn over the desk until the walk ends.

### Follow-ups (out of scope)
- Drop the walker 1 px step bob with the 4-frame art (GAME-005/006, plan A8).
- Seat shapes into `RoomMap` (SIM-109) to make desk-only / chair-only poses visible on the live map.
