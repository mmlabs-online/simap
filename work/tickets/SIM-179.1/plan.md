Status: READY

# Plan — SIM-179.1: Announcements routes and the `/api/me` announcement field

## Scope summary
- `docs/spec-v1.md` NTF-02 line 1314–1315: "Only an Admin publishes or withdraws, including the D86 super-admin grant
  (Admin in the token's `org` only) (OQ-167). Managers and Users get 403 from the auth wrapper before any side effect
  (R7)."
- NTF-02 line 1322: "A missing or too-long field is refused with 422 before any write."
- NTF-02 lines 1324–1325: request id "so an `apiFetch` re-send or a double click publishes once and returns the first
  result (as D168)".
- NTF-02 lines 1329–1331: "Withdraw is idempotent … withdrawing one that a newer announcement replaced is refused with
  409 `not_current`."
- NTF-02 lines 1332–1333: history "newest first (title, version label, sender, published at, withdrawn at), paginated,
  with the number of accounts that closed each one; no names (OQ-173)."
- NTF-02 lines 1339–1343: closing "is keyed by `sub`, not by member row, because the D86 grant has no member row. …
  Close is idempotent (`apiFetch` may re-send, R7). … An id from another org answers 404 (SYS-01)."
- NTF-02 lines 1349–1351: "A tab that is already open picks up a new or withdrawn announcement on its next
  `GET /api/me` read".
- `work/tickets/SIM-179/plan.md` → *API contract* (lines 154–162, "Planned HTTP contract for SIM-179.1 … fixed here so
  SIM-180/181 can rely on it") and *Split proposal* (lines 313–320). D176, D168, D86. CLAUDE.md R1, R3, R6, R7.
- Ticket technical notes: `isCanonicalUuid` → 404 before the service; pass only `ctx.sub` and `ctx.scope`; refuse
  `\p{Cf}` in `src/lib/validate/announcement.ts` as `src/lib/validate/chat.ts:82` does, with tests.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Publish, withdraw and history are Admin only (D86 grant included); Manager or User gets 403 from the wrapper and the service is never called (R7). | `announcements-routes.test.ts` › "User and Manager get 403 forbidden on publish, history and withdraw; no service call"; › "Admin and the D86 grant pass publish, history and withdraw". All three handlers use `{ tier: "admin" }` (read the diff). |
| 2 | Close works for every tier incl. D86 with no member row, keyed by the token's `sub`; 204. | › "User, Manager, Admin and D86 close -> 204, empty body, no-store"; › "close passes ctx.sub and scope org o1, never a body value". |
| 3 | Error mapping per the API contract below: 400, 422 per field, 404 (bad or cross-org id), 409 `not_current` / `not_allowed`; 201 fresh, 200 replay. | Mapping tests listed under *Tests to write* (one per code); `pnpm typecheck` proves every emitted code is in `API_ERROR_CODES`. |
| 4 | `GET /api/me` includes `announcement` (`null` when none); a read failure never fails `/api/me`. | `src/app/api/me/route.test.ts` › "announcement field" block: member GET, D86 GET, PATCH; failure -> 200, field absent, one `announcement_read_failed` log. |
| 5 | Member DTO has no sender or counts; history carries closed counts and no closer names. | › "/api/me announcement has exactly the MemberAnnouncement keys"; › "history returns the service page unchanged (items with closedCount, publishedBy, no closer list)". |
| 6 | Validator refuses `\p{Cf}` except ZWJ and emoji tags (ticket technical note). | `announcement.test.ts` › "refuses format characters (bidi, ZWSP, ZWNJ, BOM, WJ) in title, label and body" and › "keeps ZWJ emoji sequences and tag-flag emoji". |
| 7 | Checks green (R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. `routes-guarded.test.ts` passes with no edit. |

## Ming verification after merge
None. Manual run (optional, local): publish as Admin, `GET /api/me` as User shows it, close, `/api/me` shows
`closed: true`, publish again shows the new one with `closed: false`.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/api/announcements/route.ts` | new: `POST` publish, `GET` history, both `{ tier: "admin" }` | ticket scope | no |
| `src/app/api/announcements/[id]/withdraw/route.ts` | new: `POST`, `{ tier: "admin" }` | ticket scope | no |
| `src/app/api/announcements/[id]/close/route.ts` | new: `POST`, `{ tier: "user" }`, 204 | ticket scope | no |
| `src/app/api/announcements/announcements-routes.test.ts` | new route tests | R5 | no |
| `src/app/api/me/route.ts` | `readAnnouncement` helper next to `readSettings` (lines 36–47); `body()` (line 21) gains the field; three call sites (lines 55, 65, 88) | ticket scope | no |
| `src/app/api/me/route.test.ts` | mock `@/server/announcements/announcements`; add `announcement: null` to full-body expectations (lines 95–104, 213–221, 242–250); new "announcement field" block after line 334 | R5 | no |
| `src/lib/validate/announcement.ts` | `REFUSED_LINE` (line 20) and `REFUSED_BODY` (line 22) also refuse `\p{Cf}` except ZWJ and U+E0020–E007F | ticket technical note (SIM-179 security review) | no |
| `src/lib/validate/announcement.test.ts` | Cf cases next to the control-character test (line 57) | R5 | no |
| `src/lib/api/error.ts` | add `invalid_title`, `invalid_version_label`, `invalid_body`, `not_current` to `API_ERROR_CODES` (after line 145) | `apiError(status, code: ApiErrorCode)` (`src/server/http/respond.ts:5`) will not typecheck without them; SIM-180/181 rely on them | no |
| `src/ui/copy/api.ts` | four English messages (after line 156); `satisfies Record<ApiErrorCode, string>` (line 157) forces them | D36; follows from the line above | no |

`src/server/http/**` is High, but this ticket does not touch it (routes only import `withAuth`/`apiError`).

## Data model / migration
None (schema shipped in SIM-179).

## API contract
This is the final HTTP contract SIM-180 and SIM-181 build on. It matches SIM-179 plan lines 156–162, with the
`/api/me` failure rule and the error-code ownership settled below. All responses carry `Cache-Control: no-store`.
Error body is the shared `{ "error": { "code": "<code>" } }`. Every route: 401 `unauthenticated`, 403
`forbidden` / `member_deactivated` / `org_required` and 503 `unavailable` come only from `withAuth` (R7); handlers add
503 `unavailable` when `getPool()` is null.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/announcements` | JSON `{ requestId: uuid (canonical, browser-generated), title: string, versionLabel?: string \| null, body: string }`, no other keys | `{ announcement: AdminAnnouncement }` | 201 new; 200 replay by the same `sub` (first row, text of the replay ignored, no header or flag); 400 `invalid_request` (malformed JSON, wrong shape, extra/missing key, non-canonical `requestId`); 422 `invalid_title` / `invalid_version_label` / `invalid_body`; 409 `not_allowed` (request id first used by another `sub`) | `admin` (D86 grant included) |
| GET | `/api/announcements?limit=&cursor=` | `limit` 1–50 (default 20), `cursor` opaque from `nextCursor`; repeated param refused | `AnnouncementHistoryPage` = `{ items: AdminAnnouncement[], nextCursor: string \| null }`, newest first | 200; 400 `invalid_request` | `admin` |
| POST | `/api/announcements/[id]/withdraw` | no body (ignored) | `{ announcement: AdminAnnouncement }` (`withdrawnAt` set, `current: false`) | 200 (also when already withdrawn, idempotent); 404 `not_found` (non-canonical id, unknown id, other org's id); 409 `not_current` (replaced and not withdrawn) | `admin` |
| POST | `/api/announcements/[id]/close` | no body (ignored) | empty body | 204 (idempotent; also for a non-current id); 404 `not_found` (non-canonical, unknown, other org) | `user` (every tier incl. D86; keyed by token `sub`) |
| GET | `/api/me` | — | existing body + `announcement` (see below) | unchanged | `user` |
| PATCH | `/api/me` | unchanged | existing body + `announcement` (same rule) | unchanged | `user` |

DTOs (unchanged from `src/lib/announcements/types.ts`, do not rename fields):
- `MemberAnnouncement = { id, title, versionLabel: string | null, body, publishedAt, closed: boolean }`.
- `AdminAnnouncement = { id, title, versionLabel, body, publishedAt, publishedBy: { sub, displayName: string | null },
  withdrawnAt: string | null, current: boolean, closedCount: number }`.
- Timestamps: UTC ISO with microseconds, `YYYY-MM-DDTHH:mm:ss.ssssssZ`.

**`/api/me` `announcement` field: three states (decision for SIM-180).**
- `"announcement": { …MemberAnnouncement }`: the org's current announcement. `closed: true` means this `sub`
  closed it. The banner hides it, but the help-button "What's new" entry still opens it (OQ-174).
- `"announcement": null`: the read succeeded and the org has no current announcement (none, or the latest was
  withdrawn).
- **Key absent**: the read failed (best-effort; logged as `{"event":"announcement_read_failed"}`, no text). Clients
  treat "absent" as "unknown, keep what you had". So a failed visibility re-read never hides a showing banner, and
  it never shows a closed one. If a first load has no prior state, absent means "show nothing".
- Client type: `announcement?: MemberAnnouncement | null`. SIM-180 must test `"announcement" in me`, or
  `me.announcement !== undefined`; it must not test for falsiness.
- The same rule applies on both GET branches (member and D86) and on the PATCH response.
- Rationale: the field is additive and needs no new marker key. JSON drops `undefined`, so the server passes
  `undefined` on failure. `null` keeps one meaning: "none".

**Error codes owned by this ticket.** SIM-179.1 adds `invalid_title`, `invalid_version_label`, `invalid_body` and
`not_current` to `API_ERROR_CODES` (`src/lib/api/error.ts`). It also adds their English copy to `src/ui/copy/api.ts`.
SIM-180 and SIM-181 use `apiErrorMessage(code)` and do not add these codes. This is required anyway, because
`apiError` only accepts an `ApiErrorCode`. `not_allowed`, `not_found` and `invalid_request` already exist.

The copy below is the proposed text, plain and in English (D36). SIM-181 may reword it in its own copy file for
field hints:
- `invalid_title`: "Enter a title of 1 to 80 characters on one line."
- `invalid_version_label`: "The version label can have at most 20 characters on one line."
- `invalid_body`: "Enter a message of 1 to 2,000 characters."
- `not_current`: "A newer announcement has replaced this one."

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/app/api/announcements/announcements-routes.test.ts` › every export goes through withAuth (`WITH_AUTH_MARK` on publish, history, withdraw, close) | R7 |
| › User and Manager get 403 `{error:{code:"forbidden"}}` on publish, history and withdraw; `publishAnnouncement`, `listAnnouncementHistory`, `withdrawAnnouncement` not called, `getPool` not called | AC1 |
| › Admin (`simap:admin`) and the D86 grant (`orgAccess: "super_admin"`, `superAdminRole` set, `accessAudit` stub) pass publish, history and withdraw | AC1 |
| › publish: malformed JSON -> 400 `invalid_request`; non-object / extra key / bad requestId -> 400 `invalid_request`; no service call | AC3 |
| › publish: blank title -> 422 `invalid_title`, 21-char label -> 422 `invalid_version_label`, empty body -> 422 `invalid_body`; no service call, no `getPool` call | AC3 |
| › publish: service 201 -> 201 `{announcement}`; service 200 replay -> 200 `{announcement}`; service 409 -> 409 `not_allowed`; service called with `(pool, scope{orgId:"o1"}, {sub:"s1"}, validator value)` even if the body tries to name a sub or org (extra key -> 400) | AC3, R6 |
| › publish: `getPool` null -> 503 `unavailable` | AC3 |
| › history: no params -> service gets `{limit:20}`; `limit=0`, `limit=51`, `limit=abc`, repeated `limit`, bad `cursor` -> 400 `invalid_request`, no service call; 200 body equals the service page unchanged (`items[].closedCount`, `publishedBy`, `nextCursor`) | AC3, AC5, pagination bounds |
| › withdraw: `not-a-uuid` and an upper-case uuid -> 404 `not_found`, no service or pool call; service 404 -> 404; service 409 -> 409 `not_current`; service 200 -> 200 `{announcement}`; called with `(pool, scope, {sub:"s1"}, id)` | AC3 |
| › close: User, Manager, Admin and D86 -> 204, empty body (`await r.text() === ""`), no-store; service called with `(pool, scope{orgId:"o1"}, "s1", id)` | AC2 |
| › close: bad id -> 404, no service call; service 404 -> 404 `not_found` | AC2, AC3 |
| `src/app/api/me/route.test.ts` › existing full-body expectations include `announcement: null` (default mock resolves `null`) | AC4 |
| › announcement field: member GET returns the mocked `MemberAnnouncement`; `readCurrentAnnouncement` called with scope org `o1` and sub `s1` | AC4 |
| › D86 GET without a member row carries the field; PATCH response carries the field | AC4 |
| › `readCurrentAnnouncement` rejects (`new Error("boom a@example.com")`) -> 200, `"announcement" in j === false`, season/effects intact, one log line exactly `{"event":"announcement_read_failed"}` | AC4, R3 |
| › a `getOrCreateMember` refusal never reads the announcement | R7 |
| › the field has exactly the keys `id, title, versionLabel, body, publishedAt, closed` | AC5 |
| `src/lib/validate/announcement.test.ts` › refuses U+202A–U+202E, U+2066–U+2069, U+200B, U+200C, U+2060 and an inner U+FEFF in title -> `invalid_title`, label -> `invalid_version_label`, body -> `invalid_body` | AC6 |
| › accepts a ZWJ family emoji (U+1F468 U+200D U+1F469 U+200D U+1F467) and the tag-sequence flag of England in title, label and body; a title of 80 code points including a ZWJ sequence is accepted, 81 refused | AC6 |

## Approach
1. **Validator (lib).** Change two regexes in `src/lib/validate/announcement.ts`:
   - `REFUSED_LINE = /\p{Cc}|\p{Cs}|\p{Zl}|\p{Zp}|(?![‍\u{E0020}-\u{E007F}])\p{Cf}/u`.
   - `REFUSED_BODY = /(?![\n\t])\p{Cc}|\p{Cs}|\p{Zl}|\p{Zp}|(?![‍\u{E0020}-\u{E007F}])\p{Cf}/u`.
   - Write ZWJ as the `‍` escape, not as a literal character, so it can be read in review. Update the comments.
   - Add the tests.
2. **Error codes.** Append the four codes to `API_ERROR_CODES` and their copy to `apiCopy.errors` (text above).
3. **`src/app/api/announcements/route.ts`.**
   - `POST`: copy `src/app/api/points/grants/route.ts:13-42`. The steps are: `readJson` (400), then
     `validateAnnouncementPublish`, then `getPool()` (503), then the service call.
     - The validator returns `code === "invalid_request"`: answer 400 with that code.
     - It returns any other code: answer `apiError(422, v.code)`.
     - Call `publishAnnouncement(pool, ctx.scope, { sub: ctx.sub }, v.value)`.
     - On `r.ok`, answer `Response.json({ announcement: r.announcement }, { status: r.status, headers: NO_STORE })`.
     - Otherwise answer `apiError(r.status, r.code)`.
   - `GET`: run `parseAnnouncementHistoryQuery(new URL(req.url).searchParams)` and answer 400 `invalid_request` on
     failure. Then `getPool()` (503), then `listAnnouncementHistory(pool, ctx.scope, q.value)`, then
     `Response.json(page, { headers: NO_STORE })`.
   - Both handlers use `{ tier: "admin" }`. Add `export const dynamic = "force-dynamic"`.
4. **`[id]/withdraw/route.ts`.** Copy `src/app/api/requests/[id]/approve/route.ts:9-20`.
   - Use `withAuth<{ id: string }>`.
   - Answer 404 `not_found` if `!isCanonicalUuid(id)`; this check comes before the pool.
   - Call `withdrawAnnouncement(pool, ctx.scope, { sub: ctx.sub }, id)`.
   - Answer 200 `{ announcement }`, or `apiError(r.status, r.code)`.
   - Use `{ tier: "admin" }`.
5. **`[id]/close/route.ts`.** Same id check, then `closeAnnouncement(pool, ctx.scope, ctx.sub, id)`. Success answers
   `new Response(null, { status: 204, headers: NO_STORE })` (precedent `src/app/api/seats/[id]/route.ts:32`). Use
   `{ tier: "user" }`. Do not read a request body.
6. **`/api/me`.**
   - Add the helper
     `async function readAnnouncement(pool, scope, sub): Promise<MemberAnnouncement | null | undefined>`.
     - It wraps `readCurrentAnnouncement` in try/catch.
     - On a catch it runs `console.error(JSON.stringify({ event: "announcement_read_failed" }))` and returns
       `undefined`. It never logs the error or any text (R3).
   - Add a helper `extras(pool, scope, sub)` that returns `Promise.all([readSettings(…), readAnnouncement(…)])`. Both
     never throw, so they run in parallel.
   - `body(ctx, member, settings, announcement)` emits `announcement` last. On failure the value is `undefined`, so
     JSON drops the key.
   - Call `extras` at the three sites (lines 55, 65 and 88), always after the member work. Then a refusal at line 58
     or 87 never reads it.
   - Key the read by `ctx.sub` and `ctx.scope` only.
7. **Tests** as listed. In `route.test.ts`, add `vi.mock("@/server/announcements/announcements", …)` with a
   `readCurrentAnnouncement` fn. Reset it in `beforeEach` and give it `mockResolvedValue(null)` by default.
8. Run the Checks.

Rules:
- R1: the routes import `@/server/**` and `@/lib/**` only, and `check:layers` enforces this.
- R6: scope and sub come from `ctx` only. The service queries are already org-scoped.
- R7: there are no 401 or 403 responses in the handlers. Every refusal (400, 404, 409, 422, 503) comes before the
  service call, or is the service's own pre-write refusal.
- R3: the failure log has no text. The handlers never log the request body.
- R5: the tests above.

## Specialist input used
api-platform-engineer (`consult-api-platform-engineer.md`):
- Adopted the following recommendations:
  - Recommendations 1–6: step order, tiers, id check before the pool, 204 close, the `readAnnouncement` helper at all
    three `body()` sites, and the Cf regexes copied from chat.
  - Recommendation 7: the test matrix. That includes the D86 close test that asserts `sub` and scope come from the
    token.
  - All the consult's Risks notes: no text in logs, PATCH carries the field, and the `getPool()` type covers both
    service signatures (confirmed by typecheck).
- Changed:
  - On a read failure, the field is **omitted** instead of set to `null`. This follows the coordinator's SIM-180
    input: `null` would be indistinguishable from "none" and would wrongly hide the banner.
  - The consult's Q3 default was sequential. The plan uses `Promise.all` instead, since both helpers never throw and
    this keeps `/api/me` latency flat. Test order is not affected, because the mocks are independent.
- Rejected: the "publish response carries no `publishedBy` or `closedCount`" check. Publish and withdraw are
  Admin-only and return `AdminAnnouncement` by contract (SIM-179 plan line 158). The no-sender/no-count rule applies
  only to the `/api/me` member DTO, and that is what the test checks.
- Answered the consult's open questions:
  - Q1: copy chat's ZWJ and tag exceptions, as the ticket says.
  - Q2: no replay flag or header.
  - Q4: do not catch service errors; `withAuth` maps a throw to 500 `internal`, as the points routes do.
- Coordinator input (SIM-181 consult): the four missing error codes and their copy are added here. See *API contract*.

## Assumptions
- `{ tier: "admin" }` admits the D86 grant: `accessFromToken` returns tier `admin` with `via: "super_admin"`
  (`with-auth.ts` lines 77–83). The D86 grant's writes pass through the access-audit step (lines 101–112) before the
  handler runs. Tests stub `accessAudit`.
- A request body sent to withdraw or close is ignored and not validated. The id comes only from the path.
- Hotspots: no ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. SIM-180 will extend the client `/api/me` type in
  `src/lib/identity/flow.ts` (lines 50–72), which this ticket does not touch. SIM-181 may touch `src/ui/copy/api.ts`.
  Both depend on this ticket and branch after it merges, so a rebase is expected only if they branch early.
- Messages for the four new codes are first drafts. Ming or SIM-181 may reword them, and that rewording does not
  change the contract.

## Blocking questions
None. Defaults worth a look at approval:
1. `/api/me` read failure: the `announcement` key is omitted (absent = unknown, keep the previous state), and `null`
   means only "none". Default: yes. The alternative is `null` plus a separate `announcementError: true` marker; it was
   rejected as one more key for the same meaning.
2. Cf rule: refuse every format character except ZWJ and emoji tag characters, the same rule chat uses. Default: yes.
3. SIM-179.1 owns the four new error codes and their English copy. Default: yes.

## Split proposal
None. Estimate: ~130 lines of product code, ~400 lines of tests.
