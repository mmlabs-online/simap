# Consult — software-architect — SIM-119.3

Consult report for SIM-119.3 (software architect, read-only)

## Findings

F1. **The rules checker only reports the first failure.** `checkLayoutRulesSpec` (`/home/user/wt-SIM-119.3/src/lib/validate/layout.ts:229`) returns one code (`layout_overlap`, `layout_out_of_bounds`, ...) with no item index. It cannot produce the per-item error list that the repair loop needs (AC2, AC5). `checkLayoutRules` (l.297) is a wrapper over the deprecated `FootprintLookup`. The current entry point is `checkLayoutRulesSpec` plus `catalogSpecs(rows)` (`/home/user/wt-SIM-119.3/src/lib/sprites/item-spec.ts:208`), which also covers `custom.<n>` rows (OQ-116).

F2. **The checker does not know about hidden items.** "Only items shown in palette" is enforced only by the layout save (422). The compiler has to filter on `hidden` itself, for fixtures, floors (`floor-options.ts` uses `kind==="floor" && !hidden`) and seat sets (`seatSetPalette` skips hidden sets).

F3. **No code today builds walls for a real layout.** Walls are 1×1 blocking `wall`-layer fixtures with many auto-tile variants (`wall.top`, `wall.face`, `wall.front`, `wall.corner.*`, `wall.inner.v`, ... in `src/lib/sprites/keys.json`). Doors are directional (`door.n/s` 1×2, `door.e/w` 2×1), blocking, on the wall layer. Windows are **non-directional** and blocking (`window.single` 1×1, `window.double` 2×1). The only wall composition in the code is decorative: `small-world-scenes.ts` puts walls in `floors` (a 2-row north wall of `wall.top` + `wall.face`, with windows on the face row). A real layout cannot do that, because floors must be `kind:"floor"`. The perimeter wall tiling is therefore new logic, and it depends on art conventions.

F4. **The editor already supports the D113 outcome without changes.** `Draft` (`/home/user/wt-SIM-119.3/src/lib/layout-editor/types.ts`) has:
- `items`: reused seats keep `seatId`, `code` and `set`; new desks have `seatId:null` and key `n:<k>`;
- `removed`: seats the save deletes, with the server's SEA-01 guard;
- `tray`: unplaced seats; `planSave` blocks the save with `"unplaced"`.

`buildSavePayload(draft, v, baseline)` sends `seatSetId` only when a seat's set differs from the baseline. A test can therefore show the generator never switches a set (the SIM-112 boundary).

F5. **Seat-set geometry splits seats into two classes.** Every desk-bearing set (`desk_chair`, `desk`) uses a 2×1 desk from group `desk` plus a reserved spot tile (`seatParts`, `/home/user/wt-SIM-119.3/src/lib/sprites/seat-parts.ts`). A chair-only set is a single 1×1 tile. A reused seat can fill any slot in its own class without changing set, but it can never move between classes.

F6. **Facing is easy to get backwards.** `chairFor`: desk rotation 0 ("s") puts the chair south of the desk, and the person faces north. Allowed rotations come from `spec.rotations`, which can be a subset.

F7. **A door/reachability check already exists.** `draftWarnings` (`/home/user/wt-SIM-119.3/src/lib/layout-editor/reachability.ts`) reports `noDoor` and `unreachable` seats (PRE-07). Desk-group aisles can be checked with it for free.

F8. **Scope conflict between tickets.** SIM-119.2 "Out of scope" says "Prompts, plan schema and compiler (SIM-119.3)". SIM-119.3 "Out of scope" says "prompts sent over the network (SIM-119.2/.4)". SIM-119.2 also needs "one shared JSON schema" for structured output from both providers. Its AC says adapter output is `unknown` and is parsed by a `src/lib/` validator.

F9. **Validator location conflict.** CLAUDE.md R1 puts validators in `src/lib/validate/`; the ticket puts the plan validator in `src/lib/layout-ai/`.

F10. **D113 wording is ambiguous.** "Otherwise the draft must have at least that many desks" can be read three ways:
- (a) the number of protected seats (a seat with a device or a pending request);
- (b) the sequence position of the last protected seat;
- (c) all existing seats.

F11. **No schema library and no lint.** Validators in this repo are hand-written; there is no zod or ajv.

## Recommendations

R-a. **Module layout (R1, R4). Everything is pure lib and imports only `@/lib/*`.**
- `src/lib/validate/layout-ai.ts`: `parseSizeSuggestion(unknown)` and `parsePlan(unknown, brief)`. This keeps the CLAUDE.md rule (F9).
- `src/lib/layout-ai/schema.ts`: `PlanV1` / `SizeSuggestion` types, size caps, and `buildPlanJsonSchema(brief)` / `SIZE_JSON_SCHEMA`. These are plain objects the SIM-119.2 adapters pass as-is.
- `brief.ts`: catalog plus visible seat sets → `CatalogBrief`, with a compact text or JSON description for the prompt (see R-f).
- `walls.ts`, `desks.ts`, `compile.ts`: the compiler.
- `seat-map.ts`: D113 mapping and `minimumDeskCount`.
- `repair.ts`: the loop state machine and the error formatter.
- Small files, each with its own test.
- Imports allowed: `validate/layout`, `sprites/item-spec`, `sprites/seat-parts`, `seat-sets/shape`, `map-items/types`, `layout-editor` types and reachability. No `server-only`, `fetch`, env or `Date`.

