# SIM-190: Rename Points to Cookies in UI copy and notifications

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-177, SIM-189 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/415 |

## Goal
Every screen and notification calls the currency Cookie / Cookies and the kudos action "Send a cookie".

## Scope reference
`docs/spec-v1.md` PTS (D179 constraint "Display name"), PTS-02, PTS-05 to PTS-09, PTS-11, POR, SHL-05, NTF-01; OQ-186, OQ-187, OQ-188; D179, D181.

## Scope
- Change every person-facing currency word in `src/ui/copy/` to Cookie / Cookies with correct singular/plural (0, 1, many, negative), including Admin and Manager screens (OQ-186).
- "Thanks" becomes "Send a cookie"; the dialog says "<Name> gets N cookies" and the budget line keeps its meaning (OQ-187).
- My Portal tab label "Cookies" (URL stays `?tab=points`); Configurations entry "Cookies".
- Notification text says cookies (built at display time, so old notifications follow).
- The browser-cookie note on the cookie card (OQ-188); the cookie icon (SIM-189) next to amounts on member screens.
- Update copy tests.

## Out of scope
- Code, API, error codes, URLs, DB, ledger sources (they keep `points`, D179). Per-org currency name.

## Acceptance criteria
- [ ] No person-facing "point(s)" for the currency remains in `src/ui/copy/`; tests cover singular/plural including 0 and negative amounts.
- [ ] The kudos action reads "Send a cookie", the tab reads "Cookies", and notifications say cookies.
- [ ] The cookie card shows the browser-cookie note; the icon sits next to amounts on member screens only.
- [ ] No code identifier, route, error code or DB name changes.

## Technical notes
- Files: `src/ui/copy/*` (about 84 hits across 10 files), the components that place the icon, copy tests.
- Risks / open questions: must run after SIM-177 (both edit shop and picker copy).

## Test plan
- Unit: copy tests (plural forms), view tests for the icon placement.
- Manual: walk My Portal → Cookies, the Send a cookie dialog, the ranking and the shop in `pnpm dev`.

## Notes / answers from Ming
Ming, 2026-12-10: "theo mặc định hết": OQ-186 to OQ-193 answered with their defaults (D181).
Plan approved (2026-12-10, batch 2026-12-10-5); batch questions 1-7 take their defaults.
Merge approved (2026-12-10, batch 2026-12-10-5).

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 5 (ux-architect×1, frontend-developer×1, planner×1 default (consult/plan tokens not recorded); implementer×1 default ~147k, reviewer×1 default ~80k; in/out split not reported).
- Done: plan approved in batch 2026-12-10-5 (all defaults); cookie wording, `cookies.ts` helpers, member-only cookie icons, browser-cookie note, copy guard test; review attempt 1 PASS (8320 tests). PR opened (medium, Merge approved).
- In progress / next: CI, then merge under the batch rule; then SIM-192.
- Gotchas: SIM-192 keeps `rules.checkinEarly.*`, `sources.checkin`/`checkin_early`, `history.otherSource`; the 390 px manual walk is left for Ming after merge.
