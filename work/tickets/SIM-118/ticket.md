# SIM-118: Deep link to a room and seat for a member who has not checked in today

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-114 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/236 |

## Goal
A link to `/checkin?room=&seat=` still reaches the linked room and seat for a member whose welcome card shows first.

## Scope reference
`docs/spec-v1.md` D108 sections: PRE-02, PRE-01 URL parameters; OQ-89 answered: D109 (1).

## Scope
- Keep `?room=`/`?seat=` through the welcome card and check-in (D109 (1)).

## Out of scope
- Anything else in PRE-02.

## Acceptance criteria
- [ ] The welcome card still shows; after "Check in & enter room" the view opens the linked room with that seat's detail open.
- [ ] Members who already checked in today, and members with no seat, are unaffected.
- [ ] The link parameters survive the check-in.

## Technical notes
- Files: `src/ui/checkin/{CheckinPage,CheckinWelcome}.tsx`.
- Risks / open questions: none open (D109).

## Test plan
- Unit: welcome → linked room flow.
- Manual: check User, Manager and Admin at desktop and 390 px.

## Notes / answers from Ming
- 2026-12-03: Ming accepted the role split ("đồng ý tất cả"), D108.

- 2026-12-03: OQ-89 answered (D109 (1)): welcome card first, then the linked room and seat.
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-1). Merge approved (2026-12-03, batch 2026-12-03-1).

## Handoff

### 2026-12-03 — claude — DONE (PR #236)
- Agent calls: 2, tokens ~63k (implementer×1 opus 35k, reviewer×1 sonnet 28k); consult/plan in the batch PLAN phase.
- Done: welcome card kept for `?room=`/`?seat=` links, link survives check-in; review PASS attempt 1; PR https://github.com/mmlabs-online/simap/pull/236.
- In progress / next: CI, then batch merge rule (medium, merge approved) → SIM-117.
- Gotchas: none; plan held after SIM-114/115/116 merges.
