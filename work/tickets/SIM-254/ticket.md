# SIM-254: Tết season entry and palette (SHL-07)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | S |
| Areas | ui |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-254 |
| Attempts | 0 |
| Created | 2026-12-18 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/556 |

## Goal
An Admin can pick "Tết (Lunar New Year)" in Configurations → Theme, and simap takes on a red and apricot-gold look,
the way Christmas does today.

## Scope reference
- `docs/spec-v1.md` SHL-07 *Season entry*, *Palette*, *Effects* (switch labels); SHL-04 (season list, 7 tokens,
  WCAG token test); SHL-06 amendment (the season entry carries each effect's label, hint and look); §4 OrgSeason.
- D229 (OQ-328, OQ-329, OQ-330, OQ-331 defaults), D146, D153, D154, D36.

## Scope
- Add `{ key: "tet", name: "Tết (Lunar New Year)", effects: ["snowfall", "season-cursor"] }` to `SEASONS` in
  `src/lib/season.ts` (no migration: keys are format-checked only).
- A Tết palette file `src/styles/seasons/tet.css` (light and dark, the 7 SHL-04 tokens) imported like
  `christmas.css`.
- Per-season effect labels and hints: the Theme page shows "Falling blossoms" (with its own hint) for Tết's
  `snowfall` and a Tết hint for its season cursor; Christmas copy unchanged. Copy in `src/ui/copy/theme.ts`.
- Make the Christmas cursor CSS apply only while `data-season="christmas"` (today it keys on
  `data-season-cursor="on"` alone), so Tết never shows the Christmas arrow. Until SIM-257 lands, Tết's cursor switch
  leaves the browser cursor (no image).
- Until SIM-256 lands, Tết's Falling blossoms switch draws nothing (no snowflakes under Tết).

## Out of scope
- Blossom art and motion (SIM-256), the Tết cursor art (SIM-257), decor (SIM-255).
- Dates or an automatic switch (OQ-329), fireworks (OQ-334), lì xì (OQ-338).

## Acceptance criteria
- [ ] `parseSeason("tet")` returns `tet`, and the Theme dropdown lists "Tết (Lunar New Year)" after Christmas; saving
      it stores `tet` and shows both effect switches on (OQ-128 rule).
- [ ] With Tết on, the 7 season tokens take the Tết values in light and dark; the WCAG token test passes for them
      (text 4.5:1, non-text 3:1), and the Christmas values are unchanged.
- [ ] The Theme page labels Tết's switches "Falling blossoms" and the season cursor with Tết hints; Christmas keeps
      "Snowfall" and its hints.
- [ ] With Tết on and its cursor switch on, no element gets the Christmas cursor image; with Christmas on, the
      Christmas cursor behaves as before.
- [ ] With Tết on and Falling blossoms on, no snowflakes are drawn.
- [ ] No migration; `pnpm schema:check` and the season drift guards still pass.

## Technical notes
- Files: `src/lib/season.ts` (+ test), `src/styles/seasons/tet.css`, `src/styles/seasons/christmas.css`,
  `src/app/globals.css`, `src/ui/copy/theme.ts`, the Theme page component, `src/ui/shell/SeasonEffects.tsx` /
  `snow-gate.ts` (per-season gate), token contrast test.
- Exact hex values are set in the plan and fixed by the token test (OQ-330); Ming checks Theme-preview screenshots.
- Risk: gold under white text in light mode (use a deep amber).

## Test plan
- Unit: season list and parsing; effect copy per season; snow gate off for Tết until SIM-256; token contrast test
  for the Tết palette; Christmas cursor CSS scoped to its season.
- Manual: Theme page and a few screens with Tết on, light and dark; screenshots in
  `work/tickets/SIM-254/screenshots/`.

## Notes / answers from Ming
Ming accepted every SHL-07 default (OQ-328 to OQ-342) on 2026-12-18: "Chốt mặc định" (D229).

Waiting for Ming: plan approval (High tier)
Plan approved (2026-12-18): Ming "Duyệt plan SIM-254" — decisions 1–5 accepted as planned.

## Handoff
### 2026-12-18 — claude — BLOCKED
- Agent calls: 2 (frontend-developer×1 default model, 60k tokens; planner×1 default model, 94k tokens)
- Done: consult (consult-frontend-developer.md), plan.md Status READY (no migration, no High path; about 250–300 lines).
- In progress / next: Ming approves plan.md (P1 gate, M-254) incl. its 5 decisions; then /run SIM-254 implements.
- Gotchas: `src/lib/snow.test.ts` "every season with snowfall has a look" must change with Tết (plan covers it); light focus is red-orange `#c2410c` per D229, not the consult's amber.
### 2026-12-18 — claude — DONE
- Agent calls: 3 this run (implementer×1 default model, 77k tokens; reviewer×1 default model, 68k tokens; earlier consult + planner 154k)
- Done: attempt 1 implemented and reviewed PASS; checks green (format, typecheck, layers, test 10921, build); screenshots; PR #556.
- In progress / next: Ming reviews and merges #556 (check Tết warmth on screenshots); then SIM-256 and SIM-257 can run.
- Gotchas: no Vietnamese diacritics allowed in `src/ui/copy` (no-literals test); SIM-257 must update the "no other season sets a cursor" test.
