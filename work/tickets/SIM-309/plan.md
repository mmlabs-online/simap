Status: READY

# Plan — SIM-309: Vote to mute a member in the room chat for 15 minutes

## Choices for Ming
**Superseded in part (Ming 2026-12-30, "B"):** after a failed vote only those who agreed to it wait 10 minutes, not everyone. Wherever
this plan states the old rule, `docs/spec-v1.md` and D275 apply.

**Answered 2026-12-30** (ticket, *Notes / answers from Ming*): "G1: vote chỉ mở 60s / G5 không set tối đa". The plan is approved
with these two changes, the other defaults and all three slices. Recorded as D275 (text below).

| # | Question | Answer | Why |
|---|---|---|---|
| G1 | Does the person who starts the vote count? How long is a vote open? | **Yes, as the first of 3. A vote stays open 60 seconds** (Ming; was 5 minutes). | Two more people must agree within the minute. |
| G2 | Where does it apply? | **The vote is in the room where it started. The mute covers the chat of every room.** | Otherwise the muted person just changes room. |
| G3 | Can Managers and Admins be muted? | **Yes, everyone can. An Admin can end any mute early, also their own** (slice 3). A muted Admin can still unsend messages. | Changed from the starting idea "Admins cannot be muted". simap only knows a role for certain from that person's own sign-in; the stored copy can be old, and D127 forbids using it for permissions. Alternative: ask Identity for the role on every vote; if Identity does not answer, nobody can vote. |
| G4 | Do people see who voted? | **No, only "2 of 3 agree".** The audit log, which only Admins read, keeps who started every vote and who agreed to each mute. | Names invite payback and stop people from voting against a flooder. An Admin can still find people who misuse it. |
| G5 | What stops pestering? | **No maximum number of votes a member can start** (Ming; was 3 in 24 hours). After a vote that fails, nobody can start another about that person in that room for 10 minutes. | The pause does not apply after a mute, so three friends can mute someone again the moment a mute ends. See *Risks*. |
| G6 | What can a muted person still do? | **Read, unsend and use the rest of simap. They cannot post, start a vote or agree to one.** | Matches the request: chat only. |

D275 text for `work/decisions.md`: "Vote to mute in the room chat (PRE-08, SIM-309). (G1) The starter counts as the first of 3; a
vote stays open 60 seconds. (G2) The vote belongs to its room; the mute covers the chat of every room for 15 minutes. (G3)
Members of every tier can be muted; an Admin can end a mute early. (G4) Members see counts only; the audit log keeps who
started and who agreed. (G5) No maximum number of votes a member can start; after a failed vote, a 10-minute pause for that
person in that room. (G6) A muted member can read and unsend, but not post, start a vote or agree. Known limit: the same three
people can mute someone again as soon as a mute ends." Source: Ming 2026-12-30: "G1: vote chỉ mở 60s", "G5 không set tối đa".

### Risks
- **Three people can keep someone muted almost without a break.** Nothing pauses after a mute that succeeds: they can start and
  finish a new vote seconds after the old mute ends, up to about 4 mutes an hour, 96 a day, all day. One person with three
  accounts can do the same alone. An Admin can end the mute (slice 3), but the same three can start again at once. The lasting
  way out is that the Admin finds the names in the audit log and deals with the people or deactivates the extra accounts.
- **One person can pester alone, within the pause.** With no agreement, a vote runs 60 seconds and then pauses 10 minutes: at
  most one vote per 11 minutes about the same person in the same room (5 to 6 an hour). They can do this for every author in the
  room, and in every room.
- **Volume.** The bound is the same: one vote per author and room every 11 minutes, or one mute per person every 15 minutes.
  Example: 50 people who all wrote in one room allow 50 votes at once, about 270 an hour. Each writes one vote row, one or two
  agreement rows and one audit row, and sends one signal per start or agreement, each causing one chat refetch per open view of
  that room. Vote rows go after 7 days; **audit rows stay forever** (D38). Requests that are refused write nothing. This is well
  below what chat itself allows (20 messages a minute per member), so it is not a server problem.
