Status: READY

# Plan — SIM-210: `pnpm test:db` accepts test file arguments

## Scope summary
From ticket.md (scope reference: CLAUDE.md Commands `pnpm test:db`; D195; BUG-029 follow-up):
- "`scripts/test-db.mjs` passes extra CLI arguments (file paths, `-t <name>`) through to vitest after `run -c vitest.db.config.ts`."
- "The README / CLAUDE.md Commands line says file arguments work. Keep `.claude/loop.config.md` → Checks in sync if it mentions `test:db`."
- Out of scope: "Changing how the throwaway database is created or dropped." and "CI changes. CI keeps running the full suite."
- Technical note: "Do not log `DATABASE_URL` (R3)."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `pnpm test:db <file>` runs only that file in a throwaway database and drops it afterwards. | Local run with Postgres up: `pnpm test:db src/server/members/manage.db.test.ts` reports one test file; `psql -l` shows no leftover `simap_test_*`. Recorded in impl-log (ticket Test plan: manual). |
| 2 | `pnpm test:db` with no arguments behaves as today. | Unit test: `buildVitestArgs(bin, [])` equals `[bin, "run", "-c", "vitest.db.config.ts"]`. CI step `pnpm test:db` unchanged. |
| 3 | `scripts/test-db.test.ts` covers argument pass-through through a test seam. | `pnpm test` runs the new cases in `scripts/test-db.test.ts` (below). |
| 4 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green. `pnpm test:db` is CI-only (needs Postgres). |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/test-db-args.mjs` (new) | Export pure `buildVitestArgs(vitestBin, extraArgs)` returning `[vitestBin, "run", "-c", "vitest.db.config.ts", ...extraArgs]`. | Test seam: the script's top level exits or spawns, so argv cannot be asserted from it. Pattern matches other `scripts/*.mjs` imported by tests. | No |
| `scripts/test-db.mjs` | Import `buildVitestArgs`; call `spawnSync(process.execPath, buildVitestArgs(vitestBin, process.argv.slice(2)), { stdio: "inherit" })`. Update header comment to mention args. Guards unchanged and still run first. | Scope bullet 1. | No |
| `scripts/test-db.test.ts` | Add cases (below). | AC 3. | No |
| `README.md` (line 11 area, step 4) | Add that `pnpm test:db <file> [-t <name>]` runs only those files in the throwaway database. | Scope bullet 2. | No |
| `CLAUDE.md` (Commands, `pnpm test:db` entry) | Add "(accepts test file paths and `-t`)". | Scope bullet 2. | No |
| `.claude/loop.config.md` | No change expected: Checks row `pnpm test:db` stays valid (CI runs the full suite). Optionally the Prepare line may mention file args; skip unless the implementer finds it wrong. | Scope "keep in sync". | No |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/test-db.test.ts` › `buildVitestArgs` › "no extra args gives the unchanged vitest argv" | AC 2: `[bin, "run", "-c", "vitest.db.config.ts"]` exactly. |
| › "appends file paths after the config flag" | AC 1/3: `["src/a.db.test.ts","src/b.db.test.ts"]` appear last, in order, after `vitest.db.config.ts`. |
| › "passes `-t <name>` and other flags through unchanged" | Scope: `-t "some name"` stays two argv entries, name with spaces not split. |
| › "does not mutate the input array" | Pure function hygiene. |
| existing guard tests (3) | Unchanged; they must still pass with args absent, proving guards run before the spawn. |
| Optional › "guard still exits 2 with file args" | `run(nonLocalUrl)` with an extra file arg still exits 2 and prints no `RUN`/URL. Needs `run()` to accept extra argv (small helper change). |

## Approach
1. Create `scripts/test-db-args.mjs` with the pure function (plain JS, no side effects, no imports).
2. In `scripts/test-db.mjs` keep the DATABASE_URL and `assertDevSeedTarget` guards first, then spawn with `buildVitestArgs(vitestBin, process.argv.slice(2))`. Do not log argv or the URL (R3).
3. Add the unit tests.
4. Update the README and CLAUDE.md lines (R4: nothing else).
5. Run the manual single-file run against local Postgres and record it in impl-log, including the check that the throwaway database is dropped.
Rules: R3 (no URL logging), R4 (only listed files), R5 (new logic has tests). No `src/` code, so R1/R6/R7 do not apply.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- File paths work as vitest filters (substring match) within the `include` of `vitest.db.config.ts`; a path outside it gives vitest's own "No test files found" and exit 1. That is accepted behaviour.
- pnpm 10 passes arguments after the script name directly, so no `--` handling is added. If a `--` arrives, vitest handles it; not handled specially.
- Throwaway DB create/drop lives in the vitest config/global setup, which is untouched, so a filtered run drops the DB the same way. The implementer confirms this in the manual run.
- Hotspots: none of the touched files is known to be edited by other open tickets; `README.md` and `CLAUDE.md` are commonly edited, so expect a trivial rebase.

## Blocking questions
None.

## Split proposal
None.
