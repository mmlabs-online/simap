## Attempt 1 — 2026-12-30
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0
- `pnpm test` — exit 0; 1219 files passed, 1 skipped; 13633 tests passed, 7 skipped (same as impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — exit 0; 121 files, 2156 tests passed (same as impl-log)
- Demo drive — `/dev/chat-mute`, Playwright, Chromium, 1280 x 800 and 320 x 568, server answers made up in the browser. No file changed.

### Acceptance criteria
- [x] 1. An Admin ends any running mute; no reload; others 403 and no button — `mute-end.db.test.ts` (other room, own mute, super-admin,
      deactivated person); `route.test.ts` (401, 403 for user and manager, service not called). Demo: ending the own mute opens
      the field with its draft and Enter posts; without `admin=1` the lines have no button
- [x] 2. Already over: 200, nothing written; other org: 404 — `mute-end.db.test.ts`, both cases
- [x] 3. One audit row; labels and names — `mute-end.db.test.ts` (5 in parallel: one row), `audit.test.ts`, `audit-state.test.ts`,
      `AuditView.test.tsx`, `audit-1280.png`
- [x] 4. Spec — `grep "SIM-309.2" docs/spec-v1.md` finds nothing; lines 167, 1430-1432 and 2250-2252 match the code and D275 (G3)

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R2: no schema change. R6: the member select, the delete, the room list and the names query are all bound to
`org_id = $1`. R7: 403 comes only from `withAuth`, before any write. R4: every changed file is in the plan. No High path.

### Blockers from review agents
Not filled in by this review: the diff changes `src/server/`, so the `security-ai-generated-code-auditor` trigger applies.

### Checked, no issue
- **Keyboard:** Tab reaches "End mute: Lan"; Enter and Space work; a second Enter while sending sends nothing; the pressed button is busy, the
  other unavailable. The focus goes to the message list when the line leaves, and "Lan can post in chat again." is announced once.
- **With an open vote:** Agree is unavailable while a mute is being ended and the other way round; both work one after the other, at both sizes.
- **Refusals:** `unavailable` and `forbidden` show their text under the row, focus stays, the button works again. `not_found` drops the row
  and refetches.
- **A list answer asked before the end** and arriving after it does not bring the line back.
- **320 px:** no sideways scroll, also with the long name (`end-320.png`).
- **Audit names query** (read in the code):
  - One extra query per page, none without a `chat.mute*` row. At most 5 ids a row and 100 rows a page, looked up by member id.
  - Ids that are not UUIDs are skipped before the `uuid[]` cast, so a malformed row cannot fail the page. A missing or non-list `voters` is
    shown raw; an unreadable `endsAt` is shown as stored; an unknown id reads "Unknown member" and 8 characters.
  - No status filter, so a deactivated member keeps their name.
- **Exports:** `listAudit` is the only reader of these rows and only `/api/audit` calls it; there is no CSV or other audit export.
- **Locks:** the end takes the person's member row first, as votes and posts do. The DB tests cover a post and a third agreement waiting.

### Nits (do not block)
- An Admin who is muted reads "You are muted in chat until 12:57" twice, in the line and in the composer note. As planned.

### Follow-ups (out of scope)
- None.

### Ming verification after merge
- As an Admin, end a real mute from a room other than the one it was voted in: the person's composer opens within a few seconds, and
  `/audit` shows the row with both names.