R-b. **Plan schema: semantic and coarse; the model never places tiles (Goal, AC3).**
- `summary` (≤200 chars).
- `walls: { item?: key }` (perimeter only in v1).
- `doors[] / windows[]: { id, wall: "n"|"e"|"s"|"w", offset (tiles along the wall), item }`. Openings are anchored to a wall, so "sits on a wall" holds by construction.
- `floorZones[]: { id, item, x, y, w, h }`.
- `deskGroups[]: { id, seatSet (name, default "Standard"), x, y, rows, cols, facing, aisle (≥1) }`.
- `furniture[] / decor[]: { id, item, x, y, facing? }`.

Rules:
- Every entry carries a model-chosen `id` so errors can name it.
- Items are referenced by `builtinKey` from the brief. Seat sets are referenced by name.
- The JSON schema is built per request with `enum`s of the visible keys and set names, so constrained decoding mostly prevents unknown items. The validator still rejects them (AC2).
- Use only the schema subset both providers accept: no `$ref`, `oneOf` or `patternProperties`; arrays of objects only.
- Hard caps: max entries per array, `rows*cols`, string lengths. Strip control characters from `summary`/`reason`, which reach audit and UI. Never iterate keys supplied by the model.

Size suggestion: `{ valid, reason, w, h, sizeReason }`, integers 1..`LAYOUT_LIMITS.grid`. State whether `w`/`h` include the wall ring; recommended: total grid, with the interior box given in the brief.

R-c. **Compiler: deterministic and incremental, with errors attributed to items (AC1–AC3, AC5).**
- Signature: `compilePlan(plan, ctx, { dropFailing })`. `ctx = { w, h, specs, brief, seats }`.
- Fixed order: perimeter walls → doors/windows (each removes the wall tiles it covers) → floor zones → desk groups (plan order; each expands into desks, chair spots and the aisle row) → furniture → decor.
- **Placement test:** add each candidate to the accumulated layout and run `checkLayoutRulesSpec`. The accumulated layout already passed, so a failure belongs to that item. This reuses the real rules exactly (no second overlap engine that can drift). Cost is roughly O(n²) for a few hundred items, which is fine. Place the walls in one batch.
- **Extra pre-checks the rules lack:** hidden or non-palette item; outside the interior; opening offset outside its wall; rotation not in `spec.rotations`; `floorCellsWithinCap`; fixture and seat limits.
- **Desk groups are atomic** when placing seats: if any desk in a group fails, the whole group is rejected. This keeps aisles intact. With `dropFailing`, the whole group is dropped.
- **Final gate:** run `checkLayoutRulesSpec` on the full result. A failure there is a compiler bug; drop items in reverse placement order until it passes and log a warning.
- Use `draftWarnings` and report `noDoor`/`unreachable` as soft errors the model can repair. Never drop because of them.
- Read the wall/door/window role from the registry `spec.group` of library rows. Custom `wall`-layer rows are wall-mounted decor. This is new reading of `group`, which `item-spec.ts` says no rule reads, so note it in a comment.
- **Wall tiles:** a fixed table from role to key (corner, top, face, side, front). If a key is hidden, fall back to `wall.base`; if every wall key is hidden, build no walls and add a warning. Pin the table with a golden test like `editor.golden`.

R-d. **Seat mapping (AC4, D113, D30).** The route supplies `ctx.seats = [{ id, code, seq, set: SeatShapeRef, protected: hasDevice || hasPendingRequest }]`.
- Recommended interpretation (a): sort by `seq` and keep all protected seats. Fill the rest of the N desk slots with the earliest unprotected seats. Then `minimumDeskCount = protected count`.
- Map within each geometry class (F5), in seat order onto desks in group then grid order. A seat keeps its `set` even if that set is now hidden. Extra slots become new seats of the group's set.
- Unprotected surplus seats go to `removed`.
- If there are still too few desks after the repair limit, put the protected seats left over in `tray`. The draft loads, the existing save block asks the Admin to place them, and a warning is added. Nothing is deleted. This needs Ming's OK (OQ2).
- Export `minimumDeskCount(seats)` so SIM-119.4 can put it in the step-2 prompt (spec LAY-08).

