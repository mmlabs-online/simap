# Consult — frontend-developer — BUG-033 (2026-12-16)

**Findings**
- The ticket's root cause is correct. Three dots are wrong:
  - `SeatOverlay.tsx:46` (`NameTag`) uses `bg-current`.
  - `FollowTags.tsx:73` uses `bg-current`.
  - The hover/focus tag at `SeatOverlay.tsx:337-340` uses `STATUS_DOT[view.state]`, and an away member's seat state is `occupied`, so it is green.
- Colour sources:
  - `STATUS_DOT` in `src/lib/sprites/overlay.ts:4-10` is a `Record<SeatState, string>`: `occupied` is `#16a34a` (green) and `empty` is `#8a93a3` (grey). It is imported in `SeatOverlay.tsx:5` and `paint.ts:8`, so it is the existing constant to reuse.
  - The design tokens in `src/styles/tokens.css` have no neutral "away" token. `--color-success` is `#326646` in light and `#7fd39b` in dark. The `--color-status-*` tokens are for the pills (busy, call, chill, help), not presence.
  - In `SeatOverlay.tsx` the first tag is `NameTag`, the second is the hover tag (`:337`), and the third is the status pill at `:361`. Only `NameTag` and the hover tag carry the presence dot.
- The pill is `bg-text-primary text-surface`, and that pairing inverts with the theme. In light the pill is `#272931`. In dark it is `#eceef2`, a light pill. A fixed hex dot therefore sits on a dark pill in light theme and a light pill in dark theme.
- Approximate contrast of the dot against the pill (my own luminance estimates, not measured with a tool):

| Dot | Light theme (dark pill) | Dark theme (light pill) |
|---|---|---|
| green `#16a34a` | about 4.4:1, fine | about 2.8:1, marginal (below the 3:1 non-text target) |
| grey `#8a93a3` | about 4.6:1, fine | about 2.65:1, marginal (below the 3:1 non-text target) |

- The themed `--color-success` is not usable here. It is tuned against the surface, which is the opposite of the pill. In light it is `#326646` on a dark pill (about 2.2:1). In dark it is `#7fd39b` on a light pill (poor).
- Existing tests that touch this:
  - `SeatOverlay.test.tsx:343-349` ("name tags and the open tag use tokens only") asserts the dot has `bg-current`. This must change.
  - The same test bans the strings `rgba(`, `text-white`, `emerald`, `teal` and `opacity-60`. Hex in an inline `style` is fine, and the hover tag already does this.
  - `SeatOverlay.test.tsx:307` matches `data-presence="present"[^>]*><span data-marker="dot"`. It stays valid if the dot remains the first child with `data-marker="dot"`.
  - `SeatOverlay.test.tsx:313-325` is the hover-tag test. It matches `<span aria-hidden="true" class="..."[^>]*>(.*?)</span></button>`. Adding attributes or a style to the hover dot will not break it. Keep the dot as a plain `<span>`.
  - `FollowTags.test.tsx` has no dot test, so a new one is needed. It uses `render([...])` with `renderToStaticMarkup`.
- The `renderAlways` fixture has three seats: A1 is away with an `occupied` state (the label ends "away"), A2 is mine and here, and B2 is empty. The `renderAlways` helper is defined above line 300, which I did not read.
- The `always` flag (`tags="always"`) and `seatPresence` (`presence?.[seat.id]`, line 300) are already in scope at the hover dot, so the presence view is detectable there.

**Recommendations**
1. Add a presence-to-colour map next to `STATUS_DOT` in `src/lib/sprites/overlay.ts`: `PRESENCE_DOT = { present: STATUS_DOT.occupied, away: STATUS_DOT.empty }`. This adds no new hex and keeps the logic in `lib`, which R1 allows.
2. `NameTag` and `FollowTags`: drop `bg-current` and use `style={{ backgroundColor: PRESENCE_DOT.present }}`.
3. Hover tag, `SeatOverlay.tsx:339`: when `seatPresence` is set, use `PRESENCE_DOT[seatPresence]`. Otherwise keep `STATUS_DOT[view.state]`. A "present" seat that is `mine` (A2) would otherwise show teal under `STATUS_DOT`, so check that the intent is green in the presence view. The ticket's scope says present is green, so use `PRESENCE_DOT` whenever `seatPresence` is defined.
4. Contrast in dark theme: add a thin separator that flips with the pill, for example `ring-1 ring-surface` on the dot (ring colour is the opposite of the pill, so it stays visible on either pill), or a `border border-surface/…`. The simplest option is to accept the 2.8:1 and 2.65:1 ratios and note it in the impl-log. The ring is a small, token-only change, and it does not break the "tokens only" test. Ask the planner to pick one.
5. Tests to change or add (the regression tests must fail on `main`):
   - `SeatOverlay.test.tsx`, around line 349: replace `expect(present?.[2]).toContain("bg-current")` with a check that the dot style contains `#16a34a` and the class no longer contains `bg-current`. The regex needs `style="..."` after the class.
   - New `SeatOverlay` test: in `tags="always"`, the A1 (away) hover tag dot has `background-color:#8a93a3`, and the present seat's hover dot is `#16a34a`. Scope the match to the `group-hover:flex` spans.
   - New `SeatOverlay` test: without `tags="always"` (the seat map), the dot still follows `STATUS_DOT[view.state]`. This guards the out-of-scope behaviour.
   - New `FollowTags.test.tsx` test: `data-marker="dot"` in the follow tag has `background-color:#16a34a` and no `bg-current`.
   - Check the "crowded room" test around line 539 ("no dot"). It is unaffected.
   - Test level is the unit level (`pnpm test`), as in the ticket. Run `pnpm format:check`, `pnpm typecheck` and `pnpm check:layers` as well.

**Risks**
- Dark theme: the green and grey dots have low contrast on the light pill (about 2.8:1 and 2.65:1, my estimates). Without a ring the dot is only marginally visible.
- The `STATUS_DOT.mine` teal can appear in the hover tag for the viewer's own seat if recommendation 3 is not applied. That would not match "online is green".
- Inline hex styling breaks the pattern of tokens everywhere else, but the hover dot already does it and the ticket allows reusing `STATUS_DOT`.

**Open questions**
- Ring or border on the dot for contrast, or accept the ratios above?
- Should "mine" in the presence view show green (present) in the hover tag? I recommend yes.
- Does the hover dot for a present member that is also `mine` or `pending` follow presence only? The ticket says presence only in the presence view.

Files:
- `/home/user/simap/src/lib/sprites/overlay.ts`
- `/home/user/simap/src/ui/roomlayout/SeatOverlay.tsx`
- `/home/user/simap/src/ui/roomlayout/FollowTags.tsx`
- `/home/user/simap/src/ui/roomlayout/SeatOverlay.test.tsx`
- `/home/user/simap/src/ui/roomlayout/FollowTags.test.tsx`
- `/home/user/simap/src/styles/tokens.css`