- **60 seconds is short.** Only people who have this room's Chat tab open in that minute can take part. See *Approach* 7.

### Open points (not planned, no answer needed to start)
- If near-permanent muting happens in practice: also pause 10 minutes after a mute ends or an Admin ends it. A small
  change to the start check.
- If votes fail because nobody notices in time: a mark on the Chat tab label while a vote is open.

## Scope summary
- Ticket, Ming 2026-12-30: "thêm nút mute 15 phút trên kênh chat. Cho phép tất cả user bấm và hiện 1 cái vote nếu được 3
  người đồng ý user đó sẽ bị mute chat 15phut".
- PRE-08 today: "Every member of the org (every tier) reads and posts in every open room's channel" and "Only deletions are
  audited". SYS-03: "Every change writes an audit row in the same transaction". All three are amended below.
- PRE-08 *Security check* (D272): the token is checked "after validating the post and before the transaction".
- D127, CLAUDE.md R6: `members.tier` "is never read for authorization". This is the reason for G3.

The whole feature is larger than one cycle, see *Split proposal*. **This plan details slice 1 (database, server, API) and
outlines slices 2 (UI) and 3 (Admin ends a mute early).**

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Every member can start a vote on another member's message; nobody can start or join one on themselves | Slice 1: `mute-vote.db.test.ts › start`, `› self`. Button: slice 2 |
| 2 | The vote shows with target, count out of 3 and an agree button; each person counts once | Slice 1: `› list state`, `› each person counts once`. Card: slice 2 |
| 3 | The third agreement mutes for exactly 15 minutes, once, also in parallel | `› parallel agreements`; schema check 54 (length, primary key) |
| 4 | While muted, every text and image post is refused with 422 `chat_muted`; reading and unsend work | `› posts while muted`; both route tests |
| 5 | The muted person sees it and when it ends, and can post after 15 minutes without a reload | Slice 1: `› boundaries` and `mine` in the list. Composer: slice 2 |
| 6 | A vote short of 3 ends by itself; repeated votes cannot pester | `› lapse`, `› pause`. By Ming's G5 answer the 10-minute pause is the only limit |
| 7 | Another org's member, room or vote answers 404 | `› org scope` |

## Ming verification after merge
- After slice 2, on production with three accounts: vote within 60 seconds, mute, and the composer coming back after 15 minutes.
- Release slices 1 and 2 together. With slice 1 alone the vote exists only for someone calling the API, and nobody sees it.

## Files to create / modify
Slice 1:

| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261230100000_chat_mute.sql` | new | tables below; follows `20261229140000`, the last file | **Yes** |
| `db/migrations/README.md` | entry | every migration has one | no |
| `scripts/schema-check.mjs` | new section `54 chat mute`, after 53 (line 8626) | constraints on the real schema | no |
| `src/lib/chat/mute.ts` + `mute.test.ts` | new | constants (3 people, 60 s, 15 min, 10 min pause), `secondsLeft`, DTO types | no |
| `src/lib/validate/chat.ts` + `chat.test.ts` | `parseMuteVoteStart`, modelled on `parseMarkRead` | body `{messageId}`, exact keys, `isMessageId` | no |
| `src/lib/chat/types.ts` | `ChatListResponse.mute?: ChatMuteState` | list answer; optional, so either side can be older | no |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | four codes and texts | typecheck requires a text per code | no |
| `src/server/chat/mute-state.ts` | new: `isMuted`, `readMuteState` | imports nothing from `chat.ts`, so there is no import cycle | no |
| `src/server/chat/mute-vote.ts` | new: `startMuteVote`, `agreeMuteVote` | the transactions; uses `inTx`, `refusal`, `Abort` of `chat.ts` | no |
| `src/server/chat/chat.ts` | `Refusal` codes (26-39); mute check after line 167; `mute` in the list answer (315-327) | authoritative refusal; list | no |
| `src/server/chat/images.ts` | mute check after line 89, before `lockRoom` and the replay | authoritative refusal | no |
| `src/server/realtime/notify.ts` | `notifyRooms(c, scope, roomIds, kind)`: one statement over `unnest($3::text[])` | tells all rooms about a mute | no |
| `src/app/api/rooms/[id]/chat/route.ts`, `.../chat/images/route.ts` | `isMuted` before `checkChatPost` (lines 49 and 35) | no token or Cloudflare call for a muted post | no |
| `src/app/api/rooms/[id]/chat/mute-votes/route.ts`, `.../mute-votes/[voteId]/agree/route.ts` | new POST handlers | API | no |
| `src/app/api/rooms/[id]/chat/route.test.ts`, `.../images/route.test.ts` | mock `@/server/chat/mute-state` (their pool is `{}`), new cases | they would fail otherwise | no |
| `src/app/api/rooms/[id]/chat/mute-votes/routes.test.ts`, `src/server/chat/mute-vote.db.test.ts` | new | tests | no |
| `src/server/rooms/rooms.ts` (302-316) | comment only: lock order of mute votes | the shared lock-order note lives there | no |
| `docs/spec-v1.md` | text below | spec is the source of truth | no |

`work/decisions.md` (D275) is written by the orchestrator on `main`.

Slice 2 (UI): `src/ui/checkin/{MuteVoteButton,MuteVoteDialog,MuteVoteCards}.tsx` and `useChatMute.ts` (new);
`RoomChat.tsx`, `ChatComposer.tsx`, `useChatPanel.ts`, `useRoomChat.ts`, `chat-api.ts`, `CheckinPage.tsx`;
`src/lib/chat/composer.ts`; `src/ui/copy/chat.ts`; `src/lib/icons.ts` only if a new icon is chosen; `/dev/chat-mute`; tests.
Slice 3 (Admin): `src/app/api/chat/mutes/[memberId]/route.ts`, `src/server/chat/mute-end.ts`, an "End mute" button in
`MuteVoteCards.tsx`, labels in `src/ui/copy/audit.ts`; tests.

## Data model / migration
`20261230100000_chat_mute.sql`, starting with `set local lock_timeout = '5s'`. Three new tables; no existing table changes.

```sql
create table chat_mute_vote (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  room_id uuid not null,
  target_id uuid not null,
  started_by uuid not null,
  created_at timestamptz not null,
  ends_at timestamptz not null,
  outcome text null,                     -- null = open, or lapsed and not yet marked
  constraint chat_mute_vote_pkey primary key (org_id, id),
  constraint chat_mute_vote_target_key unique (org_id, id, target_id),
  constraint chat_mute_vote_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade,
  constraint chat_mute_vote_target_fkey foreign key (org_id, target_id) references members (org_id, id),
  constraint chat_mute_vote_starter_fkey foreign key (org_id, started_by) references members (org_id, id),
  constraint chat_mute_vote_not_self_check check (started_by <> target_id),
  constraint chat_mute_vote_length_check check (ends_at - created_at = interval '60 seconds'),
  constraint chat_mute_vote_outcome_check check (outcome in ('muted', 'lapsed', 'cancelled'))
);
create unique index chat_mute_vote_open_key on chat_mute_vote (org_id, room_id, target_id) where outcome is null;
-- The 10-minute pause; its org_id prefix also serves the sweep.
create index chat_mute_vote_recent_idx on chat_mute_vote (org_id, room_id, target_id, ends_at);

create table chat_mute_agree (
  org_id uuid not null,
  vote_id uuid not null,
  target_id uuid not null,               -- repeated so the check below can hold
  member_id uuid not null,
  created_at timestamptz not null,
  constraint chat_mute_agree_pkey primary key (org_id, vote_id, member_id),
  constraint chat_mute_agree_vote_fkey foreign key (org_id, vote_id, target_id)
    references chat_mute_vote (org_id, id, target_id) on delete cascade,
  constraint chat_mute_agree_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_mute_agree_not_self_check check (member_id <> target_id)
);

