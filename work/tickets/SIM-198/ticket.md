# SIM-198: Lounge panel: prices, balance and Skip

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-196, SIM-197 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-10 |
| Claimed by | claude@2026-12-10T15:43Z |
| PR | — |

## Goal
Members see what a lounge action costs and their balance before they act, and can skip the playing track with a clear
free or paid choice, without ever learning who skipped them.

## Scope reference
- `docs/spec-v1.md` PTS-12 *UI*, PRE-15 *Queue panel*. D182, D183 (OQ-201, OQ-202, OQ-203).

## Scope
- "Add track" and "Upload MP3" show the price ("Add · 1 cookie", "Upload and queue · 2 cookies") and the balance;
  disabled with a reason when the balance is short; zero prices read "free". Points off: no prices or balance.
- Playing item: "Skip (free)" on one's own, "Skip · N cookies" on another's with a confirm step; hidden on another's
  item while points are off. Admins keep Remove.
- Handle `not_enough_points`, `price_changed` (reload prices and balance) and the stale-skip 200.
- History labels: "Your track was skipped" with the track title (no skipper), music spend and refund rows.
- Copy in `src/ui/copy/` with cookie wording and icon (PTS-11).

## Out of scope
- Owner notifications (OQ-201 default: none).

## Acceptance criteria
- [ ] Prices and balance show on Add, Upload and Skip while points are on, and nowhere while points are off.
- [ ] A paid skip needs a confirm; a free own skip does not.
- [ ] A short balance disables the action with a reason; `price_changed` refreshes the prices.
- [ ] No screen names the skipper; history shows the refund row anonymously.
- [ ] Keyboard operable, screen-reader labelled, works at 390 px.

## Technical notes
- Files: lounge queue panel under `src/ui/` (SIM-161/187 components), `src/ui/copy/`, points history format.

## Test plan
- Unit: button labels and disabled states per price, balance and points on/off.
- Manual: two members in a lounge; skip each other's tracks; check balances and history.

## Notes / answers from Ming
- 2026-12-10: D182 (answers 1–8) and D183 ("theo mặc định hết": OQ-194 option (a), OQ-195 to OQ-204 defaults).

- 2026-12-10: Plan approved (2026-12-10, batch 2026-12-10-6). Ming: "duyệt hết, theo mặc định; cho merge SIM-195, SIM-196, SIM-197, SIM-198" — every blocking question takes its default.
- Merge approved (2026-12-10, batch 2026-12-10-6).

## Handoff
