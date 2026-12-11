# BUG-026: Cookie celebration pop-up does not open when a cookie notification arrives

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P1 |
| Size | S |
| Areas | ui, ux |
| Gate | plan-approval |
| Found in | unknown (main after #429) |
| Introduced in | SIM-201 (#429, 83b72427) — by design of the OQ-213 default |
| Depends on | SIM-201 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/433 |

## Report
Ming, 2026-12-11: "tại sao popup thông báo cookie được nhận không hiện ngay khi có thông báo?" then "tạo ticket bug và
sửa luôn đi". No screenshot.

## Environment
- Any browser; signed-in member, points on; one page left open (typically the check-in view).

## Steps to reproduce
1. Member A opens the check-in view and stays on it (no navigation).
2. Member B sends A kudos (or an Admin grants A cookies, or A's mission claim is approved).
3. A's bell shows the new notification at once (member stream, D93).

## Expected
- The celebration checks the own history as soon as a new cookie notification (`kudos_received`, `points_granted`,
  `mission_claim_approved`) arrives, and opens under the existing open rules (visible tab, no dialog open, no
  editable field focused, What's new first, never stacked).

## Actual
- Nothing happens until A navigates to another page or reloads; only then the pop-up opens.

## Root cause
**Confirmed** (code reading; the unit level shows no trigger path for it). `CookieCelebrationProvider`
(`src/ui/points/CookieCelebrationProvider.tsx`) checks only on mount, on a `balance` rise, and on own check-in
(`celebration-flow.ts` `flowStep`). The balance comes from `useOwnBalance(pathname, balanceTick)`
(`src/ui/AppShell.tsx:38`), which re-reads only on navigation, org/gate change or own check-in. The member stream
(`src/ui/notifications/useMemberEvents.ts`) feeds only the bell (`NotificationsProvider.tsx:200` →
`refresh`), so a credit announced by a notification never re-reads the balance and never triggers a check. This
follows the OQ-213 default ("checks on provider mount, on each page navigation when the header balance rose, and
right after the member's own check-in").

## Scope
- When the bell sees newly arrived unread notifications, re-read the header balance so the existing balance-rise
  trigger runs a celebration check. Amend PTS-14 "When it checks" / OQ-213 and record the decision.

## Out of scope
- Auto credits that send no notification (first check-in by a provider, device return, profile complete): they stay
  on navigation / reload as now. No timer poll (OQ-213 alternative b). No server or stream changes.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test).
- [ ] A new unread notification arriving while the member stays on a page re-reads the balance once; a balance rise
      then runs the celebration check without a navigation.
- [ ] No re-read when the unread count does not rise (mark-read, first load, failed refresh).
- [ ] The open rules (dialog open, editable focus, What's new first, never stacked) are unchanged.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/notifications/NotificationsProvider.tsx` (arrival signal), `src/ui/AppShell.tsx` (bump the
  balance tick), tests; `docs/spec-v1.md` PTS-14, `work/decisions.md`.
- Test level: Vitest unit test.

## Notes / answers from Ming
- 2026-12-11: Plan approved (Ming, in session: "Duyệt, sửa luôn").
- 2026-12-11: fix now in this session (option C, "sửa luôn").

## Handoff

### 2026-12-11 — claude — DONE
- Agent calls: 5 (ux-architect×1 25k, frontend-developer×1 28k, planner×1 sonnet 64k, implementer×1 42k, reviewer×1 sonnet 40k; totals as reported, in+out)
- Done: recorded and fixed in one session on the mandated branch `claude/laughing-bell-9z23ug` (Ming: "tạo ticket bug và sửa luôn đi"); plan approved by Ming in session (P1 gate); review PASS attempt 1; PR #433.
- In progress / next: Ming merges #433, then verifies with two accounts.
- Gotchas: no jsdom/RTL in the repo, so the provider wiring is covered by review, not a behaviour test (follow-up, needs Ming, D2).

### 2026-12-11 — claude — DONE (conflict fix)
- Done: merged `origin/main` into the branch; #432 (SIM-200) had taken D188, so BUG-026's decision is renumbered **D189** in `work/decisions.md`, the spec and code comments (plan.md / impl-log.md keep the old number as written). SHL-01 header line merged: main's My Portal → Cookies link + this fix's "when a new notification arrives".