create table chat_mute (                 -- at most one row per member
  org_id uuid not null,
  member_id uuid not null,
  room_id uuid not null,                 -- where the vote was; no FK, so deleting the room does not lift the mute
  vote_id uuid not null,                 -- no FK, votes are swept
  started_at timestamptz not null,
  ends_at timestamptz not null,
  constraint chat_mute_pkey primary key (org_id, member_id),
  constraint chat_mute_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_mute_length_check check (ends_at - started_at = interval '15 minutes')
);
```

- **Guarantees under parallel requests.** One person, one vote: `chat_mute_agree_pkey`. One open vote per person and room:
  `chat_mute_vote_open_key`. One mute per person: `chat_mute_pkey`. The service also locks the target's row, so these are
  a backstop and users never see a 23505.
- **One open vote per person and room**, not per person: otherwise a friend could open a vote in an empty room and shield a
  flooder everywhere else. When a mute lands, that person's open votes in other rooms become `cancelled`.
- **Retention without cron.** Each new vote deletes, in its transaction, up to 100 of the org's votes older than 7 days
  (agreements cascade) and up to 100 mutes that ended over a day ago. Same pattern as `sweepRoom`: `materialized`,
  `for update skip locked`. A start adds one vote and can delete 100, so the sweep keeps up without a start limit. As with chat, an org that starts no more votes keeps its last rows.
- **Expand-only (R2).** The previous image ignores the tables, so after a rollback mutes are not enforced and nothing breaks.
  No downgrade; a later migration may drop the tables.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/chat/mute-votes` | `{messageId}` | 200 `{mute: ChatMuteState}` | 400 `invalid_request`; 404 `not_found`; 422 `not_allowed`, `room_disabled`, `chat_muted`; 409 `already_muted`, `mute_vote_recent` | any member |
| POST | `/api/rooms/[id]/chat/mute-votes/[voteId]/agree` | none | 200 `{mute: ChatMuteState}` | 404 `not_found`; 422 `not_allowed`, `room_disabled`, `chat_muted`; 409 `mute_vote_closed` | any member |
| GET | `/api/rooms/[id]/chat` | unchanged | gains `mute` (absent on `before` pages) | unchanged | unchanged |
| POST | `/api/rooms/[id]/chat`, `.../chat/images` | unchanged | unchanged | gains 422 `chat_muted` | unchanged |
| DELETE (slice 3) | `/api/chat/mutes/[memberId]` | none | 200 `{}`, also when not muted | 404 `not_found` | Admin, by `withAuth` |

```ts
type ChatMuteState = {
  votes: { id: string; target: { memberId: string; displayName: string }; count: number; voted: boolean; endsInS: number }[];
  muted: { memberId: string; displayName: string; endsAt: string; endsInS: number }[];
  mine: { endsAt: string; endsInS: number } | null;
};
```
- `votes`: open votes of this room about active members. `muted`: mutes voted in this room; an Admin gets the whole org's.
  `mine`: the caller's own mute, in every room. No answer contains the starter's or voters' names or ids.
- The request names a **message**, not a member. The server takes the author from that room's messages of the last 7 days, so
  nobody can start a vote about someone who has not written there. An unsent message still counts.
- Super-admin grant (no member row): 422 `not_allowed`, as for a post.
- `canPost` stays true while muted. Setting it to false would make open tabs say "Check in to this room to chat".

Texts for `src/ui/copy/api.ts`:

