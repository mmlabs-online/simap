# Consult: api-platform-engineer, SIM-179.1 (read-only)

## Findings
- The SIM-179 server module is merged in the worktree, so the routes are thin 1:1 mappings. The module is `src/server/announcements/announcements.ts`:
  - `publishAnnouncement(pool, scope, {sub}, input)` (line 85) returns `{ok,status:201|200,announcement}` or 409 `not_allowed`.
  - `withdrawAnnouncement(pool, scope, {sub}, id)` (line 135) returns 200, or 404 `not_found`, or 409 `not_current`.
  - `closeAnnouncement(pool, scope, sub, id)` (line 180) returns `{ok:true}` or 404 `not_found`.
  - `readCurrentAnnouncement(db, scope, sub)` (line 202) returns `MemberAnnouncement | null`.
  - `listAnnouncementHistory(db, scope, q)` (line 242) returns the page.
- The validators are also in place:
  - `validateAnnouncementPublish` (`src/lib/validate/announcement.ts:31`) returns `{ok:false, code}`. The codes `invalid_request | invalid_title | invalid_version_label | invalid_body` are already the wire codes.
  - `parseAnnouncementHistoryQuery` (line 82) returns `{ok:false, field}`. It has no 422 case, so every failure is 400 `invalid_request`.
- The POST publish template is `src/app/api/points/grants/route.ts:13-42`:
  - `readJson` failure gives 400.
  - A validator failure gives 400 or 422.
  - Then `getPool()` (503 `unavailable` if none).
  - Then the service call, then `apiError(r.status, r.code)`.
  - Success is `Response.json(..., {status: r.status, headers: NO_STORE})`.
  - Validation runs before the pool check, and the auth wrapper runs before everything.
- The `[id]` template is `src/app/api/requests/[id]/approve/route.ts:9-20`:
  - Signature is `withAuth<{id:string}>(async (_req, ctx, route) => { const {id} = await route.params; ...})`.
  - `if (!isCanonicalUuid(id)) return apiError(404,"not_found")` comes before the pool check.
- The 204 precedent is `src/app/api/seats/[id]/route.ts:32`: `new Response(null, {status: 204, headers: NO_STORE})`.
- `src/app/api/routes-guarded.test.ts` scans every `route.ts` for wrapped methods (lines 13-16 and 64). The new routes are covered with no edit.
- `/api/me` is in `src/app/api/me/route.ts`:
  - `body(ctx, member, settings)` (line 21) is the single response builder. It is called at line 55 (D86 GET), line 65 (member GET) and line 88 (PATCH).
  - `readSettings` (lines 37-47) is the best-effort pattern: try, catch, `console.error(JSON.stringify({event}))`, fall back.
- `/api/me` tests live in `src/app/api/me/route.test.ts`:
  - The members and org-settings modules are mocked at lines 10 and 17, and `getOrgSettings.mockResolvedValue` is set at line 73. The server announcements module has to be mocked the same way.
  - Full-body `toEqual` expectations at about lines 89-103, 215-221 and 245-250 need `announcement: null` added.
  - The effects tests at lines 283-335 are the model for new tests: GET, read failure with a log assertion, super-admin GET and PATCH, and a refusal that never reads.
- The `\p{Cf}` gap is confirmed:
  - `REFUSED_LINE` (`src/lib/validate/announcement.ts:20`) and `REFUSED_BODY` (line 22) contain only `Cc|Cs|Zl|Zp`.
  - `src/lib/validate/chat.ts:82` adds `(?![‍\u{E0020}-\u{E007F}])\p{Cf}`, which keeps ZWJ (U+200D) and the emoji tag characters.
  - `announcement.test.ts` has no Cf case.

## Recommendations

