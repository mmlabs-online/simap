Status: READY

# Plan — GAME-036: Tolerate unknown wardrobe slots and look keys

## Scope summary
Ticket scope (spec VIS-08 *Starter set*, D208; architecture consult 2026-12-16):
- "`parseStoredLookV2` (`src/lib/character-look/refs.ts`) drops unknown optional keys instead of rejecting the whole look."
- "`listWardrobeItems` (`src/server/wardrobe/wardrobe.ts`) skips rows whose slot is not in `WARDROBE_SLOTS` (no 500)."
- "Browser readers (`src/ui/portal/pixel-look-api.ts`, `CharactersPage`) tolerate extra slots and keys."
- "`validatePixelLookV2` stays strict (a save with an unknown key is still refused) until GAME-039."
Out of scope: adding the `pet` slot, key, seed or art (GAME-037 to GAME-039).

Findings from the code:
- `refs.ts:19` rejects any unknown key (`return null`). Change: ignore unknown keys. The loop at `refs.ts:21-28` already builds `out` only from `LOOK_V2_KEYS` in canonical order. Required keys stay required and known keys stay strictly validated (non-UUID value still gives null).
- `wardrobe.ts:68` does `items[r.slot].push(...)`. For an unknown slot, `items[r.slot]` is undefined, so it throws and the route returns 500. Change: skip rows whose slot is not in `WARDROBE_SLOTS`.
- `pixel-look-api.ts:83` checks `WARDROBE_SLOTS.every(...)` only on known slots, so an extra slot in the response already passes. `readLook` uses `parseStoredLookV2`, so it is tolerant once the parser is. `CharactersPage.tsx:146` and `CharactersView.tsx:205` iterate `WARDROBE_SLOTS` only, so extra slots are ignored. No source change is needed there. A test locks the behaviour in.
- `validatePixelLookV2` (`src/lib/validate/pixel-look-v2.ts:5`) has its own `KEYS` check and does not use `parseStoredLookV2`. It is untouched, so the 422 stays.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A stored look with an extra unknown key resolves to the same character as without it | `refs.test.ts` › "ignores unknown keys" (parse result equals the look without the key, canonical key order); `resolve.test.ts` › same-character case |
| 2 | A `wardrobe_items` row with an unknown slot does not break GET `/api/wardrobe-items`; it is left out | `wardrobe.test.ts` › "listWardrobeItems skips rows with an unknown slot" (fake db, `server-only` mocked) |
| 3 | Saving a look with an unknown key is still refused (422, unchanged) | Existing `pixel-look-v2.test.ts` unknown-key case stays green; `git diff` shows `validate/pixel-look-v2.ts` untouched |
| 4 | No behaviour change for existing data; checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
None beyond release order: this must be live in production before GAME-037 runs (M-G7, ticket technical notes).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/character-look/refs.ts` | Remove the unknown-key rejection at line 19; update the doc comment | Scope bullet 1 | No |
| `src/lib/character-look/refs.test.ts` | Change the `extra` expectation at line 20 (now equals `full`); add tests | Criterion 1 | No |
| `src/server/wardrobe/wardrobe.ts` | In `listWardrobeItems`, skip rows whose slot is not in `WARDROBE_SLOTS` | Scope bullet 2 | No |
| `src/server/wardrobe/wardrobe.test.ts` (new) | Unit test with a fake `Query`, `vi.mock("server-only")` and `vi.mock` of `@/server/character-options/character-options` (`seedIfMissing`) | Criterion 2 (existing wardrobe tests are `.db.test.ts` and need Postgres) | No |
| `src/ui/portal/pixel-look-api.test.ts` | Add cases: GET look with an extra key is accepted; `loadItems` accepts an extra slot | Scope bullet 3 | No |

No file in the list matches a High path.

## Data model / migration
None.

## API contract
None changed. GET `/api/wardrobe-items` keeps its response shape and now leaves out unknown-slot rows. PUT `/api/me/look` is unchanged (422 on an unknown key).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `refs.test.ts` › parseStoredLookV2 ignores unknown keys | Extra key gives the same result as without it; known keys keep canonical order |
| `refs.test.ts` › still null for a missing required key or a bad known value | No loosening beyond unknown keys |
| `refs.test.ts` › wornRefs with an extra key in the stored v2 look | Uses the v2 look and does not fall back to v1 |
| `wardrobe.test.ts` › listWardrobeItems skips unknown slot | Rows of a known slot are grouped; the unknown slot (e.g. `pet`) is absent from `items`; no throw |
| `pixel-look-api.test.ts` › get tolerates an extra look key | Browser reader |
| `pixel-look-api.test.ts` › loadItems tolerates an extra slot | Browser reader |
| `pixel-look-v2.test.ts` (existing, unchanged) | Save with an unknown key is still refused |

## Approach
1. `refs.ts`: delete the line-19 check. The existing loop only copies `LOOK_V2_KEYS`, so unknown keys drop out. Update the comment ("unknown keys are ignored so a later release can add keys without breaking this image").
2. `wardrobe.ts`: add a `Set` or `includes` check against `WARDROBE_SLOTS` and `continue` on an unknown slot. The `ItemRow.slot` type stays as is.
3. Update and add the tests above. Browser code stays unchanged unless a test shows a gap.
4. Run the checks. Rules: R1 (the new server test sits in `src/server`, and `refs` stays in lib), R6 (the org-scoped query is unchanged), R7 (no route change), R4 (nothing outside the list).

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- `src/ui/portal/pixel-look-api.ts`, `CharactersPage.tsx` and `CharactersView.tsx` already ignore extra slots and keys, so only tests are added there. If the implementer finds a gap, fix it and record why in impl-log.
- `src/server/wardrobe/wardrobe.ts` is also edited by the later GAME-037 to GAME-039 tickets, which are sequential after this one. Expect a rebase if they are planned in parallel.
- Dropping unknown keys on read means a save from this image would silently remove a newer image's key. That is acceptable for the rollback case, and GAME-039 widens the validator.

## Blocking questions
None

## Split proposal
None (well under about 400 changed lines).
