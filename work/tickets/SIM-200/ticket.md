# SIM-200: Cookie rules entry points

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-199 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/434 |

## Goal
Members reach the Monthly ranking and the Cookie rules page from a pair of shortcut cards in My Portal → Cookies and on the Missions page.

## Scope reference
`docs/spec-v1.md` PTS-13, PTS-05, PTS-08, SHL-01; OQ-208; D185, D188. Design: `docs/art/mockups/cookie-entry-points.html`.

## Scope
- One shared shortcut-card pair: **Monthly ranking** (pixel trophy, "Top 10 this month") and **Cookie rules** (cookie sprite, "How to earn and spend"); whole card is the link, at least 64 px tall, keyboard focus ring, two columns on wide screens, stacked on a phone.
- Use it under the cookie card in My Portal → Cookies and under the Missions page heading, replacing the "Monthly ranking" text link (`RankingLink`) on both pages.
- A small pixel trophy sprite (16×16, shown at 2×) in the cookie style.
- Both cards hidden while points are off. Copy in `src/ui/copy/`.
- The Missions nav item stays highlighted on `/missions/rules` and `/missions/ranking` (check; fix if not).

## Out of scope
- The header cookie balance: it keeps linking to My Portal → Cookies (D188).
- The rules page itself (SIM-199) and the ranking page.

## Acceptance criteria
- [ ] My Portal → Cookies and the Missions page show the two shortcut cards (ranking → `/missions/ranking`, rules → `/missions/rules`) while points are on, none while off; the old "Monthly ranking" text link is gone.
- [ ] Cards are whole-card links, at least 64 px tall, keyboard-operable with a visible focus ring, labelled; two columns on wide screens, stacked at 390 px.
- [ ] The header cookie balance still links to My Portal → Cookies.
- [ ] The Missions nav item is highlighted on `/missions/rules` and `/missions/ranking`.

## Technical notes
- Files: `src/ui/points/RankingLink.tsx` (replaced by a shared shortcut component), `src/ui/points/PointsTabView.tsx`, `src/ui/missions/MissionsView.tsx`, a trophy sprite in `public/sprites/` (and its art tooling if needed), `src/ui/copy/`.
- Risks / open questions: none.

## Test plan
- Unit: render tests for the card pair (hrefs, labels, points on/off), the two pages, nav highlight on the sub-routes.
- Manual: both pages at 390 px and desktop in `pnpm dev`.

## Notes / answers from Ming
Ming, 2026-12-11: "theo mặc định hết": OQ-205 to OQ-211 answered with their defaults (D185).
Ming, 2026-12-11: "b": OQ-208 alternative (b), the header cookie balance links straight to the rules page (D185).

Ming, 2026-12-11: after the SIM-200 design review: "Đổi UI của nút Ranking luôn. Và Bấm vào cookie trên header đi vào Page Cookie trong portal chứ k phải trang rule", then "ok duyệt" on design v2 (D188).

## Handoff

### 2026-12-11 — claude — DONE
- Agent calls: 5, tokens ~224k total (planner×1 sonnet 53k, implementer×2 default 62k+22k, reviewer×2 default 62k+25k)
- Done: shortcut-card pair on My Portal → Cookies and Missions, trophy sprite, RankingLink removed; review attempt 1 REWORK (white card vs cream design, white icon tile in dark mode), attempt 2 PASS. Merged latest main (BUG-026), checks re-run green. PR #434.
- In progress / next: Ming reviews and merges PR #434.
- Gotchas: check-tokens rejects the mockup's 2.5/10px spacing; trophy uses §3 palette gold.
