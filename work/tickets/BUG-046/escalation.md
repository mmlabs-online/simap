# Escalation — BUG-046: A seated character behind a tall item is painted over it

Date: 2026-12-29. Attempts: 3 (2 reworks, the loop limit). Last verdict: REWORK, one blocker.

## Where it stands
- The reported bug is fixed with idle animation on and off: trees, walls and the Tết scene cover the people seated behind them.
- Checks on attempt 3 are green: format, typecheck, layers, test (12310 passed, 7 skipped), build.
- One visible defect remains, only with idle animation off.

## What failed in each attempt
| Attempt | Blocker (all with idle animation off) |
|---|---|
| 1 | A moved item jumped over the furniture in front of it (planter over a chair's backrest) |
| 2 | A desk hid its own monitor and keyboard, a neighbour's desk cut a sitter to hair, a chair hid its sitter; all at 0 in attempt 3 |
| 3 | A person behind their own desk can look bald: the layers of the character are reversed, head over hair. 3 of 8000 dense random rooms (1 clearly visible), 0 of 11,000 others |

## Root cause (guess)
With idle animation off, people and furniture share one ordered list, and moving a person into it disturbs neighbouring
entries. The last blocker is a missing argument: `behindDesk.push` in `src/lib/sprites/placement.ts` passes no `item`, so
`keepOrder` treats the layers of one character as ties. The attempt 2 review missed it.

## Options for Ming
1. **One more attempt (recommended).** The one-line fix from review.md plus the repro as a test. The reviewer prototyped it:
   no reversed layers, no other pixel changed, all 174 placement tests pass. A final review follows.
2. **Accept the rare defect** and open the PR as it is, with the fix as a follow-up bug.
3. **Reduce the fix to idle animation on**, and leave idle off as on `main`. Needs a new plan; the acceptance criteria ask for both.

## Also for Ming, whichever option
- A neighbour's desk does not hide a seated person (deviation from plan step 3, accepted by the reviewer): with the plan's
  rule, 8 of 12 people in the default layout shrank to hair. PRE-09 *Drawing* read literally says otherwise, so its wording
  should be amended.

---

# Second escalation (after attempt 4, allowed by Ming on 2026-12-29)

- Attempt 4 fixed the attempt 3 blocker, and a second regression it found (an item painted over the mug or papers standing on it). Both changes were accepted in review. All checks are green (12411 passed, 7 skipped).
- Last verdict: REWORK, one blocker, idle animation off only. A `screen.projector` that covers the person behind it is also painted over a person sitting on its own row. It needs the screen on an occupied chair's tile and a sideways neighbour behind its other tile. 1 of 76,000 random rooms, 4 of 2,083,756 exhaustive two-seat rooms.
- The final review listed every other difference from `main`; none blocks.

## Options for Ming
1. **Accept this case, open the PR, record it as a separate bug (recommended).** The reported bug is far more common than what remains, and it is needed before Admins place a Tết scene in front of seats.
2. **One more attempt:** the reviewer's fix of about three lines plus its test, prototyped with no other change, then another review.
