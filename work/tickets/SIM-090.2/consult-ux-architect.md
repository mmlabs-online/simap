# Consult — ux-architect (SIM-090.2, 2026-12-08)

**Findings**
- `EMOTE_MS = 5000` (`src/lib/realtime/emotes.ts:10`); the ~1.2 s is the animation window inside it. Emotes reach `RoomMap.tsx` as `emotes` (~l.120); `reduced` from `useReducedMotion.ts`.
- `Anim` at `src/lib/sprites/character.ts:20`; candidates ~l.101, fallback `stand.<dir>` (l.120).
- `TYPE_GRIDS` (`scripts/sprites/metrocity.mjs:237`, used ~384) is the pattern; wave needs only `down`, body and shirt.

**Recommendations**
1. 300 ms per frame, 4 steps (0,1,0,1) = 1.2 s, then stand; phase from the emote's `at` (synced viewers, no restart on re-render); stop at min(1.2 s, remaining life).
2. Only a character whose resolved pose is `stand` facing front; gate on pose, not seat type; seated/walking/trans skip; a character that starts walking drops the wave.
3. Require both body and shirt wave keys (`hasFrames`-style), else badge only — no hardcoded top list.
4. Reduced motion: frame 0 for the whole 5 s; pure `wavePose(now, emoteAt, reduced, basePose)` for tests.
5. Small zoom: hand above shoulder, 2–3 px horizontal offset (silhouette change, not colour); keep head layer unchanged.
6. Review (D138): `pnpm sprites:contact` sheet of stand vs wave0 vs wave1 at 1x and 4x in `.cache/`, attached to the PR; GIF/HTML strip if cheap.

**Risks**
- Atlas key churn; keep names stable; update sprite tests.
- Same anchor and size as stand, or jitter.
- A late re-send must not restart unless `at` changes.

**Open questions**
- A new `wave` from the same member restarts (new `at`) — suggest yes.
- Other tops: badge only (confirm).
- Front-only art: waves skipped when facing away/sideways (confirm).
