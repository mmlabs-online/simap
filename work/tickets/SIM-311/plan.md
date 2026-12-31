Status: READY

# Plan — SIM-311: Decline button on the mute vote

## Choices for Ming
The plan is written for the defaults. Another answer changes only the lines named.

| # | Question | Default | Why, and what another answer changes |
|---|---|---|---|
| G1 | May someone change from Agree to Decline, or back, during the 60 seconds? | **No, the first press counts.** | Same as today, where an agreement cannot be taken back. "Yes" adds a delete, a second active button and about 40 lines. |
| G2 | Who waits 10 minutes after 3 declines ended a vote? | **Those who agreed to it, the starter included**, as after any failed vote ("B"). Decliners and everyone else may start again at once. | No new rule, no change to the pause query. "Nobody waits" needs an own outcome value and a changed check constraint. |

**Please know before approving:** three friends of a flooder, or one person with three accounts, can now cancel every vote about
them by being faster than the third agreement. They can do it again each time, while the people who agreed wait 10 minutes. An
Admin finds the decliners' names in the audit log, but the app cannot tell a fair decline from an unfair one. An Admin can still
unsend the messages.

## Scope summary
- Ming, 2026-12-30: "thêm 1 nút từ chối mute"; asked what it does: "3 từ chối thì hủy vote". Whichever side reaches 3 first wins.
- `docs/spec-v1.md` PRE-08 *Vote to mute* (D275), lines 2242-2262: "Each person counts once"; "Members see counts, never who started
  or agreed"; "For 10 minutes after that, those who agreed to it (the starter included) cannot start another about that person in
  that room (409 `mute_vote_recent`)". These rules stay and are extended to declines.
- Out of scope: "Any other change of the vote, the mute or the 10-minute pause."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "Every member who may agree may decline instead; each person counts once, on one side. The person voted on can do neither." | `mute-decline.db.test.ts` › one side, both sides in parallel, target; `MuteVoteCards.test.tsx` |
| 2 | "Whichever side reaches 3 first decides: 3 agree mutes, 3 decline end the vote at once with no mute, also when votes arrive at the same time." | `mute-decline.db.test.ts` › third decline, third of both sides in parallel |
| 3 | "The card shows both counts and what the member chose; everyone in the room sees the vote end and why." | `MuteVoteCards.test.tsx`, `mute-view.test.ts` › declined; demo `state=vote&declines=2`, press Decline |
| 4 | "Declining is refused like agreeing (muted member, closed vote, other org, disabled room)." | `mute-decline.db.test.ts` › refusals; `routes.test.ts` |
| 5 | "Works by keyboard, screen reader and at 320 px. Members see counts, never names." | Render tests; keyboard pass in the demo; `vote-320.png`; DB test › no ids in the list answer |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm migrate:smoke`, `pnpm schema:check`,
`pnpm test:db`.

## Ming verification after merge
With four real accounts in one room: one starts a vote, three decline. The card goes, everyone reads "3 people declined", and the
person can still post.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261230110000_chat_mute_decline.sql` (new) | Table `chat_mute_decline` | See *Data model* | **Yes** |
| `db/migrations/README.md` | Entry after line 675 | Migration rules | no |
| `scripts/schema-check.mjs` 8767-8956 | New table in the expected names; four refusals and the cascade | It lists every `chat_mute%` constraint | no |
| `src/lib/chat/mute.ts` 1-29 | `declinedShowS: 15`; `declines`, `declined`, `declinedVotes` | List answer | no |
| `src/server/chat/mute-vote.ts` 61-147, 301-324 | `agree` becomes `cast` with a side; `declineMuteVote` | The rule | no |
| `src/server/chat/mute-state.ts` 36-57, 75-87 | Both counts, own side, votes just ended by declines | List answer | no |
| `src/app/api/rooms/[id]/chat/mute-votes/[voteId]/decline/route.ts` (new) | `POST`, a copy of `agree/route.ts` | API | no |
| `src/app/api/rooms/[id]/chat/mute-votes/routes.test.ts` | Decline beside agree in each case | R5 | no |
| `src/server/chat/mute-decline.db.test.ts` (new) | DB tests | R5 | no |
| `src/server/chat/mute-vote.db.test.ts` 148-171 | Two new fields in one exact answer | The answer grew | no |
| `src/lib/chat/mute-view.ts` 5-106, 111-115, 131-176 + `mute-view.test.ts` | Declined votes with a deadline; two kinds of news | UI state | no |
| `src/ui/checkin/chat-api.ts` 228-233 + `chat-api.test.ts` | `declineMuteVote` | Call | no |
| `src/ui/checkin/useChatMute.ts` | `onVote(voteId, side)` in place of `onAgree` | Shared send path | no |
| `src/ui/checkin/useChatPanel.ts` 81-83 | Declined lines in `layoutKey` | The list stays at its bottom | no |
| `src/ui/checkin/MuteVoteCards.tsx` 27-126, 146, 189-215 + `MuteVoteCards.test.tsx` | Two buttons, two counts, the ended line | AC 1, 3, 5 | no |
| `src/ui/copy/chat.ts` 71-108 | Copy below | D36 | no |
| `src/server/audit/audit.ts` 36-43 + `audit.test.ts` | `decliners` among the ids to name | Audit names | no |
| `src/ui/audit/audit-state.ts` 63-79, `src/ui/copy/audit.ts` + `audit-state.test.ts`, `AuditView.test.tsx` | One action label, one detail label | Audit names | no |
| `src/app/dev/chat-mute/ChatMuteDemo.tsx` | Declines, one more audit row | Screenshots | no |
| `docs/spec-v1.md` 165-167, 1430-1431, 2242-2262, change log; `work/decisions.md` | Text below; D277 | Spec is the source of truth | no |
| `work/tickets/SIM-311/screenshots/*` | Screenshots | CLAUDE.md, UI PRs | no |

