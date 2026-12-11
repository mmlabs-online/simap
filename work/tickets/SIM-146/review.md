## Attempt 1 — 2026-12-09
Verdict: PASS

### Checks (run by reviewer)
Branch `ticket/SIM-146` at `b4c2f539`, diff vs `origin/main` (work/ ignored), local Postgres
`postgres://simap:simap@127.0.0.1:5432/simap` with all migrations applied.
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0.
- `pnpm test` — exit 0; `Test Files 739 passed | 1 skipped (740)`, `Tests 7586 passed | 7 skipped (7593)` (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm schema:check` — exit 0, `schema check ok`; the 4 section-34 checks pass.
- `pnpm test:db` — exit 0; `Test Files 58 passed (58)`, `Tests 841 passed (841)` (matches impl-log).
- Live schema: `notifications_kind_check` / `notifications_entity_type_check` are the chat-mention lists plus
  `points_granted`, `points_reversed` / `points`; `points_ledger_org_actor_month_idx` exists as planned.

### Acceptance criteria
- [x] AC1 points off → 409 `points_off`, data kept — evidence: `grants.db.test.ts:40` ("no row and enabled=false -> 409
  points_off on every path"): grant, reversal, limits, own balance, own history, Admin balance and granted list all
  `{409, points_off}` for both no row and `enabled=false`; ledger count unchanged; balance the same after turning on.
  Each read starts with `isOff` (`src/server/points/history.ts:206,230,268,291,305`), grant `grants.ts:175-176`,
  reversal `reversals.ts:47`. Public `GET /api/points/settings` never 409 (`src/app/api/points/settings/route.ts:16-17`,
  route test `points-routes.test.ts:89`). Route mapping `points-routes.test.ts:117`, `admin-points-routes.test.ts:94`.
- [x] AC2 limits, self grant, inactive grantee — evidence: unit `src/lib/points/limits.test.ts` (cap, monthly, Admin,
  never negative); DB `grants.db.test.ts:173` (51 → per_grant; 250+60 → monthly remaining 50; last month, other actors
  not counted; mission counts; reversed grant still counts = no refund, Q1 default), `:250` parallel race (one 201,
  one `grant_limit` remaining 100), `:275` self_grant, `:287` deactivated/left/removal-pending → 422
  `member_not_assignable` with nothing written (Q3 default). Body `{code, limit, cap, remaining}`:
  `src/app/api/points/grants/route.ts:33-38`, test `points-routes.test.ts:192`.
- [x] AC3 Admin-only whole-row reversal — evidence: Manager → 403 from the wrapper before the service mock
  (`admin-points-routes.test.ts:69`); amount and member from the `for update` row (`reversals.ts:42,70-78`);
  `reversals.db.test.ts:50` (−20, reverses = id, same earn month, spend balance below zero), `:93` (purchase/reversal →
  422 `not_reversible`, second reversal → 409 `already_reversed`), `:124` (deactivated member's row reversible).
  Reason required: `validateReversalBody` (`src/lib/validate/points.ts:112-123`), route maps reason → 422.
- [x] AC4 D168 replay — evidence: replay lookup precedes active/limit checks (`grants.ts:193-199` before `:200-223`;
  `reversals.ts:48-59` before `:60-69`); audit and notification only after `ins.inserted` (`grants.ts:232-242`,
  `reversals.ts:79-89`). `grants.db.test.ts:124` (second call 200 same entry; one row, one audit, one notification;
  other amount/reason → first entry; replay after budget used up → 200), `:160` other actor → 409 `not_allowed`;
  `reversals.db.test.ts:93` replay → 200. On-conflict trap: `ledger.db.test.ts:17` (second reversal with another ref →
  `inserted:false`, key lookup null) and `reversals.ts:79` maps it to 409 `already_reversed`, not a replay; grant path
  throws (500) instead of treating 0 rows as a replay (`grants.ts:232`).
- [x] AC5 org scoping, R7 — evidence: every server query goes through `orgQuery` with `org_id = $1` (ledger.ts:47-49,
  68; grants.ts:103-104,171-172,186-187; reversals.ts:42,66; history.ts:152,179-181,246,313-316; settings-write.ts:
  32-35,61-66,77). Member ids come from org-scoped lookups / verified `sub` (`myMemberId`), the reversal member from the
  locked row. Manager list filters `l.actor = $2` and `source in ('grant','mission')` (`history.ts:313`). DB tests:
  `history.db.test.ts:112` (foreign cursor → empty page, foreign member → 404), `:136`, `grants.db.test.ts:306`,
  `reversals.db.test.ts:124`. R7: no `apiError(40[13]` / `status: 40[13]` under any `**/points/**` (grep, no hits);
  auth codes only in `withAuth` before the handler; all route exports go through `withAuth`
  (`points-routes.test.ts:63`, `admin-points-routes.test.ts:63`; `routes-guarded.test.ts` green in `pnpm test`).
- [x] AC6 audit + notification — evidence: `grants.db.test.ts:83` (one `points.grant` row, meta without reason, one
  `points_granted` notification), `reversals.db.test.ts:50` (one `points.reverse`, one `points_reversed`), `:124`
  (Admin reversing own row → audit, no notification), `settings-write.db.test.ts:26` (only changed fields
  `{old,new}`; identical save → no audit). Schema-check section 34 passes.

Ming verification after merge (not verified here; carry into the PR): manual curl as Manager and Admin against a dev
or staging instance with real Identity tokens — turn points on via `PUT /api/admin/points/settings`, grant as Manager
(201, same body again → 200 same entry), grant 51 → 422 `grant_limit`, reverse as Admin, check `GET /api/points/me` and
that the bell shows the two new notifications as text.

### Focus areas checked
- Lock order: grant = advisory lock on the grantor (first statement, `grants.ts:168-174`) → settings (no lock) →
  target member `for key share` → insert. Reversal = original ledger row `for update` → settings → insert. No path
  takes these in the opposite order; READ COMMITTED means statements after the advisory lock see the previous holder's
  committed rows, so the budget sum is correct (race test passes).
- PTS-04/PTS-10: `HISTORY_COLUMNS` never selects `ref`; `checkin_early` has `created_at` null and `date` = work date
  (`history.ts:129-133`, `src/lib/points/history.ts:248-263`, test `history.test.ts:21`). Cursor = last item id,
  resolved server-side (`history.ts:180-181`), so no time leaves the server. Audit meta ids and amounts only.
- Migration R2: `set local lock_timeout = '5s'` is the first statement; both checks are strict supersets of
  `20261204120000_notification_chat_mention.sql`; index on the new `points_ledger` (no writer in the previous image);
  no applied migration edited; README bullet with rollback note.
- Notification payload `{amount}` only (well under `notifications_payload_check` 1024 bytes); DTO keeps only a positive
  safe integer (`build.ts`, test `notifications.test.ts`); drift test ties kinds to the migration.
- Error copy: all 7 new codes have copy in `src/ui/copy/api.ts` (`satisfies Record<ApiErrorCode, string>`), both kinds
  have copy and href.
- D127: no `members.tier` read in `src/server/points/*`; tier from `ctx.tier` (`grants/route.ts:29`, `limits/route.ts:18`).

### Issues
None.

### Rules (CLAUDE.md)
No violations found (R1 check:layers clean, every `src/server/points/*.ts` starts with `import "server-only"`; R2, R3,
R4 — all changed files are in the plan's file list; R5, R6, R7 as above).

### Blockers from review agents
None. `security-review.md` reports no 🔴 and no 🟡 (its 💭 items overlap the nits below).

### Nits (do not block)
- 💭 `src/server/points/reversals.ts:48-59`: a reversal replay does not check `prior.reverses === original.id`, so the
  same `requestId` with another `ledgerId` of the same member returns the earlier reversal (200). D168 "a repeat
  returns the first result" allows it; a 409 `not_allowed` would be stricter.
- 💭 `src/server/points/grants.ts:232`: two different actors racing the same `requestId` for the same member get a 500
  (needs a UUID collision).
- 💭 `src/server/points/history.ts:182`: ordering by `created_at` lets neighbouring rows bracket a `checkin_early`
  row's arrival time for the member / Admin; not a returned value, so PTS-04 holds.
- 💭 `src/server/points/grants.db.test.ts:40`: the points-off loop covers `readMemberPoints` but not
  `listMemberHistory` (same `isOff` guard; route mapping is tested).
- 💭 `src/ui/copy/notifications.ts`: "You received 1 points." / "1 points were taken back." (plural for 1).
- 💭 Reversal history rows show the reversing Admin's display name to the member; PTS-05 names the granter only for
  grants, missions and kudos (product choice).

### Follow-ups (out of scope)
- Mission approvals (PTS-06) must take the same `simap.points_grant:<org>:<sub>` advisory lock before summing the
  budget, or two paths can overspend.
- `listGrantedBy` has no `(org_id, actor, created_at)` index; fine at current volume, revisit if the Manager list grows.
- `src/server/identity/verify.test.ts` `exp` second-boundary flake noted in impl-log.
