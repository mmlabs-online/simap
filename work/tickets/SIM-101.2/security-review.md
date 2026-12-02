# SIM-101.2 — security review

## Attempt 1

Verdict: **no blockers, no should-fix items, three 🟢 notes.** Code read only; checks and DB tests not run by the auditor.

### Findings
- **Org scoping (R6): OK.** `src/server/chat/mentionable.ts:31-44` uses `orgQuery`, which refuses SQL without `org_id = $1` and binds `$1` to `scope.orgId` (`src/server/http/org-scope.ts:21-24`); `scope` comes only from the verified token in `withAuth` (`src/server/http/with-auth.ts:90`).
- **Data minimisation: OK.** Select at `mentionable.ts:34-35` returns only `id, display_name, pixel_look, has_photo, photo_version`; no seat/device join, no email or employee code; `status = 'active'` and non-blank name at line 37; DTO at lines 45-51 passes only those fields.
- **Auth wrapper and R7: OK.** `src/app/api/chat/mentionable/route.ts:12-22` uses `withAuth(..., { tier: "user" })`; deactivated members stopped inside the wrapper (`with-auth.ts:94-95`); handler writes nothing; own errors are 400 `invalid_request` and 503 `unavailable`; `no-store` and `force-dynamic`.
- **R1 / R3: OK.** Route imports only server and lib; server file starts with `import "server-only"`; UI calls via `fetch` in `src/ui/checkin/chat-api.ts:136-148` with `encodeURIComponent` and a shape check; no secrets or env values.
- **LIKE / escape: OK.** `escapeLike` (`src/lib/members/search.ts:2-4`) escapes `\`, `%`, `_`; patterns are bound parameters (`mentionable.ts:43`); `foldSql` only inserts constant tables (`src/lib/search/fold.ts:40-41`); only constant number in SQL is the cap (8).
- **Input limits: OK.** `src/lib/validate/chat-query.ts:55-63` refuses a repeated `q` and > 50 code points after NFC and trim; ≤ 8 rows returned.
- **XSS: OK.** `src/ui/checkin/MentionList.tsx:59-61` renders the name as a text child; no `dangerouslySetInnerHTML`/`innerHTML` in `src/ui/checkin`; `applyPick` (`src/lib/chat/mentions.ts:84-98`) only sets the textarea value; option ids come from list id and index.

### Notes (🟢, no action needed)
1. 🟢 `mentionable.ts:38-40`: `escape '\'` relies on `standard_conforming_strings = on` (default since 9.1); the DB test covers `%` and `_` but not a literal `\`. Optional: add a case with `q` containing `\`.
2. 🟢 Member directory enumeration: no rate limit; an empty `q` returns the first 8; any active user can list active members' names/avatars by prefix. Intended (any member may mention any active member; fields already visible in the org); client debounces and aborts.
3. 🟢 A D86 super-admin without a member row gets the list for the token's org; stays inside the token's `org` (R6/D86).

### Follow-ups (out of scope)
- A shared per-user rate limit for read endpoints that take search input, if request floods become a concern.
