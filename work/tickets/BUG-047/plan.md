Status: READY

# Plan — BUG-047: After a lost answer and a cancel, the next Challenge does nothing

## In short
`cancel()` forgets that an answer was lost but keeps its request id. The next **Challenge** replays the cancelled
challenge (D168). Fix: in `cancel()`, renew `openId` when `lost` is set. One product line, three tests. First in the
batch (BUG-047, SIM-272, SIM-273).

## Scope summary
- Ticket, Scope: "Renew the request id when the waiting challenge is cancelled after a lost answer."
- `docs/spec-v1.md` §6 GAM-09 *Idempotent* (D168): "Opening and accepting carry a browser request id; a re-send writes
  nothing new and returns the first result." and *Open a challenge*: "The challenger may cancel; closing the waiting
  sheet cancels too".
- D244 (Q2): "the lost-answer bug on the challenge sheet is a separate ticket (BUG-047)".

No spec text changes.

**Root cause, confirmed by reading** (`src/ui/pet-battle/battle-flow.ts`): line 89 keeps `openId` after an unknown
outcome, line 107 sets `lost`, line 139 (`cancel`) clears `lost` and does not renew `openId`; line 76 (`recover`)
renews it. The waiting sheet comes from `src/lib/pet-battle/sheet.ts:57-58`. The replayed id is in `cancelling`, so
`withoutCancelled` closes the sheet.

**Paths checked**

| After a lost open answer | Today | After the fix |
|---|---|---|
| Waiting sheet shown, then cancelled (`cancel`) | old id (bug) | new id |
| Sheet closed (`sheetClosed`, during or after the request) | `recover` renews | same |
| A read showed the waiting sheet first, cancelled while busy, then the answer is lost | `closeRequested`, so `recover` renews; one cancel | same |
| Page left (`dispose`) | `recover`, or cancel; the flow is then discarded | same |
| Tab hidden or restored (`pagehide`) | `lost` stays; closing the sheet recovers | same |
| Challenge expired or cancelled elsewhere, "ended" sheet closed | `sheetClosed` renews | same |
| **Challenge** pressed again with no cancel or close | same id | same id (required) |
| New open while `recover`'s `/me` read is still in flight | see question 1 | unchanged |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A regression test reproduces the bug, fails before the fix, passes after | `battle-flow.test.ts` › "cancelling the waiting sheet after a lost answer: the next open has a new request id". Run it with the one-line fix reverted: it fails on the id comparison |
| 2 | A re-send after a lost answer, without a cancel, uses the same request id | Existing test "keeps the request id after an unknown outcome and renews it after a refusal" passes unchanged (`expect(b).toBe(a)`) |
| 3 | All checks pass | Checks of `loop.config.md` |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/pet-battle/battle-flow.ts` | `cancel()` (lines 135-141): `if (lost) openId = o.newId();` before `lost = false` | the fix | no |
| `src/ui/pet-battle/battle-flow.test.ts` | the tests below | criteria 1, 2 | no |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `battle-flow.test.ts` › "leaving after a lost answer" › "cancelling the waiting sheet after a lost answer: the next open has a new request id" | Regression, written first. `open` answers `LOST`, `await cancel(id)`, `open` again; `ids()[1]` differs from `ids()[0]` |
| same › "cancelled from a read before the lost answer: one cancel, then a new request id" | Guard. `held()` open, `cancel(id)` while busy, release `LOST`, `settle()`, `open` again; one cancel call, ids differ |
| same › "closing the sheet after a lost answer: the next open has a new request id" | Guard. `open` lost, `sheetClosed()`, `settle()`, `open` again; ids differ |

## Approach
1. Add the regression test and see it fail.
2. Add the line in `cancel()`. Add the two guard tests.
3. R4: nothing else in the flow changes.

## Specialist input used
None (fast lane).

## Assumptions
- Renewing only when `lost` is set is enough: after a success or a refusal the id was already renewed (line 89).
- If both cancel attempts fail, the challenge stays open and the id is new. The **Battle** button is hidden while the
  own battle is live, and a forced open would be refused `already_in_battle`, which offers to open the battle. No
  second challenge is possible (server rule).
- SIM-272 (next in the batch) does not edit `battle-flow.ts`, so no rebase is expected.

## Blocking questions
None. Non-blocking question for Ming:

1. `recover()` reads `/me` after a sheet is closed. If the member reopens the sheet and presses **Challenge** before
   that read is answered, the read can return the new challenge and cancel it. This needs a read slower than the
   member; no cookies move. Default: leave it out of this bug and record it as a follow-up.

## Split proposal
None.
