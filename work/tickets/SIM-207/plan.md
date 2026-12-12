Status: READY

# Plan — SIM-207: Record `lease_lost` when the round-0 fallback renew fails

## Scope summary
Ticket scope: "In `src/server/layout-ai/generate.ts` (round 0, around `(await renew())` in the fallback condition), tell a lost lease apart from 'no time left'. When the renew returns false, the run ends as it does today (the first call's failure). The run row and the audit `meta` carry the reason `lease_lost`."
Out of scope (ticket): retrying without a lease, changing lease TTL or renew points, any UI change.
Spec LAY-08; D114 (one run per room, best effort); SIM-206 follow-up.

Current code (`src/server/layout-ai/generate.ts` lines 144-158): the fallback condition is one `&&` chain ending in `(await renew())`. A false renew silently skips the retry, and `failed(res)` records `reason = res.code` (`ai_unavailable`).

Migration check (re-done): `db/migrations/20261211170000_ai_layout_runs.sql` line 28 only has `ai_layout_runs_reason_check check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 200))`. Line 27 checks `outcome in ('ok','prompt_invalid','provider_error','bad_output')`. Line 30 requires `reason is not null` when `outcome <> 'ok'`. So `reason = 'lease_lost'` with outcome `provider_error` is valid. **No migration, no High path, Gate stays `none`.**

Audit: SIM-206 plan notes `src/server/layout-ai/runs.ts:68` writes `meta.code = reason` when `reasonIsCode && reason`. `refuse()` already passes `reasonIsCode: true`, so no change in runs.ts.

SIM-206 precedent: it recorded `lease_lost` in the repair loop (generate.ts:181) as `degraded`, with a draft returned and outcome `ok`. Here no draft exists, so the run is a refusal: outcome `provider_error`, reason `lease_lost`, response unchanged.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Round 0 gets a provider `bad_request` and the renew returns false: no second provider call is made. The run row's reason and the audit `meta.code` are `lease_lost`. The HTTP response stays as today. | New test in `generate.test.ts` › "bad_request on round 0 and renewLease false -> no retry, run reason lease_lost, same 502 ai_unavailable". Asserts `h.calls` has length 1, `renewLease` called once, result equals `{ ok: false, status: 502, code: "ai_unavailable" }`, `recorded()[0]` matches `{ outcome: "provider_error", reason: "lease_lost", reasonIsCode: true }`. `meta.code` is derived from `reasonIsCode` + `reason` in runs.ts:68 (recorder is mocked in this file). |
| 2 | Round 0 with `bad_request` and a successful renew still retries without enums (existing tests). | Existing tests at `generate.test.ts` lines 403-423 stay green unchanged. |
| 3 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/layout-ai/generate.ts` (lines 144-158) | Split the fallback condition: keep every guard before `renew()` (same order, so `renew()` is still not called when the signal is aborted, time is short, or the reason is not `bad_request`). Then `if (await renew()) { enums = false; res = await call(); } else leaseLost = true;`. After the block, `if (!res.ok) return leaseLost ? refuse("provider_error", "lease_lost", { ok: false, status: aiFailureStatus(res.code), code: res.code }) : failed(res);` | Scope bullet | no |
| `src/server/layout-ai/generate.test.ts` (in `describe("generateRoomLayout enums fallback")`, after line 423) | Add the new test. | Criterion 1 | no |

No other file. A throwing `renew()` still goes to the existing catch (`internal`), unchanged.

## Data model / migration
None. See migration check above.

## API contract
None. Status and body of the refusal are identical to today (`failed(res)` yields `aiFailureStatus(res.code)` and `res.code`); only the recorded reason differs.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| generate.test.ts › "bad_request on round 0 and renewLease false -> no retry, run reason lease_lost, same 502 ai_unavailable" (`vi.mocked(renewLease).mockResolvedValue(false)`; queue `[fail("ai_unavailable","bad_request")]`) | Criterion 1: one provider call, `renewLease` once, response unchanged, run row `provider_error`/`lease_lost`/`reasonIsCode: true`, `releaseLease` once |
| generate.test.ts › existing "bad_request with 15 s left -> no retry" (extend with `expect(renewLease).not.toHaveBeenCalled()` and recorded reason `ai_unavailable`) | Time-short case is not reported as `lease_lost`; optional small addition, no new test |
| Existing lines 403-423 | Criterion 2 |

## Approach
1. Edit `generate.ts` as above. `refuse` already maps an aborted signal to `client_aborted`, so an abort during the renew still wins.
2. Add the test and the small assertion extension.
3. Run the four checks. `pnpm test:db` and `pnpm schema:check` are not needed (no SQL change).

Rules: R1 holds (server only). R3, R6 and R7 untouched (no new 401/403 path). R4: the repair-loop renew and the TTL are not changed.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Hotspot: `generate.ts` and `generate.test.ts` were edited by SIM-206 (the dependency). If SIM-206 is not yet merged into the base, rebase onto it first; the line numbers above come from the current worktree.
- Outcome stays `provider_error` (the run is a refusal with no draft), matching how `failed()` records today. Only the reason changes from `ai_unavailable` to `lease_lost`.

## Blocking questions
None.

## Split proposal
None. Estimated change under 40 lines.
