Status: READY

# Plan — SIM-140.6: AI layout (LAY-08) offers Admin-created items

## Scope summary
Ticket goal: "The LAY-08 AI layout generator offers new item kinds shown in palette to the model by name, group, size
and kind, like library items (D151, OQ-116 default)." Ticket scope: "Catalog prompt and compiler include custom rows
shown in palette; the compiler places them through the SIM-140.1 lookup." Out of scope: "Changes to how library items
are offered."

Spec `docs/spec-v1.md:806`: "**AI layout** (OQ-116). LAY-08 offers new items shown in palette to the model by name,
group, size and kind, like library items." Spec `docs/spec-v1.md:835-838` (LAY-08 step 2): "using only catalog items
shown in the palette (LAY-07) ... A pure compiler (`src/lib/layout-ai/`) turns the plan into a `RoomLayout`;
`checkLayoutRules` validates it". D151 amends D66 (1); D67: hidden rows stay out of the palette, placed fixtures keep
`sprite_key`. Architect note (ticket.md:36): offer only name/group/size/kind, no purpose text.

## Finding: the code path already handles custom rows
SIM-119.3/.4 were written after SIM-140.1/.3 and already go through `catalogSpecs`. Verified in this worktree:
- Catalog offered to the model: `buildBrief` (`src/lib/layout-ai/brief.ts:49-96`). It builds
  `specs = catalogSpecs(input.items)` (line 53, no registry fallback), skips `row.hidden` (line 56), and emits
  key, `row.name`, `row.group` (the Admin's group, line 66), w/h from the spec, layer, blocks, facings. There is no
  purpose/description field in `BriefItem`, so "no purpose text" already holds. `briefText` (`brief.ts:99-126`) renders
  one line per item with name, group, size; this is what the prompt receives (`src/server/ai/layout-ai.ts:41,53`,
  `src/server/ai/prompts.ts:46-52`).
- Role (kind) mapping: `itemRole` (`brief.ts:25-34`): custom `kind: floor` -> role floor; custom `furniture`/`wall`
  -> `spec.kind === "fixture"` -> role furniture (layer `wall` kept for wall-kind). A custom row can never be a
  desk or chair: `customItemSpec` never yields kind `seat`/`chair` (`src/lib/sprites/item-spec.ts:178-201`) and
  `itemRole` returns null for those kinds.
- Server input: `loadAiRoomContext` reads `listMapItems(..., { includeHidden: true })` (`src/server/layout-ai/context.ts:59`);
  hidden rows are dropped by `buildBrief`, but stay in `specs` so a saved layout with a hidden custom fixture still
  validates (`src/lib/layout-ai/types.ts:141`, D67). Callers: `src/server/layout-ai/generate.ts:84`,
  `src/server/layout-ai/size.ts:51`.
- Compiler: `buildCompileContext` (`src/lib/layout-ai/compile.ts:35-49`) uses `catalogSpecs(input.items)`; `compilePlan`
  (`compile.ts:91-229`) resolves every item through `ctx.specs` (`compile.ts:206`) and validates with
  `checkLayoutRulesSpec` (`compile.ts:117`). The final gate rejects any sprite not in the brief or visible wall keys as
  `not_in_palette` (`src/lib/layout-ai/compile-gate.ts:153-155`).
- Plan parsing: `findItem` (`src/lib/validate/layout-ai.ts:99-110`) rejects a key not in the brief as `not_in_palette`
  and a wrong role as `wrong_kind`; the JSON schema enums come from the brief (`src/lib/layout-ai/schema.ts:55-100`).
- Existing coverage: `brief.test.ts:33-37` (custom furniture/floor/wall offered), `schema.test.ts:46-49` (custom keys
  in enums), `compile.test.ts:50,221-231` (custom wall-layer decor placed; blocking variant -> overlap).

So the production code needs no change. What is missing is test coverage for the ticket's acceptance criteria:
no test has a hidden custom row, a custom row with missing `custom` columns, a custom furniture compile through
`checkLayoutRulesSpec`/save validator, hidden or unknown `custom.<n>` rejection in `parsePlan`/`compilePlan`, or
the `briefText` line of a custom row. This ticket adds those tests. If a test exposes a real defect, fix it in the file
named above and record it in impl-log (R4: no other change).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "A generated layout may contain a shown custom item and passes the validator; hidden custom items are never offered." | `compile.test.ts` › "shown custom furniture and floor compile, pass checkLayoutRulesSpec and validateLayoutSaveSpec"; `brief.test.ts` › "hidden custom row is not offered"; `layout-ai.test.ts` › "hidden or unknown custom key is not_in_palette"; `schema.test.ts` › "enums omit a hidden custom key". Run `pnpm test src/lib/layout-ai src/lib/validate/layout-ai.test.ts` |
| 2 | "Unit tests for the prompt catalog and the compiler with a custom row." | The tests in the table below, in `brief.test.ts` (prompt catalog + `briefText`) and `compile.test.ts` (compiler) |
| 3 | "All checks pass." | `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm build` (Checks in `.claude/loop.config.md`) |

## Ming verification after merge
None (pure lib tests; no hosted AI provider is called).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-ai/brief.test.ts` | Add custom-row cases (below) | Criterion 2 | No (low: test) |
| `src/lib/layout-ai/compile.test.ts` | Add custom-row compile cases (below) | Criterion 1, 2 | No (low: test) |
| `src/lib/validate/layout-ai.test.ts` | Add hidden/unknown custom key case in `parsePlan` | Criterion 1 | No (low: test) |
| `src/lib/layout-ai/schema.test.ts` | Add enum case for a hidden custom key | Criterion 1 | No (low: test) |

Do not edit `src/lib/layout-ai/test-catalog.ts` (shared; the brief snapshot and ordering tests depend on it): build
extra rows in each test with the exported `row(...)` helper, e.g. `[...CATALOG, row("custom.4", "Secret", "Work", 1, 1,
{ hidden: true, custom: { kind: "furniture", blocks: true, directional: false } })]`. No production file and no High
path (`.github/risk-tiers.yml`) is touched.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `brief.test.ts` › hidden custom row is not offered (while the same row shown is) | Criterion 1 |
| `brief.test.ts` › custom row is offered with its name, Admin group, size and role (`custom.1`: "Standing desk", "Work", 2x1, furniture; `custom.2` floor) | Scope: name, group, size, kind |
| `brief.test.ts` › custom row without `custom` columns (spec null) is not offered, and nothing throws | Fails closed |
| `brief.test.ts` › custom rows never get a desk/chair role: a custom row keyed like a seat is not offered as furniture | Never desk/chair (OQ-112) |
| `brief.test.ts` › `briefText` line of a custom row has name, group, size, layer, facings and no other free text | No purpose text |
| `brief.test.ts` › library rows unchanged: `buildBrief` output for library-only rows equals the same call with custom rows filtered out of the result | Out of scope guard |
| `compile.test.ts` › shown custom furniture (`custom.1`, directional 2x1) and custom floor zone (`custom.2`) compile, errors `[]`, `checkLayoutRulesSpec` ok and `validateLayoutSaveSpec` ok | Criterion 1 |
| `compile.test.ts` › directional custom takes the facing rotation (`ROTATION_OF`), non-directional custom gets rotation 0 | Spec rotations |
| `compile.test.ts` › a hidden custom key in a plan is refused (`not_in_palette`) and absent from the result | Hidden never placed |
| `layout-ai.test.ts` › `parsePlan`: hidden `custom.<n>`, unknown `custom.99` -> `not_in_palette`; custom floor in furniture -> `wrong_kind` | Rejection |
| `schema.test.ts` › `buildPlanJsonSchema` furniture/floorZones enums exclude a hidden custom key | Hidden never offered |

## Approach
1. Add the tests above, each against the real functions named in the findings (no mocks; pure lib).
2. Run `pnpm test` on the four files, then the full checks. If a test fails because of a real defect, fix that cause
   only, in the file cited in the findings, and note it in impl-log.
3. Rules: R1 (tests import via `@/` or relative within `src/lib`, no server code), R4 (nothing outside the list),
   R5 (tests are the deliverable).

## Specialist input used
None (fast lane, no consult files). The architect note in ticket.md:36 is adopted (name/group/size/kind only).

## Assumptions
- The ticket's earlier provisional design stands: offer only shown rows; custom rows by name/group/size/kind; compiler
  resolves through `catalogSpecs`; hidden/unknown `custom.<n>` rejected; never desk/chair. The code already does this,
  so the ticket reduces to tests. This is not extra scope: the acceptance criteria are "passes the validator", "hidden
  never offered" and "unit tests".
- Hotspots: the four test files are also edited by other layout-ai tickets only if one is open; none is `IN_PROGRESS`
  or `REVIEW` for SIM-119.x (all MERGED), so no rebase is expected.
- Wall-kind custom rows are offered as role furniture with layer `wall` (existing behaviour, `brief.test.ts:36`); left
  unchanged.

## Blocking questions
None.

## Split proposal
None (tests only, well under 400 lines).
