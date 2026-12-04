# GAME-018: Member look from org options

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, ui, ux |
| Gate | none |
| Depends on | GAME-014, GAME-017 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/287 |

Track: GAME (D136). Branch `ticket/GAME-018` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Members choose their look only from the options and items their Admin set up.

## Scope reference
Spec POR-06 (amended), VIS-06 (D130, D137 OQ-95).

## Scope
- POR-06 picker lists visible options and items; preview in 3 directions × 4 poses.
- Save writes `pixel_look_v2`; accepts visible refs or a hidden ref the member already wears; foreign or unknown refs → 422 `not_allowed`.
- Reads use `pixel_look_v2`, else map `pixel_look` indices.
- Derived look (no stored look) picks from the org's visible options.

## Out of scope
- Admin pages.

## Acceptance criteria
- [ ] A User cannot save an option outside the org's visible set (except one already worn).
- [ ] Maps render `pixel_look_v2` looks; old index looks still render.
- [ ] Derived looks follow the visible options.
- [ ] Preview shows every pose and direction.

## Technical notes
- Files: `src/app/api/me/**` or members route, `src/server/members/`, `src/ui/portal/`.
- Risks / open questions: Old image keeps writing `pixel_look`; new image must read both.
- Security follow-up from GAME-013 (security-review.md follow-up 1, carried by GAME-014's plan): the
  `pixel_look_v2` write must (a) confirm every referenced colour, hair-style and item id belongs to the verified
  token's org (`orgQuery`, `org_id = $1`, never by id alone), (b) accept only visible rows or a hidden row the member
  already wears, (c) allow only the known keys (skin, hair, style, shirt, pants, top/outfit, headwear, face) and
  refuse extra fields, (d) cap the JSON size; foreign, unknown or hidden-not-worn refs -> 422 `not_allowed` (POR-06,
  VIS-06). GAME-014 provides the org-scoped option rows (`src/server/character-options/character-options.ts`); lock
  order if the save locks options: `character_option_catalogs` row before option rows.

## Test plan
- Unit: ref resolution (v2, v1 mapping, hidden, foreign).
- Manual: change a look as User; view it on the map.

## Notes / answers from Ming
2026-12-04 — Ming: do not split; implement the whole ticket (server, save rules, maps and the member picker with the 3 directions × 4 poses preview) in one PR.

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
2026-12-04 — Claude Code — note added from GAME-014 (GAME-013 security follow-up 1).
2026-12-04 — Claude Code — note added from GAME-017: items are org rows in `wardrobe_items` (`src/server/wardrobe/wardrobe.ts`). Lock order for the look save: `wardrobe_items_seed` safety net, then the single `character_option_catalogs` row `for update` (reuse `inTx` from `src/server/character-options/edit.ts`), then option/item/member rows. Resolve item refs with `org_id = $1` (never by id alone); accept visible or a hidden item the member already wears; check the ref's slot; take the hair mode from the item row, not the client.

### 2026-12-04 — claude — DONE
- Agent calls: 7 (api-platform-engineer×1 ~57k, frontend-developer×1 ~69k, planner×2 ~?/~96k, implementer×1 ~221k, reviewer×1 ~110k, security-ai-generated-code-auditor×1 ~68k; default models)
- Done: PR https://github.com/mmlabs-online/simap/pull/287 into `feature/change-game-ui`. Planner proposed an A/B split; Ming chose one PR. Attempt 1 PASS; security PASS (notes only).
- In progress / next: Ming confirms assumptions A1, A3–A5, A8, A11–A17 and merges; GAME-019 and GAME-020 follow.
- Gotchas: chat/presence/check-in still read `pixel_look`; the contact-sheet CLI test can time out on this container (pre-existing).
