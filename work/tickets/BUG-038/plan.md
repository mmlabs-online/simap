Status: READY

# Plan — BUG-038: Bulk invite can wait up to a day on one Identity 429

## Scope summary
Bug report (ticket.md): "`src/lib/invitations/bulk-send.ts:110-112` sleeps `retryAfterSeconds * 1000` as given; `src/lib/identity/errors.ts:47` (`RETRY_MAX_SECONDS = 86400`) allows up to a day." Expected: "The bulk wait for one 429 is capped (proposed 300 s). When Identity asks for a longer wait, the row is marked *Rate limited* without waiting ... and the batch continues/ends so 'Retry failed' can be used later. Exact rule set in the plan."

Spec AUT-07 (`docs/spec-v1.md:287`): "A 429 pauses the whole batch for `Retry-After` (shown as 'Waiting for Identity…'), then retries that row, up to 3 times, then marks it *Rate limited*." OQ-307: "a 429 pauses the batch for `Retry-After`, up to 3 retries per row."

Root cause confirmed: `bulk-send.ts:110-112` has no upper bound on the sleep. Parser bound `RETRY_MAX_SECONDS` stays (out of scope).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test reproduces the bug and fails on `main` before the fix | `pnpm test src/lib/invitations/bulk-send.test.ts -t "above the cap"`; revert the fix and confirm it fails (sleep of 86400000 logged) |
| 2 | Waits at or below the cap behave as before | Existing tests "a 429 waits Retry-After..." (7 s) and "a missing Retry-After waits 30 s..." pass unchanged; new boundary test at exactly 300 s waits |
| 3 | All checks pass | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test` |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/invitations/bulk-send.ts` | Add `export const BULK_MAX_WAIT_S = 300`; in the 429 branch (lines 104-113), when `seconds > BULK_MAX_WAIT_S`, apply the over-cap rule below instead of sleeping; update the doc comment (line 79-82) | Root cause | No |
| `src/lib/invitations/bulk-send.test.ts` | Add tests below | Regression + boundary | No |

No UI copy change: the existing stop message path (`BulkInviteDialog.tsx:236-238`, `authErrorMessage({code})`) already renders for code `rate_limited`; the implementer confirms it has a message for that code and, only if not, records why a copy edit is needed.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `bulk-send.test.ts › a Retry-After above the cap does not sleep longer than BULK_MAX_WAIT_S` (FIRST; regression) | invite throws `{code:"rate_limited", retryAfterSeconds: 86400}` on row 0 of 3 rows. No logged sleep exceeds `BULK_MAX_WAIT_S * 1000` (indeed none besides the pacing gap); no `waiting` event; row 0 ends `rateLimited`; rows 1-2 end `notSent`; a `stopped` event with `rate_limited`; invite called once. Fails on main (sleeps 86400000) |
| `bulk-send.test.ts › a Retry-After of exactly BULK_MAX_WAIT_S still waits` | boundary: `sleep:300000` logged, `waiting` event with 300, row retried and sent |
| `bulk-send.test.ts › an over-cap Retry-After on a retry attempt also stops without waiting` | cap applies on attempts 1-3, not only the first 429 (first 429 = 5 s, second = 5000 s) |

## Approach
1. Add `BULK_MAX_WAIT_S = 300` next to `RETRY_AFTER_FALLBACK_S`.
2. In the `rate_limited` branch after computing `seconds`: if `seconds > BULK_MAX_WAIT_S`, emit `{type:"rateLimited", key}`, emit `{type:"stopped", code:"rate_limited"}`, and `return rest(i + 1)` (remaining rows "Not sent"). Otherwise unchanged (emit `waiting`, sleep, retry).
3. "Retry failed" (existing `retry` reducer action) re-queues the Rate limited and Not sent rows, so nothing else changes.
4. R3 holds: no logging added. R4: nothing outside the two files.

## Specialist input used
None (fast lane, no consults).

## Assumptions
- Default above the cap: no wait at all; the current row is marked *Rate limited* and the whole batch stops, remaining rows *Not sent*, with the existing stop banner. Reason: Identity has said it will refuse for more than 5 minutes, so continuing would only collect one 429 per remaining row (up to 200 calls) and likely mark all of them Rate limited. Stopping keeps "Retry failed" clean (the Rate limited row plus the untouched rows).
- Spec effect: this narrows AUT-07 / OQ-307 ("pauses for `Retry-After`") for waits above 300 s. Ming already approved the default of 3 retries and 500 ms pacing, not a cap, so this is a small spec deviation. The implementer should add one sentence to `docs/spec-v1.md:287` ("a `Retry-After` above 300 s does not pause: the row is marked Rate limited and the batch stops") only if the orchestrator allows a spec edit under this bug ticket; otherwise list it as a follow-up for Ming. The ticket's listed files do not include the spec, so the default is follow-up.
- The cap value 300 s is the ticket's proposal. The cap is per single wait, not per batch total (worst case 3 x 300 s per row remains).
- Hotspots: `bulk-send.ts` and its test were last edited by SIM-239 (#518, merged). BUG-037 (address parser) touches different files (`bulk-parse`-type modules), so no overlap is expected.

## Blocking questions
None.

## Split proposal
None.
