Status: READY

# Plan — SIM-303: Xì dách chairs belong to the people in the round (GAM-16, PRE-09)

## Scope summary
`docs/spec-v1.md`:
- GAM-16 *One owner per chair* (:4368-4371): "During a round, until the reveal is over, the server lets only the participant a chair belongs to sit down on it; anyone else, and everyone when no round is on, gets 409 `not_your_chair` (R7). Two bets at once get two seat numbers, so two chairs. If someone from an earlier round still sits on the chair, the owner gets it and the other character stands on the nearest free tile beside it, or returns to its own seat when there is none."
- GAM-16 *When the round ends or is cancelled* (:4378-4379, OQ-395): "Everyone stays seated until they walk away or a later round gives their chair to someone else. Once they have left it, they cannot sit down again without a new round."
- GAM-16 *Check-out and layout changes* (:4380-4384): "Moving or removing the table clears everyone on its chairs: they draw at their own seat, or on the spawn tile in a lobby".
- GAM-16 (:4396): "Sitting is a PRE-09 position: server memory only, no table, audit row or log, org-scoped (R6)."
- PRE-09 (:2309-2310): "A chair of a xì dách table is a destination only for the participant it belongs to". Exception to holding a spot: :2375-2376.
- GAM-13 *Chairs* (:4229-4241). D269 (2) to (4).

Server rule only. The set still cannot be placed after this ticket (`OFFERED_XIDACH_TABLE` stays the old table), so `main` stays releasable.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only the owner sits during a round, up to the end of the reveal; others, and everyone without a round, get 409 `not_your_chair` before any write | `positions.unit.test.ts` (owner cases; store and signals unchanged after a refusal); `positions.db.test.ts` (reveal at 9 s and 11 s, cancelled) |
| 2 | Two bets at once give two chairs | `positions.db.test.ts` › two parallel bets |
| 3 | The owner gets a chair held from an earlier round; the other stands beside it or returns to their own seat | `positions.unit.test.ts` › displacement; `positions.db.test.ts` › new round over old sitters |
| 4 | After the round everyone stays; whoever left cannot sit again | `positions.unit.test.ts` › round over |
| 5 | Table moved or removed, check-out and the other clearing rules empty the chairs; round, cards and cookies unchanged | `positions.unit.test.ts` › table moved; `positions.db.test.ts` › round, hands and ledger rows identical before and after |
| 6 | Reads scoped by org; a refusal tells nothing | `positions.db.test.ts` › another org, another room; `route.test.ts` › same body in every refused case; read `chair-owner.ts` |

## Ming verification after merge
None: nobody can place the table until SIM-304.1.

## Choices for Ming (gate: plan-approval)
| # | Choice | Default | Alternative |
|---|---|---|---|
| 1 | Someone still sits on their chair after the round and their browser sends the same position again | Accepted; nothing changes. They stay until they walk away or the chair is needed | Refuse it; their character would then jump up for no visible reason |

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/sit-spots.ts` (:13, :31-55) | `SitSpot.chair?: number` (0 = banker, 1 to 6 = player seat). `sitSpotsOf` returns `XIDACH_CHAIRS` with their own `dir` and index for the large key, before the `SIT_RULES` lookup | Chairs are not sit spots today, so every sit is 422. Client and server share the grid | No |
| `src/server/realtime/positions.ts` (:11-28) | `PositionEntry.chair?: { index: number; openedAt: number }` | Chair identity and age of the claim | No |
| `src/server/xidach/chair-owner.ts` (new) | `ownChair(db, scope, roomId, memberId)` → `{ index, openedAt } \| null`, one query | AC1, AC6; no import cycle | No |
| `src/server/positions/positions.ts` (:22-25, :111-259, :312-321) | Owner check, displacement, chair identity in both re-checks | AC1, AC3 to AC5 | No |
| `src/lib/api/error.ts` (:99-101) | Code `not_your_chair` | New refusal | No |
| `src/ui/copy/api.ts` (:120) | "Chairs are for players. Open or join a round to sit here." | Text of the code | No |
| `docs/spec-v1.md` (:4368-4371, change log :6352) | See *Spec changes* | Spec is the source of truth | No |

Tests: `src/lib/sprites/sit-spots.test.ts`, `src/lib/sprites/walk-path.test.ts` (:422 expects no sit spots and must change), `src/server/positions/positions.unit.test.ts`, `src/server/positions/positions.db.test.ts`, `src/app/api/rooms/[id]/position/route.test.ts`.

**7 product and doc files, 5 test files.** No file matches a High path.

### Spec changes
After "409 `not_your_chair` (R7)" in :4369 add: "A repeated position of someone who already sits on the chair is accepted and changes nothing." After "beside it" in :4371 add: "(one of its four neighbours that can be reached from their own seat)". One change log row.

## Data model / migration
None. The existing indexes serve the query (`xidach_rounds_org_room_live_key`, `xidach_rounds_org_room_finished_idx`, unique `(org_id, round_id, member_id)`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/position` | unchanged | unchanged | new: 409 `not_your_chair`, body `{ "error": { "code" } }` only | unchanged (`user`) |

