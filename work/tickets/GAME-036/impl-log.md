## Attempt 1 — 2026-12-16

### Files touched
| File | Required because |
|---|---|
| src/lib/character-look/refs.ts | Drop unknown-key rejection; comment updated |
| src/lib/character-look/refs.test.ts | `extra` expectation changed; new cases |
| src/server/wardrobe/wardrobe.ts | Skip rows with a slot not in WARDROBE_SLOTS |
| src/server/wardrobe/wardrobe.test.ts (new) | Unit test with fake db |
| src/ui/portal/pixel-look-api.test.ts | Browser reader tolerance tests |

### Tests added / changed
- refs.test.ts: ignores unknown keys; still null for missing required / bad known value; wornRefs with extra key
- wardrobe.test.ts: listWardrobeItems skips rows with an unknown slot
- pixel-look-api.test.ts: get tolerates an extra look key; loadItems tolerates an extra slot

### Checks (actual output summary)
- typecheck: exit 0; check:layers: no violations
- format:check: all matched files use the correct format
- test: exit 0
- build: exit 0

### Out-of-plan files
None

### Follow-ups (noticed, not done)
- None

### Scope self-check
- Could the diff be smaller? No
- validate/pixel-look-v2.ts untouched (save still strict)
