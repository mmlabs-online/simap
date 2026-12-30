Status: READY

# Plan — SIM-309.2: An Admin ends a chat mute early

## Scope summary
- `docs/spec-v1.md` PRE-08 *Vote to mute* (D275), lines 2249-2250: "Ending a mute early, by an Admin, comes with SIM-309.2; until
  it ships a mute only ends by itself."
- SYS-03, lines 1430-1431: "Starting a mute vote and a mute are audited (and the early end of a mute, once SIM-309.2 ships)"; and
  "Every change writes an audit row in the same transaction".
- PRE-08, line 2253: "no pause after a mute". Ending one early adds no pause either (ticket, out of scope).

No schema change, no new error code, no new dependency.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "An Admin ends any running mute of their org; the person can post again without a reload. Others get 403 (R7) and see no button." | `mute-end.db.test.ts` › ends, own mute, super-admin; `chat/mutes/[memberId]/route.test.ts` › 403; `MuteVoteCards.test.tsx` › no `end`, no button. Demo `state=muted&admin=1&draft=1`: End mute opens the composer with its draft. |
| 2 | "Ending a mute that is already over answers 200 and writes nothing; another org's member answers 404." | `mute-end.db.test.ts` › already over, other org |
| 3 | "Ending writes one audit row; the audit screen names the vote, mute and end actions and the people in them." | `mute-end.db.test.ts` › parallel ends; `audit.test.ts`, `AuditView.test.tsx`; demo `audit=1` |
| 4 | "The spec says an Admin can end a mute early, without "comes with SIM-309.2"." | `grep -n "SIM-309.2" docs/spec-v1.md` finds nothing |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`.

## Ming verification after merge
As an Admin, end a real mute from a room other than the one it was voted in. The person's composer opens within a few seconds,
and `/audit` shows the row with both names.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/chat/mute-vote.ts` | Add `endMute` at the end | The write; uses the file's `inVoteTx` | no |
| `src/app/api/chat/mutes/[memberId]/route.ts` (new), `route.test.ts` (new) | `DELETE`, tier `admin` | API | no |
| `src/server/chat/mute-end.db.test.ts` (new) | DB tests | R5 | no |
| `src/server/rooms/rooms.ts` 311-313 | One sentence in the lock-order comment | The order is documented there | no |
| `src/lib/chat/mute-view.ts` 78-82 + `mute-view.test.ts` | `dropMuted(memberId, own)` | The row leaves at once, and an older list answer cannot bring it back | no |
| `src/ui/checkin/useRoomChat.ts` 228-248 | Expose `dropMuted` | Wiring | no |
| `src/ui/checkin/chat-api.ts` 228-234 + `chat-api.test.ts` | `endMute(memberId)` | Call | no |
| `src/ui/checkin/useChatMute.ts` | Input `canEnd`, output `end?` | State, refusals, announcement | no |
| `src/ui/checkin/useChatPanel.ts` 188-198 | Pass `canEnd: tier === "admin"` and `dropMuted` | Wiring; `CheckinPage.tsx` needs no edit | no |
| `src/ui/checkin/MuteVoteCards.tsx` 124-158 + `MuteVoteCards.test.tsx` | Row with **End mute** | AC 1 | no |
| `src/ui/copy/chat.ts` 71-104 | Four strings | D36 | no |
| `src/lib/audit/types.ts` 10-19 | `people?: Record<string, string>` on `AuditEntryDto` | Names for the member ids in a row | no |
| `src/server/audit/audit.ts` 35-70 + `audit.test.ts` | Look up names for `chat.mute*` rows | AC 3 | no |
| `src/ui/audit/audit-state.ts` 46-79, `AuditView.tsx` 160-185 + their tests | Show names in place of ids | AC 3 | no |
| `src/ui/copy/audit.ts` 27-38 | Three action labels, three detail labels | AC 3 | no |
| `src/app/dev/chat-mute/ChatMuteDemo.tsx` | Someone muted, own mute as an Admin, the DELETE, `audit=1` | Screenshots | no |
| `docs/spec-v1.md` 167, 1430-1431, 2249-2250 | Text below | AC 4 | no |
| `work/tickets/SIM-309.2/screenshots/*` | Screenshots | CLAUDE.md, UI PRs | no |

## Data model / migration
None.

- **Delete the `chat_mute` row, do not shorten it.** `chat_mute_length_check` requires `ends_at - started_at = interval '15 minutes'`,
  so moving `ends_at` alone fails, and moving both would store a false start. The audit row keeps what happened.
- **Nothing depends on the row.** No foreign key points to it. Every reader tests `ends_at > now`, so a missing row reads as "not
  muted". The next mute inserts a new one; its `on conflict` branch is just not used.
- **Sweep:** `sweepMutes` deletes only rows that ended a day ago, and this deletes only running ones, so they never want the same
  row. A mute that ended by itself stays for the sweep.