## Data model / migration
`20261230100000_chat_mute.sql` is treated as applied and is not edited. One new table, no change to an existing one:

```sql
set local lock_timeout = '5s';

create table chat_mute_decline (
  org_id uuid not null,
  vote_id uuid not null,
  target_id uuid not null,               -- repeated so the check below can hold
  member_id uuid not null,
  created_at timestamptz not null,
  constraint chat_mute_decline_pkey primary key (org_id, vote_id, member_id),
  constraint chat_mute_decline_vote_fkey foreign key (org_id, vote_id, target_id)
    references chat_mute_vote (org_id, id, target_id) on delete cascade,
  constraint chat_mute_decline_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_mute_decline_not_self_check check (member_id <> target_id)
);
```

- **Why not a `side` column on `chat_mute_agree`:** the previous image counts every row of that table as an agreement, so a decline
  would help to mute the person. It never reads a new table.
- **Outcome: no new value, no constraint change.** Three declines set the existing `lapsed`, which already means "failed, those who
  agreed wait". The pause query stays as it is, and the previous image keeps the pause too. What tells a declined vote from one that ran
  out is its 3 rows in `chat_mute_decline`.
- **Length of the pause:** it is counted from `ends_at`, the end of the 60 seconds, which `chat_mute_vote_length_check` does not let
  us shorten. After an early end it is therefore up to 1 minute longer than 10 minutes. The spec text says so.
- **Previous image** during a rollout or after a rollback: it ignores declines and shows only agreements. A vote already ended by
  declines stays closed there. A person who declined could also agree through it, for as long as it runs; nothing breaks.
- **Clean-up:** the sweep and room deletion delete votes, and the declines go with them by cascade.
- Rollback: forward-only (R2); a later migration may drop the table.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/chat/mute-votes/[voteId]/decline` | none | 200 `{mute: ChatMuteState}`, `no-store` | as agree: 404 `not_found`; 409 `mute_vote_closed`; 422 `not_allowed`, `room_disabled`, `chat_muted`; 429 `too_many_mute_requests`; 503 `unavailable`; 401/403 from `withAuth` only | member |

`ChatMuteState` gains, and changes nothing else:
```ts
votes[]:        declines: number;   // of 3
                declined: boolean;  // the caller has declined
