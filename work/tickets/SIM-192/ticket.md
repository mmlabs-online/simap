# SIM-192: First check-in rule: settings and history UI

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-191, SIM-190 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/416 |

## Goal
Let an Admin turn the first check-in rule on and set its cookies, and show its rows clearly in history.

## Scope reference
`docs/spec-v1.md` PTS-02, PTS-04, PTS-05; OQ-190, OQ-191; D180, D181.

## Scope
- Configurations → Cookies: the "First check-in" switch and amount; relabel the early rule "Early check-in bonus".
- History: a label for the `checkin` source (work date only).
- Copy in `src/ui/copy/`, written as cookies.

## Out of scope
- Schema and API (SIM-191).

## Acceptance criteria
- [ ] An Admin sees and saves the First check-in rule (off by default, 2 cookies) next to the Early check-in bonus.
- [ ] History shows "First check-in" rows with the date only.
- [ ] Controls are keyboard-operable, labelled and work at 390 px.

## Technical notes
- Files: the Points settings page components, history labels, `src/ui/copy/`.
- Risks / open questions: none.

## Test plan
- Unit: settings form and history label tests.
- Manual: toggle the rule in `pnpm dev` and check a history row.

## Notes / answers from Ming
Ming, 2026-12-10: "theo mặc định hết": OQ-186 to OQ-193 answered with their defaults (D181).
Plan approved (2026-12-10, batch 2026-12-10-5); batch questions 8-9 take their defaults.
Merge approved (2026-12-10, batch 2026-12-10-5).

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 3 (planner×1 sonnet ~56k, implementer×1 default ~46k, reviewer×1 sonnet; in/out split not reported). Fast lane: no consult.
- Done: First check-in rule switch + amount in settings, early rule relabelled "Early check-in bonus", checkin history tests, stale-tab guard for the checkin keys (14-key PUT when unchanged); review attempt 1 PASS (8326 tests). PR opened (medium, Merge approved).
- In progress / next: CI, then merge under the batch rule.
- Gotchas: last-write-wins for the other 14 settings keys remains (follow-up: partial PUT or updatedAt 409); 390 px manual check left for Ming.