| Code | Text |
|---|---|
| `chat_muted` | You are muted in chat for now. You can still read messages. |
| `already_muted` | This person is already muted. |
| `mute_vote_closed` | This vote has ended. |
| `mute_vote_recent` | A vote about this person just ended. Wait 10 minutes before starting another. |
## Tests to write
| Test (file › name) | Covers |
|---|---|
| `mute.test.ts › secondsLeft` | rounds up, 0 at and after the end || `chat.test.ts › parseMuteVoteStart` | missing, number, `0`, too big, extra key |
| `mute-vote.db.test.ts › start` | count 1, `voted` true for the starter only, one audit row; works on an unsent message |
| `› self` | start on an own message and agreeing to a vote on oneself: 422 `not_allowed`, nothing written |
| `› each person counts once` | same person again, also 5 in parallel: 200, count unchanged |
| `› parallel starts` | two people start at once: one vote, count 2 |
| `› parallel agreements` | 2 agreements, then 4 at once: one `chat_mute` row, one `chat.mute` audit row, exactly 15 minutes |
| `› opposite votes in parallel` | A about B and B about A, 20 rounds, no 40P01 |
| `› post racing the third agreement` | hold the target's row: a post waiting behind it is refused once the mute commits |
| `› posts while muted` | text and image refused in two rooms, also an image replay; no row written; list, read marks and unsend work |
| `› boundaries` | refused 1 ms before the end, accepted at the end; an agreement 1 ms before 60 s counts, at exactly 60 s it is 409 |
| `› lapse` | lapsed vote leaves the list; its row is marked `lapsed` by the next start |
| `› pause` | after a failed vote: 409 until 10 minutes after its end, for any starter; allowed at 10 minutes, about another person and in another room; no pause after a mute ends or for a `cancelled` vote |
| `› no maximum` | one member starts 5 votes about 5 authors in a row: all accepted |
| `› muted voter` | a muted member cannot start or agree: 422 `chat_muted` |
| `› open votes in two rooms` | a mute from one cancels the other |
| `› org scope` | other org's room, message and vote: 404, no row |
| `› inactive target, disabled room, deleted room` | 422 `not_allowed`; 422 `room_disabled`; delete removes votes and keeps the mute |
| `› list state` | `muted` for a member in this room, in another room, and for an Admin; no voter ids anywhere in the JSON |
| `› signals` | a start signals its room; a mute signals each enabled room once |
| `› sweep` | 7-day and 100-row bounds; other orgs untouched |
| `chat/route.test.ts`, `images/route.test.ts › muted` | 422 `chat_muted`; `verifyChatToken` and the post service not called; the same token still works afterwards |
| `mute-votes/routes.test.ts` | guard mark, 400/404/503, code mapping, never 401/403 from the handler |
| `schema-check.mjs` section 54 | every named constraint, cross-org keys, cascade, primary keys |

Slice 2 tests: composer mode `muted`; the composer returns at the deadline with a fake timer; draft and image are kept; a
wrong browser clock; no button on own messages, for a super-admin, or while a vote or mute of that person is shown; card
states, seconds counting down and the card gone at 0 with a fake timer; a 409 `mute_vote_closed` on Agree drops the card and
refetches; more than two cards; an answer without `mute`. Screenshots at desktop width and 390 px: dialog, vote card, muted composer.

## Approach
Slice 1:
1. Migration, README entry, schema check (R2). Then the pure module and validator with their tests.
2. `isMuted(db, scope, sub, now)`: a row in `chat_mute` for that sub with `ends_at > now`.
3. **Posts.** After body validation both routes call `isMuted`, skipped for the super-admin grant, and answer 422
   `chat_muted` before `checkChatPost`: no token is claimed, no Cloudflare call is made and the 30-checks limit is untouched.
   The same check runs again in the transaction, after the own member row is locked and the room and member checks pass.
   That one is authoritative. For images it comes before the replay lookup, so a muted re-send is refused too; the stored
   image is already in the chat, and the same request id replays normally once the mute ends.
4. **Start** (`inTx`): read the message's author in that room without a lock (404) → lock own and target member rows in one
   statement, `order by id for no key update` → room `for share` (404, `room_disabled`) → own row missing, self, or target not
   active: `not_allowed` → caller muted → target muted → open vote exists: treat this as an agreement (step 5) → mark a lapsed
   open row → 10-minute pause (a `lapsed` vote with `ends_at > now - 10 min`) → insert the vote and the starter's agreement → audit → `notifyRoom(…, "chat")` →
   sweep.
5. **Agree**: read the vote's target without a lock (404) → same locks → `not_allowed` checks → already agreed: 200, nothing
   written → caller muted → vote closed or past `ends_at`: 409 → insert the agreement → count. Below 3: signal the room. At 3:
   set `muted`, cancel the target's other open votes, upsert `chat_mute` only over an ended row, audit, signal all rooms.
