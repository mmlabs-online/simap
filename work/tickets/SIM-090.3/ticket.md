# SIM-090.3: Wave animation for seated characters

| Field | Value |
|---|---|
| State | DONE |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-090.2 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/442 |

## Goal
When a member sends the `wave` emote while their character sits at a desk, the seated character also waves, so the
emote feels alive for the most common case (members are seated once checked in).

## Scope reference
`docs/spec-v1.md` PRE-11 (D157), AC 2: "`wave` also plays the 2-frame front-facing `wave` character animation (D135;
... original art, D45). Reduced motion: ... `wave` shows a static frame." SIM-090.2 implemented the standing wave only
and listed "Wave for seated or walking characters (badge only)" as out of scope. Ming 2026-12-11: "tạo ticket cho vẫy
tay khi đang ngồi" — extends PRE-11 to seated characters; the plan amends PRE-11 and records a decision (D45 original
art, D138 Ming reviews the sprite sheet).

## Scope
- Original seated wave frames (2 frames, as SIM-090.2) for the seated views the art allows (front-facing `sit.s`;
  back-facing `sit.n` if the raised arm reads at that view — plan choice, else badge only for that view), drawn as
  paint steps in `scripts/sprites/metrocity.mjs`, derived and packed (`pnpm sprites:derive`, `pnpm sprites:pack`).
- A seated character whose member sent `wave` alternates the seated wave frames for ~1.2 s (same timing and
  same-phase-for-every-viewer rule as SIM-090.2), then returns to its seated pose, including the typing/idle
  animation it had.
- Reduced motion: the seated wave shows frame 0 still for the emote's lifetime, no alternation.
- Spec PRE-11 amendment and a decision row.

## Out of scope
- Wave while walking; wave art for wardrobe tops and hand items (a seated character wearing a top or holding an item
  without seated wave art shows the badge only, as SIM-090.2); other emote animations; any API or server change.

## Acceptance criteria
- [ ] A seated character (front view) whose member sent `wave` plays the 2-frame seated wave for about 1.2 s, then its
      normal seated pose; everyone viewing the room sees the same phase.
- [ ] Back-view seats either play their own seated wave or, if the plan decides the art cannot show it, keep the badge
      only; the choice is stated in the plan and the spec.
- [ ] Standing behaviour from SIM-090.2 is unchanged; walking characters and looks without seated wave art show the
      badge only.
- [ ] Reduced motion: frame 0 is shown still for the emote's lifetime, no alternation.
- [ ] The frames are original art (D45), packed into `public/sprites/office.*` with keys in
      `src/lib/sprites/keys.json`; sprite and pose tests updated; Ming reviews the sheet (D138).

## Technical notes
- Files: `scripts/sprites/metrocity.mjs`, `assets/art/derived/*`, `assets/art/sprite-map.json`,
  `public/sprites/office.*`, `src/lib/sprites/keys.json`, `src/lib/sprites/character.ts` (`hasWave` per pose),
  `src/lib/sprites/wave.ts` (`wavingPose` accepts `sit`), the seated draw path in `src/ui/roomlayout/` (static layer
  vs idle overlay, as SIM-090.2 `wavingKey`), `docs/spec-v1.md` PRE-11, `work/decisions.md`.
- Risks / open questions: the desk and chair may hide the raised arm at some seats (depth, `src/lib/sprites/depth.ts`);
  back-view readability; an atlas rebuild touches many keys (D138 review).

## Test plan
- Unit: `wavingPose` turns a `sit` pose into the seated wave for a look with seated wave art, keeps `base` for walk,
  for looks without the art, and after 1.2 s; reduced motion gives frame 0; `hasWave` per pose; sprite key tests.
- Manual: two browsers in one room; B seated sends Wave → A sees B's seated character wave ~1.2 s and the 👋 badge;
  repeat at a back-view seat and with reduced motion on.

## Notes / answers from Ming
- 2026-12-11: "tạo ticket cho vẫy tay khi đang ngồi".

## Handoff

### 2026-12-11 — claude — DONE
- Agent calls: 5 (ux-architect×1 27k, frontend-developer×1 49k, planner×1 112k, implementer×1 95k, reviewer×1 73k; totals as reported)
- Done: seated front wave (`sitwave.s.0/1`), back/side seats badge only (D193); review PASS attempt 1; PR #442. Ran on branch `claude/sim-090-3-179697567128951` (the session branch could not be reset after #433 merged: force-push refused).
- In progress / next: Ming reviews the sheet (D138) and checks desk occlusion on the deployed app, then merges.
- Gotchas: no browser run was possible here; desk-overlap at real seats is unverified.
