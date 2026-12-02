## Attempt 1 — 2026-12-02
Verdict: REWORK

Slice reviewed: SIM-101.1 (AC2–AC4), per the approved plan (M-124, 2026-12-02). AC1 is SIM-101.2.
Reviewed code commit: 2264f593 (branch `claude/bold-hawking-amahul`, merge base 20e27e5d).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format".
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "1199 files, no violations".
- `pnpm test` — exit 0, 4623 passed | 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres 16) — **exit 1, 449 passed, 2 failed** (chat.db.test.ts "any org member posts without a
  check-in or a seat…" got 429; "a post deletes at most 500 of the room's expired rows…" got ok:true instead of 422).
  See Issue 1: these do **not** fail on origin/main.
  - Merge base 20e27e5d: same 2 failures (444 passed, 2 failed).
  - origin/main b6155df0: exit 0, 446 passed.
  - Trial merge of origin/main into the branch (`--no-commit`, scratch worktree, clean merge): exit 0, 451 passed.
- `pnpm migrate` — up to date. `pnpm schema:check` — "schema check ok"; 16b: 3 pass (cross-org member 23503,
  bad range 23514, message delete cascades). `pnpm migrate:smoke` — "migrate smoke ok".

### Acceptance criteria
- [x] AC1 — not in this slice (SIM-101.2, approved split).
- [x] AC2 Server validates mentioned ids are active org members, stores them; unknown, deactivated, other-org or more
  than 5 distinct → 422 — evidence: `src/lib/validate/chat.test.ts` › "parseChatPost" / "checkChatMentions" cases
  (pass); `route.test.ts` › "bad mentions shape -> 400", "6 distinct mentions -> 422 too_many_mentions; bad range ->
  422 invalid_mention; service not called", "passes the validated, sorted mentions to postMessage", "maps the
  service's 422 invalid_mention" (pass); `chat.db.test.ts` › "chat (db): mentions" › "stores mentions with org_id…",
  "unknown, deactivated or other-org mention -> 422 invalid_mention, nothing written" (pass). Server check
  `src/server/chat/chat.ts:122-131` (org-scoped, `status = 'active'`, before any write, rolled back via Abort).
- [x] AC3 Mentions render as highlighted @current names; viewer's mention styled differently — evidence:
  `chat.db.test.ts` › "a rename after posting shows the current name; a deactivated member still shows";
  `src/lib/chat/mentions.test.ts` (4 + 1 tests); `RoomChat.test.tsx` › "mentions" (4 tests, pass). Filled vs tinted
  token plus `border-info` and sr-only "Mentions you" (`src/ui/checkin/RoomChat.tsx:27-28,147-166`); no
  `dangerouslySetInnerHTML`, body stays text nodes. The plan's manual light/dark look (Approach step 10) was not done;
  see Nits.
- [x] AC4 Unsent message drops its mentions — evidence: `chat.db.test.ts` › "unsend deletes the mention rows in the
  same transaction; DTO and list show mentions []"; `merge.test.ts` › "a deletedIds hit clears body and mentions";
  `RoomChat.test.tsx` › "a deleted message shows 'Message unsent' and no mention" (pass). `chat.ts:355-360`.
- [x] Plan row 5 (R2/R6 storage, cascade) — evidence: `schema:check` 16b (3 pass); `chat.db.test.ts` › "7-day cleanup
  and deleteRoom(force) remove mention rows" (pass).
- [ ] All checks green — FAILED, see Issue 1.

### Issues
#### Issue 1 — 🔴 blocker — checks not green; impl-log claim does not match
- **Where**: branch `claude/bold-hawking-amahul` vs origin/main; `work/tickets/SIM-101/impl-log.md` Attempt 1 › Checks
  ("test:db: … 2 failed, both pre-existing").
- **Expected**: `pnpm test:db` green on the branch (R5), and impl-log describing the failures correctly.
- **Actual**: the 2 failing tests are stale tests that origin/main already fixed in b6155df0 (`chat.db.test.ts`: the
  D100 test posts the third message at `at(2000)` to avoid the rate limit; the retention test's refused post uses an
  unknown sub). The branch is 3 commits behind origin/main (b6155df0, 47cc5441, 66755119), so the failures are
  "pre-existing" only at the merge base, not on origin/main. A trial merge of origin/main is clean and gives
  451/451 passing.
- **Fix instruction**: merge `origin/main` into the branch (no code change expected; the merge was conflict-free in
  the trial), then re-run all Checks plus `pnpm test:db` and `pnpm schema:check` on the merged head. Correct the
  impl-log Checks line to the real result (expected: test:db 451 passed) and drop the "2 pre-existing failures"
  follow-up.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/lib/chat/mentions.ts` is pure lib; `RoomChat.tsx` imports lib/ui only; `check:layers` clean.
- R2: forward-only, expand-only migration (new table + new unique constraint); README entry with rollback note.
- R6: `chat_message_mention.org_id`; both FKs are `(org_id, …)` composites; every new query goes through `orgQuery`
  with `$1` = org; the DTO aggregate joins on `org_id`.
- R7: new refusals are 400 `invalid_request` / 422 `too_many_mentions` / 422 `invalid_mention`, all before any write
  (route checks before `getPool()`; service check before `lockRoom` and the insert, inside the rolled-back tx).
- R4: changed files match the plan's file list; the other changed files are workflow files (`work/**`).

### Blockers from review agents
None reported to the reviewer. `security-review.md` was committed (74a064a0) after this review started; the
orchestrator copies any 🔴 finding from it here.

### Nits (do not block)
- Plan Approach step 10 (local `pnpm dev` + curl, light/dark visual check of the mention tokens and the `border-info`
  bubble) was not run (no dev token in this environment). Put it in the PR body as a check for Ming, or do it in
  SIM-101.2 when the composer can create mentions.
- `chat.db.test.ts` › "a rename after posting…" does not assert the `postMessage` result before reading the list; a
  failed post would show up only as a confusing list mismatch. `expect(...).toMatchObject({ ok: true })` would make it
  clearer.
- `ticket.md` table still shows `Attempts | 0`.

### Follow-ups (out of scope)
- Index `(org_id, member_id)` on `chat_message_mention` when SIM-102.1 needs per-member reads (as in the plan).

## Attempt 2 — 2026-12-02
Verdict: PASS

Slice reviewed: SIM-101.1 (AC2–AC4), per the approved plan (M-124). AC1 is SIM-101.2.
Reviewed head: 75513a81 (branch `claude/bold-hawking-amahul`); origin/main b6155df0 is now the merge base (branch
contains main, 0 commits behind).

### Issue 1 (attempt 1) — resolved
- origin/main merged (e9773608, no conflicts). `git diff origin/main HEAD -- src db scripts` is identical to the
  attempt-1 code diff (20e27e5d..2264f593) except the added `expect(p).toMatchObject({ ok: true })` in
  `chat.db.test.ts` › "a rename after posting…" (attempt-1 nit, also addressed).
- impl-log Attempt 1 test:db line corrected, "2 pre-existing failures" follow-up dropped; Attempt 2 Checks match the
  reviewer's run below.

### Checks (run by reviewer, on 75513a81)
- `pnpm format:check` — exit 0, "All matched files use the correct format".
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "1199 files, no violations".
- `pnpm test` — exit 0, 466 files passed | 1 skipped; 4624 passed | 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres) — exit 0, 27 files, 451 passed (451).
- `pnpm migrate` — up to date. `pnpm schema:check` — "schema check ok"; 16b: 3 pass (cross-org member 23503, bad
  range 23514, message delete cascades). `pnpm migrate:smoke` — "migrate smoke ok".

### Acceptance criteria
- [x] AC1 — not in this slice (SIM-101.2, approved split).
- [x] AC2 — evidence unchanged from attempt 1 (validate/chat.test.ts, route.test.ts, chat.db.test.ts › "chat (db):
  mentions"; server check `src/server/chat/chat.ts:122-131`); all pass in this run.
- [x] AC3 — evidence unchanged from attempt 1 (chat.db.test.ts rename test now also asserts the post succeeded;
  mentions.test.ts; RoomChat.test.tsx › "mentions"); all pass.
- [x] AC4 — evidence unchanged from attempt 1 (chat.db.test.ts unsend test, merge.test.ts, RoomChat.test.tsx);
  all pass.
- [x] Plan row 5 (R2/R6 storage, cascade) — schema:check 16b (3 pass); chat.db.test.ts cleanup/deleteRoom test pass.
- [x] All checks green.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Attempt 1 findings for R1/R2/R4/R6/R7 stand; attempt 2 adds only the merge and one test
assertion (no new out-of-plan files).

### Blockers from review agents
None. `security-review.md` (attempt 1, re-confirmed for attempt 2): no 🔴, no 🟡.

### Nits (do not block)
- Plan Approach step 10 (local `pnpm dev`, light/dark visual check of mention tokens and the `border-info` bubble)
  still not run; carry it in the PR body as a check for Ming, or do it in SIM-101.2.
- `ticket.md` table shows `Attempts | 1`; this is attempt 2.

### Follow-ups (out of scope)
- Index `(org_id, member_id)` on `chat_message_mention` when SIM-101.2/SIM-102.1 needs per-member reads (as in the plan).
