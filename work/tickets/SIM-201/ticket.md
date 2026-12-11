# SIM-201: Cookie celebration pop-up

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-190, BUG-023, BUG-024 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/429 |

## Goal
When a member has just been credited cookies, a festive pop-up says how many and why (check-in, early check-in, a colleague's cookie, a grant, a mission).

## Scope reference
`docs/spec-v1.md` PTS-14 (and PTS-05, PTS-11, SHL-01, NTF-02); OQ-212 to OQ-215; D186. Design: `docs/art/mockups/cookie-celebration.html`, option B.

## Scope
- A pure selection and grouping function (`src/lib/points/`): history rows after the marker → qualifying positive credits (OQ-212), total, up to 4 reason lines (first check-in + early bonus as one), "and N more" (OQ-214).
- The "celebrated up to" marker in localStorage per (account `sub`, org); first use sets it to the newest row without a pop-up; it moves when the pop-up opens (OQ-215).
- The pop-up (design B): pixel scene with cookie rain, title "+N cookies!", reason lines, kudos sender and reason, **See history** link to My Portal → Cookies, "Yay!", × and Esc close; dialog semantics and focus; reduced motion = no rain or pop.
- Triggers (OQ-213): page load, sign-in, org switch; a navigation where the header balance (BUG-024) rose; right after the member's own check-in succeeds. Only in the visible tab, never over an open dialog or a focused field (waits), never stacked; What's new (NTF-02) first when both are due.
- Copy in `src/ui/copy/cookie-celebration.ts`, cookie wording via the SIM-190 helpers.

## Out of scope
- Server-side "seen" state, new APIs or migrations; celebrating music refunds, purchases, spends or reversals; any change to NTF-01 notifications.

## Acceptance criteria
- [ ] After the member's own first check-in (and early check-in) the pop-up shows the right total and lines; a check-in time is never shown.
- [ ] A kudos received while away is celebrated on the next load or navigation with the sender's name and reason; grants and approved missions likewise.
- [ ] Each credit is celebrated at most once per browser; first use shows nothing; debits, reversals and music refunds never show.
- [ ] Nothing shows while points are off; never over another dialog or a focused field; What's new opens first.
- [ ] Keyboard and screen-reader operable; reduced motion respected; works at 390 px.

## Technical notes
- Files: `src/lib/points/` (selection), `src/ui/points/` or `src/ui/shell/` (pop-up, hook), the signed-in shell provider (next to the BUG-024 balance re-read and the What's new ordering), the check-in view (call after own check-in), `src/ui/copy/cookie-celebration.ts`.
- Risks / open questions: confirm own history rows carry the kudos sender, grant author and reason; split if too big: (a) selection, marker, copy, tests; (b) pop-up, triggers, check-in hook.

## Test plan
- Unit: selection/grouping (sources, reversed credits skipped, grouping of check-in pair, cap and "and N more", marker missing), marker storage per account and org, first-use silence, trigger gating (dialog open, field focused, What's new first), pop-up render and reduced motion.
- Manual: check in in `pnpm dev` with both check-in rules on; send a cookie from another account and navigate.

## Notes / answers from Ming
Ming, 2026-12-11: "chọn B, lưu trên trình duyệt, tạo ticket và mở PR": design B, marker in browser storage; OQ-212 to OQ-215 take their defaults for the first build (D186).
Ming, 2026-12-11: "làm cả 2 trong 1": no split; SIM-201 covers both part (a) and part (b) in one ticket and one PR. Plan defaults (16/48 px sprites, bare "+N" lines, "Someone"/"An administrator" fallbacks, "on 10 Dec", current cutoff) accepted by silence.

## Handoff

### 2026-12-11 — claude — DONE
- Agent calls: 7 (frontend-developer×1 default ~65k, ux-architect×1 default ~51k, planner×1 default ~99k + re-plan resume ~118k, implementer×2 default ~95k + ~25k, reviewer×1 default ~113k + attempt-2 resume ~132k; ~698k; in/out split not reported).
- Done: one ticket per Ming (no split): selection, browser marker, copy, gate, dialog with cookie rain (design B, 16/48 px), provider in the shell, triggers (mount, balance rose, own check-in), What's new first. Review attempt 1 REWORK (rain cut early, See history full reload), attempt 2 PASS (8498 tests). PR opened (medium).
- In progress / next: Ming reviews and merges; Ming checks look and feel, screen reader, two tabs and a real-backend run.
- Gotchas: history ids are uuids, order only by list position; `myHistory` now takes a limit (50 for this use); the own-check-in path can cause one extra history read (follow-up).
