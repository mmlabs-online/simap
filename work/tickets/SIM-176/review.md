# Review — SIM-176

## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2179 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2073 files, no violations"
- `pnpm test` — exit 0; Test Files 809 passed | 1 skipped; Tests 8239 passed | 7 skipped
- `pnpm build` — exit 0; `/api/me/wardrobe-unlocks` and `/api/wardrobe-items/[id]/unlock` listed as dynamic routes
- `pnpm test:db` (local Postgres) — exit 0; Test Files 66 passed (66); Tests 1047 passed (1047)

All match impl-log.md attempt 1.

### Acceptance criteria
- [x] 1. Unlock writes one purchase row and one unlock row, refuses without balance, re-send harmless — evidence:
  `src/server/points/unlock.db.test.ts:72` (201, -price, ref = requestId, reason = name, actor, spend drops, earned
  unchanged), `:105` (422 not_enough_points, nothing written), `:117` (same requestId -> 200, counts unchanged),
  `:130` (409 already_unlocked), `:143` (requestId reused for another item -> 409 not_allowed); all green in test:db.
- [x] 2. Parallel unlocks cannot overspend — evidence: `unlock.db.test.ts:156` (two items, balance covers one: one 201,
  one 422, one purchase row, spend 0), `:166` (same item: one 201, one 409), `:175` (Admin holds the item `for update`,
  unlock waits (`waitForLockWait`), debit = new price 20). Code: member `for no key update` then item `for share`
  (`src/server/points/unlock.ts:59-62`, `:95-99`); no cycle with look save (catalog -> member) or Admin edit (catalog -> item).
- [x] 3. Look save enforces `item_locked` with worn-before-pricing and points-off exceptions — evidence:
  `src/lib/points/shop.test.ts` (isItemLocked / lockedLookKey / withOwnedVisible / unlockRefusal), `src/server/members/look.db.test.ts:312-378`
  (locked, unlocked, worn before pricing then changed, points off, owned hidden vs unowned hidden, refusal order),
  `src/app/api/me/look/route.test.ts:108` (422 item_locked pass-through). Check sits before the update in
  `src/server/members/look.ts:105-110`; `saveOwnLook` is the only look write path (grep `pixel_look_v2 =`).
- [x] 4. Another org's item 404; 401/403 only from the wrapper — evidence: `unlock.db.test.ts:243`;
  `src/app/api/wardrobe-items/wardrobe-unlock-routes.test.ts:63,69,77,110`; grep of the new handlers and
  `unlock.ts` for 401/403 finds only test assertions.

Ming verification after merge: none (plan: API only; UI is SIM-177).

### Issues
None.

### Scope
Every changed file is in the plan's file list except `src/ui/copy/api.ts`, justified in impl-log "Out-of-plan files"
(`apiCopy` is `satisfies Record<ApiErrorCode, string>`, so the three new codes need copy; typecheck would fail
otherwise). No High path changed.

### Rules (CLAUDE.md)
No violations found. R1: routes import `@/server/**` and `@/lib/**` only; `unlock.ts` starts with `import "server-only"`;
`shop.ts` is pure lib (check:layers green). R6: every new query goes through `orgQuery` (`org_id = $1`); member id
from the verified `sub`; foreign item -> 404. R7: all refusals precede the ledger/unlock inserts; no 401/403 outside
`withAuth`. R2: no schema change. R3: no config. R5: checks green, new logic tested.

### Blockers from review agents
None.

### Nits (do not block)
- `src/server/points/unlock.ts:125-131`: the `insert ... select o.org_id ... from (select $1::uuid as org_id) o where
  o.org_id = $1::uuid` shape exists only to satisfy the `orgQuery` regex; a plain `insert ... values ($1, $2, $3, $4)`
  via `c.query` with a short comment (or a small `orgInsert` helper) would read more clearly.
- `src/server/points/unlock.ts:31`: `Db` type with `any[]` rows duplicates the one in `balance.ts`; could be shared.

### Follow-ups (out of scope)
- Align spec PTS-09 line 2291 ("ref = item id") with PTS-01 / D168 (ref = browser request id), as the plan flagged.
