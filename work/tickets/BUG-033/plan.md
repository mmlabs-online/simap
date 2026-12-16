Status: READY

# Plan — BUG-033: Presence dot on the map name tags has the wrong colours: online should be green, away grey

## Scope summary
Bug ticket; the scope reference is the bug report in `work/tickets/BUG-033/ticket.md`:

> Expected
> - Online (present) member: the dot in the name tag is green.
> - Away member: the dot in the hover/focus tag is grey.

> Scope: In the presence view (`tags="always"`): present dot green, away dot grey, in `NameTag`, `FollowTags` and the
> hover/focus tag. Reuse the existing colours (`STATUS_DOT.occupied` / `STATUS_DOT.empty`, or the matching design
> tokens) instead of new hex values.

> Out of scope: the seat-state dots of the non-presence views (seat map, edit mode): unchanged. The away ring marker and
> "Away" text (BUG-018): unchanged. Status pills.

Decision context, `work/decisions.md` D149 (unchanged by this ticket): "in the presence view only a present member (a
character drawn) has an always-visible name tag, above the head ... the name shows only in the hover/focus tag, which
for an away seat carries a hollow ring and the word "Away" (not colour alone) ... Open tags (D77) and non-presence maps
(D50) unchanged." This fix changes only the dot colour; tag visibility, ring and "Away" word stay as D149 says.

### Root cause (confirmed, file:line)
- `src/ui/roomlayout/SeatOverlay.tsx:46` — `NameTag` dot is `rounded-full bg-current` inside a
  `bg-text-primary text-surface` pill (`:43`), so it renders in the surface colour (white in light theme), not green.
- `src/ui/roomlayout/FollowTags.tsx:73` — the follow tag dot is the same `bg-current` inside a `text-surface` pill
  (`:70`).
- `src/ui/roomlayout/SeatOverlay.tsx:337-340` — the hover/focus tag dot is `STATUS_DOT[view.state]` even when
  `seatPresence` (`:300`, `always ? presence?.[seat.id] : undefined`) is set. An away member's seat is `occupied`, so
  the dot is green `#16a34a`; the viewer's own present seat is `mine`, so its dot is teal `#14b8a6`
  (`src/lib/sprites/overlay.ts:4-10`).
