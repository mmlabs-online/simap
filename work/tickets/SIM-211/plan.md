Status: READY

# Plan — SIM-211: AI dialog reload after a saved size: own test for the token check, and a manual "Reload room" that fails

## Scope summary
Ticket Goal and Scope (fast lane: size S, Gate none, no consult):
- "Add a test in `ai-run.test.ts` that fails if the token check is removed. For example, a reducer stub that would accept the late failure, or a new run started before the reload settles."
- "The manual 'Reload room' path (`LayoutAiDialog` → `onReload`) reports a failed manual reload the same way while the dialog is in step `size` with `size_unknown`. The planner decides whether to route the button through the sequencer or to ignore the click ... Keep the narrower option if both work."
- Out of scope: "Retrying the reload automatically. Changing the size route, the copy wording or `useRoomLayout`."
- Scope reference: Spec LAY-08; D196; SIM-208 review nits 1 and 2 (`work/tickets/SIM-208/review.md`, Nits).

Decision for the manual button: route the click through the sequencer (new `runReload` in `ai-run.ts`). Reasons:
- Disabling needs a "reload in flight" signal. The automatic reload runs after `settle()` released the lock (ai-run.ts:101), and the lock is a ref, so the dialog would need new reducer or React state plus re-render plumbing. That touches `ai-dialog.ts`, the dialog props and its component test.
- The same button also serves `layout_stale`, `seats_changed`, `room_occupied` and `size_saved_reload_failed` (`reloadable`, ai-dialog.ts:222). Disabling would need a per-key rule.
- Routing needs no new state. It reuses the existing token check (ai-run.ts:109) and the existing reducer rule (ai-dialog.ts:316-323, step `size` and current error `size_unknown` only). Touched code is one small function plus wiring.
- Remaining behaviour: the automatic reload turns stale when the manual one starts and resolves `true` (useRoomLayout contract, SIM-208 review), so the manual result is the one that decides. That is the intended outcome.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "Removing the token check in `ai-run.ts` makes at least one test fail." | Test `confirm: a retired run's late reload failure is ignored even when the reducer would accept it` (new). Reviewer deletes `&& token === d.lock.token` at ai-run.ts:109, runs `pnpm vitest run src/ui/roomlayout/ai-run.test.ts`, sees that test fail, then restores the file. |
| 2 | "A manual 'Reload room' that fails during or after the automatic reload ends with `size_saved_reload_failed` ..., never with a stale `size_unknown`." | New tests `runReload: manual reload fails while the automatic reload is pending -> size_saved_reload_failed` and `runReload: manual reload fails after the automatic reload settled true -> size_saved_reload_failed` (also covers reject). |
| 3 | "A manual reload that succeeds still remounts the editor, as today." | Test `runReload: success calls onReload once and leaves the dialog state unchanged`. The remount is done by the page via the same `onReload` callback, which is passed through unchanged. |
| 4 | Late manual failure after Close or a size edit does not resurrect an error (no regression of SIM-208 races). | Tests `runReload: Close before a failing manual reload settles is ignored` and `runReload: failure on a non-size step does not change the dialog`. |
| 5 | "All checks pass." | `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm build` (per `.claude/loop.config.md` Checks). |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/ai-run.ts` | Add exported `runReload(d: AiRunDeps): Promise<void>` after `runClose`. It reads `const token = d.lock.token`, awaits `d.onReload()` in try/catch (reject = false), and when `!ok && token === d.lock.token` dispatches `{ type: "failed", token, error: { key: "size_saved_reload_failed" } }`. It does not take the lock and does not bump the token. No change to `runConfirm`. | The manual click needs the same outcome mapping as ai-run.ts:102-111. | No |
| `src/ui/roomlayout/useLayoutAiRun.ts` | Add `reload: () => void runReload(deps())` to `actions` (lines 74-86) and import `runReload`. | Exposes the sequencer to the editor. | No |
| `src/ui/roomlayout/LayoutEditor.tsx` | Line 377 only: dialog `onReload={ai.actions.reload}` (was `onReload`). `SaveErrorBanner` (line 294) keeps `onReload`. | Routes the dialog's button through the sequencer. | No |
| `src/ui/roomlayout/ai-run.test.ts` | Import `runReload`; add the tests below. | Tests. | No |

Unchanged on purpose: `LayoutAiDialog.tsx` (its prop `onReload: () => void` still fits; it only gets a different callback), `src/lib/layout-editor/ai-dialog.ts` (reducer rule already narrow), copy files, `useRoomLayout`.

## Data model / migration
None.

## API contract
None.

## Tests to write
All in `src/ui/roomlayout/ai-run.test.ts`, using the existing `harness()` (real reducer, `h.reloadResult`, `h.reloads`, `h.lock`), `toSize`, `CUTS` and `flush` (see tests at lines 302-374).
| Test (file › name) | Covers |
|---|---|
| `confirm: a retired run's late reload failure is ignored even when the reducer would accept it` | Token check alone. Arrange: `h.reloadResult` returns a deferred promise; `toSize`; `runConfirm`; resolve save with `CUTS`; `await flush()`. Now `h.s` is step `size`, error `size_unknown`. Do `h.lock.token += 1` (what `retire` does) without dispatching anything, so the reducer state still accepts `size_saved_reload_failed`. Release the reload with `false`, `await p`. Expect `h.s.error` toEqual `{ key: "size_unknown" }` and no event of `failed` with `size_saved_reload_failed`. Fails if the `token === d.lock.token` check is removed (the reducer rule would accept the failure). |
| `runReload: manual reload fails while the automatic reload is pending -> size_saved_reload_failed` | Ticket gap 2. Arrange as above, with the first `onReload` call pending and the second returning `false`. Run `runReload(h.d)`; then release the first with `true` (stale, as in the real hook). Expect error `size_saved_reload_failed`, `h.reloads` 2, lock free, not busy. |
| `runReload: manual reload fails after the automatic reload settled true -> size_saved_reload_failed` | After `runConfirm` finished with `size_unknown` (test at 334), set `h.reloadResult` to resolve `false`, `await runReload(h.d)`. Expect `size_saved_reload_failed`. Add a reject variant (`Promise.reject`) in the same test or a sibling; no unhandled rejection. |
| `runReload: success calls onReload once and leaves the dialog state unchanged` | Criterion 3. `reloadResult` true: `h.reloads` 1, `h.s.error` still `size_unknown`, no editor actions. |
| `runReload: Close before a failing manual reload settles is ignored` | Pending manual reload, `runClose(h.d, { reload: false })`, release `false`: `h.s.open` false, `h.s.error` null (token bumped by `retire`). |
| `runReload: failure on a non-size step does not change the dialog` | State `ready` with `layout_stale` error (set via `h.s = {...}`): `reloadResult` false; `h.s` toEqual the state before (reducer rule is size-only). Guards that other reloadable errors do not get the size copy. |

