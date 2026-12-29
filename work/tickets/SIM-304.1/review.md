Verdict: PASS

## Attempt 1 — 2026-12-29
Reviewed HEAD 139fed9e against `origin/main`.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 3215 files
- `pnpm check:layers`: 3046 files, no violations
- `pnpm typecheck`: exit 0
- `pnpm test`: 1200 files passed, 1 skipped; 13366 tests passed, 7 skipped
- `pnpm build`: exit 0
- `pnpm test:db` (full): 118 files, 2114 tests passed

### Acceptance criteria
- [x] Seven people, five cards: nothing at rest covers a card — evidence: `chair-boxes.test.ts`, `name-places.test.ts`, `xidach-board.test.ts`; own Chromium renders with long names and five cards at zoom 0.5 (top), 0.6 (right), 0.7 and 1.5 (corner), 0.8 (top), 1.3 (middle), 3 (bottom; only the top of the set was in the frame). Known limit, in plan and spec: below zoom 0.9 in a room hardly larger than the set the round's label or button may cover a card.
- [x] Lower tags below, side tags outwards — evidence: `name-places.test.ts`; the same renders.
- [x] One name per person, full on hover or focus — evidence: `chairs.test.ts`, `XidachNames.test.tsx`; the `walk=1` demo: the viewer's place name became their tag in the same DOM button, one name each; full name shown on arrow-key focus and on hover.
- [x] Palette and hint — evidence: `palette.test.ts`, `xidach.test.ts`, `XidachSection.test.tsx`. Not seen in a browser (no dev page for the editor).
- [x] Old tables stay and save — evidence: `layout.db.test.ts` (new old table refused, stored one saved and moved, swap in one save). Three old-table demos (zoom 0.8, 1.5, 2) are pixel-identical to `origin/main`.

### The release as a whole
- One table per room counts both keys (`src/lib/validate/layout.ts:185`). The set refuses custom art; an old table keeps its own.
- An old tab that places the old table gets the existing 422 `layout_item_hidden`; an old image refuses a new set the same way during the deploy but keeps and saves a placed one. Read from the code, not run.
- Rooms without the set: `/dev/roommap` is pixel-identical to `origin/main`. `/dev/roommap-busy` has the same tags, pills and boxes; its pixels differ, which I put down to its animation and did not trace.
- M-302 query 2 must return no row before this is released.

### Implementer's choices
| Choice | Judgement | Seen by users and not covered by the plan or Ming's answers? |
|---|---|---|
| `remote.ts`: a chair no walk reaches keeps its number | Correct, tested, justified out of plan | No |
| `CARD_COST` 1000 | Allowed by the plan; no effect on the old table, which passes no card places. Side effect: Issue 1 | **Yes**: **Join** can lie over the round's label |
| Side tags near the head, top wall, zoom < 0.86 | No card covered, but the tag covers part of the side sitter's head or hat | **Yes**, small; not in the spec either |
| Emote above the head for chairs 5 and 6 | Sensible; the plan's "above the pill" would be on the body | **Yes**, small; the plan says beside or above the pill |
| Place name dropped for a guest's tag (top wall) | Sensible; the list still has the name | **Yes**, rare; not in the spec |
| No code guard of pill against cards | Fine: the geometry excludes it and the sweep asserts it | No |

Also: at the top wall the plan says "face free". At zoom 0.5 to 0.7 the upper tags reach the lower part of the faces.

### Does `chair-boxes.test.ts` measure real frames?
Yes. It reads `office.json`. Moving the real pet frames 18 px up failed 6 tests; widening one real cap frame failed 1. Smaller moves that do not reach a card (pet 4 px, the back-view cap 18 px) pass.

### Rules broken on purpose (scratch worktree, removed)
Tests for `src/ui/roomlayout`, `src/lib/xidach`, `src/lib/sprites`. Caught: round not passed to `chairPeople`, no pill width, no `followKey`, no tag box to `FollowTags`, guests dropped, names unsorted, lower tag line moved up. **Not caught:** the two in Issue 2.

### Issues
#### Issue 1 — 🟡 should-fix (does not block) — layout
- **Where**: `src/lib/sprites/xidach-board.ts`, `area(label, button) * 4`
- **Expected**: **Join** and the round's label do not cover each other where a free arrangement exists.
- **Actual**: a card now costs 1000 and this overlap still 4. In my sweep with seven tags and pills, at zoom 0.5 to 0.7 in rooms up to 11 x 9, the button's box can lie up to 82% on the label; with cost 8 the overlap in those rooms was at most 14%. Seen at zoom 0.6 in an 8 x 6 room, where **Join** hides part of the "joined / seconds" line. The slots also cause up to 14 px of overlap at one place in a 9 x 7 room at zoom 1.5, with either cost.
- **Fix instruction**: raise the overlap cost and add label against button to the sweep in `xidach-board.test.ts`. With `CARD_COST` as the factor the overlap was 0 in every room and zoom swept, but below zoom 0.8 more card area is covered (9 x 7 at 0.6: 332 instead of 0 px²). Pick the factor with that in view.

