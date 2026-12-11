Status: READY

# Plan — SIM-152: New presence statuses with a coloured status pill on the name tag

## Scope summary
- `work/decisions.md` D172 (row at L180, the one the ticket follows): "Amends PRE-10 / D156: the four presence statuses
  become busy, in call, chill and need help (keys `busy`, `in_call`, `chill`, `need_help`), and the chosen status shows
  as a coloured pill (icon + lower-case label: busy red, in call blue, chill green, need help amber) above the member's
  name tag on the room map, replacing the small icon inside the tag; never by colour alone. Old keys `meeting`, `lunch`,
  `focus` read as no status (expand migration now, contract later). Ticket SIM-152."
- `docs/spec-v1.md` PRE-10 (L1630-1645), amended by D172: "a member picks one status from a fixed list or clears it ...
  No free text, no custom statuses ... 409 `not_checked_in` (domain refusal, never 401/403 after the auth wrapper, R7);
  a status value outside the list is 422 (validator in `src/lib/validate/`)"; "The status is stored on the member's
  presence row ... a forward-only expand migration (R2)"; "readable at every zoom like name tags, D80 ... Never shown by
  colour alone (D98); the icon has screen-reader text."
- Ticket scope: keys in order `busy`, `in_call`, `chill`, `need_help` everywhere; expand migration; pill above the name
  tag (icon + label, status colour), replaces the icon inside the tag; same placement for seated and off-seat
  characters; does not cover the chat bubble or the emote badge (SIM-090 layout); original pixel icons (D45).
- Mock-up (Ming, via orchestrator): solid coloured pill, white icon + text, lower-case labels; busy red
  (minus-in-circle), in call blue (phone), chill green (smiley), need help amber (question mark); above the black name tag.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Status dropdown offers busy, in call, chill, need help and Clear; API accepts only these keys (422 `invalid_status` otherwise); 409 `not_checked_in` unchanged (R7) | `PresenceStatusPicker.test.tsx` › "offers the four statuses in order, Clear when one is set"; `validate/presence.test.ts` › "accepts the four new keys and null; refuses meeting/lunch/focus and others"; `route.test.ts` › "unknown value -> 422 invalid_status" (list now includes `meeting`, `lunch`, `focus`); existing 409 test in `route.test.ts` and `presence.db.test.ts` unchanged and green |
| 2 | Migration forward-only and expand-safe: previous image can still write `busy`, `meeting`, `lunch`, `focus`; new image writes only the new keys and shows an old key as no status | New migration file only (no edit to `20261208120000_presence_status.sql`, `git diff --stat db/migrations`); `pnpm schema:check` check "14 presence.status_key accepts old and new keys and null" + bad-key refusal; `presence.db.test.ts` › "an old key written by the previous image reads as no status" (CI `pnpm test:db`); `status.test.ts` › `toStatus` cases |
| 3 | Map: member with a status shows a pill above the name tag with icon + label in its colour, matching the mock-up; never by colour alone | `StatusPill.test.tsx` (icon `data-status-icon`, lower-case label text, tone class, white text token); `SeatOverlay.test.tsx` › "PRE-10 v2: a present seat with a status renders a pill above its tag; the tag has no icon"; `tokens.test.ts` AA pairs `on-action` on the four status tokens (both themes); screenshots (AC 6) |
| 4 | Pill follows seated and off-seat characters, readable at every zoom, does not hide the chat bubble, the emote badge or a neighbour's name tag | `tag-layout.test.ts` › pill block tests (no overlap with neighbour tag/pill, obstacles, clamping, compact fallback, no-pill layout unchanged); `emote-layout.test.ts` › "badge avoids own pill"; `follow.test.ts` › "pill above tag, bubble above pill, emote avoids pill"; `FollowTags.test.tsx` › "renders the pill for a follower with a status"; `SeatOverlay.test.tsx` › "pill classes identical at zoom 0.5, 1, 3" and "seated bubble sits above the tag block" |
| 5 | Who's here list and seat label show the new labels; copy in `src/ui/copy/` | `WhosHere.test.tsx` › "shows icon + label for in_call"; `SeatOverlay.test.tsx` › "seat aria-label ends with the status label"; `grep -n "in call\|need help" src/ui/copy/presence.ts` |
| 6 | Screenshots of the four pills on the map (desktop and 390 px) for Ming | Files exist in `/tmp/claude-0/s/530852725506/scratchpad/sim152/` (step 10 of Approach), paths recorded in `impl-log.md`; orchestrator attaches them to the PR |