R-e. **Repair contract between lib and SIM-119.4.** Use a synchronous, pure step function rather than an async driver:
- `startRepair(ctx)`, then `step(state, modelOutput: unknown) → { kind: "done", layout, warnings } | { kind: "repair", message: string } | { kind: "bad_output" }`.
- Up to 2 repairs (3 model calls). On the last round, compile with `dropFailing: true`.
- `message` comes from `formatErrorsForModel(errors)`: one line per error (`<id>: <code> <short hint>`), at most about 20 lines and a fixed byte cap, sorted in a stable order.
- Output that fails at the top level (not an object, missing arrays) cannot be dropped: `bad_output`, which the route maps to `ai_bad_output`.
- The route owns provider calls, timeouts, run rows and audit.
- The output can be either a `Draft`, or a wire DTO (`RoomLayout` plus `{seatId, code, setId}` per seat, `removedIds`, `unplacedIds`, warnings) with `draftFromAiResult()` in `layout-editor`. I recommend the DTO: the route returns JSON, and `Draft.nextKey` and the item keys are internal to the editor.

R-f. **Catalog prompt description: build it in lib, keep the prose in server.** `brief.ts` creates, per item, the key, name, group, `w×h`, kind/layer, blocks, directional and allowed facings, plus the visible seat sets. These are the same values the validator and compiler accept, so the vocabulary cannot drift. Sort with an explicit comparator by group, name, then key. The system prompt prose and the provider wiring stay in `src/server/ai/` (SIM-119.2/.4). This settles F8; record it in the plan and handoff.

R-g. **Tests (R5).**
- One fixture catalog, including a custom row, a hidden row and a chair-only set.
- One test file per module: schema rejection cases, wall ring and opening removal at each wall, desk facing in 4 directions with rotated footprints, overlap and fixture-on-desk attribution, atomic group drop, determinism (compile twice and deep-equal, input order not changed), a golden snapshot.
- Seat-map edge cases: zero seats; protected seat at a high seq; too few desks → `tray`; chair-only seat in a desk-only plan; hidden set kept; `buildSavePayload` emits no `seatSetId`.
- A repair-loop sequence driven by a fake.

## Risks
- **Size.** Schema, validator, brief, walls, desks, compiler, seat map, repair and tests are probably 1,500–2,000 LOC, more than an M. Suggested split: 119.3a = schema, validator, brief, seat-map; 119.3b = compiler and repair. Otherwise keep each file under about 300 lines and stage the commits.
- **Wall art.** Wall auto-tiling and door depth (`door.n` is 1×2, so it either fills a 2-row north wall or reaches one tile into the room) depend on art conventions no code captures yet. Expect a visual pass. Windows have no directional art, so they look wrong on E/W/S walls.
- **Schema limits.** A per-request enum schema can hit provider complexity or size limits with about 280 catalog items. Fallback: a plain string plus server-side validation.
- **Drift from the save path.** The checker does not know hidden items or the floor cap, so the compiler's pre-checks must match the save path. A test should run compiled output through `validateLayoutSaveSpec` as well.
- **Seat-mapping interpretation.** A wrong reading of D113 would delete or strand seats. Keep the mapping isolated and put the rule in a comment citing D113.
- **Facing mix-ups.** Mixing desk `dir` and person facing (F6) would put every chair on the wrong side. Pin it with a table test.

## Open questions
1. D113 "at least that many desks": (a) protected count (recommended), (b) seq position of the last protected seat, or (c) all seats?
2. If the plan still has too few desks after the repairs: leave the protected seats in the tray (recommended), auto-add desks, or fail with `ai_bad_output`?
3. Windows only on the north wall in v1 (recommended), or on any wall with the non-directional art?
4. Do the size suggestion's `w`/`h` include the wall ring? Recommended: total grid, with the brief stating the interior.
5. Owner of the prompt text: confirm brief in lib (119.3) and prose in server (119.4), and update both tickets' scope lines (F8).
6. Split SIM-119.3 into a/b, or keep it as one M?
7. Should an unreachable seat or no door after the repairs be only a warning? Recommended: yes; it matches the editor, where it never blocks a save.

Key files: `/home/user/wt-SIM-119.3/src/lib/validate/layout.ts`, `/home/user/wt-SIM-119.3/src/lib/sprites/item-spec.ts`, `/home/user/wt-SIM-119.3/src/lib/sprites/seat-parts.ts`, `/home/user/wt-SIM-119.3/src/lib/seat-sets/shape.ts`, `/home/user/wt-SIM-119.3/src/lib/layout-editor/{types,draft,save-plan,palette,floor-options,reachability}.ts`, `/home/user/wt-SIM-119.3/src/lib/map-items/{types,library}.ts`, `/home/user/wt-SIM-119.3/src/lib/sprites/keys.json` (wall/door/window entries), `/home/user/wt-SIM-119.3/src/lib/sprites/small-world-scenes.ts`, `/home/user/wt-SIM-119.3/work/tickets/SIM-119.2/ticket.md`, `/home/user/wt-SIM-119.3/work/tickets/SIM-119.4/ticket.md`, `/home/user/wt-SIM-119.3/docs/spec-v1.md` (LAY-01 to LAY-08, l.638–875).
