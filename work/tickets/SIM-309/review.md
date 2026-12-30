# SIM-309 review

## Attempt 1 — 2026-12-30
Verdict: REWORK

Slice 1 only (database, server, API, spec). One 🟡 issue with a small fix; no 🔴 blocker.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 3076 files, no violations.
- `pnpm test` — exit 0; 13533 passed, 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` (Postgres 17) — exit 0; 120 files, 2140 tests passed.
- `pnpm migrate` — up to date; `pnpm schema:check` — exit 0, section 54 all pass.
- All agree with impl-log.md.

### Acceptance criteria
Test names are in `src/server/chat/mute-vote.db.test.ts` unless noted.
- [x] 1 Start on another member; never on oneself — `start`, `self`. Button: slice 2.
- [x] 2 Target, count, each person once — `each person counts once`, `list state`. Card: slice 2.
- [ ] 3 The third agreement mutes for exactly 15 minutes, once, also in parallel — `parallel agreements` and schema check 54
  pass, but the third agreement fails with an unhandled error when it overlaps a member sync, see Issue 1.
- [x] 4 Text and image refused with 422 `chat_muted`; reading and unsend work — `posts while muted`, `a post racing the third
  agreement`, `muted` in both route tests.
- [x] 5 `mine` in the list; posting works at exactly 15 minutes — `list state`, `boundaries`. Composer: slice 2.
- [x] 6 Lapse and pause — `lapse`, `pause`, `no pause after a mute ends or for a cancelled vote`, `no maximum`.
- [x] 7 Another org's room, message or vote is 404 — `org scope`.

Ming verification after merge (not reviewed; the PR carries it): on production with three accounts after slice 2, vote within
60 seconds, mute, composer back after 15 minutes. Release slices 1 and 2 together.

### Issues
#### Issue 1 — 🟡 should-fix — concurrency (deadlock with the member sync)
- **Where**: `src/server/chat/mute-vote.ts`, `startMuteVote` and `agreeMuteVote` (`inTx`), `lockVoter`; other side
  `src/server/identity/sync.ts:122-124`.
- **Expected**: a vote that meets a member sync succeeds or gets a domain answer. The repo already knows this hazard: "the
  member sync locks members in no order" (`src/server/pet-battle/tx.ts`). Pet battle, tug and xì dách retry on 40P01 through
  `withBattleTx`, covered by `challenge.db.test.ts:518`.
- **Actual**: a vote now locks two member rows in id order, while the sync locks every member `for update` without `order by`.
  `inTx` does not retry, so Postgres can abort the vote with 40P01 and the caller gets an unhandled server error.
  Reproduced against `agreeMuteVote`: another transaction holds the target, the third agreement holds the voter and waits,
  then the other transaction locks the voter. Result: error `40P01`, `chat_mute` has 0 rows. Rare (the sync is short: daily,
  or started by hand) and pressing again works, but a lost third agreement can let a 60-second vote lapse and start the
  10-minute pause.
- **Fix instruction**: in `mute-vote.ts` run both transactions through `withBattleTx` (`@/server/pet-battle/tx`), keeping the
  `Abort` to refusal mapping of `inTx`, e.g. a local helper `inVoteTx`. A repeat is safe: all writes and `pg_notify` roll back.
  Do not change `inTx` for the other chat paths; they lock one member row. Add a DB test modelled on
  `challenge.db.test.ts:518`: the opposite lock order aborts one attempt, and the third agreement still gives one mute, one
  `chat.mute` audit row and 3 agreements. Add the retry to the SIM-309 lock-order note in `src/server/rooms/rooms.ts`.

### Reviewed closely, no defect found
- **Other lock paths**: gifts, kudos, tug and xì dách lock the caller `for no key update` and others `for key share`, which does
  not conflict. Pet battle accept, event hold, group delete and seat requests lock several members by id. Deactivation goes
  member, then rooms. Room disable, delete, layout save and resize hold the room `for update` and take at most
  `for key share` on members. Room delete against the `cancelled` update waits in one direction only.
- **Clock and boundaries**: the app server's clock, as the rest of chat, taken before the locks. "Open" is `ends_at > now` and
  "lapsed" `ends_at <= now`, so no gap. Tested at 60 s, 15 min and the 10 min pause, each also 1 ms before.
- **Mute during a post**: the check runs after the post holds its own member row, as a new statement, so it sees a
  committed mute. The route's first check only saves the token.
- **Image replay**: refused while muted, before the replay lookup; replays normally afterwards.
- **Sweeps and cascade**: bounded, `skip locked`, org-scoped. Deleting a room deletes its votes and keeps the mute.
- **Chat poll cost**: two more queries per list call, none on `before` pages. With 40,000 closed votes in one room, the vote
  query used the partial index `chat_mute_vote_open_key`: 1 buffer, 0.05 ms. The mute query reads at most one row per member
  of the org through the primary key prefix (by reading, not measured).
- **Deviations**: all three accepted. Agree answering 409 for an already muted target covers a late request; leaving lapsed
  votes unmarked by a mute keeps their pause correct; the changed race test fixes the order of the two requests.
- **Scope**: every changed file is in the plan. The migration is the only High path and the plan names it.

### Rules (CLAUDE.md)
No violations found (R1, R2, R4, R5, R6, R7 checked).

### Blockers from review agents
None recorded here; the orchestrator adds `security-review.md` findings.

### Nits (do not block)
- 💭 No test reaches `vote.target_muted` in `agree` (deviation 1): in `parallel agreements` the vote is already closed by its
  outcome.

### Follow-ups (out of scope)
- `src/server/identity/sync.ts:124`: adding `order by id` would remove this hazard for every path that locks members by id.
- The spec says an Admin can end a mute early; that is only true after slice 3 (SIM-309.2).

## Attempt 2 — 2026-12-30
Verdict: PASS

Slice 1 only, on the branch rebased onto `origin/main`. The rebase left the attempt 1 commit unchanged (`git range-diff`).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 3077 files, no violations.
- `pnpm test` — exit 0; 13534 passed, 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` — exit 0; 120 files, 2144 tests passed.
- `pnpm migrate` — up to date; `pnpm schema:check` — exit 0.
- All agree with impl-log.md. The migration is still the last file in `db/migrations`.