1. **`POST /api/announcements`**, in `src/app/api/announcements/route.ts`. Use the tier `admin` (the D86 grant is included, per the `accessFromToken` finding in the SIM-179 consult).
   - Order of steps:
     1. `readJson` failure gives 400 `invalid_request`.
     2. Run `validateAnnouncementPublish`.
     3. Map the validator codes: `invalid_request` gives 400; the other three give 422 with the same code.
     4. `getPool()` gives 503.
     5. Call `publishAnnouncement(pool, ctx.scope, {sub: ctx.sub}, v.value)`.
     6. Failure: `apiError(r.status, r.code)`.
     7. Success: `Response.json({announcement}, {status: r.status, headers: NO_STORE})`.
   - Pass only `ctx.sub` and `ctx.scope`. Never take a sub or org from the body.

2. **`GET /api/announcements`**, same file, tier `admin`.
   - Parse `new URL(req.url).searchParams` with `parseAnnouncementHistoryQuery`.
   - Any failure gives 400 `invalid_request`.
   - Return the page with NO_STORE.
   - Do not call the pool before parsing.

3. **`POST .../[id]/withdraw`**, tier `admin`, copied from the approve route.
   - Check the id with `isCanonicalUuid` and answer 404 before the pool.
   - Success returns `{announcement}` with status 200.
   - 404 and 409 go through `apiError(r.status, r.code)`.
   - 409 `not_current` stays inside the domain-refusal 409/422 rule (R7). No 401/403 can come from the handler.

4. **`POST .../[id]/close`**, tier `user`.
   - Check the id and answer 404 before the pool.
   - Call `closeAnnouncement(pool, ctx.scope, ctx.sub, id)`.
   - Success returns `new Response(null, {status:204, headers:NO_STORE})`.
   - A D86 caller works because the module never looks up a member.

5. **`/api/me`**
   - Add a helper `readAnnouncement(pool, scope, sub)` next to `readSettings`. It does try `readCurrentAnnouncement`, and on a catch logs `{event:"announcement_read_failed"}` and returns `null`. The log carries no text (R3).
   - Make `body()` take the announcement as a fourth argument and emit `announcement`.
   - Call it at all three `body()` sites (lines 55, 65 and 88). Key it by `ctx.sub`.
   - Keep the call after the member work, so a `getOrCreateMember` refusal never reads it.
   - The server module only needs a scalar read, so the `Pool` type of `getPool()` already satisfies `Db`.
   - Consider running it in parallel with `readSettings` via `Promise.all`. This is optional, since both are best-effort and neither throws.

6. **Cf fix.**
   - Reuse the chat regex clause in both patterns, for example `/\p{Cc}|\p{Cs}|\p{Zl}|\p{Zp}|(?![‍\u{E0020}-\u{E007F}])\p{Cf}/u` for the title and label.
   - For the body, use `(?![\n\t])\p{Cc}|\p{Cs}|\p{Zl}|\p{Zp}|(?![‍\u{E0020}-\u{E007F}])\p{Cf}`.
   - Add tests that refuse each of these in the title, the label and the body: U+202E (RLO), U+202A to U+202E and U+2066 to U+2069 (bidi), U+200B (ZWSP), U+200C (ZWNJ), U+FEFF and U+2060.
   - Add tests that accept a ZWJ emoji sequence (family emoji) and a flag with tag characters.
   - A code-point count test with a ZWJ sequence is useful. It stays in the existing counting path.
   - The U+FEFF edge case matters. `trim()` removes a leading BOM only, so check the inner position.

