# BUG-033: Presence dot on the map name tags has the wrong colours: online should be green, away grey

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P1 |
| Size | XS |
| Areas | ui |
| Gate | plan-approval |
| Found in | production (unknown version, 2026-12-16) |
| Introduced in | unknown (present in v0.4.5; the repo history before 2026-12-13 is squashed; the filled `bg-current` dot comes from D149 / BUG-018) |
| Depends on | — |
| Needs Ming | M-206 |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/480 |

## Report
Ming, 2026-12-16: "dấu chấm tròn trên đầu nhân vật đang sai lệch màu giữa away và online. Online màu xanh, away màu
xám mới đúng" (the round dot above the character's head has the wrong colour for away and online; online should be
green, away grey).

From the earlier screenshot of the check-in map: present members' tags above the head ("thaoktk", "Toàn2K", "Len Len",
"Clay spencer") are dark pills with a white/light dot, not green.

## Environment
- Production, desktop browser, check-in map (presence view, `tags="always"`).

## Steps to reproduce
1. Open the check-in view of a room with at least one present member and one away member (checked in elsewhere or
   seat holder not present).
2. Look at the dot in the name tag above a present member's character (and a walking member's follow tag).
3. Hover or focus an away member's seat to show its tag.

## Expected
- Online (present) member: the dot in the name tag is green.
- Away member: the dot in the hover/focus tag is grey.

## Actual
- Present member: the dot is `bg-current` inside a `text-surface` pill, so it renders in the surface colour
  (white/light), not green.
- Away member: the dot takes `STATUS_DOT[view.state]`; an away member's seat state is `occupied`, so the dot is green
  (`#16a34a`) — the colour online should have.

## Root cause
**Confirmed** (from the code):
- `src/ui/roomlayout/SeatOverlay.tsx:46` — `NameTag` (present member, above the head): `rounded-full bg-current` in a
  `text-surface` tag → light dot.
- `src/ui/roomlayout/FollowTags.tsx:73` — the follow tag of a walking / standing member: same `bg-current` dot.
- `src/ui/roomlayout/SeatOverlay.tsx:337-340` — the hover/focus tag dot uses `STATUS_DOT[view.state]`
  (`src/lib/sprites/overlay.ts:4-10`: `occupied` = green `#16a34a`, `empty` = grey `#8a93a3`) even in the presence
  view, so an away member's occupied seat gets a green dot.
- `src/ui/roomlayout/SeatOverlay.test.tsx:344-349` asserts the present dot is `bg-current`, so the wrong colour is
  locked in by a test; that test changes with the fix.

## Scope
- In the presence view (`tags="always"`): present dot green, away dot grey, in `NameTag`, `FollowTags` and the
  hover/focus tag. Reuse the existing colours (`STATUS_DOT.occupied` / `STATUS_DOT.empty`, or the matching design
  tokens) instead of new hex values.

## Out of scope
- The seat-state dots of the non-presence views (seat map, edit mode): unchanged.
- The away ring marker and "Away" text (BUG-018): unchanged.
- Status pills (busy / in call / chill / need help).

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test) — in
  `SeatOverlay.test.tsx` (present `NameTag` dot is green, away hover dot is grey in `tags="always"`) and a
  `FollowTags` test (follow tag dot is green).
- [ ] The expected behaviour above holds; the non-presence seat map keeps its seat-state dot colours.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/roomlayout/SeatOverlay.tsx`, `src/ui/roomlayout/FollowTags.tsx`, maybe `src/lib/sprites/overlay.ts`
  (a presence → colour map), tests beside them.
- Contrast: the green dot sits on the dark `bg-text-primary` pill; check it stays visible in light and dark themes.
- Test level: the bug test level in `.claude/loop.config.md`; a one-off scripted check recorded in impl-log when that
  level cannot see the bug.

## Notes / answers from Ming
Plan approved (2026-12-16): Ming chose the defaults (green/grey, ring-1 ring-surface, own present seat green).
Waiting for Ming: plan approval (P1 policy). Open: Q1 ring-1 ring-surface on presence dots for dark-theme contrast (default yes); Q2 own present seat green, not teal (default yes).

## Handoff

### 2026-12-16 — claude — DONE
- Agent calls: frontend-developer×1, planner×1, implementer×1, reviewer×1 sonnet (token counts per call not reported to the orchestrator).
- Done: PRESENCE_DOT (present green, away grey) on name tag, follow tag and presence hover tag; ring-1 ring-surface; plan approved by Ming (M-206). Batch PR https://github.com/mmlabs-online/simap/pull/480 (with BUG-032, BUG-033, BUG-034, SIM-213).
- In progress / next: Ming checks light and dark theme after merge.
- Gotchas: The old test locked bg-current; changed with the fix. Regression re-run by the orchestrator: 4 fail on old source.