## Ming verification after merge
- Look at the pills on a real room map (light and dark theme, phone and desktop) and confirm the two adjusted colours
  (chill green, need help amber; see Assumptions) read as the mock-up. Everything else is covered by tests and the
  scratch screenshots.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261208160000_presence_status_v2.sql` | New: drop and re-add `presence_status_key_check` with old + new keys | AC 2, R2 expand (after `20261208140000_seat_sets_seed_lock.sql`) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `scripts/schema-check.mjs` | L1383-1391: loop old + new keys; name "accepts old and new keys and null" | AC 2 | No |
| `src/lib/presence/status.ts` | `PRESENCE_STATUSES = ["busy","in_call","chill","need_help"]`; add `toStatus(raw: unknown): PresenceStatus \| null` | AC 1, 2 | No |
| `src/lib/presence/status.test.ts` | Keys + `toStatus` tests | R5 | No |
| `src/lib/validate/presence.test.ts` | New keys accepted, old keys refused (`validate/presence.ts` itself needs no change: it uses `isPresenceStatus`) | AC 1 | No |
| `src/server/presence/presence.ts` | L64 `status_key: string \| null`; L74 `status: toStatus(r.status_key)` | AC 2 (old key reads as none) | No |
| `src/server/presence/read.ts` | L49 `status: toStatus(r.status_key)` | AC 2 | No |
| `src/server/presence/presence.db.test.ts` | Rename old keys in L484, L507, L532, L562 to new keys; add old-key-reads-as-none test | AC 2 | No |
| `src/app/api/me/presence/status/route.test.ts` | L70: add `"meeting"`, `"lunch"`, `"focus"`, `"in call"` to the 422 list; one 200 with `in_call` | AC 1 | No |
| `src/ui/copy/presence.ts` | `status.label` (sentence case: Busy, In call, Chill, Need help) and new `status.pill` (lower-case: busy, in call, chill, need help) | AC 3, 5, D36 | No |
| `src/ui/presence/StatusIcon.tsx` | `SHAPES` for the four new keys (busy shape kept; new phone, smiley, question mark); doc comment | AC 3, D45 | No |
| `src/ui/presence/StatusIcon.test.tsx` | Four keys, distinct paths | R5 | No |
| `src/ui/presence/StatusPill.tsx` | New: the pill (tone class, `StatusIcon`, lower-case label, compact = icon only), fixed `PILL_H` height | AC 3 | No |
| `src/ui/presence/StatusPill.test.tsx` | New: label, icon, tone, compact, aria-hidden | AC 3 | No |
| `src/styles/tokens.css` | Four tokens `--color-status-busy/-call/-chill/-help` in the light `@theme` block (~L36-43), the dark block (~L154-161) and the light-scope block (~L202-209), same values in all three | AC 3 (solid pill, white text, AA) | No |
| `src/lib/color/tokens.test.ts` | L135-152: add `["on-action","status-busy"]` etc. to `TEXT_PAIRS` | AC 3 (AA) | No |
| `src/lib/sprites/tag-layout.ts` | Remove `STATUS_W` and `extra`; add `PILL_H`, `PILL_PAD`, `PILL_COMPACT_W`, `pillWidth(label)`; `TagSeat.pillW?`; `PlacedTag.pill`; layout the tag + pill block | AC 4 | No |
| `src/lib/sprites/tag-layout.test.ts` | Replace the "status icon width (PRE-10)" block (L53-74) with pill tests | AC 4 | No |
| `src/lib/sprites/emote-layout.ts` | Optional `pill: Rect \| null`: own rects include it; the "above" candidate goes above the pill | AC 4 | No |
| `src/lib/sprites/emote-layout.test.ts` | Pill cases | AC 4 | No |
| `src/lib/sprites/follow.ts` | `FollowEls.pill?`, `pillW`; `applyFollow` places pill above tag, bubble above pill, passes pill to `emoteRect` | AC 4 | No |
| `src/lib/sprites/follow.test.ts` | Pill cases | AC 4 | No |
| `src/ui/roomlayout/SeatOverlay.tsx` | `NameTag` loses the icon; draws `StatusPill` at `placed.pill`; `layoutTags` gets `pillW`; emote obstacles include pills; seated bubble anchored above the tag block | AC 3, 4, 5 | No |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | Update L188-203 (icon-in-tag tests) to pill tests; add zoom and bubble tests | AC 3, 4 | No |
| `src/ui/roomlayout/FollowTags.tsx` | Seat gets `status?`; renders a pill element (`data-follow-pill`) registered in the store | AC 4 | No |
| `src/ui/roomlayout/FollowTags.test.tsx` | Pill render case | AC 4 | No |
| `src/ui/roomlayout/RoomMap.tsx` | L605-612: pass `status: presenceView.statuses?.[seat.id]` to `FollowTags` | AC 4 | No |
| `src/ui/checkin/PresenceStatusPicker.test.tsx` | New keys/labels | AC 1 | No |
| `src/ui/checkin/WhosHere.test.tsx` | New keys/labels | AC 5 | No |
| `src/ui/checkin/presence-api.test.ts` | Rename old key | Keeps tests green | No |
| `src/lib/presence/whos-here.test.ts` | Rename old key | Keeps tests green | No |
| `src/ui/roomlayout/focus-map-seat.test.ts` | Rename old key if it uses one (consult lists it) | Keeps tests green | No |
| `docs/spec-v1.md` | PRE-10 L1634-1635 and L1641: new four statuses, pill above the tag, cite D172 | Spec is source of truth (CLAUDE.md) | No |

No other file. `PresenceStatusPicker.tsx`, `WhosHere.tsx`, `validate/presence.ts`, the route and `CheckinPage.tsx` need no
code change (they read `PRESENCE_STATUSES` / `presenceCopy.status.label`); touch them only if typecheck says so and
record why.

## Data model / migration
`db/migrations/20261208160000_presence_status_v2.sql` (forward-only, expand):
```sql
-- SIM-152 (D172): presence status v2. Expand: the check accepts the old keys (the previous image still writes them)
-- and the new ones. The new image writes only busy, in_call, chill, need_help and reads an old key as no status.
-- Contract (follow-up): null the old keys, then re-add the check with the four new keys only.
alter table presence drop constraint presence_status_key_check;
alter table presence add constraint presence_status_key_check
  check (status_key is null or status_key in
    ('busy', 'in_call', 'chill', 'need_help', 'meeting', 'lunch', 'focus'));
