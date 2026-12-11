## Attempt 1

## SIM-182 security review: PASS from the security side, no blockers

**Caveat on scope:** I had no shell in this session, so I could not run `git diff origin/main...HEAD`. Instead I read the changed lines named in the plan and every caller of the changed constants. Each changed value matches the plan.

### Findings

No 🔴 blockers and no 🟡 should-fix items.

🟢 **No secrets, auth or org-scoping changes.** The diff only changes size constants, copy and tests. There is no new env, key, SQL or LLM call, so R3, R6 and R7 are unaffected.
- `src/app/api/music/tracks/route.ts:30-38`: the order is unchanged. The auth wrapper runs first, then the Admin check (422 `not_allowed`), then the size, header and duration refusals, and only then `getPool` and Drive.

🟢 **The size cap is still enforced on the server in both places.**
- `src/app/api/music/tracks/route.ts:33` passes `MUSIC_LIMITS.fileBytes` (now 15 MB, `src/lib/music/types.ts:16`) to `readBytes`.
- `readBytes` refuses a declared `content-length` over the cap (`src/server/request/read-bytes.ts:20`) and checks again while streaming (`:31-35`).
- So a missing or false `content-length` cannot get around the cap. The test with an endless 1 MB-chunk stream (`src/app/api/music/music-routes.test.ts:186-196`) still covers this.
- The 15 MB-exact and 15 MB+1 boundary tests are at `music-routes.test.ts:173-185`.

🟢 **The Drive cap was raised safely.** `DRIVE_LARGE_MAX_BYTES` is now 15 MB (`src/server/drive/client.ts:41`).
- It is only an upper bound. Only callers that pass `maxBytes` explicitly get it (`client.ts:385`), and the only such caller is `src/server/music/library.ts:124`, which passes `MUSIC_LIMITS.fileBytes`.
- The default cap for org images, `DRIVE_MAX_BYTES` (256 KB), is unchanged, so photo, device-type and map uploads gain nothing.
- `openFile` (`client.ts:521`) now also accepts files up to 15 MB. Its `expectedBytes` comes from the server-stored `size_bytes` (`library.ts:329`), not from the client, and the download still streams.
- The new test `client.test.ts:244-245` ties the Drive cap to the music cap so they cannot drift apart.

🟢 **No proxy body truncation.** Next 16 can cap request bodies in the proxy (`proxyClientMaxBodySize`, 10 MB by default), which would cut a 15 MB upload short. That does not apply here: `src/proxy.ts:26` excludes `api/` from its matcher, and `next.config.ts` sets no body limit. Upload bodies go straight to the route handler.

💭 **Memory per request (note only).** `readBytes` keeps the chunks and then copies them into one array (`read-bytes.ts:26-45`), so one accepted upload can use about 30 MB at peak, up from about 20 MB. Only Admins can upload and every request is authenticated, so the risk is low. If lounge members get upload rights later, as the ticket goal mentions, add a per-member rate or concurrency limit then (SIM-185 or later).

### Follow-ups (out of scope)
- When members get upload rights, add a per-account limit on concurrent uploads or upload rate to cap the memory buffered at once.
- The production reverse proxy body limit is outside this repo. The plan already makes it a step for Ming to check after merge: confirm a 12–15 MB upload works on the deployed app. If that limit is 10 MB, those uploads fail there, which breaks the feature but is not a security problem.
