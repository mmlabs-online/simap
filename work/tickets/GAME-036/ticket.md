# GAME-036: Tolerate unknown wardrobe slots and look keys

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | api, architecture |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/487 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Make today's code ignore wardrobe slots and stored look keys it does not know, so a later release can add pets (VIS-08) without breaking a running or rolled-back image.

## Scope reference
Spec VIS-08 *Starter set* (two releases, R2), D208; architecture consult 2026-12-16.

## Scope
- `parseStoredLookV2` (`src/lib/character-look/refs.ts`) drops unknown optional keys instead of rejecting the whole look.
- `listWardrobeItems` (`src/server/wardrobe/wardrobe.ts`) skips rows whose slot is not in `WARDROBE_SLOTS` (no 500).
- Browser readers (`src/ui/portal/pixel-look-api.ts`, `CharactersPage`) tolerate extra slots and keys.
- `validatePixelLookV2` stays strict (a save with an unknown key is still refused) until GAME-039.

## Out of scope
- Adding the `pet` slot, key, seed or art (GAME-037 to GAME-039).

## Acceptance criteria
- [ ] A stored look with an extra unknown key resolves to the same character as without it (unit test).
- [ ] A `wardrobe_items` row with an unknown slot does not break GET `/api/wardrobe-items`; it is left out (test).
- [ ] Saving a look with an unknown key is still refused (422, unchanged).
- [ ] No behaviour change for existing data; checks green.

## Technical notes
- Must be released and live in production before GAME-037 runs (M-G7).
- Risk: keep R6/R7 unchanged; no DB change.

## Test plan
- Unit: refs parse with extra keys; wardrobe list grouping with an unknown slot.
- Manual: none beyond checks.

## Notes / answers from Ming
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).

### 2026-12-16 — claude — DONE
- Agent calls: 4, tokens ~126k total (planner×1 sonnet 32k, implementer×1 default 34k, reviewer×1 sonnet 30k, security-ai-generated-code-auditor×1 default 30k; in/out split not reported)
- Done: fast lane (no consult); plan READY; attempt 1 passed review; security review no blockers; PR https://github.com/mmlabs-online/simap/pull/487.
- In progress / next: Ming merges and releases; must be live in production before GAME-037 (M-G7).
- Gotchas: an old image's save drops a newer look key (rollback); GAME-037 should check other `wardrobe_items` slot readers.