`LayoutAiDialog.test.tsx` needs no change (button, prop type and rendering are unchanged).

## Approach
1. Add `runReload` to `ai-run.ts` as above. Keep it pure UI-layer code (R1: `ui` imports only `lib`/`ui`; no new imports needed). Copy stays in `src/ui/copy/layout-ai.ts` (D36); no new literals.
2. Wire `actions.reload` in `useLayoutAiRun.ts`, then pass it as the dialog's `onReload` in `LayoutEditor.tsx:377`.
3. Add the tests. Run the token-check removal by hand once (criterion 1) and record it in `impl-log.md`.
4. Run all checks from `.claude/loop.config.md`.

## Specialist input used
None (no consults, fast lane).

## Assumptions
- Using the current `d.lock.token` for the manual call (no new token) is enough. A newer run, Stop or Close bumps the token, which drops a late failure. A size edit or step change is dropped by the reducer rule.
- `onReload` of the page resolves `true` for a superseded reload (useRoomLayout.ts:30-49), so the automatic reload will not overwrite the manual outcome.
- Hotspots: `LayoutEditor.tsx` and `ai-run.ts` were edited by SIM-208 (state DONE or MERGED); no other open ticket is known to touch them. Expect at most a trivial rebase.
- Size S: about 60 changed lines including tests.

## Blocking questions
None.

## Split proposal
None.