6. **Lock order**: member rows by id → room `for share` → vote rows → mute row. This is the chat order with a second member
   row, as pet battles already do. It needs no per-room chat lock. A post holds only its own member row `for no key update`, so
   it runs either wholly before or wholly after the third agreement. `deactivateMember` (member `for update`, then rooms) and
   `disableRoom` (member `for key share`, then the room) take locks in the same direction.
7. **Reaching other browsers.** Reuse the `chat` signal; no new kind, so open tabs already react to it. A start or an agreement
   signals the vote's room. A mute signals every enabled room of the org once, so the muted person's composer changes wherever
   they are. That costs one chat refetch per open check-in view, at most once per person every 15 minutes. A lapse sends
   nothing; browsers drop the card from `endsInS`. What a 60-second vote means for each browser:
   - Stream up: the vote shows within about a second.
   - Stream down, Chat tab open: the 4 s poll (5 s after a failure) shows it with about 55 seconds left.
   - Stream down, Online tab open: the poll runs every 45 to 60 s, so the vote may be missed. Opening the Chat tab refetches
     at once.
   - Hidden browser tab: stream and polls are paused (PRE-08), so the vote is missed unless the person returns within the
     minute; on return the chat refetches and shows the true seconds left. No push and no bell is added.
   - None of this weakens a mute: the server refuses the posts whatever the browser has seen.
8. **Clocks.** The server decides with its own clock. Browsers get seconds left and add them to their own time on receipt, so a
   wrong computer clock does not matter; the shown end time comes from `endsAt` in UTC+7. A browser never unlocks early:
   seconds are rounded up and the network delay is added on top. For a vote this means the card can outlive it by a second or
   two; an Agree pressed then gets 409 `mute_vote_closed`, and the browser drops the card and refetches.
9. **Audit (SYS-03).** `chat.mute_vote.start`: entity `member`, id = target, meta `{voteId, roomId}`. `chat.mute`: same entity,
   actor = the third person, meta `{voteId, roomId, startedBy, voters, endsAt}` with ids only. Slice 3 adds `chat.mute.end`.
   Agreements to a vote that fails are not audited.
10. **R7**: domain refusals of the vote routes are 404/409/422, and auth codes come only from `withAuth`. A repeated start or agree is
    harmless, so the single `apiFetch` re-send is safe. **R6**: every query goes through `orgQuery`.

Member and room changes: a deactivated target's vote leaves the list and cannot be agreed to; agreements already given by
someone later deactivated still count; a reactivated member is still muted until the 15 minutes end. A disabled room refuses
votes and its open vote lapses. Deleting a room deletes its votes; a running mute stays.

Slice 2 (UI):
- **Button**: a small icon with a 44 px touch target (as `GiftButton` inline) after the name on each group of another person's
  messages, always visible, so it works on a phone. Icon `volume_off`, already bundled. Label "Start a vote to mute <name>".
- **Dialog**: "Mute <name> in chat?" / "If 3 people agree within 60 seconds, <name> cannot post in any room's chat for 15
  minutes. You count as the first. Other members do not see who voted. Admins can." Buttons "Start vote", "Cancel".
- **Card** between the messages and the composer, not in the scrolling list: "Mute <name> for 15 minutes?", "2 of 3 agree",
  "42 s left" counting down each second, "Agree" (one press, no confirm) or the text "You agreed". The target sees "People are voting to mute you in chat" and no button. After the
  mute: "<name> is muted in chat until 14:32". At most two cards tall, then the area scrolls.
- **Muted composer**: new mode `muted`. The field is read-only rather than disabled, so focus stays; Send, emoji and image
  drop are off; draft and image are kept. Text: "You are muted in chat until 14:32 (12 min left). You can still read messages."
  At the deadline it opens again and refetches. A `chat_muted` answer to a post also refetches.
- **Accessibility**: the existing polite status region announces a new vote with its 60 seconds, a mute and the end of the own
  mute, never each second (the countdown is `aria-hidden`). Nothing is shown by colour alone. After Agree, focus stays on the card.

Slice 3 (Admin): delete the `chat_mute` row under the target's member lock, audit, signal all rooms; the button appears in the
`muted` list, which for an Admin covers the whole org.

