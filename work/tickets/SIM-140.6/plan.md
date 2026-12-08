Status: BLOCKED

# Plan — SIM-140.6: AI layout (LAY-08) offers Admin-created items

## Scope summary
Ticket scope: "Catalog prompt and compiler include custom rows shown in palette; the compiler places them through the
SIM-140.1 lookup." Out of scope: "Changes to how library items are offered."

Spec `docs/spec-v1.md:806`: "**AI layout** (OQ-116). LAY-08 offers new items shown in palette to the model by name,
group, size and kind, like library items." OQ-116 default: "yes, LAY-08 offers new items shown in palette like library
items." D151 amends D66 (1); D67: hidden rows stay out of the palette, placed fixtures keep `sprite_key`.
Spec `docs/spec-v1.md:835-838` (LAY-08 step 2): "using only catalog items shown in the palette (LAY-07) ... A pure
compiler (`src/lib/layout-ai/`) turns the plan into a `RoomLayout`; `checkLayoutRules` validates it".

## Why this plan is BLOCKED
The code this ticket changes does not exist yet. Checked on branch `claude/epic-clarke-u95zsa`:
- `src/lib/layout-ai/` does not exist (Glob `src/**/layout-ai/**` empty; Grep `layout-ai` outside `work/` and `docs/` empty).
- No AI prompt catalog, plan schema, compiler, provider adapter or `OrgAiSetting` code anywhere in `src/` (Grep for
  `semantic plan`, `SemanticPlan`, `ai_prompt_invalid`, `OrgAiSetting`, `org_ai_settings` hits only layout-rules and
  seat-set files, none of them LAY-08).
- The LAY-08 tickets are all `BACKLOG` in `work/backlog.md:251-256`: SIM-119.3 (plan schema + compiler, "pure lib",
  depends on SIM-105, which is MERGED), SIM-119.4 (route handlers and the prompt sent to the model), SIM-119.2/.1 and .5/.6.
- SIM-140.6 lists `Depends on: SIM-140.3` only; it never lists SIM-119.3/.4. The dependency is missing from the ticket.

"Find the catalog prompt and compiler" has no answer today: the catalog prompt belongs to SIM-119.4 and the compiler to
SIM-119.3 (`work/tickets/SIM-119.3/ticket.md:29`, "plan + room size + org catalog (only items shown in palette) →
`RoomLayout`"). Planning exact files and line ranges now would be invention (rule 1).

## Acceptance criteria → verification
(Cannot be made concrete until the compiler and prompt catalog exist; the intended checks, once unblocked:)
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A generated layout may contain a shown custom item and passes the validator; hidden custom items are never offered | Compiler unit test: plan naming a shown `custom.<n>` row compiles and `checkLayoutRules(layout, specs)` returns no errors; prompt-catalog unit test: a hidden custom row is absent from the catalog and a plan naming it is rejected as "not in palette" |
| 2 | Unit tests for the prompt catalog and the compiler with a custom row | The two test files above run under `pnpm test` |
| 3 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
None (pure lib and prompt code; no hosted AI provider is called in tests).

## Files to create / modify
Provisional, to be confirmed against the real SIM-119.3/.4 paths once merged. None is a High path (no migration, auth,
config, deploy file).
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-ai/<catalog>.ts` (name set by SIM-119.3/.4) | Build the model-facing catalog from `MapItemDto[]`: keep `!hidden` rows only; for a row with `custom`, emit name, group, w x h and kind (`custom.kind`: furniture/wall/floor); no purpose text (architect note, ticket.md:36); the model-facing id is the row's `builtinKey` | Scope: "catalog prompt ... include custom rows shown in palette" | No |
| `src/lib/layout-ai/<compiler>.ts` | Resolve every plan item through the `ItemSpecLookup` from `catalogSpecs(rows, registrySpecs)` (`src/lib/sprites/item-spec.ts:203`), not through registry-only helpers (`registrySpecs`, `footprintOf`, `spriteInfo`, `FIXTURE_GROUPS`); size, layer, blocks, rotations from the spec | Scope: "places them through the SIM-140.1 lookup" | No |
| `src/lib/layout-ai/*.test.ts` | Tests below | R5 | No |

No change to `src/lib/sprites/item-spec.ts`, `src/lib/map-items/types.ts` or `src/server/**` is expected: the `custom`
DTO field and `catalogSpecs` custom branch already exist (SIM-140.3, `item-spec.ts:156-218`, `impl-log.md` rows for
`types.ts` and `map-items.ts`).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| layout-ai catalog test › offers shown custom row with name, group, size, kind | Criterion 1, 2 |
| layout-ai catalog test › never offers a hidden custom row | Criterion 1 |
| layout-ai catalog test › library rows are offered unchanged (snapshot of existing output) | Out of scope guard |
| layout-ai catalog test › custom floor (1x1, kind floor) and wall kinds are labelled | Kind mapping |
| layout-ai compiler test › shown custom furniture compiles and passes `checkLayoutRules` | Criterion 1 |
| layout-ai compiler test › directional custom item takes a rotation, non-directional gets 0 | Spec rotations |
| layout-ai compiler test › plan naming a hidden or unknown `custom.<n>` is rejected with a repair-loop error | Criterion 1 |
| layout-ai compiler test › custom row never becomes a desk or chair (OQ-112) | Seat sets rule |

## Approach
1. Unblock first (see questions): SIM-119.3 (compiler) and SIM-119.4 (prompt catalog) merged, or this ticket merged
   into them.
2. Catalog builder: input is the same catalog read the editor palette uses (D67 hidden rows excluded); a row is
   offered by name, group, size and kind; custom rows get `kind` from `custom.kind`, library rows keep their current
   derivation.
3. Compiler: take `ItemSpecLookup` as an input (built by the caller with `catalogSpecs`), never import `map-items`
   (item-spec is a leaf module); treat a custom row like any catalog row.
4. Rules: R1 (lib only, `@/` imports, no server code), R5 (tests), R4 (library offering untouched).

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- Hotspots: SIM-119.3/.4 will create `src/lib/layout-ai/**`; this ticket must rebase on them.
- Custom items are described to the model only by name/group/size/kind (architect note, ticket.md:36).

## Blocking questions
1. SIM-140.6 has no LAY-08 code to extend (SIM-119.3 and SIM-119.4 are BACKLOG). Proposed default: add
   `SIM-119.3` (and `SIM-119.4` for the prompt catalog) to SIM-140.6's `Depends on`, keep it in BACKLOG until they are
   merged, then re-plan with exact files. Alternative: fold the custom-row requirement into SIM-119.3/.4 as an extra
   acceptance criterion and close SIM-140.6 as merged into them.

## Split proposal
None.
