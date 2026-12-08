# Consult — frontend-developer (SIM-152, 2026-12-08)

## Findings
- Status keys: `src/lib/presence/status.ts` (`PRESENCE_STATUSES`, `isPresenceStatus`, `statusBySeat`, `statusKey`); types in `src/lib/presence/types.ts`, `whos-here.ts`. Validator `src/lib/validate/presence.ts` `validateStatus` uses `isPresenceStatus` (list change only). Server: `src/server/presence/presence.ts` (~L64-74, L445), `read.ts` L30/49, `sql.ts` L16, `end.ts` L41 pass `status_key` untyped; route `src/app/api/me/presence/status/route.ts`.
- DB check: `db/migrations/20261208120000_presence_status.sql` `presence_status_key_check` (`busy`,`meeting`,`lunch`,`focus`).
- Copy `src/ui/copy/presence.ts` `status.label`; icons `src/ui/presence/StatusIcon.tsx` `SHAPES` (16-grid, currentColor, crispEdges), used by `PresenceStatusPicker.tsx`, `WhosHere.tsx` L84, `SeatOverlay.tsx` L47.
- Tests naming old keys: `status.test.ts`, `whos-here.test.ts`, `validate/presence.test.ts`, `presence.db.test.ts` (20 hits), `PresenceStatusPicker.test.tsx`, `WhosHere.test.tsx`, `presence-api.test.ts`, `StatusIcon.test.tsx`, `route.test.ts`, `focus-map-seat.test.ts`, `tag-layout.test.ts`. `scripts/schema-check.mjs` L1387 loops old keys.
- Old keys as none: add pure `toStatus(raw)` in `lib/presence/status.ts`, use in both server mappers.
- Layout today: seated `SeatOverlay.tsx` `NameTag` icon inside tag (`STATUS_W` 16 via `extra` in `tag-layout.ts`); `emoteRect` (`emote-layout.ts`) places badge above tag (sides with bubble); `bubbleRect` sits at `box.top`, unaware of the tag; off-seat `FollowTags.tsx` has no status; `RoomMap.tsx` L597/604 passes `statuses` only to SeatOverlay; `applyFollow` (`follow.ts` L60-93): tag → bubble at `tagY - TAG_H` → emote.
- Colours: `src/styles/tokens.css` `--color-danger`, `--color-info`, `--color-success`, `--color-warning` (+ `-tint`), light and dark (L36-43, 154-161, 202-209).

## Recommendations
1. `PRESENCE_STATUSES = ["busy","in_call","chill","need_help"]`; four new `StatusIcon` shapes; a `STATUS_TONE` map to tokens.
2. Migration `db/migrations/<ts>_presence_status_pill.sql`: drop and re-add `presence_status_key_check` with all 7 keys; never edit the applied file (R2); contract later.
3. `StatusPill` component; tag + pill as one block (`TAG_H + GAP + PILL_H`) in `layoutTags`; drop `STATUS_W`/`extra`; fixed screen px (D80); pill rect into `emoteRect`; bubble above the pill.
4. Follow: `status` in `FollowTags` seats and `FollowEls` (`pillH`); `applyFollow` accounts for pill height; wire `statuses` into FollowTags in `RoomMap.tsx`.
5. Tests: tag-layout, emote-layout, follow, FollowTags non-overlap; `toStatus`; DB test old+new keys.

## Risks
- Seated bubble already overlaps the tag; pill makes it worse — fix in the same change.
- Contrast AA in both themes (`tokens.test.ts`).
- Migration is a High path.

## Open questions
- Solid fill + light text vs tint + coloured text (mock-up: solid). Hide pill on hover/focus?
- Seat label casing.
