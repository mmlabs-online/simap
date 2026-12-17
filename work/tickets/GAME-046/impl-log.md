## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/pet.ts` | `FLYING_PETS`, `isFlyingPet`; flier takes no rest tile; `isAsleep` false for a flier (D1, D7, D8) |
| `src/lib/sprites/pet-fly.ts` (new) | Pure fly maths, `flyOps`, `staticPetOps`, `hasFlier`, `flyFrameKey` (D2-D6, D9) |
| `src/lib/sprites/pet-follow.ts` | Flier seat rest not reserved; `offSeatSleepers` skips fliers |
| `src/lib/sprites/depth.ts` | `flyPainters`; `layerPainters` `fly` option; flier branch in `follow()` and the `pets` loop |
| `src/lib/sprites/placement.ts` | Static path uses `staticPetOps` with the seat's `headY` |
| `src/lib/sprites/pet-hit.ts` | `staticPetTargets` uses `staticPetOps` (optional `headOf`) |
| `src/ui/roomlayout/WalkLayer.tsx` | `reduced` prop, `fly` clock to `layerPainters`, `flyFrameKey` in `timerKey`, `ticking` includes fliers, `reduced` in draw deps |
| `src/ui/roomlayout/RoomMap.tsx` | Pass `reduced`; `headOf` for `staticPetTargets` (listed in plan) |
| `docs/spec-v1.md`, `docs/art/style-guide.md`, `work/decisions.md` | Spec wording and D221 |
| tests: `pet-fly.test.ts` (new), `pet.test.ts`, `pet-follow.test.ts`, `pet-hit.test.ts`, `depth.test.ts`, `placement.test.ts` | R5 |

### Tests added / changed
- pet-fly.test.ts: flyOffset (periodic, bounded, step-constant, per-seed, wing cycle, facing), flyOps (head band, shadow line, front, still, missing frames), staticPetOps, flyFrameKey, hasFlier
- pet.test.ts › fliers: isFlyingPet, restTiles (own tile, no block, unchanged without fliers), isAsleep
- pet-follow.test.ts › flier seat rest not reserved; offSeatSleepers leaves fliers out
- pet-hit.test.ts › flier box (petTargets, staticPetTargets)
- depth.test.ts › fliers (circle, depth halves, never sleeps, still, standing/walking owners, non-fliers identical)
- placement.test.ts › idle off butterfly still above headY with shadow

### Checks (actual output summary)
- typecheck: exit 0; check:layers "2520 files, no violations"
- format:check: "All matched files use the correct format."
- test: exit 0 (pnpm test, all green)
- build: exit 0 (Next.js build completed)

### Out-of-plan files
None. `paint.ts` unchanged.

### Follow-ups (noticed, not done)
- Local visual check (plan step 9) not done in this headless session; Ming verifies after merge.

### Scope self-check
- Could the diff be smaller? No.
