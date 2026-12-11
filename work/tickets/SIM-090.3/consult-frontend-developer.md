# Consult — frontend-developer (SIM-090.3)

**Findings (how SIM-090.2 is wired)**
- `src/lib/sprites/wave.ts`: `wavingPose(base, look, manifest, wave, now)` returns `{anim:"wave", dir:"s", frame, blink?}` only when `base.anim === "stand"`, a wave exists, `hasWave(look, manifest)` and `waveFrame` is non-null. Timing (4 × 300 ms) and `wavesFrom` (start from `startedAt`, latched per `seq`) already give the same phase for every viewer; `wavesFrom` and `waveFrameKey` need no change.
- `src/lib/sprites/character.ts`: `hasWave` checks only `avatar.body.wave.s.0/1` plus the worn top's / hand item's `wave.s.0/1`; no direction or pose parameter. `poseSuffix` builds `wave.<dir>.<frame>`; `candidateKeys` falls back to `stand.<d>`, then `walk.<d>.0`, then `.front`/`.back`, so a missing seated wave frame would silently draw a standing body: the gate must be `hasWave`, not the candidate chain. `hairCandidates` for a wave pose tries `hair.<style>.<d>` first (fine for `s` and `n`).
- Three draw paths use the same `wavingPose`, so extending it covers all of them:
  1. Idle overlay (`idle.ts` `idlePainters`): wraps `idlePose` in `wavingPose`; seated base anim is `type` (desk_chair) or `sit` (chair-only). Blink carried over.
  2. Static layer (`placement.ts` ~L748): when `art.waving` has the seat id, calls `wavingPose(restPose(...), look, manifest, {seq:0,start:0,reduced:true}, 0)`; seated seats already go through it and get frame 0, blocked only by `wavingPose`/`hasWave`. `headY` from `restOps` unchanged. This is the reduced-motion / idle-off path.
  3. `depth.ts` `layerPainters` (remote and own characters): `waving()` requires `resting`; a seat rest draws nothing here, so seated characters never reach it.
- `RoomMap.tsx` ~L374-393 and `WalkLayer` (L130-132, L225): no change needed; `waving` already reaches `buildDrawList` for every seat.
- Occlusion: front seats (`s` with a desk) carry the desk as `mask` (idle) / `pendingBehind` (static) with the same character ops, so the wave frame is covered like sit/type. Back-facing (`n`) characters are drawn before the desk; chair-back occlusion depends on the art. `occludeSeated` (`depth.ts`) needs no change. Art risk: the arm must read above desk height for front `sit.s` and stay within the sit body bounds/mask.

**Recommendations**
1. `hasWave(look, manifest, dir = "s")`, checking the direction's keys; default keeps standing behaviour and tests unchanged.
2. `wavingPose` accepts base `stand | sit | type`: standing forced to `dir:"s"` as now; seated keeps its `dir` if that dir has art; returns `base` for `e`/`w`, when `hasWave` is false, and after the wave ends (seated returns to `type`/`sit`, `typeFrame` and blink keep running from `now`). Preserve `blink`.
3. Sprite keys: seated front wave needs distinct keys from the standing wave (different anchor/offset). Add a new `Anim` value (e.g. `"sitwave"`) → keys `avatar.<layer>.sitwave.<d>.<f>`; `poseSuffix`, `candidateKeys` (fallback `sit.<d>`, not `stand`) and `hairCandidates` handle it. Add keys to `keys.json` and paint steps in `scripts/sprites/metrocity.mjs` (body, shirt, top, hand layers as in 090.2).
4. Back view: decide from the art; if it does not read, leave `n` out of `hasWave`'s directions (badge only, no other code change).
5. Spec: amend PRE-11 AC 2; decision row (D45, D138).
6. Vitest: `wave.test.ts` (`sit`/`type` → seated wave for `s` (and `n` if art); base kept for `e`/`w`, walk, no-art looks, after 1.2 s; reduced → frame 0; blink kept); `character.test.ts` (`hasWave` per dir, default unchanged; candidate keys for the new anim, fallback `sit`); `idle.test.ts` (desk_chair and chair-only seats use wave keys, typing continues after); `placement.test.ts` ~L1094 (Standard seated seat now expects seated wave frame 0; add `n` and `e`/`w` cases); `depth.test.ts` ~L221 can stay; sprite key / atlas tests and golden snapshots updated.

**Risks**
- `Anim` / `hasWave` changes ripple into `contact-sheet.mjs` (loads `character.ts` in plain Node: keep type-only imports).
- Reusing `wave.s.*` for the seated front wave would draw a standing sprite at a seated anchor.
- Seated wave frames must fit the desk mask and chair-back occlusion.
- Atlas rebuild touches many keys (D138 review).

**Open questions**
- Does the back-facing raised arm read at `sit.n`? (plan/art decision)
- New `Anim` value vs `wave` with a seated flag? (recommend new `Anim`)
- `e`/`w` seats: assume badge only.