### Acceptance criteria
- [x] 1, 2, 4, 5, 6, 7 (server part) — evidence as in attempt 1; the same tests pass again.
- [x] 3 The third agreement mutes for exactly 15 minutes, once, also in parallel — `parallel agreements`, and now `deadlock with
  a lock in no order (member sync): the retry still mutes, once`.
- Button, vote card and muted composer: slice 2.

Ming verification after merge (not reviewed; the PR carries it): on production with three accounts after slice 2, vote within
60 seconds, mute, composer back after 15 minutes. Release slices 1 and 2 together.

### Issues
None.

### What was verified
- **Attempt 1, issue 1: fixed.** The attempt 1 reproduction, run again against `agreeMuteVote`, now returns 200 state and writes
  one mute (it gave `40P01` and no mute before).
- **The retry is safe.** Each attempt is a new transaction; the message or vote, the members, the room and all counts are read
  again under new locks. All side effects are SQL in that transaction (audit and `pg_notify` too), so they roll back. Only the
  request's inputs and its `now` are reused: a retry judges the vote at the time the person pressed, and a mute that landed
  meanwhile is still seen. A refusal is not retried; other errors still surface.
- **Request limiter.** Runs after auth and validation and before any database work. 30 a minute per org and member, shared by
  both routes, in its own instance, so chat posts keep their budget. A refused request is not counted. At most 30 timestamps
  per active member, idle members removed each minute. Answers 429 with `Retry-After`, never 401/403 (R7).
- **Inactive caller**: refused 422 `not_allowed` under the member lock, nothing written; tested for start and agree.
- **Disabled room**: its votes leave the list; tested. The added join is on the one room by key.
- **Spec**: an Admin ending a mute early is now worded as coming with SIM-309.2, in PRE-08 and SYS-03. The request limit is
  stated as a limit on requests, not votes, which keeps Ming's G5 answer.
