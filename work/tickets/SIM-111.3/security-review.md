# Security review — SIM-111.3

## Attempt 1
Agent: security-ai-generated-code-auditor. It read the code only; it ran no git commands and no checks. **Verdict: PASS**, with no 🔴 and no 🟡 findings.

- 🟢 **Org scoping (R6).**
  - `loadSetArt` filters on `org_id = $1 and seat_set_id = any($2::uuid[])` through `orgQuery` (`src/server/seat-sets/seat-sets.ts:46-48`, `src/server/http/org-scope.ts:21-24`).
  - The set ids come from the org-scoped seats query, and the default-set subquery is scoped by org too (`src/server/layout/layout.ts:92-98`).
  - The call is at `layout.ts:121-122`.
- 🟢 **No art leaks across orgs.** `layout.db.test.ts:1279-1305` gives a second org a default set with art and asserts that only this org's sets come back.
- 🟢 **No new route.** The layout route is still `withAuth` user-tier with a UUID check (`src/app/api/rooms/[id]/layout/route.ts:15-26`). The seat-set image route's PUT, DELETE and GET are all `withAuth`.
- 🟢 **No Drive file id or credential reaches the client.** `setArtFromRows` sends only `hasImage` and `imageVersion` (`src/lib/seat-sets/art.ts:62`).
- 🟢 **Defensive client parse.** `toMapView` and `toSetArt` rebuild each entry from the fixed roles and directions and accept only valid values; a missing field gives `{}` (`src/lib/sprites/map-view.ts:109-123, 176-181`; tests `map-view.test.ts:332-358`).
- 💭 **`seatSetArt` is a plain `{}` keyed by set id** (`map-view.ts:177`). It is harmless because ids are server UUIDs. Optional: use `Object.create(null)`.

Follow-ups: none.
<<<<<<< HEAD

## Attempt 2
Agent: security-ai-generated-code-auditor. **No findings.**

- The rework changes only the `addArt` fixture literal in `src/server/layout/layout.db.test.ts` (~l.1275): `drive_file_id` is now `'file-0123456789'`.
- It touches no secret, no auth or org scoping, and no production code or migration; `org_id` is still bound via `$1`.
- The agent had no git access and could not diff the change. The orchestrator confirmed with `git show --stat fae3d3a5` that the commit touches only that test file and impl-log.
=======
>>>>>>> origin/main
