# SIM-134.1: My Portal → My devices: select many devices and run bulk actions

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-134 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-05 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/298 |

## Goal
On My Portal → My devices, a member ticks several of their devices and returns, transfers or places / moves them in
one step, with a clear result of what was done and what was skipped.

## Scope reference
- `docs/spec-v1.md` POR-03 My devices; the decision recorded by SIM-134; the Devices page bulk UI of SIM-128.1 (DEV-14)
  as the pattern to reuse.

## Scope
- Row checkboxes and "select all" in the My devices table (`src/ui/portal/MyDevicesTable.tsx`), a bulk action bar with
  **Return to inventory**, **Transfer**, **Place / move** (seat picker limited to seats I occupy, plus "in my
  inventory").
- Confirm dialogs reusing the single-action dialogs' fields (recipient + note for transfer; seat and role for place).
- Result summary: done count, skipped devices with readable reasons; list refreshes; selection clears.
- Copy in `src/ui/copy/` (D36); reuse SIM-128.1 components where they fit.

## Out of scope
- Bulk extension request.
- API changes (SIM-134).

## Acceptance criteria
- [ ] Every tier sees checkboxes and the bulk bar on My devices; the bar appears only when at least one device is
  selected and shows the count.
- [ ] Each of the three actions calls the SIM-134 API with the selected ids and shows done / skipped with reasons.
- [ ] Devices with a pending handoff are visibly marked and still selectable (the API skips them) or not selectable —
  plan decides and states it.
- [ ] Works by keyboard (checkboxes, bar buttons, dialogs) and at 390 px width.
- [ ] Unit tests for the bar, the dialogs and the result summary.

## Technical notes
- Files: `src/ui/portal/MyDevicesTable.tsx`, `MyDevicesView.tsx`, new bulk bar/dialog components (or shared ones from
  `src/ui/devices/`), `src/ui/copy/portal.ts` or `devices.ts`.
- Risks / open questions: shared component extraction from SIM-128.1 vs a portal-specific copy.

## Test plan
- Unit: selection state, bar visibility, dialog validation, result rendering.
- Manual: as a User with several devices, run each action; check the recipient's and Admin's bell.

## Notes / answers from Ming
- 2026-12-05 Ming: actions picked: Trả về kho, Chuyển giao, Đặt / chuyển chỗ.

- Plan approved (2026-12-06, run-batch SIM-134 SIM-134.1, Ming: "run batch 2 ticket vừa tạo với auto approve"; chose "Chạy nối tiếp").
- Merge approved (2026-12-06, same batch; Medium only, CI green, Verdict PASS).

## Handoff

### 2026-12-06 — claude — DONE
- Agent calls: 5 (frontend-developer×1 77k, ux-architect×1 60k, planner×1 128k, implementer×1 99k, reviewer×1 65k; total ~429k)
- Done: My devices bulk UI (selection, bar, return/transfer/place dialogs, result) on the SIM-134 API; checks green; PR https://github.com/mmlabs-online/simap/pull/298 (tier medium, merge pre-approved in batch).
- In progress / next: CI on the PR, then merge under the batch merge rule.
- Gotchas: no DOM test library, so dialogs/hook are tested props-level and via pure helpers.
- 2026-12-06 — claude — MERGED by agent (batch merge rule: PASS, CI green, tier medium, merge pre-approved); checks green on main 5ec2f78.
