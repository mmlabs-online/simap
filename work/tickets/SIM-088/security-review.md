# Security review — SIM-088

## Attempt 1

**Verdict: no blockers and nothing to fix. Security PASS for this diff.**

**Limitation:** the auditor had no Bash and reviewed the current versions of the files listed in plan.md / impl-log.md (impl-log reports no out-of-plan files), not the diff line by line.

### Findings
- 🟢 **Org scoping (R6) holds.** `src/server/chat/sql.ts:5`: the `MESSAGE_FROM` join still repeats `a.org_id = m.org_id`. The two new columns at `sql.ts:8` come from that same org-scoped author row. All read sites use `MESSAGE_COLUMNS`/`MESSAGE_FROM` with `where m.org_id = $1` through `orgQuery`: post `chat.ts:172`; list `chat.ts:227-231` (keeps the `visibleRoomSql` room gate at `chat.ts:193`); delete `chat.ts:325-328`, `chat.ts:354`. A foreign-org author cannot be joined in.
- 🟢 **The Drive file id does not leak.** `sql.ts:8` sends only `(a.photo_drive_file_id is not null) as has_photo` and `a.photo_version`, never the raw column (matches `manage.ts:126`, `seats.ts:136`). `toDto` (`chat.ts:61-73`) maps only the two fields; the strict `toEqual` in `chat.db.test.ts:305-319` would fail on any extra author field.
- 🟢 **No new authorization surface.** The client fetches bytes from the existing `GET /api/members/[id]/photo` (`route.ts:18-42`): `withAuth` user tier, `isCanonicalUuid`, row lookup scoped to `org_id = $1` (`src/server/members/photo.ts:50-57`), `nosniff`, `CSP: sandbox`, `private, no-cache`, ETag. Any org user could already fetch any member's photo, so the new flags reveal nothing new.
- 🟢 **The client photo fetch is safe.** `src/lib/chat/author-photos.ts` is pure (dedupe + stable key, no I/O); ids are URL-encoded (`members-api.ts:58`); only `image/png`/`image/jpeg` blobs are accepted (`members-api.ts:100-106`); shown via `blob:` URLs (`useMemberPhotos.ts:17-22`), the bearer never goes into `<img src>`; `ChatAvatar.tsx:30-38` sets no inner HTML.
- 🟢 **Polling causes no fetch amplification.** `CheckinPage.tsx:211-219` memoizes the list on its value key with a single `useMemberPhotos` call; the cache (`image-url-cache.ts:18,30-54`) caps parallel loads at 4, refetches only on a version change and revokes dropped blob URLs.
- 💭 **Note (accepted):** a deactivated member's photo is still served and shown on their old messages; pre-existing behaviour (`photo.ts:50-57`), accepted by the plan for AC5 and the amended PRE-08.
- 🟢 **R3/R7:** no route handler, config, secret or env change; no auth codes moved.

### Follow-ups (out of scope)
- Optional: a test that a chat author can never come from another org, pinning the join's `a.org_id = m.org_id` (already covered by the repeated `org_id` and existing scope tests).
