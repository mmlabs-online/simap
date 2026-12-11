## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2033 files, no violations"
- `pnpm test` — exit 0, "Test Files 793 passed | 1 skipped (794); Tests 8100 passed | 7 skipped (8107)" (matches impl-log; includes `src/app/api/routes-guarded.test.ts`, unedited)
- `pnpm build` — exit 0; `ƒ /api/announcements`, `ƒ /api/announcements/[id]/close`, `ƒ /api/announcements/[id]/withdraw` listed
- `pnpm test:db` — CI-only; this ticket changes no SQL or server module.

### Acceptance criteria
- [x] AC1 Publish, withdraw, history Admin only (D86 included); User/Manager 403 from the wrapper, no service call — evidence: `src/app/api/announcements/route.ts:30,41` and `[id]/withdraw/route.ts:22` use `{ tier: "admin" }`; `announcements-routes.test.ts:94` (403 `forbidden`, no service or `getPool` call) and `:114` (Admin and D86 grant pass) green.
- [x] AC2 Close for every tier incl. D86, keyed by token `sub`, 204 — evidence: `[id]/close/route.ts:15,17,19` (`ctx.sub`, 204 null body, `{ tier: "user" }`); `announcements-routes.test.ts:280` (four tiers, body `{sub:"evil"}` ignored, call args `"s1"`, org `o1`, empty body, no-store).
- [x] AC3 Error mapping — evidence: 400 `:140`, 422 per field `:157`, 201/200 replay/409 `not_allowed` `:173`, 503 `:211`, history bounds 400 `:219`, withdraw 404 (non-canonical incl. upper-case, before pool)/404/409 `not_current`/200 `:238`, close 404 `:304`. New codes in `src/lib/api/error.ts:146-149`, typecheck green.
- [x] AC4 `/api/me` `announcement` field, `null` when none, failure never fails `/api/me` — evidence: `src/app/api/me/route.ts:58-75,83,93,116`; `me/route.test.ts` full-body expectations carry `announcement: null`; "announcement field (NTF-02)" block: member GET, D86 GET + PATCH, failure -> 200 with key absent and one `{"event":"announcement_read_failed"}` log line, refusal never reads.
- [x] AC5 Member DTO has no sender or counts; history carries counts — evidence: `me/route.test.ts` "the field has exactly the MemberAnnouncement keys"; history test returns the page with `closedCount`/`publishedBy` unchanged.
- [x] AC6 Validator refuses `\p{Cf}` except ZWJ and tag characters — evidence: `src/lib/validate/announcement.ts:21,23`; `announcement.test.ts` "refuses format characters…" and "keeps ZWJ emoji sequences and tag-flag emoji" (80/81 code-point boundary) green.
- [x] AC7 Checks green — see above.

Ming verification after merge: none (optional local manual run listed in plan.md).

### Issues
None.

### Scope
Every changed product/test file is in the plan's file list; no out-of-plan files; no High path touched (`src/server/http/**` only imported).

### Rules (CLAUDE.md)
No violations found. R1: routes import `@/server/**` and `@/lib/**` only (`check:layers` green). R3: failure log carries no text. R6: scope and sub come only from `ctx`. R7: handlers emit no 401/403; every refusal (400/404/422/503) precedes the service call, 409s are the service's pre-write refusals.

### Blockers from review agents
None.

### Nits (do not block)
- `announcements-routes.test.ts:219`: the history test covers rejected bounds but not the accepted edges (`limit=1`, `limit=50`) or a valid `cursor` being passed through; the parser's own tests may cover these.
- `/api/me`'s `extras` and `readAnnouncement` type their `pool` from two different service signatures; harmless (typecheck confirms both agree).

### Follow-ups (out of scope)
- SIM-180 must treat an absent `announcement` key on `/api/me` as "unknown, keep previous state" (plan API contract).
