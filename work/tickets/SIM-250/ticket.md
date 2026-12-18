# SIM-250: Christmas decor items: big tree, snowman, Santa and Snow Queen

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-249 |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/544 |

## Goal
Admins can place a Christmas decor set on the room map from the layout editor: a big tree, a snowman, Santa and a
Snow Queen, using the art already drawn by `scripts/sprites/xmas.mjs`.

## Scope reference
- `docs/spec-v1.md` LAY-07 *Decor items* (SIM-178) and the `MapItem` row of §2: new library keys seeded per org like
  `rug` / `counter.coffee`.
- SHL-04 / SHL-06 / §10 list "Christmas trees on the map" and seasonal map items as out of scope with "Ming tickets
  them later"; this is that ticket (Ming, 2026-12-17). The plan amends those lines and LAY-07.
- Art: solo 2026-12-17 (`work/solo-log.md`), review sheet `work/solo-screenshots/2026-12-17-xmas/preview.png`.
  The Snow Queen is an original character, not Elsa (a copyrighted character).
- Style guide §2, §3, §7, §8 (32 px grid, palette, export and atlas convention).

## Scope
- Export the four sprites with `scripts/sprites/xmas.mjs --export` to `assets/art/export/decor.xmas.*.png` (a
  `package.json` script if the plan adds one, listed in CLAUDE.md Commands) and pack them into
  `public/sprites/office.png/json` with `pnpm sprites:pack --keep-atlas`.
- Sprite keys and item specs for `decor.xmas.tree`, `decor.xmas.snowman`, `decor.xmas.santa`,
  `decor.xmas.snowqueen` (anchor, tiles, blocks), registry and key list.
- A forward-only migration seeding the four `map_items` catalog rows per org (and for orgs created later, like
  SIM-178), with palette group, order, size and shown-in-palette.
- Layout editor palette preview, placement and layout validation work for the new keys like the other decor items.
- Style guide §7 inventory row and spec LAY-07 / §10 amendments.

## Out of scope
- Seasonal auto-show/hide tied to the season framework (SHL-04); items stay until an Admin removes them.
- Animation (twinkling lights), sit spots or any behaviour; Santa hats on avatars; new floors.
- Placing them with the LAY-08 AI generator.

## Acceptance criteria
- [ ] The atlas holds the four keys with the committed art; `decor.xmas.tree` is 64 × 128 drawn 2 tiles wide and
      4 tiles tall, the other three are 32 × 48 on a 1 × 1 footprint; existing frames are unchanged
      (committed-atlas test).
- [ ] Every org has the four catalog rows after the migration, and a new org gets them too; the migration is
      forward-only and expand-only (R2).
- [ ] The layout editor palette lists the four items with a preview image, and an Admin can place, move and save
      them; the room map draws them with the right anchor (the tree's footprint bottom on its tile row).
- [ ] The four items block walking on their footprint tiles (no avatar or blocking item shares those tiles), like
      `plant.tall`.
- [ ] Catalog reads and changes stay org-scoped (R6) and audited like the other map items.
- [ ] Spec LAY-07 and §10 / SHL-04 out-of-scope lines and the style guide §7 inventory are amended.

## Technical notes
- Files (from SIM-178 #384): `db/migrations/<ts>_map_items_xmas.sql`, `src/lib/sprites/keys.json`,
  `src/lib/sprites/item-spec.ts`, `src/lib/map-items/art.ts`, `scripts/sprites/placeholders.mjs` if needed,
  `scripts/sprites/committed-atlas.test.ts` (+ a `fixtures/atlas-before-sim-250.json`), golden snapshots
  (placement, editor, layout), `scripts/schema-check.mjs`, `docs/art/style-guide.md`, `docs/spec-v1.md`.
- Open question for the plan (ask Ming): the tree footprint. The art is 2 × 4 tiles; options are a 2 × 2 footprint
  (anchor `[0, -64]`, the top 2 tiles overhang) or 2 × 1 (anchor `[0, -96]`). Default proposal: 2 × 2.
- Risks: a tall sprite overhanging walls and avatars behind it (depth order); the 1 × 1 figures overhang 16 px like
  the Coat boy pet.

## Test plan
- Unit: item specs and anchors for the four keys; palette lists them; placement / layout golden snapshots; the
  committed atlas holds them unchanged after a re-pack; `scripts/sprites/xmas.test.ts` keeps the art pinned.
- DB: `pnpm test:db` map-items test sees the four rows per org; `pnpm schema:check`.
- Manual: `/dev/roommap-busy` or a dev page with the four items placed; screenshots in
  `work/tickets/SIM-250/screenshots/`.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier)
Plan approved (2026-12-17): Ming "Approve SIM-250 plan" — defaults D-1–D-5 accepted (tree 2 × 2, group `decor`, not offered to the AI generator, tree fixed size, `headroom` registry field).

## Handoff
2026-12-17 — /ticket — BACKLOG; created from the Christmas decor art solo (2026-12-17). First filed as SIM-248, renumbered: that ID was taken on main by the lobby pets ticket.

### 2026-12-17 — claude — BLOCKED
- Agent calls: 3, tokens ~299k total (database-optimizer×1 opus 62k, frontend-developer×1 opus 105k, planner×1 opus 132k).
- Done: renumbered from SIM-248 (ID taken on main by the lobby pets ticket); consults saved; plan.md READY with defaults D-1–D-5.
- In progress / next: Ming approves the plan (M-249) or changes D-1–D-5; then /run SIM-250 implements.
- Gotchas: the 64 x 128 tree needs a registry `headroom` field or the pack rejects it; the new seed body must be copied from 20261217100000_lottery_kiosk_wide.sql (not SIM-178); atlas tests have hard-coded frame totals in nine places.

### 2026-12-17 — claude — DONE
- Agent calls: 6, tokens ~412k total (implementer×2 opus 154k + 37k, reviewer×2 opus 94k + 39k, security-ai-generated-code-auditor×2 opus 51k + 36k).
- Done: attempt 1 implemented; review REWORK (migration version clashed with SIM-247.1 #541, atlas stale after BUG-043 #542); attempt 2 merged origin/main, renamed the migration to 20261217200100, regenerated the fixture and re-packed; review PASS; security: no findings both attempts. PR #544 opened.
- In progress / next: Ming reviews and merges #544 (CI test:db must be green); before deploy run the name-clash pre-check; after deploy look at the items in a real room.
- Gotchas: the atlas, keys.json and committed-atlas totals are shared by every art ticket, so another art merge means a re-pack; migration versions must be checked against main right before the PR.
