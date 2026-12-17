# BUG-038: Bulk invite can wait up to a day on one Identity 429

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P1 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | unknown (main after #518; found in SIM-239 security review) |
| Introduced in | SIM-239 (#518, 436b1f16) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/523 |

## Report
SIM-239 security review 🟢5 (2026-12-17), recorded at Ming's request ("Tạo ticket sửa lỗi"): one 429 from Identity with a large `Retry-After` pauses the whole bulk batch for up to 86,400 s ("Waiting for Identity…"); the only way out is Stop or closing the tab.

## Environment
- Invite dialog → "Many addresses" mode while sending a batch.

## Steps to reproduce
1. Start a bulk batch.
2. Identity answers an invite with 429 and `Retry-After: 86400`.
3. The batch shows "Waiting for Identity…" for a day.

## Expected
- The bulk wait for one 429 is capped (proposed 300 s). When Identity asks for a longer wait, the row is marked *Rate limited* without waiting (or after the capped wait) and the batch continues/ends so "Retry failed" can be used later. Exact rule set in the plan.

## Actual
- `src/lib/invitations/bulk-send.ts:110-112` sleeps `retryAfterSeconds * 1000` as given; `src/lib/identity/errors.ts:47` (`RETRY_MAX_SECONDS = 86400`) allows up to a day.

## Root cause
**Confirmed** by code reading (`bulk-send.ts:110-112` has no upper bound; the parser bound is 86,400 s).

## Scope
- Add a bulk wait cap in `bulk-send.ts` (constant, e.g. `BULK_MAX_WAIT_S = 300`) and its behaviour above the cap; regression test with injected sleep in `bulk-send.test.ts`.

## Out of scope
- Changing `RETRY_MAX_SECONDS` for other callers; parser fix (BUG-037).

## Acceptance criteria
- [ ] A regression test reproduces the bug: `bulk-send.test.ts › a Retry-After above the cap does not sleep longer than BULK_MAX_WAIT_S` fails on `main` before the fix and passes after.
- [ ] Waits at or below the cap behave as before (existing 429 tests unchanged).
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/invitations/bulk-send.ts`, `src/lib/invitations/bulk-send.test.ts` (maybe copy for the wait message).
- Test level: Vitest unit test.

## Notes / answers from Ming

## Handoff
- 2026-12-17 — claude — recorded (SIM-239 review follow-up, Ming: "Tạo ticket sửa lỗi"; fix now).

### 2026-12-17 — claude — DONE
- Agent calls: 3 (planner×1 sonnet, implementer×1, reviewer×1 sonnet; ~80-95k total)
- Done: attempt 1 PASS; regression test failed before the fix; PR #523 (with BUG-037).
- In progress / next: Ming reviews and merges #523.
- Gotchas: BULK_MAX_WAIT_S=300; above it the batch stops (narrows AUT-07/OQ-307, flagged for Ming).