```
- No column change; `presence.status_key text null` stays. Existing rows already satisfy the wider check.
- No transaction control in the file (the migrator refuses it, `scripts/migrate-smoke.mjs` L99); the migrator runs the
  file as one unit, so there is no window without a check. The table is small; the brief lock is acceptable.
- Rollback: the previous image writes only old keys, all accepted. A rolled-back image reading a new key gets an unknown
  string; its UI renders no icon for it (no crash, statuses end with the work day, PRE-05).
- Downgrade script: none (forward-only, R2). Contract is a follow-up ticket.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/me/presence/status` | `{ status: "busy" \| "in_call" \| "chill" \| "need_help" \| null }` | `{ presence }` (unchanged shape) | 200; 400 bad body; 422 `invalid_status` (now also for `meeting`, `lunch`, `focus`); 409 `not_checked_in`; 401/403 from the auth wrapper only (R7) | Signed-in member of the token's org (unchanged, R6) |
| GET | presence reads (`/api/me/presence`, room presence) | unchanged | `status` is one of the four new keys or `null`; an old stored key reads as `null` | unchanged | unchanged |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/presence/status.test.ts` › "PRESENCE_STATUSES is busy, in_call, chill, need_help in order" | AC 1 |
| `src/lib/presence/status.test.ts` › "toStatus: new keys pass; meeting, lunch, focus, '', 'Busy', null, 1 -> null" | AC 2 |
| `src/lib/validate/presence.test.ts` › "accepts the four keys and null; refuses meeting, lunch, focus, 'in call', 'Busy'" | AC 1 |
| `src/app/api/me/presence/status/route.test.ts` › "unknown value -> 422 invalid_status" (extended list) and "200 with in_call" | AC 1 |
| `src/server/presence/presence.db.test.ts` › "an old key written by the previous image (raw SQL) reads as no status in my presence and the room read" | AC 2 |
| `src/server/presence/presence.db.test.ts` › existing set/clear/409/check-out tests with new keys | AC 1, R7 |
| `scripts/schema-check.mjs` › "14 presence.status_key accepts old and new keys and null" | AC 2 |
| `src/lib/color/tokens.test.ts` › "light/dark pairs pass AA" with `on-action` on `status-busy`, `status-call`, `status-chill`, `status-help` | AC 3 |
| `src/ui/presence/StatusIcon.test.tsx` › "four keys, four distinct shapes, currentColor, crispEdges" | AC 3, D45 |
| `src/ui/presence/StatusPill.test.tsx` › "renders icon + lower-case label in the status tone with white text"; "compact renders the icon only"; "aria-hidden, pointer-events-none, height PILL_H" | AC 3 |
| `src/lib/sprites/tag-layout.test.ts` › "pillWidth: need help is the widest; caps none (labels fixed)" | AC 4 |
| `src/lib/sprites/tag-layout.test.ts` › "a lone tag with a pill: pill centred on the tag, bottom at tag.top - GAP" | AC 3, 4 |
| `src/lib/sprites/tag-layout.test.ts` › "two adjacent seats with pills (Vietnamese names): no tag/pill overlaps any other tag/pill" | AC 4 |
| `src/lib/sprites/tag-layout.test.ts` › "row 1 of a pilled seat clears row 0's pill (block step)" | AC 4 |
| `src/lib/sprites/tag-layout.test.ts` › "a tag near the top clamps so its pill stays inside the area (pill.top >= 0)" | AC 4 |
| `src/lib/sprites/tag-layout.test.ts` › "pills never cover an obstacle (open-tag rects)" | AC 4 |
| `src/lib/sprites/tag-layout.test.ts` › "crowded: the pill goes compact (icon only) before any overlap; impossible density still gives every seat a tag" | AC 4 |
| `src/lib/sprites/tag-layout.test.ts` › "seats without pills lay out exactly as before" (existing tests unchanged) | regression |
| `src/lib/sprites/emote-layout.test.ts` › "with a pill: above candidate sits above the pill; no candidate hits the own pill" | AC 4 |
| `src/lib/sprites/follow.test.ts` › "with a pill: pill bottom at tag top - FOLLOW_GAP; bubble bottom above the pill; emote avoids the pill; hidden without a point" | AC 4 |
| `src/ui/roomlayout/FollowTags.test.tsx` › "a follower with a status renders data-follow-pill with icon + label; none without" | AC 4 |
| `src/ui/roomlayout/SeatOverlay.test.tsx` › "PRE-10 v2: a present seat with a status renders data-status-pill above its tag; the tag has no icon; label ends with the status" | AC 3, 5 |
| `src/ui/roomlayout/SeatOverlay.test.tsx` › "an away or vacant seat shows no pill at the seat" | AC 4 |
| `src/ui/roomlayout/SeatOverlay.test.tsx` › "pill classes are identical at zoom 0.5, 1 and 3 (fixed screen px, D80)" | AC 4 |
| `src/ui/roomlayout/SeatOverlay.test.tsx` › "a seated bubble with room above sits above the tag block (does not cross the tag or pill)" | AC 4 |
| `src/ui/roomlayout/SeatOverlay.test.tsx` › "emote obstacles include neighbours' pills" | AC 4 |
| `src/ui/checkin/PresenceStatusPicker.test.tsx` › "offers Busy, In call, Chill, Need help in order; Clear only when a status is set" | AC 1 |
| `src/ui/checkin/WhosHere.test.tsx` › "a row with need_help shows icon + Need help" | AC 5 |

## Approach
1. Confirm SIM-151 is on `main` (board: MERGED) and rebase `ticket/SIM-152` on `main` first (ticket note).
2. Keys: change `PRESENCE_STATUSES`; add pure `toStatus` (returns the key when `isPresenceStatus`, else `null`). Use it
   in `presence.ts` `toDto` and `read.ts` L49; widen the row types to `string | null`. Server imports lib (R1 ok).
3. Migration (R2): new file above; never edit `20261208120000_presence_status.sql`. Update `schema-check.mjs` 14b.
   Run `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check` against the local compose DB, and `pnpm test:db`
   locally if possible (CI runs it).
4. Copy (D36): `status.label` sentence case for the dropdown, Who's here and the seat aria-label; `status.pill`
   lower-case for the pill. `focusLabel` and `seatLabel` keep taking the label string.
5. Icons (D45, D98): 16-unit grid, `currentColor`, `fillRule="evenodd"`, crisp edges, each a distinct silhouette.
   `busy` keeps today's minus-in-circle path (already matches the mock-up). `in_call`: a handset (diagonal receiver
   with two ear/mouth blocks). `chill`: a ring face with two eye pixels and a smile (evenodd cut-outs). `need_help`:
   a question mark (hook + stem + dot). Drawn originally, no copied glyphs. Check legibility at 12 px.
6. Colours: four new tokens in `tokens.css` (all three blocks, same hex; the pill is a solid fill, so it does not change
   with theme): busy `#dc2626`, call `#2563eb`, chill `#15803d`, help `#b45309`; text and icon use
   `--color-on-action` (white). Add the four AA pairs to `tokens.test.ts`. Tailwind utilities `bg-status-*` come from
   `@theme static`.
