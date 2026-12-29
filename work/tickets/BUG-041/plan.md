Status: READY

# Plan — BUG-041: Find a colleague shows only an error when one room or lobby read fails

No file of SIM-304 (`CheckinPage.tsx`, `usePositions.ts`, `RoomMap.tsx`) is touched: `FindColleague`'s props do not change.

## Scope summary
`docs/spec-v1.md` PRE-12 (D158):
- "The check-in view has a search box for members of the org by display name (diacritics-insensitive, like DSH-02). Results show name, pixel head and the room and seat code of each of their seats, or "No seat"."
- "The result says "Checked in today" or "Not in today" from PRE-06 presence."
- "Keyboard-operable, works at 390 px."

Ticket Expected: "Rows from the reads that succeeded are shown; the failure is reported without hiding them."

Root cause, confirmed: `src/ui/checkin/useFindColleague.ts:46` (any seat read failed) and `:52` (any room or lobby read failed) call `done("error")` with no rows. Review nit 1: `:50` adds every lobby to `roomIds` even when `members` is empty.

`src/lib/find-colleague.ts:47-59,68` would turn a missing read into a false claim ("Not in today", "No seat"), so keeping rows also needs the rules in Approach 2.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A failed lobby or room read keeps the rows from the other reads and shows a short notice that some rooms could not be checked. | T1 (regression, fails before the fix), T2, T3, L1-L4, V1, V2; screenshot |
| 2 | When every read fails the current error stays. | T4 (member list fails; every seat and presence read fails); existing "shows the error line and the empty line" |
| 3 | No lobby read is sent when no member matches the name. | T5: `presenceApi.room` not called, status `ready`, no rows, not incomplete |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/ui/checkin/useFindColleague.test.ts` | New hook test with `@/test/hook-harness` | Regression test, written first | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/lib/find-colleague.ts` | `readsOutcome`; `seatRows` takes the failed reads; `checkedIn: boolean \| null` | Pure decision and row rules | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/lib/find-colleague.test.ts` | L1-L5 | Tests for the pure rules | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/ui/checkin/useFindColleague.ts` | Keep successful reads, return `incomplete`, skip reads when no member matches; update the doc comment (`:17-20`) | The fix | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/ui/checkin/FindColleague.tsx` | Visible notice, unknown badge, no "empty" line when incomplete, live region, pass `incomplete` | Report the failure | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/ui/checkin/FindColleague.test.tsx` | V1, V2 | View tests | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/ui/copy/find-colleague.ts` | `partial`, `checkInUnknown` | D36 copy | No |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/work/tickets/BUG-041/screenshots/partial-results-390.png` | New | UI PR rule in `CLAUDE.md` | No |

Estimate: about 90 lines of source and 160 of tests.

## Data model / migration
None.

## API contract
None.

## Tests to write
Hook test setup: `vi.mock("react", async () => (await import("@/test/hook-harness")).hookReact)` (as in `src/ui/tug/useRoomTug.test.ts:1-55`); `vi.useFakeTimers()`; `vi.stubGlobal("window", { setTimeout, clearTimeout })` after the fake timers; advance 150 ms, then `flush()`. `apiFetch` is a fake that answers `/api/chat/mentionable` with `{ items: ... }` in the shape `chat-api.ts:173` onwards reads, and `/api/search` with `{ seats: { items, nextCursor: null } }`. `presenceApi` is `{ room: vi.fn() }` cast to `PresenceApi`. Pass the same `apiFetch`, `presenceApi` references on every render.

| Test (file › name) | Covers |
|---|---|
| `src/ui/checkin/useFindColleague.test.ts` › T1 one failed lobby read keeps the seat rows and marks the result incomplete | Regression. Today: status `error`, no rows. After: `ready`, rows kept, `incomplete`. Run it before the fix and record the failure in impl-log |
| same › T2 one failed seat-room read keeps the rows, its check-in unknown | AC1 |
| same › T3 one failed seat search keeps the other members' rows and gives no "No seat" row for that member; with nothing else found: `ready`, `[]`, `incomplete` | AC1, "not found" never stated as certain |
| same › T4 member list failure is `error`; all seat and presence reads failing is `error`; an access code (`forbidden`, `unauthenticated`) on one read is `error` with no rows | AC2, auth handling |
| same › T5 no matching member sends no seat or lobby read | AC3 |
| same › T6 a newer query overtakes an older one: the older failed read, resolving late (deferred promise), changes neither rows nor `incomplete`; `incomplete` is false while the new query loads | Overtaking |
| `src/lib/find-colleague.test.ts` › L1 `readsOutcome`: none, all ok, some failed, all failed, access code among successes | AC1, AC2 |
| same › L2 a failed seat room gives `checkedIn: null`, never `false` | AC1 |
| same › L3 a failed lobby gives `null` to a member found nowhere; a member found in a successful read keeps `true` and `false` | AC1 |
| same › L4 a failed seat search with no hits gives no row; with a lobby presence gives the lobby row only | AC1 |
| same › L5 checked-in seat still sorts first with `null` rows present | PRE-12 order |
| `src/ui/checkin/FindColleague.test.tsx` › V1 `FindList` with `incomplete` shows the notice with rows, and with no rows shows the notice and not `copy.empty`; a `null` row shows `copy.checkInUnknown` | AC1 |
| same › V2 the status live region is in the markup and empty while the list is closed | Announcement (the open-list text is checked in the screenshot run) |

