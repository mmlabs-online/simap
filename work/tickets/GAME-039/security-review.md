# Security review — GAME-039

## Attempt 1

**Verdict: no blockers (no 🔴). Nothing to fix before PASS from a security view.** Code read only: the auditor had no Bash, so it could not run `git diff` or the checks. That `look.ts` is unchanged is taken from the plan and from reading the file.

### Findings

**🟢 Org scoping of pet ids in the look save is correct (R6).**
- `src/server/members/look.ts:66` builds `opts` from `readLookOptions(c, scope)`; its item query filters on `wardrobe_items where org_id = $1` (`src/server/character-options/look-options.ts:46`).
- `refusedKey` (`src/lib/character-look/refs.ts:83-97`) loops over `LOOK_V2_KEYS`, which now include `pet` (`src/lib/character-look/types.ts:30`). An id from org B finds no row and is refused with `not_allowed`.
- DB test `src/server/members/look.db.test.ts:452-471` covers org B's pet id and checks that the column and audit stay unchanged.

**🟢 Wrong-slot ids are refused in both directions.**
- `rowOf`, `refs.ts:72-75`: the `pet` key only matches rows with `slot === "pet"`.
- `top` only matches `top` or `outfit` rows (l. 71); `headwear` and `face` match their own slot, so a pet id never fits those keys.
- Tested at `look.db.test.ts:461-468`: a top id in `pet`, and a pet id in each of `top`, `headwear` and `face`.
- The worn exception compares per key (`worn[key] !== id`, refs.ts:94), so a hidden item worn in another key cannot be moved into `pet`.

**🟢 The `item_locked` check cannot be bypassed.**
- `ITEM_KEYS` includes `"pet"` (`src/lib/points/shop.ts:4`).
- Prices come from `wardrobe_items where org_id = $1 and price is not null` with no slot filter (`src/server/points/unlock.ts:189`), so priced pets are in the map.
- Refusal order is `refusedKey` (not_allowed), then `lockedLookKey` (item_locked) (look.ts:107-110); a wrong-slot priced item gets `not_allowed` and never reaches the lock check.
- Hidden cases: hidden and owned → `withOwnedVisible` lets it through and `owned` passes the lock; hidden, worn now and not owned → allowed by both (existing "kept until changed" rule); hidden, not worn and not owned → `not_allowed` (tested at l. 473-488).
- Priced and not unlocked while points are on → `item_locked` with nothing written (l. 429-437).

**🟢 Refusals come before any write (R7).** Both refusals are thrown inside the transaction before the `update` at look.ts:111. `LookAbort` rolls back; no new auth path or 401/403 was added. Status codes are 422 only.

**🟢 `SeatView.pet` stays inside the org (layout).**
- `src/server/layout/layout.ts:237-256`: `lookOpts` comes from the same org-scoped `readLookOptions`.
- The occupant is joined on `o.org_id = s.org_id` (l. 95), and the seats query is scoped to `org_id = $1` (l. 99).
- `petOfStored` (`src/lib/character-look/resolve.ts:147-152`) needs a same-org row with `slot === "pet"` and a non-null `builtinKey`. It returns only `pet.<builtinKey>`, never the item uuid or name (matches OQ-255: no name on the map).
- A stored id from another org resolves to null, so no key is sent.

**🟢 Pet values from the server are checked before the browser uses them.**
- `toSeatView` (`src/lib/sprites/map-view.ts:138`) keeps `pet` only when `isPetDrawKey` passes. Pattern `/^pet\.[a-z0-9][a-z0-9_-]{0,63}$/` (resolve.ts:143): anchored, one segment, lowercase; rules out path or `.`-segment injection, non-strings and over-long values.
- On the server, `builtin_key` is only set by seed migrations. Uploads insert `builtin_key = null` (`src/server/wardrobe/sheet.ts:141`), so an Admin-controlled value cannot reach `pet.<key>`.
- Tests: `src/lib/sprites/map-view.test.ts:198-201` and `src/lib/character-look/resolve.test.ts:349-354`.

**🟢 Input validation is unchanged and covers `pet`.**
- `src/lib/validate/pixel-look-v2.ts` takes its keys from `LOOK_V2_KEYS`. `pet` must be a canonical uuid, or null/absent. Unknown keys are still rejected (l. 14-15).
- `parseStoredLookV2` (refs.ts:18-31) follows the same rule.

**🟢 Layers (R1).** `resolve.ts`, `refs.ts` and `shop.ts` import only from lib. `layout.ts` is server code and imports lib. No UI-to-server import was added in the files read.

### Test gaps (optional, not blocking)

1. **🟡 (should-fix, test only)** The layout db test has no case where a member's stored `pet` is a real pet id from another org. It covers an unknown uuid at `src/server/layout/layout.db.test.ts:318`, which takes the same code path today. One assertion would pin R6 against a future change: set the occupant's `pixel_look_v2.pet` to org B's `cat_orange` id; expect no `pet` key on the seat view.
2. **🟢 note** AC2 says "balance down once". The pet unlock in `look.db.test.ts:398-413` inserts the ledger and unlock rows directly instead of going through the PTS-09 Unlock flow. The plan relies on the existing `pets.db.test.ts › a member unlocks a pet` test for the single purchase row. Acceptable, but the claim in this test's name is not proven here.

### Follow-ups (out of scope)
- When GAME-040/041 draw the map, use only the value checked by `toSeatView` and build frame keys by appending suffixes. Never read `raw.pet` directly.
