# BUG-047: After a lost answer and a cancel, the next Challenge does nothing

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | main (2026-12-23), by reading the code for SIM-270 |
| Introduced in | SIM-265 (PR 583) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/591 |

## Report
Found by the API consult of SIM-270 and checked by its planner. Ming, 2026-12-23: "Duyệt plan SIM-270", whose default for
question 2 is a separate bug ticket.

## Environment
- Battle sheet on the check-in page, any browser, with a connection that drops one answer. Not a production report:
  battles are not switched on yet.

## Steps to reproduce
1. Near an arena, press **Challenge**. The server opens the challenge but its answer is lost.
2. A later read shows the waiting sheet. Cancel the challenge there.
3. Open the sheet again and press **Challenge**.

## Expected
- A new challenge opens (GAM-09).

## Actual
- The server gets the old request id and returns the cancelled challenge (D168), so the sheet closes and no challenge is
  open. Pressing **Challenge** once more works. No cookies move.

## Root cause
**Suspected**, by reading; not reproduced. `cancel()` in `src/ui/pet-battle/battle-flow.ts` clears `lost` but keeps
`openId`; `recover()` renews it in the same situation.

## Scope
- Renew the request id when the waiting challenge is cancelled after a lost answer.

## Out of scope
- The opening limit (SIM-270).

## Acceptance criteria
- [ ] A regression test in `battle-flow.test.ts` reproduces the bug: it fails on `main` before the fix and passes after
      (name the test).
- [ ] A re-send after a lost answer, without a cancel, still uses the same request id.
- [ ] All checks pass.

## Technical notes
- One line in `cancel()`; it can ship with any later pet battle change.

## Notes / answers from Ming
- 2026-12-23 — Plan approved (2026-12-23, batch 2026-12-23-3). Merge approved (2026-12-23, batch 2026-12-23-3). Ming: "Duyệt hết, cho merge"; plan questions by their defaults (D248).

## Handoff
- 2026-12-23 — claude — recorded on `main` with the approval of the SIM-270 plan
- 2026-12-23 — claude — DONE: one-line fix, attempt 1 PASS, PR open; merged by the batch when CI is green. Tokens: planner 197k (with SIM-272), implementer 37k, reviewer not known when this was written. Follow-up without a ticket: the recovery read can cancel a new challenge.
