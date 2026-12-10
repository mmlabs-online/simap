# SIM-177: Wardrobe shop UI: Admin price field and Unlock in the character picker

| Field | Value |
|---|---|
| State | DONE |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-176, SIM-149 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-09 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/413 |

## Goal
Admins price items on the Characters page; members see prices, unlock items and keep what they own.

## Scope reference
`docs/spec-v1.md` PTS-09 bullets 1–3; VIS-06 Configurations → Characters; POR-06 picker.

## Scope
- Configurations → Characters: price field per wardrobe item (empty = free).
- POR-06 picker: a locked priced item shows its price and **Unlock**, enabled only when the balance covers it; confirm dialog states purchases are final; "Owned" group for unlocked items.
- Clear messages for `not_enough_points`, `already_unlocked`, `item_locked`.
- Copy in the existing characters / portal copy files.

## Out of scope
- Discounts, refunds or gifting.

## Acceptance criteria
- [ ] An Admin sets and clears a price and sees it in the list.
- [ ] A member unlocks an item they can afford, the balance drops, and the item moves to Owned.
- [ ] Unlock is disabled with a reason when the balance is too low; refusals show clear messages.
- [ ] Keyboard-operable, labelled, usable at 390 px, prices never by colour alone.

## Technical notes
- Files: Characters config UI, the POR-06 picker components, copy (+ tests).
- Risks / open questions: Whether the picker shows the member's balance next to prices (default: yes).

## Test plan
- Unit: Markup and state tests; API client with a fake fetcher.
- Manual: Admin and member walk-through in `pnpm dev`.

## Notes / answers from Ming
- Plan approved (2026-12-10, batch 2026-12-10-4); questions 1–8 answered with the plan defaults (purchase ref = request id; owned items stay wearable when hidden; no split).
- Merge approved (2026-12-10, batch 2026-12-10-4)
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 8, tokens ~651k (frontend-developer×1 opus 90k, ux-architect×1 opus 87k, planner×1 opus 129k, implementer×2 opus 124k+22k, reviewer×2 opus 72k+26k, plus 101k for attempt bookkeeping excluded)
- Done: Admin price field, picker lock/Unlock/Owned, confirm dialog; review REWORK attempt 1 (memo deps, negative balance-after), PASS attempt 2. PR #413.
- In progress / next: merge rule after CI.
- Gotchas: hook wiring untested without a DOM; Ming walk-through listed in the PR.

