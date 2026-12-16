# GAME-039: Equip a pet: look key, shop unlock and picker Pet section

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, ui, ux, security |
| Gate | none |
| Depends on | GAME-037, GAME-038 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/497 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Members choose one pet (or none) in their character picker, unlock priced pets with cookies, and the pet is saved in their look.

## Scope reference
Spec VIS-08 *Buying*, *Equipping*; POR-06 (Pet section); PTS-09; D208; OQ-255 (where the name shows).

## Scope
- `LOOK_V2_KEYS` + optional `pet`; `rowOf` pet case; `validatePixelLookV2`; `ITEM_KEYS` in `src/lib/points/shop.ts`; look save refuses another org's pet or a non-pet item (422 `not_allowed`) and a locked priced pet (422 `item_locked`); audited.
- Pure `petOfStored` and a sibling `SeatView.pet` draw key in `layout.ts` (never inside `CharacterLook`, so old tabs keep parsing).
- POR-06 picker: Pet section with No pet, owned pets, priced pets with price and Unlock, preview shows the pet; copy in `src/ui/copy/`.

## Out of scope
- Drawing the pet on maps (GAME-040/041).

## Acceptance criteria
- [ ] A member equips one pet or No pet; the choice survives reload (test).
- [ ] A priced pet not unlocked cannot be saved (422 `item_locked`); Unlock deducts the price once (PTS-09 rules).
- [ ] Another org's pet id is refused (R6 db test); refusals are 422, never 401/403 after a write (R7).
- [ ] `CharacterLook` is unchanged; `SeatView.pet` is a separate optional field.

## Technical notes
- Security review applies (server and look validation).

## Test plan
- Unit: validator, refs, petOfStored, picker state.
- DB: look save with pets, R6.
- Manual: unlock and equip as a member.

## Notes / answers from Ming
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).

### 2026-12-16 — claude — DONE
- Agent calls: 6, tokens ~471k total (api-platform-engineer×1 default 52k, frontend-developer×1 default 68k, planner×1 default 125k, implementer×1 default 107k, reviewer×1 default 60k, security-ai-generated-code-auditor×1 default 60k; in/out split not reported)
- Done: consult (api, ui), plan READY (no High path, DM-1..8 defaults), attempt 1 PASS, security no blockers (one 🟡 test gap); PR https://github.com/mmlabs-online/simap/pull/497.
- In progress / next: Ming confirms DM defaults and merges; then GAME-040 (pets at rest on room maps) reads `SeatView.pet`.
- Gotchas: GAME-040/041 must use only the `toSeatView`-checked `pet` value; DM-3 maps Type → `sleep`.
