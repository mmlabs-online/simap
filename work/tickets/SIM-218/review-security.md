# SIM-218 security review

# Security review: SIM-218 (one SiLoteri kiosk per org)

**Verdict: PASS. No blockers and nothing that must be fixed. Two notes.**

Scope: I read `src/server/layout/pg-error.ts`, `src/server/layout/save.ts`, `src/server/db/tx.ts`, `src/app/api/rooms/[id]/layout/route.ts`, the error handling in `src/server/http/with-auth.ts`, the kiosk changes in `src/lib/validate/layout.ts`, `src/lib/layout-ai/brief.ts`, `src/lib/layout-ai/compile-gate.ts`, `src/lib/api/error.ts`, `src/lib/map-items/library.ts`, the `kiosk_limit` copy in `src/ui/copy/api.ts` and `src/ui/copy/roomlayout.ts`, the SIM-218 tests in `src/server/layout/save.test.ts`, and the SIM-214 index in `db/migrations/20261216110000_lottery_schema.sql:310`. I had no Bash, so I could not run the checks. This review is from reading the code only. R5 (green checks) still needs the impl-log results.

## Findings

### 🔴 Blockers
None.

### 🟡 Should-fix
None.

### 🟢 Confirmed safe (the points you asked me to check)

1. **The error mapping leaks nothing from Postgres or other orgs.** `kioskConflict` (`src/server/layout/pg-error.ts:6-9`) only checks `code === "23505"` and `constraint === "layout_fixtures_org_kiosk_lottery_key"`. `inTx` (`save.ts:46`) then returns a fixed object, `{ ok: false, status: 422, code: "kiosk_limit" }`. It never copies `err.detail`, `err.message`, the table, the index name or any room id into the response. The route passes only `r.status` and `r.code` to `apiError` (`route.ts:38-39`). The Postgres `detail` (`Key (org_id)=(...) already exists`) would only ever name the caller's own `org_id`, and it is dropped anyway. Both copy strings (`api.ts:34`, `roomlayout.ts:121`) are fixed text and do not say which room holds the kiosk. So the answer reveals nothing about other rooms, even in the caller's own org. Any other error is rethrown unchanged (`save.ts:47`). `with-auth.ts:115-118` then logs only `{ event: "api_unhandled", code }` and answers a generic 500 `internal`, so no Postgres detail reaches logs or responses (R3).

2. **No cross-org reads were added (R6).** The mapping adds no query. The org-wide rule is enforced by the partial unique index `on layout_fixtures (org_id) where sprite_key = 'kiosk.lottery'`. It is keyed by `org_id`, so one org's kiosk can never block another org's. The fixture delete and insert in `save.ts:212-236` were already there and are scoped by `orgQuery` (`org_id = $1` from the verified scope). The plan's DB test "another org places its own kiosk while this org has one" covers isolation.

3. **The transaction rolls back before the response.** `withTx` (`tx.ts:17-25`) runs `rollback`, releases the client, and rethrows. The mapping in `inTx` runs only after that, so the 422 goes out only after the rollback. The room version bump, the audit rows and the re-read all come after the failing insert, so none of them run. `stopJukebox` runs only when `result.ok` (`save.ts:276`), so a refused save does not stop the jukebox. `save.test.ts:533-546` checks this order: it ends with `fixture insert`, `rollback`, with no `room update`, `audit` or `re-read`. `save.test.ts:548-557` checks that a 23505 on another constraint, and a non-Postgres error, are rethrown after the rollback, so the mapping is not too broad.

4. **R7 holds.** `kiosk_limit` is a 422 domain refusal. No new 401/403 path was added. The only write before the refusal is inside the transaction that is rolled back, so `apiFetch`'s re-send on 401/403 is not triggered.

5. **The AI cannot be prompted into placing a kiosk.** There are three independent guards. None depends on the model behaving.
   - **Brief:** `itemRole` returns null for `KIOSK_KEY` (`brief.ts:28`). The key never enters the brief or the plan schema enum, even if an Admin moves the kiosk to another group (the check is by key, not by the editable `group_name`).
   - **Compile gate:** any compiled fixture whose sprite is not in `ctx.brief.items` is refused with `not_in_palette` (`compile-gate.ts:154-156`). A plan that names `kiosk.lottery` anyway, whether through prompt injection in the room brief or a hand-crafted response, cannot get through. `compile.test.ts` covers this (plan AC 9).
   - **Save:** any AI result that is applied still goes through `PUT /api/rooms/{id}/layout`. There the validator refuses two kiosks in one room (`validate/layout.ts:174`) and the DB index refuses a second kiosk in the org.

   Prompt injection could at worst make the model *name* the item. It cannot get one placed.

6. **R1 layers are respected.** `pg-error.ts` starts with `import "server-only"` and is imported only from `src/server/layout/save.ts`. The lib files (`brief.ts`, `validate/layout.ts`, `library.ts`) import only `@/lib/sprites/kiosk`.

### 💭 Notes (optional, no action needed for PASS)

- **N1 – the AI exclusion depends on the kiosk having a library spec** (`src/lib/layout-ai/brief.ts:27-28`). The `KIOSK_KEY` check sits inside `if (spec.libraryKey !== null)`. Today `kiosk.lottery` is a registry key, and custom rows use `custom.<n>` keys, so the check always runs. If a later change ever gave the kiosk a catalog spec with `libraryKey === null`, the row would fall through to `"furniture"` and be offered to the model. The compile gate would not catch it then, because the key would be in the brief. Only the per-room validator and the DB index would remain, and they cap the number of kiosks without stopping the AI from placing one. Possible one-line hardening: move `if (key === KIOSK_KEY) return null;` above the `libraryKey` branch. This is not needed for this ticket.
- **N2 – any other path that inserts a kiosk would surface as a 500.** Only `saveRoomLayout` inserts into `layout_fixtures` with a sprite key today, so the mapping covers every path. If a later ticket (for example SIM-219 to SIM-221, or a seed or import tool) adds another insert path, it needs the same `kioskConflict` mapping. Otherwise a second kiosk would show up as a 500 `internal`. That would not leak anything, but it would be the wrong status.

## Follow-ups (out of scope)
- If you take N1, the change is in `src/lib/layout-ai/brief.ts` and could ride along with SIM-220 or a later layout-ai ticket.