- `src/ui/roomlayout/SeatOverlay.test.tsx:349` asserts `bg-current` on the present dot, locking the bug in.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A regression test reproduces the bug: fails on `main` before the fix, passes after (SeatOverlay `NameTag` dot green, away hover dot grey in `tags="always"`; FollowTags dot green) | Tests T1, T2, T3 below. Reviewer confirms the implementer recorded in `impl-log.md` that T1–T3 fail on the pre-fix code (run them with only the test changes applied, or `git stash` the source changes) and pass after. `pnpm test src/ui/roomlayout` |
| 2a | Present member: name tag dot (above the head) and follow tag dot are green | T1, T3 (`background-color:#16a34a`, no `bg-current`) |
| 2b | Present member's hover/focus tag dot is green, also for the viewer's own (`mine`) seat | T2 (A2 = `mine` + present → `#16a34a`, not `#14b8a6`) |
| 2c | Away member: hover/focus tag dot is grey; ring and "Away" word unchanged | T2 (A1 → `#8a93a3`); existing test "always mode: an away seat's hover/focus tag carries the ring and the Away word (BUG-018)" stays green |
| 2d | Non-presence seat map keeps its seat-state dot colours | T4 (no `tags` prop: A1 `#16a34a`, A2 `#14b8a6`, B2 `#8a93a3`) |
| 2e | Colours reuse `STATUS_DOT`, no new hex values | T5 (`PRESENCE_DOT` values equal `STATUS_DOT.occupied` / `.empty`); review of the diff: no new hex literal |
| 3 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- On production (or the deployed image), check-in map in light and dark theme: present member's tag above the head and
  a walking member's follow tag show a green dot; hovering an away member's seat shows a grey dot with the ring and
  "Away". Confirm the dot is clearly visible on the pill in dark theme (light pill) — see Assumption A1.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/overlay.ts` (after `STATUS_DOT`, `:4-10`) | Add `export const PRESENCE_DOT: Record<SeatPresence, string> = { present: STATUS_DOT.occupied, away: STATUS_DOT.empty };` with a one-line doc comment; `import type { SeatPresence } from "@/lib/presence/seat-presence";` | One presence → colour map, reusing existing colours (ticket scope); lib → lib import, R1-safe | No |
| `src/lib/sprites/overlay.test.ts` | Add T5 | R5: new exported constant has a test | No |
| `src/ui/roomlayout/SeatOverlay.tsx` (`:5`, `:46`, `:337-340`) | Import `PRESENCE_DOT`; `NameTag` dot: drop `bg-current`, add `style={{ backgroundColor: PRESENCE_DOT.present }}` and the contrast ring classes (A1); hover dot: `backgroundColor: seatPresence ? PRESENCE_DOT[seatPresence] : STATUS_DOT[view.state]`, plus the ring classes only when `seatPresence` is set | The three wrong dots (two of them here) | No |
| `src/ui/roomlayout/FollowTags.tsx` (`:73`, imports) | Import `PRESENCE_DOT` from `@/lib/sprites/overlay`; dot: drop `bg-current`, add `style={{ backgroundColor: PRESENCE_DOT.present }}` and the ring classes | Follow tag dot is the third wrong dot (a follower is always present) | No |
| `src/ui/roomlayout/SeatOverlay.test.tsx` (`:343-349`, new tests in the "SeatOverlay presence view (D80, D77)" describe and the top-level describe) | Update the `bg-current` assertion (T1); add T2, T4 | Regression + guard tests | No |
| `src/ui/roomlayout/FollowTags.test.tsx` | Add T3 | Regression test for the follow tag | No |

No other file. Not touched: `src/styles/tokens.css` (no new token), `paint.ts` (canvas seat-state painting, out of
scope).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| T1 `src/ui/roomlayout/SeatOverlay.test.tsx` › "name tags and the open tag use tokens only" (modified, `:343-349`) — change the regex to also capture the dot's `style`: `/data-presence="present" class="([^"]*)"[^>]*><span data-marker="dot" class="([^"]*)" style="([^"]*)"/`; assert `present?.[2]` does **not** contain `bg-current` and `present?.[3]` contains `background-color:#16a34a`. Keep the banned-string loop and the pill-class asserts. **Regression: fails on `main`** (no `style`, `bg-current`). | AC1, AC2a (`NameTag`) |
| T2 `SeatOverlay.test.tsx` › "always mode: hover dot follows presence — away grey, present green even on your own seat (BUG-033)" — reuse the hover split of the BUG-018 test (`/<span aria-hidden="true" class="[^"]*group-hover:flex[^"]*"[^>]*>.*?<\/button>/g`), pick the A1 ("Nguyễn Thị Ánh") and A2 ("Lee") hovers, take the first `/background-color:(#[0-9a-f]{6})/` in each: A1 → `#8a93a3`, A2 → `#16a34a`; B2 (empty, no presence) hover → `#8a93a3`. **Regression: fails on `main`** (A1 `#16a34a`, A2 `#14b8a6`). | AC1, AC2b, AC2c |
| T3 `src/ui/roomlayout/FollowTags.test.tsx` › "the follow tag dot is the present green, not bg-current (BUG-033)" — `render([{ id: "a", name: "A" }])`, match `/data-marker="dot" class="([^"]*)" style="([^"]*)"/`; class has no `bg-current`, style contains `background-color:#16a34a`. **Regression: fails on `main`.** | AC1, AC2a (follow tag) |
| T4 `SeatOverlay.test.tsx` (top-level describe, uses `render()`) › "seat map (no tags prop): the hover dot keeps the seat-state colour (BUG-033 guard)" — first `background-color:` per seat button: A1 `#16a34a`, A2 `#14b8a6`, B2 `#8a93a3`; and no `ring-1` on those dots. Passes before and after (guard). | AC2d |
| T5 `src/lib/sprites/overlay.test.ts` › "PRESENCE_DOT reuses the seat-state colours: present = occupied, away = empty" | AC2e |

Existing tests to keep green unchanged (check, do not edit): BUG-018 ring/Away test (`:277-292`), `:299` aria-hidden
count of 4 (do **not** add `aria-hidden` to the hover dot), `:307` (`data-presence="present"[^>]*><span
data-marker="dot"` — the dot stays the first child and keeps `data-marker` as its first attribute), `:313-325` hover
tag test, the crowded-room test near `:539`. FollowTags `:48-53` counts ` invisible ` — the dot must not get that class.

