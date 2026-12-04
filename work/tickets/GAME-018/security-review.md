# Security review — GAME-018

## Attempt 1

## Security review: GAME-018, attempt 1 (read-only)

I found no 🔴 or 🟡 issues. Limit: I had only Read, Grep and Glob, no Bash. So I did not run `git diff` against `origin/feature/change-game-ui`, I did not run the checks, and I did not read the test files. I read the focus files as they are on the branch.

### Findings

🟢 **Every write uses the user-tier wrapper and touches only the caller's own row.** GET, PUT and DELETE in `/home/user/simap/src/app/api/me/look/route.ts:13-49` and the legacy route `/home/user/simap/src/app/api/me/pixel-look/route.ts:12-48` all use `withAuth({ tier: "user" })`. Each passes only `ctx.scope` and `ctx.sub`, and no member id comes from the body. Each member select and update filters `org_id = $1 and sub = $2`:
- `look.ts:57,110-111,138,147-148`
- `pixel-look.ts:23,48-50`

🟢 **Every referenced id is resolved inside the verified org.** `readLookOptions` (`/home/user/simap/src/server/character-options/look-options.ts:22,32,45`) reads colours, hair styles and wardrobe items through `orgQuery` with `org_id = $1`. `orgQuery` binds `scope.orgId` as `$1` and refuses SQL without that filter (`src/server/http/org-scope.ts:21-24`). `refusedKey` and `rowOf` (`/home/user/simap/src/lib/character-look/refs.ts:60-95`) look ids up only in that set, so nothing is ever read by id alone.

🟢 **The visible-or-already-worn rule is applied per key, and kind and slot are checked.**
- The worn check compares the same key only: `refs.ts:92` (`row.hidden && worn[key] !== id`).
- Colours must match their kind (`refs.ts:66`).
- `top` accepts only slot top or outfit, and headwear and face must match their own slot (`refs.ts:69-73`).
- The worn set is built after the member row is locked (`look.ts:63-67`). It uses the stored v2 look, else the old index look mapped to seeded rows (`refs.ts:47-56`).
- The hair mode comes from the item row, not the client (`src/lib/character-look/resolve.ts:89`).

🟢 **Only known keys are accepted, and the body size is capped.** `validatePixelLookV2` (`/home/user/simap/src/lib/validate/pixel-look-v2.ts:14-15`) refuses any key outside the 8 known ones. That includes `outfit`, `hairMode` and an own `__proto__` key from `JSON.parse`. Values must be canonical UUIDs (`:20`). `readJson(req, 1024)` (`route.ts:26`) enforces the cap from the content-type, Content-Length and a running byte count (`src/server/request/read-json.ts:7-22`).

🟢 **One 422 `not_allowed` covers every bad reference, so nothing leaks.** Foreign, unknown, hidden-not-worn, wrong-kind and wrong-slot refs all throw the same `LookAbort(notAllowed)` (`look.ts:106`, `pixel-look.ts:42-43`). The check runs in memory against the org's own rows, so foreign and unknown ids take the same path with no extra query.

🟢 **Lock order is consistent and the check cannot race an Admin edit.**
- The save locks in this order: `wardrobe_items_seed`, then the catalog row `for update` (`src/server/character-options/edit.ts:58-69`), then the member row `for update` (`look.ts:48,57`), then plain option reads (`:63`).
- Every Admin option and item write takes the same catalog lock first: character options through `inTx` (`edit.ts:80`), wardrobe through `src/server/wardrobe/edit.ts:5-12`. Outside tests, the only insert or delete on option tables is `edit.ts:128`, also under `inTx`.
- The catalog row always exists after the seed (`db/migrations/20261204180000_character_options.sql:65`).
- So a hide that commits during a save is seen by the save, and the two cannot deadlock.
- The ticket Handoff names "option/item/member rows". Here the member row is locked before the option reads, but those reads take no row locks, so the order is equivalent.

🟢 **R7 holds.** 401 and 403 come from `withAuth`. Every refusal inside the save throws inside `withTx`, so the seed safety net and any write roll back before the refusal is returned (`look.ts:46-74,133-166`). The audit row is written only after the update succeeds, and no refusal comes after it. The domain `member_deactivated` 403 (`look.ts:62,143`) is the existing backstop (plan Assumption 9). Nothing has been written when it is returned, so `apiFetch` retrying it is harmless.

🟢 **The legacy route cannot bypass the rules.**
- `setOwnPixelLook` runs through the same `withLookLock`.
- It maps the index look with `v1Refs`. If a seeded row is missing, the result is null and the save is refused.
- It applies `refusedKey` to skin, hair, style and shirt (`pixel-look.ts:40-44`).
- It sets `pixel_look_v2 = null`, so the newest write wins (`:48-50`).
- DELETE goes to `resetOwnLook`.
- Pants is not checked on this route. The index form never stores a pants ref; it always implies `pants.0`. This matches the plan.

🟢 **Layout reads do not leak another org's data.** The occupant join is `o.org_id = s.org_id and o.id = s.occupant_id` with `s.org_id = $1` (`/home/user/simap/src/server/layout/layout.ts:89-98`). The options read is org-scoped and happens once (`:235-236`). The `character` sent to the map holds hex values, style keys and item keys only, with no option ids.

🟢 **Audit meta and the client bundle contain no secrets.**
- Audit meta is `{fields, self, look}`, and `look` holds only row ids or null (`look.ts:120,158`, `pixel-look.ts:59`).
- `/home/user/simap/src/ui/portal/pixel-look-api.ts` uses the bearer `apiFetch` with relative paths. It has no env reads, keys or tokens, imports only `@/lib/**` (R1), and validates replies before use (`:22-27,79-93`).

🟢 **Notes, all outside this ticket's changes:**
- The legacy PUT still uses the default 16 KiB cap (`pixel-look/route.ts:25`). The index body is tiny, so this is harmless.
- `GET /api/character-options` and `GET /api/wardrobe-items` return hidden rows (names included) to the user tier. The plan keeps this on purpose: the picker needs hidden rows to show a worn hidden option. It is an existing contract.
- `readLookOptions` would fail with a 500 if the DB ever held a colour `kind` outside `COLOUR_KINDS` (`look-options.ts:62-63`). Only a DB check constraint, which I assume exists, prevents that.

### Follow-ups (out of scope)
None that block. One option for later: a lower body cap on the legacy route, as defence in depth.

**Summary:** No blockers. Every look write is user-tier and limited to the caller's own row. Every reference is resolved inside the verified org with the same-key worn rule and the kind/slot checks. Extra keys are refused, the body is capped at 1 KiB, and every bad reference gets the same 422 `not_allowed`. The lock order is race-safe, R7 holds, and the hardened legacy route cannot bypass the rules. Security PASS, pending green checks and a diff check, neither of which I could run.