**Rollout with open tabs.** Old tabs ignore `mute`. If muted, their post is refused and they show "Something went wrong. Try
again in a moment." until reloaded. They see no votes and cannot vote.

### Spec text (slice 1, `docs/spec-v1.md`)
New block in PRE-08, after *Images*:

> *Vote to mute* (D275; Ming, 2026-12-30: "nếu được 3 người đồng ý user đó sẽ bị mute chat 15phut", "vote chỉ mở 60s",
> "không set tối đa")
> - [ ] Any member can start a vote to mute the author of a message in a room's chat, never themselves. The starter counts as
>   the first of 3. The vote belongs to that room, is open for 60 seconds and shows the person, the count out of 3 and an agree
>   button. Each person counts once. One open vote per person and room; starting again there is an agreement.
> - [ ] The third agreement mutes the person for 15 minutes in the chat of every room. The server refuses their text and image
>   posts with 422 `chat_muted`, before the security check, so no token is used. They can read, unsend and use everything else in
>   simap; they cannot start or agree to a vote. They see that they are muted and until when. The mute ends by itself.
> - [ ] Members of every tier can be muted: another member's role is not known reliably (D127). An Admin can end a mute early.
> - [ ] A vote that does not reach 3 ends by itself. For 10 minutes after that nobody can start another about that person
>   in that room (409 `mute_vote_recent`). There is no maximum number of votes a member can start, and no pause after a mute.
> - [ ] Members see counts, never who started or agreed. The audit log keeps who started each vote and who agreed to each mute.
> - [ ] Votes are kept 7 days and deleted when a later vote starts (bounded, no cron). Deleting a room deletes its votes, not a
>   running mute. Another org's room, message or vote is 404 (R6).
> - Known limit: three people acting together, or one person with three accounts, can mute anyone, and again as
>   soon as a mute ends. A vote reaches only people who have the room's chat open during its 60 seconds.

Amendments:
- PRE-08 *Channel and access*, second bullet: add "A member muted by vote (D275) cannot post until the mute ends."
- PRE-08 "Only deletions are audited": becomes "Of messages, only deletions are audited"; add "Mute votes: see *Vote to mute*."
- SYS-03, after the chat exception: "Starting a mute vote, a mute and its early end are audited; a single agreement is not, and
  the mute's row lists who agreed (D275)."
- §4: rows for ChatMuteVote, ChatMuteAgreement and ChatMute, as in *Data model*.
- §12: a change log row for D275 and SIM-309.

## Specialist input used
None (no consult files). Database, API, UI, UX and security are covered above.

## Assumptions
- SIM-305 (the security check) is on `main`; the code read for this plan contains it.
- Votes need no Cloudflare check: only members can call the API, and each member counts once per vote. A script holding three
  members' sign-ins could vote; that is the known limit under *Risks*.
- Overlap: SIM-306 is merged. SIM-307 (BACKLOG) edits `chat-api.ts` and `useChatPanel.ts`, as slice 2 does: do not build them
  at once. Whichever comes second hides or disables the quick lines while the member is muted. SIM-308 (DONE) edits
  `docs/spec-v1.md`: expect a small rebase in the change log.
- No other open batch may build a migration at the same time (`loop.config.md`).
- Not checked: how the audit screen shows the member ids in `meta`. Slice 3 checks it and shows names if they appear as raw ids.

## Blocking questions
None. G1 to G6 were answered on 2026-12-30.

## Split proposal
Size is L. Three slices, in this order:

| Slice | Content | Size | Risk |
|---|---|---|---|
| **SIM-309 (this plan, first)** | Migration, vote and mute on the server, refusal of posts, list state, spec | M; an estimated 400 product lines plus tests, over the size guide | **High** (migration) |
| SIM-309.1 | Button, dialog, vote card, muted composer, demo page, screenshots | M | no High path |
| SIM-309.2 | An Admin ends a mute early; audit labels | S | no High path |

Slice 1 stays in one piece because its tables, votes and refusal can only be tested together. It changes nothing on screen.
Release it with SIM-309.1. Release SIM-309.2 with them or soon after: without a start limit, wrong or repeated
mutes are more likely, and until then nobody can end one early.