declinedVotes?: { id: string; target: { memberId: string; displayName: string }; endsInS: number }[];
```
- `count` and `voted` keep their meaning (agreements only). **Old tabs** ignore the new fields: they show agreements, and a vote
  ended by declines leaves their card with "The vote to mute Lan has ended."
- `declinedVotes` lists the room's votes that declines ended, until 15 s after their 60 seconds, so everyone's next refetch learns the
  reason. It is absent when empty. It is separate from `votes`, or an old tab would show an ended vote as open.
- A press on either side by someone who has already chosen answers 200 with the current state and writes nothing (G1). No new
  error code is needed, and the card then shows the real choice.
- Agree, decline and start share the limit of 30 requests a minute (`limitMuteVotes`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `mute-decline.db.test.ts` › a decline: `declines` 1, `declined` only for that member, `count` unchanged; a repeat writes nothing | AC 1 |
| › the first choice stays: agree then decline, decline then agree, the starter declines, a decliner starts again | AC 1, G1 |
| › one person sends agree and decline 5 times in parallel: one row on one side | AC 1 |
| › the third decline ends it: no mute row, outcome `lapsed`, the person can post, one audit row with starter and decliners | AC 2 |
| › 2 against 2, then the third of each side in parallel (run 10 times): exactly one side wins, the other gets 409 `mute_vote_closed`; never both a mute and a declined row | AC 2 |
| › pause after declines: those who agreed get `mute_vote_recent` until 10 minutes after the 60 seconds; a decliner and a new person start at once | G2 |
| › refusals: target, super-admin and deactivated caller `not_allowed`; muted member; ended, declined and muted vote; other org and other room 404; disabled room. Nothing written | AC 4 |
| › list: `declinedVotes` for everyone in the room up to 15 s after `ends_at`, not in another room; no voter ids or subs | AC 3, 5 |
| › signals: each decline signals its room only; a repeat signals nothing | Signals |
| › the sweep and deleting the room delete declines | Clean-up |
| `routes.test.ts` › decline: 401, 404, 503, 200, refusals; the 429 budget is shared by all three | Route |
| `mute-view.test.ts` › a declined line leaves at its deadline; an answer without the new fields reads as 0 declines and no line | State |
| › news: own decline with its count; a vote ended by declines about another person and about me; still "ended" when it ran out | AC 3 |
| `MuteVoteCards.test.tsx` › both counts, two buttons; after a choice one button that says it; busy on the pressed one only; no buttons for the target, a muted viewer or a super-admin; the ended line | AC 1, 3, 5 |
| `chat-api.test.ts` › `declineMuteVote`: path, method, refusal | Call |
| `audit.test.ts`, `audit-state.test.ts`, `AuditView.test.tsx` › decliners named, never cut; the label | Audit |
| `schema-check.mjs` 54 › names; second decline of one member, target's own, another target, another org's member refused; cascade | Migration |

The new DB file copies the small helpers it needs from `mute-vote.db.test.ts`.

## Approach
### 1. Server
`agree` becomes `cast(c, caller, memberId, voteId, side)`; `startMuteVote` calls it with `"agree"`. `agreeMuteVote` and `declineMuteVote` are
thin exports over one function.
1. `lockVoter`, unchanged: the caller's and the target's member rows by id, then the room.
2. Read the vote with `voted` and also `declined`. If either is true: return the state.
3. Muted caller, closed vote or muted target: refuse, in today's order.
4. Insert into the table of that side and count that table.
5. Below 3: `notifyRoom`. Third agreement: as today. Third decline: set `outcome = 'lapsed'`, write the audit row, `notifyRoom` for
   this room only, because nothing changes in other rooms.

**One side per person, and one winner.** Two tables cannot share a unique key, so the locks do it. Two requests of one person wait
for the same member row, and all votes about one target wait for the target's row. Each request therefore sees what the one before it
committed. No new lock and no new order; the comment in `rooms.ts` stays true. The deadlock retry (`inVoteTx`) covers `cast` too.

In `readMuteState`, read declines with subqueries and not with a second join, which would multiply the agreement count.

### 2. Audit
- A vote ended by declines writes one row: `chat.mute_vote.declined`, entity `member`, id = the person, meta
  `{voteId, roomId, startedBy, decliners}`. The actor is the third decliner.
- A single decline is not recorded, and neither are the declines of a vote that muted or ran out: the same rule as for agreements.
- The audit screen names the people as in the other mute rows: label "Mute vote ended by declines", detail "Declined: An, Binh, Chi"
  with the short ids. The action starts with `chat.mute`, so only `decliners` has to be added to the two lists of fields.

### 3. Card
| Viewer | Buttons |
|---|---|
| Has not chosen | **Agree** (filled) and **Decline** (tonal, border) |
| Sending | the pressed one `aria-busy`, both `aria-disabled` |
| Agreed or started | one button, `aria-disabled`, "You agreed" |
| Declined | one button, `aria-disabled`, "You declined" |
| The person, a muted member, a super-admin | none, as today; the counts show |

- Count line: "2 of 3 agree", "1 of 3 decline", "42 s left"; it wraps.
- **320 px:** the text first, then the buttons as two equal columns, each 44 px high, so the card is no taller than now. From `sm` they
  stand at the right end of the text. After a choice the one button takes the full row.
- **Order and focus:** Agree, then Decline. The pressed button stays the same element, so focus stays on it; the other one is
  removed. If the focused button leaves (vote over, or chosen in another tab), `useFocusHandOff` moves focus to the message list.
- **The end:** the card is replaced by one line in the same box, "Vote to mute **Lan** ended: 3 people declined", which leaves by itself.
  For the person: "The vote to mute you ended: 3 people declined".
- **State:** `agreeingId`, `agreeError` and `onAgree` become `voting: { id, side } | null`, `voteError` and `onVote(id, side)`. Refusals are
  handled as today; a closed vote is dropped and refetched, which brings the reason.

### 4. Announcements
Once each, in the existing status line: the own decline ("You declined. 1 of 3 decline."), and a vote ended by declines ("3 people
declined. The vote to mute Lan has ended." or "… to mute you has ended."). Another person's decline is not announced, like an
agreement.

### 5. Copy in `chatCopy.mute`
`decline`: "Decline"; `declined`: "You declined"; `declineCount(n)`: "{n} of 3 decline"; the texts of sections 3 and 4. Changed:
- `cannotAgree`: "You cannot vote while you are muted".
- `dialogBody` gains: "If 3 people decline first, the vote ends without a mute."

All numbers come from `MUTE_LIMITS`. The text of `mute_vote_recent` stays true and is not changed.

### 6. Spec text (D277, the next free number: D276 is the last in the spec and in `decisions.md`)
- New bullet after line 2246: "(D277) A member can decline instead of agreeing; the first choice counts and cannot be changed. The card
  shows both counts. Whichever side reaches 3 first decides: 3 declines end the vote at once without a mute, and the room sees why. The
  person voted on can do neither. Declining is refused like agreeing and shares the request limit."
- Line 2253: "A vote that does not reach 3 agreements ends by itself, or at once at 3 declines. Until 10 minutes after its 60 seconds,
  those who agreed to it …". Replace "so nobody can shield a flooder with a vote that fails" with "so one failed vote does not protect
  a flooder".
- Line 2258: "never who started, agreed or declined. The audit log keeps who started each vote, who agreed to each mute and who
  declined when declines ended a vote."
- Known limit: add "Three people together, or one person with three accounts, can also cancel every vote about someone by declining
  first."
- SYS-03, 1430-1431: a vote ended by declines is audited with its decliners; a single decline is not.
- §4: new row ChatMuteDecline (D277), like ChatMuteAgreement; in ChatMuteVote, `lapsed` covers "ran out or was declined".
- One change-log row and one row in `work/decisions.md`, with Ming's words, both choices and the known limit.

### 7. Demo and screenshots
Demo: `declines=<0-2>`, `state=declined` (the viewer declined), `state=ended` (the line), and a declined row in `audit=1`.

| File | URL and size |
|---|---|
| `vote-1280.png` | `state=vote&declines=1`, 1280 x 800 |
| `declined-1280.png` | `state=declined` |
| `ended-1280.png` | `state=vote&declines=2`, after Decline |
| `target-1280.png` | `state=target&declines=1` |
| `vote-390.png` | `state=vote&declines=1`, 390 x 844 |
| `vote-320.png`, `ended-320.png` | `long=1`, 320 x 568 |
| `audit-1280.png` | `audit=1` |

Rules: R1; R2 (new file, expand-only); R4; R5; R6 (every query and key has `org_id`); R7 (domain refusals only 404/409/422).

## Specialist input used
None. The ticket has the areas db and security: the review should include a pass on the migration and on the two-sided race.

## Assumptions
- SIM-309 to SIM-309.2 are merged but not released. If this ships in the same release, no image in production ever ran votes without
  declines, and the compatibility notes above only matter for `main`.
- No open ticket is known to touch these files. If another migration merges first with a later timestamp, rename this one so that
  it stays the last.
- D277 is free in this checkout; check it again at merge.

## Blocking questions
None. G1 and G2 have defaults; the ticket needs Ming's plan approval anyway (High path).

## Split proposal
None. Estimate: about 300 changed lines of product code, 60 for the demo and 350 of tests and schema checks, in one PR. The server
part alone would have no effect, and the card needs it.
