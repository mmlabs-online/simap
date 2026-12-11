# Security review — SIM-187

## Attempt 1

Orchestrator note: the auditor had no git access and reviewed the files listed in impl-log.md. Every non-test file in
`git diff --name-only origin/main...HEAD` is in that list. The only files not listed by full path are test files.

### Security review: SIM-187, attempt 1 (read-only)

I had no Bash in this run, so I couldn't run `git diff`. I worked from the file list in work/tickets/SIM-187/impl-log.md and work/tickets/SIM-187/plan.md, then read the server files, the route and the delete path directly.

**Verdict: no blockers. No 🔴 and no 🟡 findings. Three 💭 notes.**

#### Findings

**R6: org scoping of the new queries.** 🟢
- `listTracks` (src/server/music/library.ts:66-79) goes through `orgQuery`, which puts the token's `scope.orgId` in as `$1` and refuses SQL without `org_id = $1`. The query keeps `t.org_id = $1`. The members join repeats the org: `m.org_id = t.org_id and m.sub = t.uploaded_by` (:75).
- `members_org_sub_key unique (org_id, sub)` (db/migrations/20261120150000_init.sql:52) means the left join returns at most one row per track. It can't duplicate rows, and it can't pick up a member with the same sub in another org.
- The same join and org filter are used in `factsOf` (src/server/music/lounge.ts:103-107) and in `addToLounge` (:293-297, `for share of t`). Only the track row is locked, so the lock-order comment at :39-44 still holds.
- `library.db.test.ts:94` ("listTracks mine and memberQuota") seeds another org and another sub. The existing test at :230 covers "another org's same sub is ignored".

**`mine` and `memberQuota` come from the verified token's sub.** 🟢
- The GET route passes `sub: ctx.sub` from `withAuth` (src/app/api/music/tracks/route.ts:20-23). No request field is read.
- `mine` is `coalesce(t.uploaded_by = $3, false)` (library.ts:73).
- `memberQuota.usedBytes` calls `memberBytesUsed(db, scope, o.sub)` (library.ts:90). That function is org-scoped and counts only lounge uploads that aren't deleted (src/server/music/tracks.ts:50-58).
- `lounge-upload.ts:55` hard-codes `mine: true`. That's correct: the track was just stored with `actorSub = sub` from the same token.

**No leaks beyond what the spec already shows.** 🟢
- Queue items gain only the uploader's display name, the deactivated flag and the upload time. All three are required by PRE-15 and OQ-184.
- Facts are set only for tracks that aren't hidden (lounge.ts:118-125), and only for live rows (`deleted_at is null`).
- No member id or sub is added to the queue DTO, and there are no new log lines.

**R7.** 🟢 Neither the GET route nor the DELETE route changes its auth. Both still use `withAuth({tier:"user"})`. The new work comes after the wrapper and is reads only, with no new 401/403. The DELETE refusals are still 422 `not_allowed` and 404 from the service.

**The "Delete my upload" button is gated only in the UI; the server stays authoritative.** 🟢
- `deleteTrack` (library.ts:377-412) locks the row `for update` under org scope and applies `trackDeleteDecision` (src/lib/music/track-delete.ts:8-15) using the token's sub and Admin tier. This path was not changed.
- The UI filter `ownTracks` (`mine === true`, src/lib/music/lounge-view.ts:32) only decides what to display. A forged `mine` or a hand-made DELETE request still gets 422 `not_allowed`.
- On the client side, `deleteOwn` maps `not_allowed` and `not_found` to copy text only (src/ui/music/lounge-actions.ts:100-109).

#### Notes (💭)
1. **The uploader's sub is already sent to every member, so the plan is slightly off** (pre-existing, outside this ticket). The plan says the client holds no sub. In fact `toTrackDto` (src/server/music/tracks.ts:87) already puts `uploadedBy`, the uploader's raw sub, into every library row for every member. SIM-187 does not add this. Follow-up candidate: drop the raw `uploadedBy` from the member-facing list now that `mine` and `uploadedByName` cover the UI's needs.
2. **Missing `::uuid` cast** (library.ts:73). The new comparison is `t.uploaded_by = $3` without a cast; elsewhere the code writes `$2::uuid` (seats.ts:140, devices.ts:149). Postgres infers uuid from the column, so this is correct. It's a consistency nit only.
3. **The uploader can show as active when they are not** (lounge.ts:432-436). `appendUploadedTrack` always sets `deactivated: false`, taken from the reservation. If the member is deactivated during the upload window, the response shows them as active once, and the next read corrects it. Display only, no security impact.

#### Follow-ups (out of scope)
- Consider removing the raw `uploadedBy` sub from `MusicLibraryTrackDto` for non-Admin callers (note 1).

## Attempt 2
Not re-run: the rework commit (6a82302d) changes only `src/ui/music/LoungePanel.tsx` and its test, no trigger path. Attempt 1 findings stand.
