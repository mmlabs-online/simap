# GAME-020: Contract migration: drop the index look

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P3 |
| Size | S |
| Areas | db |
| Gate | plan-approval |
| Depends on | GAME-018 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-05T03:04:05Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-020` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Once no running image writes `pixel_look`, copy remaining index looks into `pixel_look_v2` and drop the old column.

## Scope reference
Spec VIS-06 look storage (D137), R2.

## Scope
- Contract migration: convert remaining index looks, drop `pixel_look` and its check; code stops reading it.

## Out of scope
- Any new feature.

## Acceptance criteria
- [ ] Runs only after GAME-018 is deployed to production (Ming confirms).
- [ ] No look is lost.
- [ ] `pnpm schema:check` passes.

## Technical notes
- Files: `db/migrations/`, member read code.
- Risks / open questions: High path; deploy ordering.

## Test plan
- Unit: conversion function.
- Manual: migrate a copy of production-like data.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