7. `StatusPill` (`src/ui/presence/`): `pointer-events-none absolute z-10 flex items-center gap-1 rounded-full px-2
   text-caption leading-none font-semibold whitespace-nowrap text-on-action` + literal tone class map
   (`bg-status-busy` ...), `style.height = PILL_H` plus position; `StatusIcon` `size-3`; label hidden when `compact`.
   `aria-hidden` like the name tag: the seat button's aria-label carries the status text (PRE-10 screen-reader text).
8. Layout (pure, `tag-layout.ts`): `PILL_H = 18`, `PILL_PAD = 32` (px-2 both sides + 12 px icon + 4 px gap),
   `PILL_COMPACT_W = 28`, `pillWidth(label) = codePoints * CHAR_W + PILL_PAD`. A seat with `pillW` lays out a block:
   tag rect as today, pill rect centred on the tag's centre x (clamped into the area) with bottom at `tag.y - GAP`.
   For a pilled seat: tag y clamps to at least `PILL_H + GAP`; row step = `TAG_H + GAP + PILL_H + GAP`; the row-0
   reserved slot includes the compact pill; a candidate's overlap is tag + pill against `taken` and `reserved`; both
   rects are pushed to `taken`. Tries: today's six with the full pill, then the six with the compact pill; the forced
   path picks the least-overlap short tag + compact pill. Seats without `pillW` keep exactly today's candidates.
   `PlacedTag.pill = { left, top, width, compact } | null`. Remove `STATUS_W` and the `extra` argument.
