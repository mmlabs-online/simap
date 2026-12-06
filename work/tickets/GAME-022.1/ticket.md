# GAME-022.1: Wardrobe sheet replace API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | api, security |
| Gate | none |
| Depends on | GAME-022 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-05 |
| Claimed by | claude@2026-12-05T13:00:00Z |
| PR | https://github.com/mmlabs-online/simap/pull/293 |

Track: GAME (runs on `main`, D144). Slice 2 of GAME-022. Branch `ticket/GAME-022.1` from `origin/main`; PR into `main`.

## Goal
Admins replace an uploaded item's sheet; the version bumps and the old Drive file is cleaned.

## Scope reference
Spec VIS-07 (D137), R6, R7. Design approved with `work/tickets/GAME-022/plan.md` → *Split proposal* (slice 2) and decisions D-F, D-J (Ming, 2026-12-05).

## Scope
- `PUT /api/wardrobe-items/[id]/sheet` (admin), raw `image/png` + `licence=confirmed`:
  1. header check (`parsePng` + template size) before any DB call;
  2. org-scoped read: 404 missing / other org, 422 `not_allowed` for a builtin;
  3. sheet checks against the stored slot and `recolourable` (replace cannot change them);
  4. upload, then `inTx` compare-and-set (`image_version + 1`, `builtin_key is null`, old file id), audit `wardrobe_item.sheet_replace` with `licenceConfirmed: true`;
  5. best-effort delete of the old file after commit; lost race → 409 `image_changed`, new file discarded.

## Out of scope
- UI (GAME-023). No migration.

## Acceptance criteria
- [ ] Replacing a sheet bumps the version and cleans the old file.
- [ ] Refusals are 422 (or 404/409) and happen before any side effect; 401/403 only from `withAuth`.
- [ ] Replace is audited with the licence confirmation.

## Test plan
- Unit/route: refusal order, CAS loss, Drive failure mapping.
- DB: version bump, cross-org 404, builtin refusal, audit row.

## Notes / answers from Ming
Plan approved (2026-12-05, batch 2026-12-05-1). Merge approved (2026-12-05, batch 2026-12-05-1). All defaults ("duyệt hết, theo mặc định").
Design approved with the GAME-022 plan (2026-12-05).

## Handoff
2026-12-05 — claude — BACKLOG; created from the approved GAME-022 split.

### 2026-12-05 — claude — DONE
- Agent calls: 4 (planner×1 sonnet 40k; implementer×1 65k; reviewer×1 46k; security-auditor×1 39k).
- Done: attempt 1 PASS; security no 🔴/🟡. PR https://github.com/mmlabs-online/simap/pull/293 (batch 2026-12-05-1, --auto-merge, Merge approved).
- In progress / next: CI, then merge rule (Medium + Merge approved).
- Gotchas: lost CAS commits an empty tx then 409 (accepted; same as device types).