7. **Tests**
   - `src/app/api/announcements/announcements-routes.test.ts`, modelled on `points-routes.test.ts` (lines 14-60): mock `@/server/db/pool` and `@/server/announcements/announcements`, use `fakeAuth`, and add the `WITH_AUTH_MARK` check on all exports.
   - Tier matrix:
     - A User and a Manager get 403 `{error:{code:"forbidden"}}` on publish, history and withdraw, and the three mocked functions are never called.
     - A User and a Manager can close (204).
     - An Admin and the D86 grant (`access: "super_admin"`) pass the admin routes.
   - The D86 close case needs `memberGate` to return `"active"`. The test still has to assert that `closeAnnouncement` receives the token's `sub` and the scope org, not a body value.
   - Mapping cases:
     - Malformed JSON gives 400.
     - Bad shape gives 400 `invalid_request`.
     - Each of the three field codes gives 422, with no service call.
     - A 201 fresh publish and a 200 replay.
     - 409 `not_allowed`.
     - A bad or non-canonical id gives 404 with no service call, on withdraw and close.
     - 404 and 409 `not_current` from the service.
     - 204 with an empty body.
     - A bad `limit` or `cursor` on history gives 400.
   - Body-leak check: assert that the publish response and the `/api/me` field carry no `publishedBy` or `closedCount` (see the DTO findings in the Risks section for what the member DTO may contain).
   - `/api/me` tests: `announcement` is `null` and is the DTO, on GET (member), GET (D86) and PATCH. A read failure gives 200 with `announcement: null` and the logged event. A `getOrCreateMember` refusal never reads it.

## Risks
- **Late 401/403 (R7).** All refusals in these handlers are 400, 404, 409, 422 or 503. Keep the id check and validation before any service call. Do not add any auth-like code in the handlers.
- **Replay semantics.** A replay by the same sub returns 200 with the first row. The text of the replay is ignored. A client that changes text and re-sends the same request id gets the old content with 200. This is documented in the plan; the route tests should pin it.
- **Pool type.** `closeAnnouncement` takes `{query: Db["query"]}` while publish and withdraw take `TxPool`. `getPool()` should satisfy both. Confirm with `pnpm typecheck`.
- **`/api/me` latency.** One more query on every page load. The query is a single indexed `limit 1` (`announcements_org_published_idx`), so the cost is small. A parallel read keeps the extra latency down.
- **`/api/me` contract.** `announcement` is additive, so older clients are unaffected. SIM-180 will depend on the exact `MemberAnnouncement` shape from `src/lib/announcements/types.ts`, so do not rename fields here.
- **Text in logs.** Never log the announcement fields or the request body on any failure path, since the title and the body are user text.
- **PATCH response.** The PATCH must carry the field too, or the client store loses the banner after a display-name edit.
- **`Cf` fix scope.** It changes validator behaviour and was reviewed under SIM-179. It is cheap, but needs its tests, and the ticket's Technical notes already list it. Keep it inside this ticket.

## Open questions
1. Cf exceptions: is it acceptable to copy chat's ZWJ and tag-character exceptions verbatim (the recommendation above)? The alternative is to refuse all `Cf`, as `device.ts` and `missions.ts` do. That would break emoji with ZWJ in announcement text. The ticket says "as `chat.ts:82` does", so the default is the chat rule.
2. Publish success body: `{announcement}` on both 201 and 200. Should the replay carry a header or flag? The plan's API contract says no.
3. `/api/me` parallelism: `Promise.all` with `readSettings`, or sequential after settings? This is a trivial choice. The default is sequential, to keep the existing test order and mocks simple.
4. Should a failed history read (a DB error thrown out of the service) rely on the shared `withAuth` error handling (500)? No handler in the repo catches this, so the default is to follow the points routes and not catch.

Files for the implementer:
- `/home/user/simap-wt179.1/src/app/api/announcements/route.ts` (new)
- `/home/user/simap-wt179.1/src/app/api/announcements/[id]/withdraw/route.ts` (new)
- `/home/user/simap-wt179.1/src/app/api/announcements/[id]/close/route.ts` (new)
- `/home/user/simap-wt179.1/src/app/api/announcements/announcements-routes.test.ts` (new)
- `/home/user/simap-wt179.1/src/app/api/me/route.ts` (modify)
- `/home/user/simap-wt179.1/src/app/api/me/route.test.ts` (modify)
- `/home/user/simap-wt179.1/src/lib/validate/announcement.ts` (modify)
- `/home/user/simap-wt179.1/src/lib/validate/announcement.test.ts` (modify)