9. Wiring: `SeatOverlay` passes `pillW: pillWidth(presenceCopy.status.pill[s])`; `NameTag` drops the icon; draws
   `StatusPill` at `placed.pill`; emote call passes `pill` and adds neighbours' pills to obstacles; `bubbleRect` gets
   the anchor top `min(box.top, blockTop)` for a seat with a placed tag (block top = pill top or tag top), so the
   bubble sits above tag + pill when there is room, else below the seat as today. `emote-layout.ts`: optional `pill`.
   `follow.ts`: pill at `(p.x, tagY - TAG_H - FOLLOW_GAP)` with the same -50%/-100% translate as the tag; bubble bottom
   at the pill top - `FOLLOW_GAP`; emote gets the pill rect. `FollowTags` renders the pill (`data-follow-pill`,
   `invisible` until placed) and registers it in the store; `RoomMap` passes `status`.
10. Screenshots (scratch only, nothing lands in the repo; `require('playwright')` works, do not install anything):
    - `pnpm build` (a required check anyway) and note the CSS file(s) in `.next/static/css/`.
    - `mkdir -p /tmp/claude-0/s/530852725506/scratchpad/sim152` and symlink `node_modules` there to
      `/home/user/simap/node_modules` so bare imports resolve.
    - Scratch Vitest config `/tmp/claude-0/s/530852725506/scratchpad/sim152/shots.config.mts` that imports
      `/home/user/simap/vitest.config.ts` and overrides `test.include` with the scratch `*.shot.tsx` file (root
      `/home/user/simap` so the `@/` alias works). Run `pnpm exec vitest run --config <that file>` from the repo.
      If Vitest will not pick up a file outside the root, an equivalent scratch runner is fine; record what was used.
    - The shot file reuses the `SeatOverlay.test.tsx` fixture pattern (L13-35, L147-160: `office.json` manifest,
      `buildDrawList`) with four present seats (busy, in call, chill, need help; one Vietnamese name), one with a
      bubble and one with an emote, plus one off-seat follower with need help rendered by `FollowTags`. Because SSR does
      not run refs or layout effects, compute follower transforms in Node by calling `applyFollow` with plain
      `{ style }` objects and write them into the markup's `style` attributes. Wrap in
      `<html data-theme="light"><link rel="stylesheet" href="file:///home/user/simap/.next/static/css/...">` with a
      `bg-canvas` container sized to `canvasSize`; write `map-light.html` and a `data-theme="dark"` copy.
    - Scratch Playwright script (Chromium): viewports 1280x800 and 390x844 (deviceScaleFactor 2), zoom 1 and 3 renders;
      save `pills-desktop.png`, `pills-390.png`, `pills-desktop-dark.png`, `pills-390-zoom3.png` in
      `/tmp/claude-0/s/530852725506/scratchpad/sim152/`. Look at them; record paths in `impl-log.md`.