- **Scope**: `src/server/chat/mute-limit.ts` is the only out-of-plan file and is justified in impl-log.md.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None. `security-review.md` #2 to #4 are fixed. #1 (who the 10-minute pause applies to) waits for Ming and is not a defect of
this attempt; the PR should name it as open.

### Nits (do not block)
- 💭 `mute-limit.ts` takes its 30 a minute from `createCheckLimiter` in `post-check.ts`: changing the limit for chat posts would
  silently change this one and the spec text. The route test would catch it.

### Follow-ups (out of scope)
- `src/server/identity/sync.ts`: `order by id` on the member lock.
- The two post transactions do not check that the caller is active (security review, older than this ticket).

## Attempt 3 — 2026-12-30
Verdict: PASS

Slice 1, after Ming's answer "B": only those who agreed to a failed vote, the starter included, wait 10 minutes to start another
about that person in that room. Not a rework of a defect. Reviewed at `189bd742` (SIM-307 merged in, D275 added).

### Checks (run by the orchestrator in this checkout; reviewer read the logs, did not re-run)
- `format:check`, `typecheck`, `build` — exit 0; `check:layers` — exit 0, 3083 files, no violations.
- `pnpm test` — exit 0; 13566 passed, 7 skipped.
- `pnpm test:db` — exit 0; 120 files, 2145 tests passed.
- `pnpm migrate` — up to date; `pnpm schema:check` — exit 0, no failed line.

### Acceptance criteria
- [x] 1 to 5 and 7 (server part) — unchanged since attempt 2; the same tests are in the passing `test:db` run.
- [x] 6 A failed vote ends by itself and repeated votes are limited as Ming chose — `lapse`; `pause: 10 minutes after a failed
  vote, only for those who agreed to it, that person and room`; `pause: anyone else starts again at once, and those who wait
  can still agree`; `no pause after a mute ends or for a cancelled vote`.
- Button, vote card and muted composer: slice 2. Ming's check after merge: as in attempt 2.

### Issues
None.

### What was verified
- **Pause query** (`src/server/chat/mute-vote.ts:255-266`): refuses only when the caller has an agreement on a `lapsed` vote about
  the target in this room that ended less than 10 minutes ago. The starter counts because a start writes their agreement. It
  looks at every such vote, not only the latest, so a newer vote by someone else does not free an earlier voter. It is scoped
  by org in both parts and runs under the member locks. Agreements live as long as their vote (7 days), so none is missing.
- **Starting while a vote is open** is still an agreement, checked before the pause, so those who wait can still agree.
- **Tests**: starter and second voter refused at the end and 1 ms before 10 minutes, allowed at 10 minutes, about another person
  and in another room; a third member starts at once, which the old query would have refused.
- **Spec and D275**: PRE-08, the change log row and `work/decisions.md` state rule B and agree with the code.
- **Merge**: the conflict in the spec change log kept both rows; D275 is the only change to `work/decisions.md`; no conflict
  markers left; the migration is still the last one.
- **Old rule**: gone from spec, decisions, code and tests. It remains only in `plan.md`, see the first nit.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None. `security-review.md` #1 is now fixed; #2 to #4 were fixed in attempt 2.

### Nits (do not block)
- 💭 `plan.md` still states the old rule: G5 row, its D275 draft, *Risks* ("one vote per 11 minutes"), the `› pause` test row and
  the spec draft. Only `ticket.md` says it is superseded. One line under *Choices for Ming* in `plan.md` would do.
- 💭 `src/lib/chat/mute.ts:9`: the `pauseMin` comment does not say who waits. "For those who agreed to it" would complete it.
- 💭 `src/ui/copy/api.ts` `mute_vote_recent` is still true for the person who sees it, but does not say why they wait while others
  can start. SIM-309.1 plans to keep it; its plan also still calls the rule open.

### Follow-ups (out of scope)
- Known effect of rule B, for Ming to know: several members can now start failing votes about one person one after another, so
  the bound "one vote per 11 minutes" in the plan's *Risks* holds per starter, not per target.
- The two follow-ups of attempt 2 remain.
