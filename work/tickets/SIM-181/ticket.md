# SIM-181: Configurations → Announcements page

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-179.1 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-09 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/409 |

## Goal
Give an org Admin a page to write, preview, publish and withdraw the org's "What's new" announcement and to see past
announcements.

## Scope reference
- `docs/spec-v1.md` NTF-02 (*Admin: publish and withdraw*), SHL-05 (Announcements as the sixth Configurations
  sub-entry), OQ-173, OQ-175; D176.

## Scope
- New Configurations sub-entry "Announcements" (sidebar group, rail menu, mobile card), Admin only.
- Form: title, optional version label, body, with live preview of the banner (reuse SIM-180's banner view if merged,
  otherwise a shared view component), field limits and counters.
- Publish with confirmation dialog and a browser-generated request id; current announcement with "Withdraw".
- Paginated history newest first: title, version label, sender, published at, withdrawn at, closed count.
- Copy in `src/ui/copy/announcements.ts`.

## Out of scope
- Edit, expiry, scheduling, targeting; the member banner (SIM-180).

## Acceptance criteria
- [ ] Only Admins see the sub-entry and page; others get the existing forbidden handling.
- [ ] The form enforces the NTF-02 limits (title 1–80, version 1–20 optional, body 1–2,000) and shows server 422 errors.
- [ ] Publish asks for confirmation and sends one request id, so a double click publishes once.
- [ ] The current announcement shows with "Withdraw"; withdrawing updates the page; a 409 `not_current` shows a clear message.
- [ ] History lists past announcements newest first, paginated, with closed counts and no member names.
- [ ] UI imports no server code (`pnpm check:layers`).

## Technical notes
- Files: Configurations page under `src/app/**`, `src/ui/config/announcements/*`, `src/ui/copy/announcements.ts`,
  Configurations nav entries.
- Can run in parallel with SIM-180 once SIM-179 is merged; agree on one banner view component at PLAN.

## Test plan
- Unit: form validation, request id reuse on re-send.
- Manual: publish, withdraw, history paging, non-Admin access.

## Notes / answers from Ming
- Plan approved (2026-12-10, batch 2026-12-10-3); questions answered with the plan defaults.
- Merge approved (2026-12-10, batch 2026-12-10-3)

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 7, tokens ~474k (frontend-developer×1 opus 72k, ux-architect×1 opus 71k, planner×2 opus 108k+55k, implementer×1 opus 95k, reviewer×1 opus 73k; plus orchestrator bookkeeping)
- Done: Announcements admin page, nav entry, preview with SIM-180's view, publish/withdraw/history; review PASS attempt 1. PR #409.
- In progress / next: merge rule after CI.
- Gotchas: plan re-planned once to reconcile with SIM-180's real exports; reviewer left review.md for the orchestrator to commit.