11. Spec: amend PRE-10 L1634-1635 and L1641 to the D172 wording.
12. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, plus
    `pnpm schema:check` / `pnpm migrate:smoke` locally (DB change).

Rules: R1 (lib pure, ui → lib, server → lib; `StatusPill` in `src/ui/presence/`), R2 (new forward-only expand
migration), R6 (no query change, still scoped by the token's org), R7 (codes unchanged; 422 and 409 are domain
refusals), R3 (no config), R4 (file list above), R5 (tests listed), D36 (copy in `src/ui/copy/presence.ts`), D45/D98
(original icons, icon + text), D80 (fixed screen px, zoom-independent classes).

## Specialist input used
- frontend-developer: adopted `toStatus` in both server mappers; new migration dropping and re-adding the check with all
  seven keys; `StatusPill`; block layout in `layoutTags`; drop `STATUS_W`/`extra`; pill into `emoteRect`; bubble above
  the pill; follow wiring incl. `RoomMap.tsx`; schema-check L1387; the test list. Reused the colour finding but chose new
  tokens instead of `--color-danger/info/success/warning` (those are muted text colours, e.g. warning `#855c15` is brown,
  far from the mock-up).
- ux-architect: adopted the contrast analysis (green-600 and amber with white fail; green-700 passes), fixed pill height,
  block height in `slots`/`base`/`step`, obstacles checked against the whole block, drop-the-label-first compact
  fallback, never hide a neighbour's tag, lower-case labels. Rejected dark text on amber (Ming's mock-up and the
  orchestrator ask for white text; a darker amber passes instead). Rejected 12x12 grid + CSS `mask-image` (the existing
  16-unit `StatusIcon` already renders in `currentColor` at 12 px; no new mechanism needed). "Cap 2 rows" not adopted:
  today's layout already tries rows 0-2 and the forced path; unchanged.

