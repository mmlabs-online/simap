## Attempt 1 — 2026-12-11
Verdict: PASS

Scope: slice A only (D191, Q1 reading (a)). Slice B (compiler, repair, output DTO) is SIM-119.3b and was not reviewed.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2251 files)
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit)
- `pnpm check:layers` — exit 0, "check-layers: 2141 files, no violations"
- `pnpm test` — exit 0, "Tests 8609 passed | 7 skipped (8616)", matches impl-log
- `pnpm build` — exit 0
- A10 grep `Date|Math.random|process.env|fetch(|server-only` over `src/lib/layout-ai` and `src/lib/validate/layout-ai.ts` — empty (grep exit 1)

### Acceptance criteria
- [x] A1 palette / role / seat set — `findItem` `src/lib/validate/layout-ai.ts:99-110` (`not_in_palette`, `wrong_kind`), `resolveSet` `:247-253` + `:292-294` (`unknown_seat_set`); brief holds only `!hidden` rows and visible sets with a valid shape (`src/lib/layout-ai/brief.ts:185`, `:215`). Tests `layout-ai.test.ts:73`, `:100`, `:128` pass.
- [x] A2 outside the room — interior box for floor zones / non-wall items / desk anchors (`layout-ai.ts:196-201`, `:234-236`, `:296-298`), whole grid for wall-layer items (`:197-198`), opening span check (`:142-154`), `no_perimeter` (`:140-141`). Door extent along the wall is `w` on every wall, which is correct: the registry door is 1x2 at rotation 0 and turns to 2x1 (`door.e`/`door.w`, keys.json:2901-2932) on e/w walls. Tests `:137` (incl. rotated custom.1), `:189`, `:196`, `:254` pass.
- [x] A3 `bad_output` only at the top level — `parsePlan` `layout-ai.ts:318-329`; per-entry problems go through `begin`/`issue` (`:70-80`). Tests `:46`, `:56`.
- [x] A4 caps and hygiene — array caps keep the first N (`:122-126` and peers), per-group / total desk caps (`:285-291`), id format + uniqueness across the plan (`claimId` `:85-96`), running floor cap (`:237-240`, same formula as `floorCellsWithinCap` in `validate/layout.ts`), `cleanText` C0/C1 → space, collapse, NFC, 200 code points (`:30-36`), own-property reads only (`get` `:24`). Tests `:262`, `:292`, `:303`, `:313`, `:324`.
- [x] A5 size suggestion — `parseSizeSuggestion` `layout-ai.ts:38-59` (integers 1..64 via `PLAN_LIMITS.gridMax = LAYOUT_LIMITS.grid`, w/h ignored when invalid). Test `:346`.
- [x] A6 JSON schema — `schema.ts:92-193` uses only the `JsonSchemaNode` keywords; `obj` makes every property required with `additionalProperties:false` (`:108-114`); `str` drops empty enums (`:102-105`); `enums:false` path (`:129-135`). Tests `schema.test.ts:27-76`.
- [x] A7 brief — roles from registry group / kind (`brief.ts:154-163`), facings from `spec.rotations` via `ROTATION_TO_DIR` (`:189-191`), window wall fit (`:166-172`), deterministic sort (`:206-223`), stable `briefText` (`:228-255`). Tests `brief.test.ts:14-68` (inline snapshot, Vietnamese name, input order and no mutation).
- [x] A8 seat mapping (D113, reading a) — `mapSeats` `seat-map.ts:46-70` follows plan section 5 steps 1-5; seats keep id, code and own set (`toOut` `:24`); protected seats only ever go to kept or `unplaced`. Tests `seat-map.test.ts:16-90` (codes asserted at `:27`, high-seq protected seat kept at `:37`, chair-only shortfall at `:72`, own hidden set at `:81`).
- [x] A9 `minimumDeskCount` — protected count per class (`seat-map.ts:33-37`). Test `seat-map.test.ts:104`.
- [x] A10 pure lib — all imports are `@/lib/*` or relative within `src/lib`; no `server-only`; grep empty; `check:layers` clean.
- [x] A11 checks green — see above.

### Implementer choices (impl-log "Deviations"), judged
- Absolute opening offset with inner span n/s 1..w-2, e/w 2..h-2 — accepted; it is the binding interface comment and the same span as the plan's wording.
- Wall-layer bounds keyed on `layer === "wall"`; registry `picture.wall` is layer furniture — accepted (follows the registry; follow-up is recorded).
- `bad_field` for bad id format, ref `<array>[<index>]` for unusable ids — accepted (a duplicate or malformed id cannot identify the entry).
- `rows`/`cols`/`aisle` out of range → `bad_field` — accepted (step 1 "field types and integers"; the desk caps still use `too_many`).
- Empty `seatSet` with no visible default → `unknown_seat_set`; canonical set name stored — accepted.
- Non-directional items get `facing: "s"` (rotation 0) — accepted (matches LAY-01 "non-directional item saves rotation 0").
- `room_too_small` skips floorZones / deskGroups / furniture, still checks decor — accepted (matches the plan's list; wall-layer decor may sit on the ring).
- `no_perimeter` from `walls.perimeter === true` only — accepted (strict reading of model output).
- `buildBrief` ignores `MapItemDto.kind` and uses spec roles — accepted (plan section 3 says roles come from `catalogSpecs`).

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found. R1: pure `src/lib` code, `@/` alias across directories, `check:layers` clean. R3: no env. R4: changed files are exactly the plan's file list plus the ticket's own `work/` files. R5: checks green, every new function has tests. R6: `ExistingSeat` is supplied by the route (comment `types.ts:92`); lib reads no data. R2/R7: not applicable.

### Blockers from review agents
None.

### Nits (do not block)
- 🟢 `RoomFrame.perimeter` (caller) and `plan.walls.perimeter` (model) can disagree: with a frame built with a perimeter and a plan that sends `perimeter:false`, the interior still excludes the ring; with the reverse, openings are checked against `WALL_RING` while the interior is the whole grid (`layout-ai.ts:146-147`, `:337`). Harmless in slice A; SIM-119.3b / SIM-119.4 should decide which one wins (e.g. rebuild the frame from the parsed plan, or reject a mismatch).
- 🟢 `cleanText` strips C0/C1 only, as the plan says; zero-width and bidi override characters (U+200B, U+202A-U+202E, U+2066-U+2069) pass through into `summary`/`reason`, which the Admin sees. Consider stripping them when the dialog shows the text (SIM-119.5) or here in a later ticket.
- 🟢 `bad_facing` for directional furniture is tested only with a non-direction string ("banana"); no case where a real direction is outside a restricted `spec.rotations` set. The logic (`layout-ai.ts:161-168`) is simple, so this is a coverage gap only.
- 🟢 `parseSizeSuggestion` accepts `valid:false` with a reason that cleans to `""`; the dialog would then show an empty reason. Decide in SIM-119.4 whether to map that to `bad_output`.
- 🟢 `mapSeats` keys assignments by `slotKey`, so duplicate slot keys would collapse; slot keys come from slice B's expansion (`${groupId}:${index}`, ids are unique), so this cannot happen in practice.

### Follow-ups (out of scope)
- From impl-log: wall-hung registry items (`picture.wall`, layer furniture) cannot go on the wall ring in v1; revisit in SIM-119.3b.
- Settle the frame/plan perimeter source of truth in SIM-119.3b (nit 1).