A person who does not own the chair never gets `spot_taken` for it, so the answer does not say whether anyone sits there.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `sit-spots.test.ts` › the large set gives seven spots with index and facing of the GAM-13 table; the old table gives none | AC1 |
| `walk-path.test.ts` › the seven chairs are sit spots and still block; the 13 open tiles stay free; a set partly outside gives only chairs inside | AC1 |
| `positions.unit.test.ts` › banker on 0, player on own seat: ok; on any other chair, an outsider, and no round: `not_your_chair` | AC1 |
| `positions.unit.test.ts` › a refusal writes and signals nothing, also with stale-layout entries in the room; equal result for an empty and a held chair | AC1, AC6 |
| `positions.unit.test.ts` › order: 422 for `sit: false` on a chair and for the table top come before the owner query; a free tile or a sofa runs no owner query | AC1 |
| `positions.unit.test.ts` › the owner query fails: the call throws, nothing is stored | AC1 |
| `positions.unit.test.ts` › round over: a repeated write by the sitter is ok and keeps `openedAt` and `heldSince`; after leaving, 409; with another check-in, 409; evicted while the query ran, 409 | AC4 |
| `positions.unit.test.ts` › displacement: neighbour tile, standing, no `chair`; none free: entry cleared; checked-out holder: cleared, not moved; lobby member judged from the spawn tile; one signal | AC3 |
| `positions.unit.test.ts` › set against the top wall: nobody is put on the closed tiles (2, 0) and (4, 0) | AC3 |
| `positions.unit.test.ts` › a late write with an older claim does not remove a newer owner: `not_your_chair` | AC1, AC3 |
| `positions.unit.test.ts` › table moved 2 tiles left (the banker's old tile is now seat 2's chair), moved away, removed, and replaced by a sofa on the chair's tile: entry cleared by the read and by another member's sit | AC5 |
| `positions.db.test.ts` › two parallel bets: seats 1 and 2, both sit; a new round over old sitters; reveal boundary with `addFinishedRound` at 9 s and 11 s; cancelled round; participant of another room's round; another org's round | AC1 to AC3, AC6 |
| `positions.db.test.ts` › check-out, table move and removal through `saveRoomLayout`: chairs empty. After check-out and a move the round, hands and ledger rows are the same as before | AC5 |
| `route.test.ts` (:101 table) › 409 `not_your_chair` with no other key | AC6 |

## Approach
1. **Spots.** `sitSpotsOf` handles the large key on its own, because its chairs face different ways and are not a footprint edge. `xidach.ts` does not import `sit-spots.ts`, so there is no cycle. `placement.ts:978` keys its depth line by fixture id, while the set is drawn as parts with other ids. Check `placement.test.ts` for the fallback picture (:2860).
2. **Owner module.** It imports only `orgQuery` and `REVEAL_MS`. The cycle to avoid is `xidach/rounds` → `lottery/near` → `positions`. The query picks **the room's current round** first, and only then looks for the caller in it:
   - `org_id` and `room_id` match, and the status is live, or `finished` with `ended_at > clock_timestamp() - REVEAL_MS`. This is the selection of `read.ts:84-87`, by database time. Cancelled gives no owner.
   - `case when banker_id = $3 then 0 else h.seat end`, with a left join on `xidach_hands` by org, round and member.
   - It returns the index and `opened_at`. No card, bet, name or status is selected.
   - It does not settle overdue rounds; owners may then sit a little longer.