## Assumptions
- **Colours (for Ming):** white text and icon on a solid fill (`--color-on-action`). Busy `#dc2626` (red, white 4.8:1)
  and in call `#2563eb` (blue, 5.2:1) pass AA as in the mock-up. Chill: mock-up-like green `#16a34a` is 3.3:1 (fails),
  so `#15803d` (darker green, 5.1:1). Need help: amber `#f59e0b` with white is 2.1:1 (fails), so `#b45309` (darker
  amber / burnt orange, 5.0:1). Same values in light and dark theme. Ming can swap hexes after seeing the screenshots;
  `tokens.test.ts` enforces AA on any choice.
- **Casing:** the pill shows lower-case labels (mock-up). The dropdown, Who's here list and seat aria-label use
  sentence case (Busy, In call, Chill, Need help) to match the rest of the UI ("Set status", "Clear status").
- **Old keys:** read as no status (ticket AC and D172 row at L180). Note: `work/decisions.md` has **two D172 rows**
  (L179 and L180) and they disagree: L179 maps old keys (meeting→in call, lunch→chill, focus→busy), L180 says none. The
  ticket follows L180; impact is tiny (statuses end with the work day). The orchestrator should ask Ming to keep one row.
  `work/backlog.md` also has two SIM-152 rows (L252, L253); the orchestrator should drop one on `main`.
- **Clear:** the dropdown keeps today's behaviour (Clear item only when a status is set), which satisfies "offers ...
  and Clear".
- **Placement:** pill centred horizontally on its name tag, 2 px gap; the pill and tag are `aria-hidden`; the seat
  button's label carries the status. In a crowded layout the pill drops its label (icon only) before anything overlaps;
  the icon keeps the status distinguishable without colour.
- **Bubble:** the seated chat bubble moves up to sit above the tag + pill when there is room (today it is anchored to the
  seat box and can cross the tag); off-seat already stacks bubble above tag. Off-seat followers still do not avoid other
  characters' tags (unchanged behaviour, out of scope).
- **Rollout:** a browser still running the previous bundle during deploy may receive a new key and show no icon for it;
  no crash. Acceptable for a display-only field (D78).
- **Hotspot:** SIM-150 (DONE, not merged) touches the seat-set migration/schema area; if it edits
  `scripts/schema-check.mjs`, expect a rebase there. The new migration timestamp `20261208160000` sorts after SIM-150's
  `20261208140000`.
- **Follow-up:** contract migration (null old keys, check with four keys only) as a new ticket after this image is live.

## Blocking questions
None

## Split proposal
None. Estimate ~450-550 changed lines, about half mechanical key renames in tests. If the diff runs well past that,
split: slice 1 = keys, migration, copy, icons, colours (AC 1, 2, 5); slice 2 = pill layout and screenshots (AC 3, 4, 6).
