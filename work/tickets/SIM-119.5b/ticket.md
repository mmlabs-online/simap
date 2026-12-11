# SIM-119.5b: Layout editor "Generate with AI" dialog UI, run hook and toolbar wiring

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-119.5 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/451 |

## Goal
Admins open "Generate with AI" in the layout editor, check a description, confirm the size, draw a draft and try
other options. Split from SIM-119.5 (slice B of its plan, batch 2026-12-11-1).

## Scope reference
`docs/spec-v1.md` LAY-08; D110–D117, D190; SIM-119.5 `plan.md` → `## Slice B contract (SIM-119.5b)`.

## Scope
- The dialog component `LayoutAiDialog`.
- The run hook, with abort, a token guard and "Stop waiting".
- The AI-setting fetch.
- The toolbar button with its disabled reasons and the "Open Settings → AI" link through the leave guard.
- Wiring into the editor and the page.
- A plain-text escaping render test.

## Out of scope
- The pure state logic, draft builder, API client and copy (SIM-119.5).

## Acceptance criteria
- [ ] As in the SIM-119.5 plan `## Slice B contract`.
- [ ] A Playwright check at review with `page.route` stubs.

## Test plan
- Static render tests per step. Playwright: happy path, invalid prompt, size too small, another option, Stop waiting, AI off, occupied room, and a 390 px viewport.

## Notes / answers from Ming

- Plan approved (2026-12-11, batch 2026-12-11-2): defaults 1–6 accepted (D194).
- Merge approved (2026-12-11, batch 2026-12-11-2).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the SIM-119.5 split (batch 2026-12-11-1).

## Technical notes
- From the SIM-119.5 review (batch 2026-12-11-2). Slice A's real exports win over this plan's names:
  - `isBusy`, not `busy`.
  - `planSizeSaved({res, baseline, specs})`.
  - `planDraftApply({res, baseline, baseVersion, seatSets, specs})`.
  - `createLayoutAiApi(fetcher, waits?)`.
  - `aiButtonState` with setting `{status, view}`.
- Draw always sends the size run id (`state.runId`), never `AiOption.runId`. The server accepts only an ok size run younger than 24 h.
- After Confirm, treat a `timeout` or `network` on the size PUT like `size_unknown` (offer Reload): the size may already be saved.
- 2026-12-11 — claude (batch 2026-12-11-2) — DONE. Added:
  - the `ai-run.ts` sequencer (token, abort, double-click);
  - `useLayoutAiRun`, `LayoutAiDialog` and `LayoutAiResult`, `useAiSetting`;
  - the toolbar AI button with reasons, and editor/page wiring (`dialogOpen` covers the dialog).
  Review PASS on the first pass. Browser checks P1–P10 all ran (43 assertions, API stubs). Agent calls: consult 2, planner 1, implementer 1, reviewer 1. Tier medium, merge approved (D194). Follow-up: the dialog can stay in "Saving size" if the room reload after a non-applicable saved size fails (`ai-run.ts:95-97`).