- **Votes stay as they are.** The finished vote keeps `muted` and the votes in other rooms keep `cancelled`; neither starts a
  pause. A new vote about the person can start at once.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| DELETE | `/api/chat/mutes/[memberId]` | none | 200 `{ended: boolean}`, `no-store` | 404 `not_found` (not a UUID, or no such member in the org); 503 `unavailable`; 401 and 403 from `withAuth` only (R7) | `{ tier: "admin" }` |
| GET | `/api/audit` | as now | an item with action `chat.mute*` may carry `people: {memberId: displayName}` | as now | Admin, as now |

- The path has no room: a mute covers every room, and an Admin sees it from every room, also when the vote's room is disabled or
  deleted. `/api/chat/mentionable` is the existing org-level neighbour.
- `ended: false` means there was no running mute and nothing was written. The UI treats both the same.
- **Super-admin grant (D86):** allowed. `withAuth` gives it tier `admin` in the token's org only, the same way it may unsend
  messages. `endMute` needs no member row for the caller. `withAuth` also writes its `access.super_admin` row for each such call.
- No request limit: only Admins reach it, and a repeat writes nothing.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `mute-end.db.test.ts` › ends a mute voted in another room: the person posts at once in every room; one `chat.mute.end` row with the right meta | AC 1, 3 |
| › a muted Admin ends their own mute | AC 1 |
| › a caller without a member row (super-admin) can end one | D86 |
| › already over, never muted, and a second call: `ended: false`, no audit row, no signal | AC 2 |
| › another org's member: 404, their mute stays | AC 2, R6 |
| › a deactivated person's mute can be ended | Edge |
| › 5 ends in parallel: one `ended: true`, one audit row | Locking |
| › a post waiting behind the end is accepted once it commits | Lock order with posts |
| › an end waiting behind the third agreement ends that mute; no deadlock | Lock order with votes |
| › after an early end the same three can mute again: a new row of exactly 15 minutes | Constraint, no pause |
| › signals each enabled room once, no disabled room | Signals |
| `chat/mutes/[memberId]/route.test.ts` › 401 without a token; 403 `forbidden` for `simap:user` and `simap:manager`; service not called | AC 1, R7 |
| › 404 for a bad id, 503 without a pool, 200 `{ended}` with `no-store`, service called with the verified `sub` | Route |
| `mute-view.test.ts` › `dropMuted` removes the row, clears `mine` only for the own mute, and an older list answer does not restore it | UI state |
| `chat-api.test.ts` › `endMute`: DELETE, encoded id, malformed body gives `internal` | Call |
| `MuteVoteCards.test.tsx` › without `end`: no button and no own row (existing test unchanged); with `end`: a button per row named after the person, own row included, busy state, error under its row only | AC 1 |
| `audit.test.ts` › one extra query, org-scoped, only when the page has `chat.mute*` rows; ids that are not UUIDs are skipped; other rows get no `people` | AC 3, R6 |
| `audit-state.test.ts` › names for starter and voters, not cut at 80 characters; unknown id shows "Unknown member" and 8 characters; end time readable; other actions unchanged | AC 3 |
| `AuditView.test.tsx` › the three labels; the person's name above the id | AC 3 |

The DB tests copy the small helpers they need (`world`, `mute`, `held`) from `mute-vote.db.test.ts`; that file is not edited.

## Approach
### 1. `endMute(db, scope, sub, memberId, now = new Date()): Promise<Result<{ ended: boolean }>>`, inside `inVoteTx`
1. `select id from members where org_id = $1 and id = $2::uuid for no key update`. No row: 404 `not_found`. The status is not checked.
2. `delete from chat_mute where org_id = $1 and member_id = $2::uuid and ends_at > $3::timestamptz returning room_id, vote_id, ends_at`.
   No row: `{ ended: false }`, and stop.
3. `writeAudit`: action `chat.mute.end`, entity `member`, id = the person, meta `{voteId, roomId, endsAt}` (`endsAt` = when it would
   have ended). The actor is the Admin.
4. `notifyRooms` with `chat` to every room of the org that is not disabled, the same query as in `agree`. The person's browser
   refetches, sees `mine: null` and opens the composer with its draft.

**Lock order:** the target's member row, then the mute row. This is a part of the documented vote order (members → room → votes →
mute). Every writer of a mute and every post by that person holds the same member row first, so an end, a third agreement and a
post run one after the other. The caller's row and room rows are not locked, so no new cycle is possible.

Add to the comment in `rooms.ts`: "Ending a mute (SIM-309.2): the target's member row -> mute row."

### 2. Button
- **Where:** at the right end of the person's line in the box under the messages: "**Lan** is muted in chat until 14:33 [End mute]". An
  Admin already gets the org's mutes there in every room, so no new list is needed. The row wraps at 320 px; the button is 44 px high.
