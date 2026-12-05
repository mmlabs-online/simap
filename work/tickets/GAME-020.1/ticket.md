# GAME-020.1: Drop members.pixel_look

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | S |
| Areas | db |
| Gate | plan-approval |
| Depends on | GAME-020 |
| Needs Ming | M-G5 |
| Attempts | 0 |
| Created | 2026-12-05 |
| Claimed by | |
| PR | — |

Track: GAME (D136), slice 2 of GAME-020. PR base: the next release branch (default `main`), **not** in the track merge that carries GAME-018/GAME-020 (R2).

## Goal
Once the release with GAME-018 and GAME-020 is live in production, drop the old index-look column.

## Scope reference
Spec VIS-06 look storage (D137), R2. Design approved in `work/tickets/GAME-020/plan.md` → *Split proposal*, slice 2.

## Scope
- Migration `<ts2>_members_drop_pixel_look.sql`: lock/statement timeouts, `lock table members in share row exclusive mode`, catch-up copy using `members_pixel_look_copy` (apply only index looks an older image wrote after the copy, never resurrect a reset or override a v2 save), abort assert, `drop constraint members_pixel_look_check, drop column pixel_look`, rollback comment.
- schema-check: section 13 asserts the column and check are absent; section 21's "unchanged" part removed; catch-up rule checked.
- Adapt db tests that write `pixel_look` to the pre-drop stage. README bullet.

## Out of scope
- Removing `v1Refs` / `indexLookKeys` and dropping `members_pixel_look_copy` (later cleanup ticket).

## Acceptance criteria
- [ ] Runs only after Ming confirms the release with GAME-018 and GAME-020 is live in production (M-G5, date + image tag recorded in Handoff).
- [ ] No look is lost (catch-up rule tested: later old-image write converted, reset not resurrected, v2 save kept).
- [ ] `pnpm schema:check` passes; zero `pixel_look` references outside tests and migrations.

## Technical notes
- High path; take the pre-release DB backup first (README rollback path).

## Test plan
- DB: catch-up cases; schema:check.
- Manual (Ming): migrate a copy of production-like data.

## Notes / answers from Ming
—

## Handoff
2026-12-05 — claude — BACKLOG; created from the approved GAME-020 plan (split, Q2).