#### Issue 2 — 🟡 should-fix (does not block) — tests
- **Where**: `src/ui/roomlayout/RoomMap.tsx`, the `chairPeople` and `chairTags` calls
- **Expected**: a test fails when this wiring breaks.
- **Actual**: all 2349 tests pass without `ownMotion` (the viewer would lose their own chair tag) and without `emptyPlaces` as `others` (a pill could cover an away player's name). The first works in the browser.
- **Fix instruction**: add a `RoomMap.test.tsx` case with an own motion on a chair, and one where a pill would meet a place name.

### Rules (CLAUDE.md)
No violation that blocks. R5: the gap in Issue 2. Scope: out-of-plan `remote.ts` and `GamingDemo.tsx` are justified in impl-log.

### Blockers from review agents
None (`security-review.md`: no blockers, no should-fix).

### Ming verification after merge
- A real phone, a screen reader, two browsers in one round.
- An Admin places the new table in a test room and saves a room that has an old one.
- M-302 query 2 before the release.

### Nits (do not block)
- 💭 Broken comment wrapping in `name-places.ts` (`chairTags`) and one over-long comment line in `XidachNames.tsx`.

### Follow-ups (out of scope)
- The zoom control hides the label, and lower tags, on small maps (known). It also did at zoom 1.5 in a 9 x 7 room.
- Add the side-tag and guest-tag behaviour at the top wall to GAM-16.

### After the fixes (delta 1eff92d2, on head b5a96770)
Verdict stays PASS. Only the delta was reviewed.
- **Checks**: `pnpm typecheck` exit 0; `src/lib/sprites`, `src/lib/xidach`, `src/ui/roomlayout`: 136 files, 2357 tests passed. The full set is left to CI.
- **No room for a button over dealt cards: right.** `tableButton` gives **Open a round** only without a round and **Join** only in `betting`. A button that is set anyway still gets room.
- **Old table: unchanged.** `cards` stays undefined (overlap factor 4) and the button's room is kept as before. Read from the code: applying the dealt rule to the old table too fails no test (💭).
- **Label move at the deal: acceptable.** It happens once per round, when the label's text changes too. In my sweep (nobody seated) it is up to 555 px at zoom 2, mostly in small rooms or near a wall; in 14 x 12 it moves at 16 of 64 places.
- **Tests**: both breaks of Issue 2 now fail one test each; the old overlap factor fails four; keeping the button's room, or passing card places while betting, fails one each.

**Correction to the first review.** A dropped place name is not limited to a guest at the top wall:
- a guest's tag also hides the name of that same chair at the bottom wall (chairs 5 and 6, zoom 0.5 to 1) and, near zoom 0.5, on side and lower chairs elsewhere;
- 🟡 **should-fix (does not block)**: at zoom 0.5 to 0.8, away from the top wall, the tag of anyone on chair 3 or 4, also a normal player, hides the name of an away player 1 or 2 (`meets` filter in `RoomMap.tsx`). GAM-16 says that name shows at the place; the list beside the map still has it. Fix: keep the two boxes apart, or write the exception into the spec.

### After the away-name fix (delta feff407c, on head 58f51538)
Verdict stays PASS. Only that commit was reviewed.
- **Checks**: typecheck exit 0; `src/lib/sprites`, `src/lib/xidach`, `src/ui/roomlayout`: 136 files, 2367 tests passed.
- **Own sweep** (six rooms 7 x 5 to 20 x 14, the set at every place, zoom 0.5 to 4 in tenths, one player away and the other six seated, five pill widths): the away name meets no tag, pill, card or face of a seated player. From zoom 1 every place name is where it was before the commit.
- **GAM-16 wording**: matches the code. One gap (💭): a guest's face can still lie under a name that is not raised (limit 2 below).

**Limits players can still see.** From the geometry, so zooms are approximate; other furniture and labels in the room were not swept. "Guest" = someone still on a chair that now belongs to another player. "At the top wall" = the set in the first row.
1. A guest hides the owner's name: top wall, upper three chairs, zoom 0.5 to 2.1; one row below it, banker 0.5 to 0.6; chairs 1 and 2 anywhere, 0.5 to 0.8; chairs 3 and 4 at the top wall or one row below, 0.5; chairs 5 and 6 at the bottom wall, 0.5 to 1, one row above it, 0.5.
2. The owner's name lies on a guest's head: banker 0.5 to 0.7 and chairs 3 and 4 0.5 to 1.1, anywhere; chairs 5 and 6 (back of the head) at nearly every zoom.
3. A seated person's own tag lies on them. Top wall: over the body at 0.5 to 2.1, reaching the face at 0.5 to 0.7 (one row below: 0.5 to 0.6). Chairs 3 and 4 there: on the hat or head below 0.86, on the face at 0.5. Bottom wall: chairs 5 and 6, over the legs, on the head at 0.5 to 0.7.
4. The status pill is missing. Top wall: upper chairs at every zoom (one row below: up to 1.3), side chairs up to 1.7. Bottom wall: chairs 5 and 6 at every zoom (one row above: up to 1.1). Side wall: the chair at that wall, up to 0.8. Elsewhere up to 0.7.
5. The pill can shrink to its icon: upper and lower chairs up to 1.2, side chairs up to 2.9.
6. Names are cut to 60 room px (two or three letters at 0.5). At the left or right wall the side tag is about half as wide, at every zoom.
7. The round's label covers cards in a 7 x 5 room at 0.5 to 0.6.
8. The label or **Join** can cover tags, pills or people: 7 x 5 at any zoom, 8 x 6 up to 2.7, 9 x 7 up to 2.4, 11 x 9 up to 1.3, 14 x 12 up to 0.7, 20 x 14 up to 0.6.
9. The label jumps once at the deal, up to 555 px at zoom 2 (780 at 3).
10. The zoom control can cover the label and lower tags on small maps, seen up to 1.5.
11. Below 0.5: no names, tags or pills; the label can cover cards.
12. For a moment, bubbles, emotes, people walking past and a Butterfly may cover a card, and a walker's tag a name.
