Status: READY

# Plan — SIM-206: Record `lease_lost` when an AI generate run loses its lease

## Scope summary
Ticket scope: "In `src/server/layout-ai/generate.ts`, when `renewLease` returns false, finish with degraded reason `lease_lost` instead of `deadline`. The draft is still returned (D114, best effort)." and "Add `lease_lost` to `AI_DEGRADED` (`src/lib/layout-ai/api.ts`) and its reader, and to the dialog notes copy if the dialog shows the degraded reason."
D114: "Only one generation runs per room at a time (UI lock + server check)." Out of scope: refusing the run on lost lease, changing TTL or renewal points.

Migration check (ticket technical note): `db/migrations/20261211170000_ai_layout_runs.sql` has no value check on `reason`. Line 28 only checks `reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 200)`. The value checks are on `step`, `provider` and `outcome` (`'ok', 'prompt_invalid', 'provider_error', 'bad_output'`), and `lease_lost` is a reason, not an outcome (the run stays `ok`). **No migration is needed. Gate stays `none`, no High path is touched.**

Audit: `src/server/layout-ai/runs.ts:68` writes `meta.code = reason` when `run.reasonIsCode && reason`. generate.ts already sets `reasonIsCode: degraded !== null` (line 212), so `meta.code: lease_lost` needs no change in runs.ts.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Lease renewal false -> run `ok`, reason `lease_lost`, response `degraded: "lease_lost"`, audit `meta.code` `lease_lost` | `generate.test.ts` › "renewLease false -> degraded lease_lost, run ok/lease_lost, reasonIsCode true, draft returned". The audit code comes from `reasonIsCode: true` plus `reason: "lease_lost"` through runs.ts:68. A runs.test case (if one exists for audit meta) covers the mapping. |
| 2 | A real deadline is still `deadline` | Existing `generateRoomLayout deadline` tests (lines 305-321) stay green. New assertion: `recorded()[0]` has `reason: "deadline"` and `degraded: "deadline"` when `remaining() < MIN_CALL_MS` while `renewLease` returns true. |
| 3 | `readAiGenerateResponse` accepts `lease_lost`; the dialog handles it | `api.test.ts` line 73: add `"lease_lost"` to the degraded list. `LayoutAiDialog.test.tsx` line 218: add `"lease_lost"` to the loop and it asserts `copy.result.degraded[degraded]`. The `Record` keyed by `AI_DEGRADED` makes `pnpm typecheck` fail if the copy entry is missing. |
| 4 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/layout-ai/generate.ts` (lines 177-180, 205-210) | Split the `remaining() < MIN_CALL_MS \|\| !(await renew())` check. Deadline is checked first, so `renew()` is not called after the deadline (same call count as now). If remaining is fine and `renew()` is false, set `degraded = "lease_lost"`. Map `degraded` to the run reason: `deadline` -> `"deadline"`, `lease_lost` -> `"lease_lost"`, otherwise `repair_failed:${failCode}`. | Scope bullet 1 | no |
| `src/lib/layout-ai/api.ts` line 64 | `AI_DEGRADED = ["deadline", "repair_failed", "lease_lost"]`. The type and `readAiGenerateResponse` (line 162) use the const, so no other edit. | Scope bullet 2 | no |
| `src/ui/copy/layout-ai.ts` lines 79-82 | Add `lease_lost` note, e.g. "Another run may have started for this room while this draft was made. Check it carefully." | The result view renders `copy.degraded[option.degraded]` (`LayoutAiResult.tsx:51`), so a missing key breaks the type and the UI. | no |
| `src/server/layout-ai/generate.test.ts` | Change the test at line 339 to expect `lease_lost` and add the checks above. | Criteria 1, 2 | no |
| `src/lib/layout-ai/api.test.ts` line 73 | Add `"lease_lost"`. | Criterion 3 | no |
| `src/ui/roomlayout/LayoutAiDialog.test.tsx` line 218 | Add `"lease_lost"` to the loop. | Criterion 3 | no |

No change in `src/lib/layout-editor/ai-dialog.ts`: it only forwards `res.degraded` (line 391), with no per-value handling.

## Data model / migration
None. `reason` has no value constraint (see above), and the string `lease_lost` is 10 characters, trimmed.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/layout/ai/generate` | unchanged | `degraded` may now be `"lease_lost"` (additive) | unchanged | unchanged |

R7 is unaffected: no new 401/403 path.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| generate.test.ts › "renewLease false before a repair -> no call, degraded lease_lost, run reason lease_lost with reasonIsCode" | Criterion 1 (replaces the line 339 test) |
| generate.test.ts › "lease_lost still returns the last compile and releases the lease" | D114 best effort, `releaseLease` called once |
| generate.test.ts › "time over and renewal would fail -> deadline wins, renewLease not called" | Criterion 2 (deadline takes precedence) |
| api.test.ts › existing "each degraded value" (extend list) | Criterion 3, reader |
| api.test.ts › reader still rejects `degraded: "x"` | Existing test, stays green |
| LayoutAiDialog.test.tsx › existing "result with notes" (extend loop) | Criterion 3, note copy |

## Approach
1. Edit `api.ts` first. TypeScript then flags the exhaustive spots (copy record, reason mapping).
2. Edit `generate.ts`: `if (remaining() < MIN_CALL_MS) { degraded = "deadline"; break; }` then `if (!(await renew())) { degraded = "lease_lost"; break; }`. Rewrite the reason ternary (lines 205-210) as a small mapping.
3. Add the copy entry and update the tests.
4. Run the four checks. `pnpm test:db` is not needed (no SQL change).

Rules: R1 holds (lib, server and ui edits stay in their layers). R3, R6 and R7 are not touched. R4: the other `renew()` at line 153 (the bad_request fallback gate) is left alone, because the ticket says not to change renewal points.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Hotspot: `generate.ts` and `layout-ai.ts` (copy) were last touched by SIM-119.4b (merged). I found no other open ticket editing them in the files I read, but I did not scan the board. If another AI-layout ticket is open, expect a small rebase.
- The audit `meta.code` already derives from `reason` when `reasonIsCode` is true, so criterion 1's audit part is verified through the recorder input in the unit test (the recorder is mocked there).

## Blocking questions
None.

Open questions (non-blocking):
1. Note wording for `lease_lost`. Default: "Another run may have started for this room while this draft was made. Check it carefully." The alternative is reusing the `deadline` text, which the ticket allows ("or the same handling as `deadline`"), but it would hide the new reason from the user. Default is the separate text.
2. Does a lost lease on the round-0 `bad_request` fallback (line 153) also deserve `lease_lost`? Default: no. It only skips the fallback call and gives the normal failure, and the ticket does not cover it. Follow-up if wanted.

## Split proposal
None. Estimated change under 60 lines.
