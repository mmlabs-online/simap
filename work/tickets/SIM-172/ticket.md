# SIM-172: Thanks dialog from member card, Online card, seat detail and chat

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-171, SIM-149 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/404 |

## Goal
Members can thank a colleague from wherever they see them, and kudos show in the Points history.

## Scope reference
`docs/spec-v1.md` PTS-07 bullets 1–2 and 4 (entry points: member card, Online card PRE-06, seat detail SEA-05, chat author menu PRE-08).

## Scope
- One Thanks dialog: recipient, required reason (1–200), remaining weekly budget, refusal messages.
- Entry points: member card, Online card, occupied-seat detail, chat message author menu; hidden for self, while points are off, and for deactivated members.
- Kudos rows in the recipient's and sender's Points history (SIM-149 tab) with the reason.
- Copy in `src/ui/copy/kudos.ts`.

## Out of scope
- Ranking (SIM-173).

## Acceptance criteria
- [ ] The dialog opens from all four entry points and sends Thanks with a reason.
- [ ] The remaining budget shows and updates after a send; `kudos_budget`, `self_kudos` and `kudos_pair_limit` show clear messages.
- [ ] Kudos appear in both members' history with the reason.
- [ ] Keyboard-operable, labelled, usable at 390 px.

## Technical notes
- Files: `src/ui/kudos/**`, the four entry-point components, the Points history view, `src/ui/copy/kudos.ts` (+ tests).
- Risks / open questions: Exact placement in the chat author menu.

## Test plan
- Unit: Dialog states and markup; API client with a fake fetcher.
- Manual: Send from each entry point in `pnpm dev`.

## Notes / answers from Ming
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").
Plan approved (2026-12-10, batch 2026-12-10-2; Ming: "duyệt hết; cho merge SIM-172, SIM-173, SIM-174; câu hỏi theo mặc định") — all questions take their defaults.
Merge approved (2026-12-10, batch 2026-12-10-2).

## Handoff

### 2026-12-10 — claude — PLANNING (waiting for SIM-171 merge)
- Agent calls: 3, tokens ~275k (frontend-developer×1 opus 62k, ux-architect×1 opus 68k, planner×1 opus 145k)
- Done: consult and plan (READY), approved in batch 2026-12-10-2 with Q6–11 defaults and merge approval.
- In progress / next: build starts after Ming merges SIM-171 (PR #402): `/run-batch --resume`.
- Gotchas: plan assumes SIM-171's contract as built (POST /api/kudos, GET /api/kudos/budget, GET /api/kudos/sent); PointsTabView now has both `{p.crossOrg}` and `<RankingLink />` after the card.

### 2026-12-10 — claude — DONE
- Agent calls: 5, tokens ~474k (frontend-developer×1 opus 62k, ux-architect×1 opus 68k, planner×1 opus 145k, implementer×1 opus 118k, reviewer×1 opus 81k)
- Done: built after SIM-171 merged; attempt 1 PASS (no security trigger: UI/lib only); PR https://github.com/mmlabs-online/simap/pull/404 (medium, merge approved).
- In progress / next: CI, then agent merge under the batch merge rule.
- Gotchas: manual check (4 surfaces, 390 px, Esc from seat detail) needs a real sign-in.
