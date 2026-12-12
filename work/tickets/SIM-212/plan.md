Status: READY

# Plan — SIM-212: Own test for the token check in the AI dialog's manual reload (runReload)

## Scope summary
Ticket.md, Scope: "Add one test in `src/ui/roomlayout/ai-run.test.ts`. A manual reload is in flight, then the run token changes while the dialog stays in step `size` with `size_unknown`. The test bumps `h.lock.token` without a dispatch, the same pattern SIM-211 used. Then the reload fails, and the test expects no `size_saved_reload_failed`."
Out of scope: "Any change to `ai-run.ts` or other product code."
Scope reference: D197; SIM-211 review nit ("A test like the one at :377 (bump `h.lock.token` while a manual reload is pending in step `size` + `size_unknown`) would pin it.").
Target code: `src/ui/roomlayout/ai-run.ts:206`, `if (!ok && token === d.lock.token) {`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "Removing `&& token === d.lock.token` from `runReload` makes the new test fail. Restoring it makes all tests pass (record in impl-log)." | Reviewer edits ai-run.ts:206 to `if (!ok) {`, runs `pnpm vitest run src/ui/roomlayout/ai-run.test.ts`: exactly the new test fails (others still pass). Restores with `git checkout src/ui/roomlayout/ai-run.ts`, re-runs: all 32 pass, worktree has no product-code diff. |
| 2 | "All checks pass." | `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm build` (per loop.config.md Checks) exit 0. |
| 3 | (Scope) Product code unchanged. | `git diff main --stat` shows no file under `src/` other than `src/ui/roomlayout/ai-run.test.ts`. |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/ai-run.test.ts` | Add one `it` inside `describe("runReload")` (after the "Close before a failing manual reload settles is ignored" test, ~line 474, or after the last test in the describe) | The only file the ticket allows | No |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `ai-run.test.ts` › `runReload` › "a retired run's late manual reload failure is ignored even when the reducer would accept it" | Token check at ai-run.ts:206 |

Shape (mirrors the SIM-211 test at ai-run.test.ts:377-395):
1. `const h = harness(); await toSize(h);` then `const p = runConfirm(h.d); h.save.list[0].resolve({ ok: true, value: CUTS }); await p;` so the dialog is in step `size` with error `{ key: "size_unknown" }` (as in the test at :423-429).
2. `let release: (ok: boolean) => void = () => {}; h.reloadResult = () => new Promise<boolean>((r) => (release = r));` then `const m = runReload(h.d);` (token captured, reload pending).
3. `h.lock.token += 1;` with a comment like the one at :387 (what retire() does to the lock, without any dialog event, so the reducer would still accept the failure).
4. `release(false); await m;`
5. Expect `h.s.step` is `"size"`, `h.s.error` equals `{ key: "size_unknown" }`, and `h.events.some((e) => e.type === "failed" && e.error.key === "size_saved_reload_failed")` is `false`.

## Approach
1. Add the test as above (test-only; reuse `harness`, `toSize`, `CUTS`, `runReload`, already imported/defined).
2. Run `pnpm vitest run src/ui/roomlayout/ai-run.test.ts`: 32 pass.
3. Mutation check: remove `&& token === d.lock.token` at ai-run.ts:206, re-run, confirm only the new test fails; `git checkout src/ui/roomlayout/ai-run.ts`; re-run, 32 pass. Record both runs in impl-log.
4. Run all checks. Rules: R4 (only the one file), R5 (checks green).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- The test count is 31 now (ticket and SIM-211 review), so 32 after.
- Hotspot: `ai-run.test.ts` was edited by SIM-211 (DONE); no open ticket edits it, so no rebase expected beyond SIM-211 being merged first (Depends on SIM-211).
- If `h.events` does not record dispatched actions of type `failed` in this harness, adjust to the same assertion used at :392-394 (it does, per SIM-211).

## Blocking questions
None.

## Split proposal
None.