3. **Order in `setOwnPosition`:** 404 → `not_checked_in` → `not_checked_in_here` → grid → reset → `position_invalid` → owner check (chairs only) → the synchronous part. After the owner query there is no further await.
4. **Synchronous part for a chair**, before the clean-up loop at :207 because AC1 says "before any write":
   - `held`: the caller's stored entry is this tile, with the same check-in and the same chair index. Read it now, not before the query.
   - Claim: the owner's `{ index, openedAt }` if the index matches this chair; else the entry's own claim if `held`; else 409.
   - If another member holds this same chair with `openedAt` equal or later, and is not stale: 409. This is the late write of an ended round.
   - Then the existing clean-up, then free the chair, then store the entry with its claim.
5. **Freeing the chair.** Not `decideSit`, which refuses for a live holder. A stale holder is cleared as today. A live one gets `fallbackTile(grid, chair, home)`, where `home` is their **own seat spot or lobby spawn tile**, never the chair: judged from the chair, a closed tile behind the table would count as reachable. With a tile: the entry is rewritten with `sit: false`, no `chair`, their own check-in and work date, and new `updatedAt` and `heldSince`. Without a tile or a home: cleared. One `positions` signal after all changes.
6. **Moved table.** In both re-checks (:207-213, :312-321) an entry is kept only if the tile's chair index equals the stored one, also when one of them is absent. Chair offsets are unique, so same tile and same index means the set did not move. Use one helper for both places.
7. Rules: R6 (org in every query, claim from the verified token's member), R7 (409, before any write), R1 (server to server), R4, R5. `pnpm test:db` needs local Postgres.

## Specialist input used
- `consult-software-architect.md`: R1 to R7 adopted (chair index on the grid and entry, own module, `opened_at` against late writes, `fallbackTile` from home, nothing cleared at the round's end). **Rejected:** open question 1, 409 for a repeated write. In SIM-304 a refusal moves the character off the chair, so a harmless re-send would make a seated member jump up.
- `consult-api-platform-engineer.md`: order, one bare refusal, failure never allows a sit, and the repeated write (rec. 4) adopted. Rec. 6 answers `not_your_chair`, not `spot_taken`, to keep one identical refusal. Rec. 7: only the code and its text now; `NO_REPEAT` and `position-answers.ts` move to SIM-304, because nobody can place the set before that.

## Assumptions
- **Correction to SIM-302's review.** Its follow-up says that after any layout save a member's stored position is dropped. That is wrong: `positions.ts:205-213` and :295-323 re-check it and keep it when the tile is still of the same kind. That is why step 6 is needed. The old review file is not edited.
- **Reach after a layout save is a real gap, and older than this ticket.** `lib/lottery/near.ts:31` ignores a position with an older layout version until someone reads the room's positions or the member moves. A layout save sends no signal, so until then an open or bet by someone near the table but away from their seat gets `too_far` ("Walk up to the table."). It affects someone still seated from an earlier round who opens or joins the next one; a running round is not affected. One step to a free tile fixes it. The kiosk, the arena and the tug machine use the same check. **Follow-up bug ticket**, not here: re-check the entry against the current grid in `checkKioskReach`. SIM-304 also re-reads positions when a page loads a new layout.
- Clearing after a move or removal happens at the next positions read or sit, as for every item today.
- A set against the top wall: the banker cannot walk to the chair, but the server never checks paths (existing PRE-09 behaviour).
- During a deploy two processes may briefly hold different positions. Ownership stays right because it comes from the database.
- No other open ticket edits these files as far as the board shows. SIM-296 (in progress) and SIM-299 (PR open) also change the spec change log or `src/ui/copy/`; expect a small rebase.

## Blocking questions
None.

## Split proposal
None. About 150 changed lines without tests.
