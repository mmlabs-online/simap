## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/character.ts` (new) | renderer core: slots, fallback chain, head anchor, mirroring, hair mode, `toFrameOps` |
| `src/lib/sprites/palette.ts` (new) | `INDEX_COLOURS`, `parseHex`, `rampFor`, `remapRgba` (pure) |
| `src/lib/sprites/avatar.ts` | `avatarFrames`/`avatarWalkFrames` are wrappers over `characterOps` (take the manifest) |
| `src/lib/sprites/placement.ts` | `DrawOp` frame gains `flip?`; seated avatar uses wrapper + `toFrameOps` |
| `src/lib/sprites/walk.ts` | `walkerOps` uses `characterOps` (per-layer walk-to-seated fallback is the chain's legacy step) |
| `src/lib/sprites/small-world-scenes.ts` | `standingAvatarOps` uses `resolveCharacter` (`missing`) |
| `src/lib/sprites/types.ts` | `SpriteFrame.head?`, `RegistryEntry.optional?` |
| `src/lib/sprites/registry.ts` | `REQUIRED_FRAME_KEYS` |
| `src/lib/sprites/keys.json` | 21 optional avatar keys |
| `src/lib/validate/sprite-manifest.ts` | require only required keys; `head` rule |
| `scripts/sprites/pack.mjs` | `head` scaled and written; optional keys skipped in selfCheck; head rule |
| `scripts/sprites/placeholders.mjs` | new keys drawn with the legacy pixels |
| `assets/art/sprite-map.json` | `_doc` line for `head` |
| `src/ui/roomlayout/paint.ts` | `tintedFrame` remaps via `rampFor` (multiply fallback, LRU cap), `drawFrameOp` draws `flip` |
| `src/ui/portal/pixel-look-preview.ts` | uses `resolveCharacter`; `tint: string \| null` |
| tests | see below (`avatar.test.ts`, `walk.test.ts`, `small-world-scenes.test.ts` updated for signature/expectation) |

### Tests added / changed
- `src/lib/sprites/character.test.ts` (new): all cases of the plan (order, empty slot, head anchor, mirror, w override, fallback chain, alias, walk->stand->view, hair fallback, exhausted chain, empty manifest, hair mode, tints, committed-manifest wrappers) plus a `toFrameOps` case.
- `src/lib/sprites/palette.test.ts` (new): rampFor, multiply-equivalence, remapRgba.
- `src/ui/roomlayout/paint.test.ts`: remap, throwing getImageData, null tint, LRU cap, flip at zoom 1/1.3/2.5.
- `src/lib/validate/sprite-manifest.test.ts`: optional keys, head rule.
- `scripts/sprites/pack.test.ts`: head scaling, placeholder equality; `committed-atlas.test.ts`, `registry.test.ts` updated/added.
- `avatar.test.ts`, `walk.test.ts`, `small-world-scenes.test.ts`: pass the committed manifest; shirt `unknown` is now `avatar.shirt.sit.s`.

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: "1335 files, no violations"
- format:check: "All matched files use the correct format."
- test: `Tests 5132 passed | 7 skipped (5139)`, no failures
- build: `pnpm build` exit 0
- Manual `/dev/roommap` comparison: not done (no browser here); left to Ming (see plan, Assumption A2).

### Out-of-plan files
None. `public/sprites/*` untouched (no `pnpm sprites:pack`).

### Follow-ups (noticed, not done)
- `character.ts` has no `w` override keys, `head`, `face`, `headwear`, `pants`, `hand`, hair `trim` keys registered; the art tickets register them.

### Scope self-check
- Could the diff be smaller? No; every file is in the plan. `PreviewOp` did not get a `flip` (previews are front/back only).
- Diff size: see `git diff --stat origin/feature/change-game-ui`.