Note for T1/T3 regexes: React's static markup writes attributes in JSX order, so write the dot as
`<span data-marker="dot" className=... style=... />` (data-marker, then className, then style).

## Approach
1. Write T1–T4 (and T5) first; run `pnpm test src/ui/roomlayout src/lib/sprites/overlay.test.ts` on the unchanged
   source and record in `impl-log.md` that T1, T2, T3 fail (T4 passes, T5 fails only because `PRESENCE_DOT` does not
   exist yet).
2. `overlay.ts`: add `PRESENCE_DOT` as in the files table. No new hex.
3. `SeatOverlay.tsx`: `NameTag` dot → `className="size-2 shrink-0 rounded-full ring-1 ring-surface"`,
   `style={{ backgroundColor: PRESENCE_DOT.present }}`. Hover dot → colour
   `seatPresence ? PRESENCE_DOT[seatPresence] : STATUS_DOT[view.state]`; add `ring-1 ring-surface` only when
   `seatPresence` is set (the non-presence map's markup stays unchanged). Do not touch the
   away ring marker (`:341-346`) or the "Away" cue.
4. `FollowTags.tsx`: same dot as `NameTag`.
5. Run all checks; record results in `impl-log.md`.

Rules: R1 — `PRESENCE_DOT` lives in `src/lib/**` (pure), imported by `src/ui/**` via `@/` (ui → lib allowed; FollowTags
already imports `@/lib/sprites/...`). R3/R2/R6/R7 not touched (no config, schema, data or route handler). R4 — only the
files above. R5 — T1–T5. UI copy (D36): no copy change. Expected diff: well under 100 lines.

## Specialist input used
From `consult-frontend-developer.md`:
- Adopted rec. 1 (`PRESENCE_DOT` next to `STATUS_DOT`, reusing its values) — no new hex, logic in lib.
- Adopted rec. 2 (inline `backgroundColor` for `NameTag` and `FollowTags`) — the hover dot already uses this pattern; the
  "tokens only" test bans strings (`rgba(`, `emerald`, `teal`, …), not hex.
- Adopted rec. 3 (hover dot uses `PRESENCE_DOT[seatPresence]` whenever `seatPresence` is set, so a present `mine` seat is
  green) — matches the ticket's "present dot green" in the presence view. Open question Q2 below.
- Adopted rec. 4, ring option (`ring-1 ring-surface`) — ticket asks to check visibility in both themes; the consult
  estimates ~2.8:1 / ~2.65:1 on the light dark-theme pill without it. Open question Q1 below.
- Adopted rec. 5 tests, plus T5; regexes adjusted to the real markup (data-marker → class → style order).
- Rejected: themed `--color-success` — consult shows it is tuned against the surface, the opposite of the pill.

## Assumptions
- **A1 / Q1 (for Ming at plan approval) — contrast ring in dark theme.** Default: add `ring-1 ring-surface` to the
  presence dots. `ring-surface` is the inverse of the pill (light theme: white ring on `#272931`; dark theme: `#1c1f27`
  ring on `#eceef2`), so the dot gets a 1 px separator on either pill. It is token-only and does not trip the banned
  strings. Alternative: no ring, accept the ~2.8:1 (green) / ~2.65:1 (grey) estimates in dark theme. The filled dot
  with a thin ring stays distinct from the away marker (hollow 2 px border circle).
- **A2 / Q2 (for Ming at plan approval) — own seat in the presence view.** Default: the viewer's own present seat
  (`mine`) shows the green present dot in its hover tag, not teal; presence wins over seat state whenever presence is
  known (also `pending`/`cannot` seats if they ever carry presence). Seats with no presence answer (empty, or before
  the first answer) keep `STATUS_DOT[view.state]`.
- A3: a follower in `FollowTags` is always a present member (its character is drawn and walking), so its dot is always
  `PRESENCE_DOT.present`; no presence prop is added.
- A4: the colour is not the only cue — away keeps the hollow ring and "Away" word (D149), present has the always-visible
  tag; so the not-colour-alone rule is still met.
- Hotspots: no open ticket (`PLANNING`/`IN_PROGRESS`: BUG-032, BUG-034, SIM-213) touches `SeatOverlay.tsx`,
  `FollowTags.tsx` or `overlay.ts`. No rebase expected.

## Blocking questions
None. (Q1 and Q2 above carry recommended defaults; Ming can override them at the plan-approval gate.)

## Split proposal
None.
