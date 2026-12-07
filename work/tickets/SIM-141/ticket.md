# SIM-141: Store the season effects per org and serve them via the API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/321 |

## Goal
An Admin's Snowfall and Season cursor choices are stored per org, validated against the season list, audited, and every member's client learns the effective effects.

## Scope reference
Spec SHL-06 *Effects in the season list*, *Org setting (Admin)*, *Effective rule*; §4 OrgSeason; OQ-127, OQ-128 (D153); SHL-04 (D146); R2, R6, R7. Decision D153.

## Scope
- Expand-only migration: `org_settings.effects text[] not null default '{}'` (no backfill; existing orgs have no effects).
- `SEASONS[]` entries declare `effects` (Christmas: `snowfall`, `season-cursor`); a shared lib `effectiveEffects(season, stored)`.
- `GET /api/org/settings` returns season + stored effects; `PUT` accepts `effects` optionally: a missing field keeps the stored value (an old tab's `{season}`-only Save must not clear effects); unknown effect or one the chosen season does not define → 422.
- One audit row per Save that changes the season or any effect, with old and new season and effect list (keep the existing season audit behaviour compatible).
- `GET /api/me` returns the effective effects next to the season (best effort: none on error).

## Out of scope
- Device cache, drawing, cursor (SIM-142 to SIM-144).
- Theme page switches (SIM-142).

## Acceptance criteria
- [ ] After migrate, every org reads effects `[]`; the previous image keeps working with the new column.
- [ ] An Admin PUT with effects stores them; a Manager or User gets 403 from the auth wrapper; another org's row is never read or written.
- [ ] An unknown effect or one the chosen season does not define is refused with 422; a `{season}`-only PUT keeps the stored effects.
- [ ] A Save that changes season or effects writes exactly one audit row with old and new values.
- [ ] `/api/me` returns only effects that the current season defines and that are switched on; season None returns none.

## Technical notes
- Files: `db/migrations/<ts>_org_settings_effects.sql`, `src/server/org-settings/org-settings.ts`, `src/lib/season.ts`, `src/lib/validate/season.ts`, `src/app/api/org/settings/route.ts`, `src/app/api/me/route.ts`, tests.
- Risks: High path (migration) → plan approval; architect preferred two boolean columns, D153 chose `text[]` (validate keys in code).

## Test plan
- Unit: validator, `effectiveEffects`.
- DB: `pnpm test:db` for read/write/audit and the keep-on-missing case; `pnpm schema:check`.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-1). Ming: "duyệt hết; cho merge SIM-142, SIM-143; câu hỏi theo mặc định" (batch questions 1–5 at their defaults).

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 7 (database-optimizer×1 36k, api-platform-engineer×1 36k, planner×1 opus 82k, implementer×1 64k, reviewer×1 62k, security-ai-generated-code-auditor×1 45k).
- Done: plan approved in batch 2026-12-07-1; implemented attempt 1; reviewer PASS; security PASS; PR https://github.com/mmlabs-online/simap/pull/321 (High: Ming merges).
- In progress / next: Ming merges #321, then `/run-batch --resume` builds SIM-142.
- Gotchas: migration check drops `array_position` (0A000 on 2-D arrays); local `pnpm migrate` fails on a stale local DB history (unrelated).
