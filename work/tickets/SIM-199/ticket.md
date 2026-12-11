# SIM-199: Cookie rules page

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-196.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | claude@2026-12-11T02:23:26Z |
| PR | — |

## Goal
Members see, on one page, how cookies are earned and what costs cookies in their org right now.

## Scope reference
`docs/spec-v1.md` PTS-13 (and PTS-02, PTS-04, PTS-06, PTS-11, PTS-12); OQ-205 to OQ-211; D185.

## Scope
- Route `/missions/rules` (own page beside `/missions/ranking`), behind the points gate; falls back like the Cookies tab while points are off.
- Three sections: How to earn cookies (active auto rules with amounts, early check-in cutoff in UTC+7, Send a cookie amount and weekly budget, missions summary with a link, grants without limits), What costs cookies (lounge queue, upload and skip prices with the refund lines, price 0 = free; wardrobe shop summary with a link), Fair play.
- Rules that are off are not listed; if no automatic rule is on, the section says so.
- Data from existing member reads only: `GET /api/points/settings` (stricter browser reader), `GET /api/missions`, `GET /api/wardrobe-items` (hidden items filtered out).
- A pure row builder (settings + missions + items → rows) and copy in `src/ui/copy/`.
- A test that pins the exact key set of the public settings projection (`toPublicSettings`), so new settings fields are not exposed by accident.

## Out of scope
- Entry buttons and links (SIM-200).
- Showing Manager/Admin grant limits (OQ-207), per-member progress, a rules changelog or notification, editing from the page, any API or migration change.

## Acceptance criteria
- [ ] An active member of any tier with points on opens `/missions/rules` and sees only the rules that are on, with correct amounts, cutoff (UTC+7) and prices (0 shown as free).
- [ ] Refund wording matches the refund rules that run (PTS-12, D183, SIM-196.1).
- [ ] Grant limits never render; the public settings key set is pinned by a test.
- [ ] While points are off the page is not shown (URL falls back as the Cookies tab).
- [ ] One column at 390 px, amounts right-aligned and never wrap, no horizontal scroll; headings per section, keyboard-operable, screen-reader labelled.

## Technical notes
- Files: `src/app/(app)/missions/rules/page.tsx`, `src/ui/points/` (view, container, row builder), `src/ui/points/points-member-api.ts`, `src/ui/copy/`, `src/lib/points/history.test.ts`.
- Risks / open questions: how the first and early check-in rules combine must match `src/server/points/auto.ts`; the settings call may run twice (gate + page), acceptable.

## Test plan
- Unit: row builder (rules on/off, cutoff formatting, price 0 = free, refund lines, no grant limits), view render tests, pinned public key set.
- Manual: open the page in `pnpm dev` at 390 px with several rules on and off.

## Notes / answers from Ming
Ming, 2026-12-11: "theo mặc định hết": OQ-205 to OQ-211 answered with their defaults (D185).

## Handoff
