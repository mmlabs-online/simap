# SIM-210: `pnpm test:db` accepts test file arguments

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | db |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/456 |

## Goal
Let developers and agents run single DB test files in the throwaway database: `pnpm test:db src/server/members/manage.db.test.ts`. Today `scripts/test-db.mjs` ignores its arguments and always runs the whole DB suite. People work around it with `npx vitest run -c vitest.db.config.ts <files>` against their own `DATABASE_URL`, which skips the throwaway database.

## Scope reference
CLAUDE.md Commands (`pnpm test:db`); D195; BUG-029 follow-up.

## Scope
- `scripts/test-db.mjs` passes extra CLI arguments (file paths, `-t <name>`) through to vitest after `run -c vitest.db.config.ts`.
- The README / CLAUDE.md Commands line says file arguments work. Keep `.claude/loop.config.md` → Checks in sync if it mentions `test:db`.

## Out of scope
- Changing how the throwaway database is created or dropped.
- CI changes. CI keeps running the full suite.

## Acceptance criteria
- [ ] `pnpm test:db <file>` runs only that file in a throwaway database and drops it afterwards.
- [ ] `pnpm test:db` with no arguments behaves as today.
- [ ] `scripts/test-db.test.ts` covers argument pass-through, for example by checking the spawned argv through the existing test seams.
- [ ] All checks pass.

## Technical notes
- Script: `scripts/test-db.mjs` (spawnSync of the vitest bin). pnpm passes arguments after the script name straight to it.
- Do not log `DATABASE_URL` (R3).

## Test plan
- Unit: `scripts/test-db.test.ts`.
- Manual: run one DB file locally and record it in impl-log.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-1): defaults accepted (D196).
- Merge approved (2026-12-12, batch 2026-12-12-1).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the batch 2026-12-11-3 follow-ups (Ming: "tạo ticket cho mấy follow-up đó luôn").
- 2026-12-12 — claude (batch 2026-12-12-1) — PLANNING → IN_PROGRESS → REVIEW → DONE. `pnpm test:db` passes CLI args (files, `-t`) to vitest via `scripts/test-db-args.mjs`; guards unchanged and first; README and CLAUDE.md updated. Review PASS on attempt 1 (live single-file run checked). No security audit (no trigger path). Agent calls: planner 1 (sonnet), implementer 1, reviewer 1 (sonnet). Merge approved (D196).
- 2026-12-12 — claude — DONE → MERGED. PR #456 squash-merged by agent (batch 2026-12-12-1, medium, Merge approved D196).