## Approach
1. Write T1-T6 and see T1 fail.
2. `src/lib/find-colleague.ts` (pure, R1):
   - `readsOutcome(reads: readonly ({ ok: true } | { ok: false; code: string })[]): "complete" | "partial" | "error"`. `error` if any failed code is `unauthenticated`, `org_required`, `forbidden`, `member_deactivated` or `org_maintenance`, or if `reads` is not empty and every read failed. `partial` if some failed. Otherwise `complete`.
   - `seatRows` gets an optional `failed: { seatMemberIds: ReadonlySet<string>; roomIds: ReadonlySet<string> }`.
   - A member is *found* when any successful presence read lists them. A member is *unknown* when not found and one of these failed: their own seat search, any lobby read, or the room read of one of their seats. Unknown rows have `checkedIn: null`, including "No seat" rows. A found member keeps `true` / `false` (one active check-in per member).
   - A member whose seat search failed and who has no seat hit and no lobby row gets no row (never "No seat").
   - Sort by `Number(checkedIn === true)`; `Number(null)` must not be relied on.
3. `useFindColleague.ts`:
   - Member list failure: `error`, unchanged.
   - No matching member: `done("ready", [])` before any other read.
   - Do not stop after the seat reads, even if all failed: lobby reads may still succeed. Call `readsOutcome` once over `[...seatReads, ...rooms]`; this also catches an access code from a seat read. Use only the `ok` seat reads for hits and room ids.
   - `error`: `done("error")`. Otherwise `done("ready", rows, outcome === "partial")`.
   - `incomplete` lives in the same `State` object as `rows`, so it cannot outlive its search. Return `false` when `q === ""` or `state.key !== q`. The `stale` flag (`:36,40,59`) already drops overtaken searches; keep it.
4. `FindColleague.tsx`:
   - `FindList`: optional `incomplete`. When `status === "ready" && incomplete`, the first `li` (`role="presentation"`, `text-label text-text-secondary`, wraps at 390 px, no `truncate`) shows `copy.partial`, above the options so it is visible without scrolling. Hide `copy.empty` then.
   - Badge: `true` → `checkedIn`, `false` → `notIn`, `null` → `checkInUnknown`.
   - `FindColleagueView`: optional `incomplete`; add a second, always-mounted `<p role="status" className="sr-only">{showList && status === "ready" && incomplete ? copy.partial : ""}</p>`. Do not reuse the `announcement` paragraph, or the last pick would be read again when the notice clears.
   - `FindColleague` passes `incomplete` from the hook.
5. Copy:
   - `partial: "Some rooms could not be checked. Results may be incomplete."`
   - `checkInUnknown: "Check-in unknown"`
6. Screenshot (not committed: the page and the script). Create a temporary `src/app/dev/bug041/page.tsx` (`"use client"`) rendering the real `FindColleague` with a fake `apiFetch` (one member with a seat, one more matching member) and a fake `presenceApi` whose lobby read returns `{ ok: false, code: "unavailable" }`; pattern: `src/app/dev/whos-here/`. Run `pnpm dev` (or `next dev`), and with a Playwright script in the scratchpad at 390 px wide type the name, wait for the notice, and save `work/tickets/BUG-041/screenshots/partial-results-390.png`. In the same run, confirm the `role="status"` text equals `copy.partial`. Delete the temporary page before committing (R4). The PR body links the image with a `?raw=true` blob URL. If Chromium or Playwright is not available, the PR says why.
7. Checks from `loop.config.md`.

Rules: R1 (decision in `lib`, no server import), R4 (files above only), R5 (tests above), R7 unaffected (no route change; `apiFetch` keeps its own 401 / 403 / maintenance handling at `src/lib/api/fetch.ts:70-87`).

## Specialist input used
None (fast lane: XS, Gate none).

## Assumptions
Defaults for Ming (non-blocking):
1. "Every read fails" means the member list fails, or every seat search and presence read sent after it fails. All presence reads failing while the seat search works shows the seats with "Check-in unknown" and the notice.
2. Any auth or access refusal on any read keeps today's error with no rows.
3. When a check-in cannot be confirmed, the badge reads "Check-in unknown" instead of "Not in today".
4. A member whose seat search failed and who was found nowhere else is left out; the notice covers it.
5. No retry button; editing the search runs it again. The notice may be announced again after each edit while the failure lasts.

Other notes:
- No hotspot with SIM-304: none of the files above is in its list.
- Follow-ups, not fixed here: the "Could not search" error line is not announced to screen readers; two matched members whose names overlap (for example "An" and "An Binh") can get the same seat hit twice, because hits from the per-member searches are not de-duplicated (`useFindColleague.ts:47-49`).

## Blocking questions
None.

## Split proposal
None.
