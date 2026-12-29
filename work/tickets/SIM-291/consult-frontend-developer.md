**SIM-291 frontend consult (read-only; nothing changed or run)**

## Findings
- **Poses in scope** (`ticket.md:25`): pull, warning, win, lose, and nap for cat and dragon. Spec `docs/spec-v1.md:4327-4333`, `:4378`, `:4383-4384`: warnings show by pose plus word and icon, the opponent shows on the machine screen, and nothing relies on colour or motion alone.
- **Cues** (`src/lib/tug/rules.ts:82-122`, `schedule.ts:83-90`):
  - cat warns `nap`, buffalo `yank`, monkey `burst`, elephant `heavier`; dragon warns `yank`, `nap` and `burst`.
  - `tugCue` also returns an `act` stage, and the ticket lists no pose for yank, burst or heavier acts.
  - Heavier acts are contiguous (`schedule.ts:55`), so after its first warning the elephant is almost always in `act`.
- **Machine today:** a 64×48 placeholder, anchor `[0,-16]` (`placeholders.test.ts:29`).
- **State frames:** `states.on` takes one variant key (`validate/sprite-manifest.ts:50-56`), and the renderer uses it only for lit monitors (`placement.ts:709-721`). Variant keys are never placeable (`registry.test.ts:13-33`), so `machine.tug` stays one catalog item.
- **Separate art files** already exist: `public/sprites/cookie.png` (`cookie.mjs:122-132`).
- **Vector card art** is a named exception to the pixel style (`style-guide.md:104-106`), not a precedent for opponents.

## Recommendations
**1. Location (AC1, AC2)**
- **Atlas:** only map art, meaning `machine.tug` and the busy frames.
- **Separate sheet:** the large poses in `public/sprites/tug.png`. Only the SIM-294 sheet needs them, while every map view loads the atlas. It also avoids 29 new `keys.json` entries.
- **Not code-drawn in `src/lib`:** pixel grids would grow the client bundle.
- **Map screen:** a large pose cannot shrink into it, so draw five small dedicated faces (about 16×14).

**2. Canvas and poses (AC2)**
- 64×64 per frame, shown at 4× (256 px, fits 390 px). Common baseline, side view facing the member (left), so lowered head and lean read.
- Draw a rope stub to the left edge at one exported `ROPE_Y`, so SIM-294 can continue it.
- Frames: `pull.0`/`pull.1`, one still warning per kind, one `nap`, one `win`, one `lose`. `win`/`lose` mean the **opponent's** result; say so in code.
- Keys are `tug.<opp>.<pose>`:

| Opponent | Poses besides `pull.0`, `pull.1`, `win`, `lose` | Warning silhouette | Frames |
|---|---|---|---|
| cat | `warn.nap`, `nap` | big yawn, rope slack, ears flat | 6 |
| buffalo | `warn.yank` | head down, horns forward, hoof raised | 5 |
| monkey | `warn.burst` | deep crouch, tail up, hands shifting on the rope | 5 |
| elephant | `warn.heavier` | trunk wrapped on the rope, front foot lifted to stamp | 5 |
| dragon | `warn.yank`, `warn.nap`, `warn.burst`, `nap` | yank: neck coiled back, wings folded; nap: yawn, wings drooping; burst: wings spread, rearing | 8 |

- Total 29. A grid of 8 columns × 5 rows is 512×320, one row per opponent.
- Export the frame rectangles and a pure `tugPoseKey(opponent, cue, tick)` from `src/lib/sprites/tug.ts`, so SIM-294 does not invent its own mapping.
- For yank, burst and heavier acts, alternate `pull.0`/`pull.1` faster, with no new pose (R4). Nap acts use `nap`. Reduced motion holds `pull.0`.

**3. Machine (AC1)**
- Keep 64×48: a 2×1 cabinet with a rope drum and a screen of about 24×18.
- `machine.tug` is the free frame, with a neutral screen.
- Add five full busy frames `machine.tug.on.<opp>`, each `variantOf: "machine.tug"`, `optional`, same size and anchor. SIM-295 then only swaps the key. An overlay plus offset is more moving parts for no real saving.
- Do not add `states` or `anim` here; SIM-295 owns the renderer.
- The busy frame should differ from free in shape too (lamp raised, face on screen).
- Draw in `scripts/sprites/tug.mjs` (`pnpm sprites:tug [--export]`), like `arena.mjs:208-221`. Then run `pnpm sprites:pack --keep-atlas`.
- Use only section 3 colours; add a style-guide inventory row and section (AC3).

**4. Review sheet and demo (AC4)**
- `.cache/sprites/tug-preview.png`: each opponent's row at 4× and 1×; the same rows as black silhouettes (proves "without colour"); free and busy machines on tiles at 4× and 1×. Commit a copy to `work/tickets/SIM-291/screenshots/`.
- Dev page `/dev/tug-art`, leaving `/dev/tug` for SIM-294: a small room with one free and several busy machines at zoom 1/2/4, and a 390 px pose column. Gate it like `dev/pet-battle/page.tsx:27-41` and run `pnpm check:dev-bundle`.
- A real layout-palette screenshot needs a sign-in; say so in the PR if there is none.

**5. Tests (AC2, AC3)**
- `scripts/sprites/tug.test.ts`, modelled on `arena.test.ts`:
  - sizes, section 3 colours only, alpha 0/255, outline edge;
  - exact key list; every warning kind in `tugRules(1)` has its frame;
  - each warning's **alpha mask** differs from both pull frames by a set minimum, and the dragon's three differ from each other;
  - decoded `public/sprites/tug.png` equals the generator output, plus a pinned digest.
- `src/lib/sprites/tug.test.ts`: every cue from several seeds maps to an existing key.
- `committed-atlas.test.ts`:
  - the `machine.tug*` frames are `export` and equal the generator;
  - add an `atlas-before-sim-291.json` digest fixture, taken **before** writing the export PNGs;
  - add the five new keys to `LATER_KEYS` (`:113-120`) and to the filter lists near `:975`, `:1268`, `:1298`, `:1343` and `:1372`.

## Risks
- **Likely collisions with SIM-282 to SIM-287:** `package.json`, `docs/art/style-guide.md`, `CLAUDE.md` (commands line), `work/backlog.md`.
- **Only if a xì dách ticket touches art** (none appears scoped to): `public/sprites/office.{png,json}`, `committed-atlas.test.ts`, `src/lib/sprites/keys.json`. On conflict take main's atlas and re-pack; never hand-merge.
- **Do not touch** `placement.ts`, `RoomMap.tsx` or `CheckinPage.tsx`: SIM-287 and SIM-295 share them.
- **Stale cache:** `tug.png` has a fixed URL, so export a version hash from `src/lib/sprites/tug.ts` and append it as `?v=`.
- **Readability:** five faces at 1× are tiny; Ming should check them at 1×.
- **Effort:** 29 hand-coded frames is the bulk of an M ticket.

## Open questions
1. Are faster pull frames enough for a running yank, burst or heavier, or does Ming want a "heave" pose (up to 4 more)? Default: enough.
2. Who draws the warning icons (GAM-19)? Neither SIM-291 nor SIM-294 lists them. Default: SIM-294, as small inline SVGs.
3. Member on the left and opponent on the right in the sheet? SIM-294 should confirm before the art fixes the facing.
