# Loop config — simap

Project-specific settings for the spaceM project-kit commands (`/run`, `/run-batch`, `/ticket`, `/bug`, `/solo`,
`/status`, `/idea`) and the `planner` / `implementer` / `reviewer` agents. Written by `/apply-kit` (2026-11-20, empty
repo), then owned by this project: a kit upgrade never overwrites this file. **Remaining TODOs are marked inline; the
SIM-002 and the spec fill them.**

## Identity
- Ticket prefix: `SIM` (tickets `SIM-001`…; bugs `BUG-001`…). Feature tracks have their own prefix (see *Feature tracks*).
- Ticket IDs: `SIM-NNN` for every ticket that is not a bug.
- Owner: Ming. Reports to Ming in Vietnamese. Ming merges every PR; agents never approve, merge or enable auto-merge.

## Feature tracks
<!-- Overrides of the kit's `main`-based rules for tickets of one feature branch. Project-owned. -->
| Track | Ticket prefix | Base branch | Ticket branch | PR into | Board and decisions changed on |
|---|---|---|---|---|---|
| Visual overhaul (spec VIS) | `GAME` (`GAME-001`…) | `main` | `ticket/<ID>` from the latest `origin/main` | `main` | `main` |

For a track ticket, every place where `/run`, `/run-batch`, `/ticket`, `/bug` and `/status` say `main` or
`origin/main` (switch, pull, rebase, diff base, board rule, PR base) means the track's base branch instead. Ticket
numbers are counted per prefix (`GAME-001` is the first GAME ticket). `SIM` tickets keep using `main`. Ming merges
the feature branch into the default branch when the track is done (D142).

The GAME track was merged into `main` (#289, 2026-12-05) and no longer uses a feature branch (D144): GAME tickets
keep the `GAME` prefix but run like `SIM` tickets, from and into `main`, with their board rows on `main`.

## Selection
- Pick order: `board`

## Scope sources
- `docs/spec-v1.md` (written by `/idea`, 2026-11-20)
- `work/decisions.md`

## Prepare
- `pnpm install --frozen-lockfile`
- Tests need no database. For `pnpm migrate` / readiness locally: `docker compose -f compose.dev.yml up -d`.
  Tickets that change `db/migrations` also run `pnpm schema:check` against that database (not in Checks: it needs one).
  `pnpm test:db` (DB integration tests, throwaway database) needs one too and runs in CI.

## Checks
| Check | Command |
|---|---|
| format | `pnpm format:check` |
| lint / typecheck | `pnpm typecheck && pnpm check:layers` |
| test | `pnpm test` |
| build | `pnpm build` |
| db integration (CI-only, needs Postgres) | `pnpm test:db` |

Art generators are not Checks: `pnpm sprites:pets` output is pinned by `pnpm test` (`scripts/sprites/pets.test.ts`).

Bug test level: Vitest unit test; a one-off scripted check recorded in
impl-log when that level cannot see the bug.

## Plan approval gate
- Policy: `high-paths+P1`

## High paths
<!-- Mirror of `high:` in .github/risk-tiers.yml. -->
- DB migrations: `migrations/**`, `db/migrations/**`, `**/*.sql`
- Server auth, secrets and config: `server/**/auth*`, `src/server/**/auth*`, `**/config.*`, `next.config.*`, `src/server/identity/**`,
  `src/server/http/**`, `src/middleware.*`, `src/proxy.*`, `scripts/check-layers.mjs`, `.env.example`
- Production build and deploy: `Dockerfile`, `.dockerignore`, `docker/**`, `deploy/**`, `.github/workflows/release*`,
  `.github/workflows/deploy*`, `.github/risk-tiers.yml`

## Consult
<!-- Area → specialist agent (read-only, at PLAN). -->
| Area | Agent |
|---|---|
| architecture | `software-architect` |
| db | `database-optimizer` |
| api | `api-platform-engineer` |
| ui | `frontend-developer` |
| ux | `ux-architect` |

## Review triggers
<!-- Run in parallel with `reviewer`. A 🔴 finding turns PASS into REWORK. -->
| Agent | Output file | Areas | Changed paths |
|---|---|---|---|
| `security-ai-generated-code-auditor` | `security-review.md` | security | `server/`, `src/server/`, `**/auth*`, `migrations/`, `db/`, `**/*.sql`, `.env.example`, `Dockerfile`, `.github/workflows/` |

## Cost controls
- Fast lane: `on` — Size XS/S tickets with Gate `none` skip consult; planner runs on sonnet.
- Small-diff review: `on` — diff < 100 changed lines and no High path → reviewer on sonnet.
- Max consultants: `2` per ticket.

## Model overrides
- —

## Batch
- Batch size: `5`
- Auto-merge Low: `off` — mirror of `auto_merge` in spaceM `bootstrap/projects.yaml`; only Ming changes it.
- Merge method: `squash`
- Parallel batches: `2` — open batches allowed at the same time in this project; only Ming raises it. `2` or more: each
  batch works in its own checkout, `.claude/worktrees/batch-<id>`, in its own session. Before raising it: two sessions must not
  use the local Postgres (`compose.dev.yml`, fixed port 5432, one database) at the same time.
- Migration paths: `db/migrations/**` — comma-separated globs. Two open batches never build migrations at the same time.
- High PR cap: `5` — while this many High ticket PRs of this project wait for Ming, no new ticket starts (`0` = no cap).

## /solo limits
- Any High path, schema changes, auth, secrets.

## Domain focus
- TODO (from `docs/spec-v1.md` once written): domain edge cases.
- Always: Vietnamese diacritics in names and data (UI copy is English, D36), UTC vs UTC+7 dates, empty/null fields, pagination bounds.
- Server: input validation at the boundary, one error shape, no secrets or PII in logs, migrations reversible.

## Guardrails
- Never read `.env*` values; never touch the hosting dashboard, the shared Postgres or the deployment repo by hand.
- Never apply migrations to a production database; never push `release/*` (a release is Ming's step).
