# SIM-140.1: Catalog-driven item spec for the validator, layout read and walk grid (no behaviour change)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | M |
| Areas | architecture |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/325 |

## Goal
Replace the sprite-registry reads in the layout validator, `resolveLayout` and the walk grid with one catalog-driven item spec lookup, so a catalog row without a library entry (LAY-07 phase 3) can later be validated, read and walked. Behaviour for every existing layout stays identical.

## Scope reference
- `docs/spec-v1.md` LAY-07 "Phase 3: New item kinds"; OQ-109 to OQ-117 (answered at their defaults).
- `work/decisions.md` D151 (amends D66 (1)); D66, D67 (catalog rows, placed fixtures keep `sprite_key`), R2, R6, R7.

## Scope
- A pure `src/lib` `ItemSpec` lookup `{ w, h, kind, group, directional, rotations, blocks, layer, libraryKey | null }`; library rows built from the library + registry exactly as today (extends/replaces `FootprintLookup`).
- Thread it through `src/lib/validate/layout.ts` (sprite ok, rotation, unknown sprite, blocking, seat parts), `src/lib/sprites/resolve-layout.ts` and `src/lib/sprites/walk-path.ts`; `resolveFrameKey` stays only as the library-art resolver.
- Server callers (`src/server/layout/layout.ts`, `save.ts`) build the lookup from the catalog rows they already read.

## Out of scope
- Renderer and editor (SIM-140.2).
- Any custom row, column or migration (SIM-140.3).

## Acceptance criteria
- [ ] Golden tests over the real library (all 77 rows) and the existing layout fixtures: validator results, `resolveLayout` output and walk grids are identical before and after.
- [ ] No module in the validator, resolver or walk grid reads `REGISTRY` / `spriteInfo` for behaviour except through the lookup (library rows).
- [ ] A lookup entry with `libraryKey: null` validates, resolves and walks by its own `w/h/blocks/directional` (unit tests with a synthetic entry).
- [ ] All checks pass.

## Technical notes
- Architect consult 2026-12-06 (/idea run): `layout.ts:138,196-202,211,257,270`, `resolve-layout.ts:101-114`, `walk-path.ts:66-79`; doors stay `fx.sprite === "door"`; `NS_ONLY` rotations stay library-only.
- Risk: one wrong field (partial-wall `blocks`, NS-only rotations) silently moves or drops fixtures or seats; golden tests are the guard.
- Keep the type in a leaf module (import-cycle note in `item-art.ts:6`); R1: pure lib.

## Test plan
- Unit / DB tests as in the acceptance criteria.
- Manual: Ming checks after merge where the ticket changes what Admins or members see.

## Notes / answers from Ming

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 3 (implementer×1 opus 122k, reviewer×1 opus 65k, security-ai-generated-code-auditor×1 opus 47k; earlier session: software-architect×1, planner×1).
- Done: implemented on the session branch `claude/epic-clarke-u95zsa` (plan commits cherry-picked from `ticket/SIM-140.1`); attempt 1 PASS; security review no findings; PR https://github.com/mmlabs-online/simap/pull/325.
- In progress / next: Ming reviews and merges; then SIM-140.2. Board row on `main` not updated from this session (session may push only its own branch).
- Gotchas: golden snapshot is from commit 468b5cb6 (old code) and must never be regenerated; follow-ups A2/A3 → SIM-140.3, A4 → SIM-140.2.
