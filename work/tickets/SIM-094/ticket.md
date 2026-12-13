# SIM-094: Bulk import rooms and seats from CSV: parse, dry run and apply API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | — |
| Needs Ming | M-113 (done) |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/464 |

## Goal
An Admin can create many rooms and their seats at once from a CSV file, seeing every row error before anything is
saved.

## Scope reference
- `docs/spec-v1.md` ROO-04 (D119); §9 Non-goals (amended).
- ROO-01/ROO-02 (room create, seat codes), D30 (seat counter), R6, R7.

## Scope
- CSV only (no .xlsx, no new dependency, D119); a downloadable template (code, name, floor, seats).
- Parser and validator in `src/lib/` reusing the single-form validators (ROO, SEA); Vietnamese text kept; size and
  row limits.
- `POST` dry run: returns per-row errors (bad fields, duplicate codes in the file, room code already in the org) and
  writes nothing.
- `POST` apply: creates every room and its seats (codes from the room counter, D30; default geometry) in one
  transaction or nothing; audited, with one `seat.create` row per seat (D124).

## Out of scope
- Updating existing rooms, importing members/devices/layouts, .xlsx (D119); the page (SIM-094.2).

## Acceptance criteria
- [ ] Admin only (incl. the D86 grant); a Manager or User gets 422 `not_allowed` and nothing is written (ROO-04).
- [ ] A dry run reports every invalid row with its reason and writes nothing.
- [ ] Apply creates all rooms and seats in one transaction or none; an existing room code is a row error.
- [ ] Seat codes follow ROO-02/D30; each created room and seat is audited.

## Technical notes
- Split from the original L idea ticket. CSV parsing hand-written (quotes, CRLF, BOM).

## Test plan
- Unit: CSV parser edge cases (BOM, quotes, CRLF, diacritics), row validation, duplicate detection.
- DB: `pnpm test:db` for all-or-nothing apply.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-4); questions 1–3: defaults (Ming, 2026-12-12).
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-03 Ming (M-113, idea round SIM-093–099): build it, CSV only; one row = one room with a seat count; create-only (existing room = row error).

## Handoff
- 2026-12-03 — claude — BACKLOG; M-113 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-113.

### 2026-12-12 — claude — BLOCKED (waiting for batch approval)
- Agent calls: 2, tokens ~123k (api-platform-engineer×1 51k, planner×1 72k)
- Done: plan.md READY (batch 2026-12-12-4 plan round); defaults listed in the batch file.
- In progress / next: Ming approves in the batch round, then `/run-batch --resume`.
- Gotchas: Prepare (`pnpm install`) not run in the plan round.

### 2026-12-13 — claude — DONE
- Agent calls: 5 (this run), tokens ~275k (implementer×2 default 94k + 23k, reviewer×2 default 67k + sonnet 26k, security-ai-generated-code-auditor×1 64k)
- Done: implemented the plan (batch 2026-12-12-4, `--resume --one`); attempt 1 REWORK (DB test violated `rooms_disabled_pair_check`), attempt 2 PASS; CI run 48990702285 green; PR #464 (tier medium).
- In progress / next: Ming reviews and merges PR #464; SIM-094.2 (page) becomes runnable after merge.
- Gotchas: local node_modules on this Windows machine hold WSL/Linux binaries and there is no local Postgres — checks were taken from a `workflow_dispatch` CI run on the ticket branch. Follow-ups: device-worded copy (`import_no_rows`, `import_busy`) for SIM-094.2; route test name nit; security 🟡 read-error test.
- 2026-12-13 — claude — DONE → MERGED. PR #464 squash-merged by agent on Ming's explicit request ("merge tất cả cho tôi", 2026-12-13); CI green, mergeable, tier medium.