- **Own mute:** an Admin's own row, today left out, is shown when `end` is present: "You are muted in chat until 14:33 [End mute]".
  The composer is not changed.
- **Who:** `tier === "admin"`, which includes a super-admin. For everyone else `end` is undefined and the box looks as it does now.
- **No confirm.** The press gives something back and hurts nobody; if it was wrong, people can vote again.
- **Busy:** `aria-disabled` and `aria-busy` on the pressed button, `aria-disabled` on the others; it uses the hook's existing send
  guard, so an end and an agreement are never sent together.
- **Label:** `aria-label` "End mute: Lan" ("End mute: you" on the own row), which contains the visible text.
- **Answer 200:** `dropMuted`, then `refreshNow()`. Announce "Lan can post in chat again."; for the own mute the existing "You can
  post in chat again." is announced by `muteNews`.
- **Focus:** the pressed button leaves with its row, so `useFocusHandOff` moves focus to the message list, as for Agree and Unsend.
- **Refusals:** `not_found` drops the row and refetches. Any other code shows its `apiErrorMessage` text in `role="alert"` under the
  row, and the button works again. A room change clears both.

`end` has the shape `{ busyId: string | null; error: { memberId: string; code: string } | null; onEnd: (memberId: string, name: string) => void }`.

### 3. Audit screen
**Checked:** the screen shows raw data today. The entity is `member` with a UUID; `startedBy` and `voters` are member UUIDs; and
`voters` is cut after 80 characters, so the third id is lost.

- **Server:** after `listAudit` has its page, collect the UUIDs of `chat.mute*` rows from `entityId`, `meta.startedBy` and
  `meta.voters` (`isCanonicalUuid`), and read them once: `select id, display_name from members where org_id = $1 and id = any($2::uuid[])`.
  Each such row gets `people` with its own ids only. No such row on the page: no extra query. Stored rows are not changed.
- **Screen**, for `chat.mute*` rows only: the person's name above the id in the Entity column. Details show "Started by: An", "Agreed: An,
  Binh, Chi" (never cut) and "Mute ends: 30 Dec 2026, 14:32". On an end row that is the end the mute would have had, labelled "Would
  have ended". `voteId` and `roomId` stay as raw ids, like in other rows; they link a mute to its vote.
- **Labels:** `chat.mute_vote.start` "Started a vote to mute a member", `chat.mute` "Muted a member in chat by vote", `chat.mute.end` "Ended a
  chat mute early". The actor of `chat.mute` is the third person to agree, which "by vote" and the "Agreed" list make clear.

### 4. Copy in `chatCopy.mute`
`end`: "End mute"; `endLabel(name)`: "End mute: {name}"; `endYou`: "you"; `newsUnmuted(name)`: "{name} can post in chat again." The own
row uses the existing `newsSelfMuted` text without its full stop.

### 5. Spec text
- Lines 2249-2250 become: "Members of every tier can be muted: another member's role is not known reliably (D127). An Admin can end
  a running mute early, also their own, from the chat of any room; the person can post again at once. There is no pause after it."
- SYS-03, lines 1430-1431: "Starting a mute vote, a mute and its early end by an Admin are audited; a single agreement is not, and the
  mute's row lists who agreed (D275)." Add: "The audit screen shows the names of the people in these rows."
- Line 167 (ChatMute), at the end: "An Admin's early end deletes the row."

### 6. Demo and screenshots
Demo: `state=othermuted` (Lan and Minh muted); `admin=1` also puts the own mute in the list; the DELETE honours `refuse`; `audit=1`
renders `AuditView` with one made-up row of each of the three actions. Document the new values in the file's comment.

| File | URL and size |
|---|---|
| `end-1280.png` | `state=othermuted&admin=1`, 1280 x 800 |
| `end-own-1280.png` | `state=muted&admin=1&draft=1` |
| `end-user-1280.png` | `state=othermuted`, no button |
| `end-320.png` | `state=othermuted&admin=1&long=1`, 320 x 568 |
| `audit-1280.png` | `audit=1` |

Rules: R1 (ui reads `lib` types only), R2 (no migration), R4, R5, R6 (both new queries bound to `org_id`), R7 (403 only from `withAuth`,
before any write).

## Specialist input used
None for this ticket. `work/tickets/SIM-309/plan.md` line 337 left the audit names open; section 3 settles it. The ticket has the area
security, so the review should include a security pass on the route.

## Assumptions
- If a mute ends and the same person is muted again between the Admin's last refresh and the press, the press ends the new mute.
- The row does not say in which room the vote was held.
- Names in the audit screen are today's names, as in its Who column.
- SIM-310 (PLANNING) works in the xì dách files and SIM-308 (DONE) in scenes. No shared code file is expected; both may touch
  `docs/spec-v1.md`, so a small rebase there is possible.

## Blocking questions
None.

## Split proposal
None. Estimate: about 200 changed lines of product code, 60 for the demo and 300 of tests.
