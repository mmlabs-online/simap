# Security review — SIM-155

## Attempt 1

Slice 1, read-only; checks not re-run (green results from impl-log.md). **Verdict: no blockers.** One should-fix, a test gap rather than a code gap.

### Findings

**🟡 The cross-org name-leak test never sets up the case it claims to cover** (`src/server/music/library.db.test.ts:167-190`).
- It inserts an org-B member with the same `SUB`, then line 181 deletes every org-B member before either `listTracks` call runs, so the leaking case (a track in org A whose uploader has no member row in A but has one in another org) is never built. If `m.org_id = t.org_id` were dropped from the join, the test would still pass; only the SQL-text assertion in `library.test.ts` would catch it. The query is correct today.
- Fix: add a case with the track in org A uploaded by `X`, no member row for `X` in A, a member row for `X` in org B named "Other Org Person"; assert `listTracks(pool, a.scope, …)` returns `uploadedByName === null` and does not contain that name. Optionally keep both orgs' rows and assert exactly one row per track id.

**🟢 R6 join correctly scoped** (`src/server/music/library.ts:55-66`): `left join members m on m.org_id = t.org_id and m.sub = t.uploaded_by` with `where t.org_id = $1` via `orgQuery`; `members_org_sub_key unique (org_id, sub)` prevents duplicate rows; no `members.tier` read (D127), no cross-org aggregation, no migration.

**🟢 What the list exposes:** still `toTrackDto` (no `driveFileId`, `etag`, `licenceConfirmed*`) plus `uploadedByName`; `uploadedBy` (sub) was already exposed; non-admins get `includeHidden: false` (`src/app/api/music/tracks/route.ts:20`); no email or other member columns. Note: no `members.status` filter, so a deactivated uploader's name still shows (matches the audit-log join and plan A3).

**🟢 R1 layers:** the page imports only `@/ui`; `src/ui/music/**` imports only `@/lib/**` and `src/ui`; no `@/server` imports.

**🟢 Upload client and `apiFetch` re-send** (`src/ui/music/music-api.ts:36-63`, `src/lib/api/fetch.ts:57-69`): a `File` body is re-sent once on 401/403; safe because `withAuth` refuses before the body is read and non-Admins get 422 (never 403) so a re-send cannot follow a write; same `AbortSignal`; at most one extra 10 MB send. `redirect: "error"`. Error codes mapped via `Object.hasOwn(musicCopy.errors, code)` then the `apiErrorMessage` allowlist; no raw code reaches the UI.

**🟢 Query-string metadata, secrets, logs:** title, artist and `licence=confirmed` in the query (SIM-154 contract, re-validated server-side); titles may appear in proxy access logs (not secrets); token only in `Authorization`; no `console.*`, storage APIs, env vars or secrets added.

**🟢 Safe rendering** (`src/ui/music/TrackCard.tsx`): title, artist and uploader name rendered as React text; no `dangerouslySetInnerHTML`/`innerHTML`.

**🟢 Client gate cosmetic only:** `canManageMusic(tier)` only hides the page and nav; the API stays the authority.

### Follow-ups (out of scope)
- A real upload percentage via XHR (plan A1) adds a second bearer path; needs Ming's decision and its own security review.
- SIM-163: confirm PATCH/PUT return 422 (not 403) for non-Admins.
