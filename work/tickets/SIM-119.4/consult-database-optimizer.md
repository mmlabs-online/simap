# Consult: database-optimizer — SIM-119.4

# SIM-119.4 consult (database-optimizer, read-only): run-record table, migration, size write, no tx across provider calls

Read: ticket, spec LAY-08 and §4 (lines 147/149, 838-881), D110-D117 and D190, the SIM-119.1, 119.3 and 119.2 consult/plan files, `db/migrations/README.md`, `src/server/layout/save.ts`, `src/server/audit/write.ts`, `src/server/db/tx.ts`, the `audit_log` DDL in `20261120150000_init.sql`, and `20261208170000_music.sql` for style. Nothing was run or written.

## Findings
1. **Two spec lines about the run row disagree.**
   - Ticket scope lists: id, org_id, room_id, actor_sub, prompt ≤ 2,000, provider, model, step, outcome, reason, summary, created_at.
   - Spec §4 `AiLayoutRun` has the same fields.
   - The spec's outcomes are `ok / prompt_invalid / provider_error / bad_output`.
   - Neither lists an "in progress" state, but D114 needs a per-room lock that survives a provider call (see Finding 4).
2. **Audit constraints.**
   - `audit_log.actor_sub` is `uuid not null`, `entity_id uuid null`, and the table is append-only (init.sql).
   - `writeAudit(c, scope, …)` is the in-transaction helper (`src/server/audit/write.ts`). Its comment says meta holds "codes, field names and counts only".
   - A run id (uuid) fits `entity_id`, so "an audit row points to the run by id" works with no schema change.
3. **Room-save precedent.**
   - `saveRoomLayout` locks `rooms ... for update` first, checks `layout_version`, then writes `grid_w, grid_h, floor_zones, layout_version + 1` and an audit row (`save.ts:63-70, 234-256`).
   - `rooms_grid_pair_check` and `rooms_grid_size_check` already exist (`20261122120000_room_tile_layout.sql`).
   - `layout_out_of_bounds` is already in `API_ERROR_CODES` (`src/lib/api/error.ts:26`). No server function computes a "minimum size" yet.
4. **The D114 lock cannot be a transaction or a session advisory lock.** A transaction held across 1-3 provider calls is the thing to avoid. A session advisory lock leaks across pooled connections and breaks with a transaction-mode pooler (README: the migrator is the only direct-connection user). The lock therefore has to be a row with a lease.
5. **Retention.** The spec says "kept indefinitely like audit (D38)", so there is no purge job and no TTL on run rows. Only the lock table is ephemeral.

## Recommendations

### A. Migration `db/migrations/2026121113xxxx_ai_layout_runs.sql` (High path, plan approval)
- The timestamp must come after 119.1's `20261211130000_org_ai_settings.sql`. Use for example `20261211140000`.
- The file has a header comment in the music/org_settings style, then `set local lock_timeout = '5s';`. No `begin`/`commit` (the migrator refuses them). No `create index concurrently`. No seed, backfill or trigger on existing tables.
- Expand-only: two new tables, no existing table touched. The previous image ignores both. Rollback note: forward-only, a later migration drops the tables (back up first, because the runs hold prompts).

**Table `ai_layout_runs`** (append-only history):

| Column | Type | Notes |
|---|---|---|
| `org_id` | uuid not null | R6 |
| `id` | uuid not null default `gen_random_uuid()` | |
| `room_id` | uuid not null | **No FK** (see below) |
| `actor_sub` | uuid not null | No FK, so a memberless D86 super-admin works. Same as `audit_log`, `org_settings.updated_by` |
| `step` | text not null | check `in ('size','layout')`, named `ai_layout_runs_step_check` |
| `prompt` | text not null | `char_length(prompt) between 1 and 2000` |
| `provider` | text not null | `in ('anthropic','gemini')` |
| `model` | text not null | same check as `org_ai_settings_model_check` |
| `outcome` | text not null | `in ('ok','prompt_invalid','provider_error','bad_output')` |
| `reason` | text null | ≤ 200 chars, trimmed, no control characters |
| `summary` | text null | ≤ 200 chars |
| `created_at` | timestamptz not null default `now()` | |

- Primary key: `(org_id, id)`. This is the kudos precedent and the R6 convention (the README says every unique key includes `org_id`).
- **`room_id` has no FK.** Spec §4 says runs are kept indefinitely like audit. A forced room delete would otherwise be blocked (RESTRICT), or silently erase the run history and the prompts (CASCADE). `audit_log.entity_id` has the same no-FK rule, "because the entity may be gone". Document this in the header.
- Cross-field checks (named, null-safe):
  - `ai_layout_runs_outcome_check`: `reason` is not null when `outcome <> 'ok'`. `summary` is null unless `step = 'layout' and outcome = 'ok'`.
  - `prompt_invalid` only on `step = 'size'` (step 0 runs inside the size call).
  - Check `reason = btrim(reason)` and the length bound.
- **Do not add a `reason_code`/`error_code` column.** `reason` holds either the model's short refusal reason (`prompt_invalid`) or the simap code (`ai_quota`, `ai_unavailable`, `ai_key_invalid`, `ai_bad_output`). The simap code is set by our own code, never copied from a provider body.
- Indexes (all start with `org_id`, per the README):
  - `ai_layout_runs_org_room_created_idx (org_id, room_id, created_at desc, id desc)`. It serves "already tried" summaries for the room (`where step='layout' and outcome='ok' and summary is not null`, limit about 5) and the per-room run list. Add `include (summary)` only if the plan shows a heap-fetch problem, which at this volume it will not.
  - No actor or outcome index. Admins see runs through the audit screen (`audit_log` has its own indexes), and volume is tiny (an Admin-only, manual action).
- Append-only guard: **optional.** `audit_log`, `points_ledger` and `kudos` have one, but runs carry no money or budget invariant. Recommended: skip the trigger, since fewer triggers means fewer rollback and org-purge hazards. If Ming wants the history tamper-proof, copy the `audit_log_append_only` pattern and note that a future org purge must drop it.
- Row-count safety: a prompt is at most 2,000 characters (about 8 KB). No expected-volume problem, so there is no partitioning or retention job. Say in the header that growth is bounded by Admin clicks.

**Table `ai_layout_room_locks`** (the D114 lease, ephemeral):

| Column | Type | Notes |
|---|---|---|
| `org_id` | uuid not null | |
| `room_id` | uuid not null | |
| `actor_sub` | uuid not null | |
| `lease_until` | timestamptz not null | |
| `started_at` | timestamptz not null default `now()` | |

- Primary key `(org_id, room_id)`. No FK (a deleted room's stale row is harmless and expires). A `check (lease_until > started_at)` is optional.
- Acquire is one short transaction or a single statement:
  ```
  insert ... on conflict (org_id, room_id)
    do update set actor_sub=…, lease_until=…, started_at=now()
    where ai_layout_room_locks.lease_until < now()
  returning 1
  ```
  Zero rows returned means a run is in progress, so return 409 (new code, for example `ai_run_in_progress`). The ticket says "409"; the code name needs a decision (Q4).
- Release is `delete … where org_id=$1 and room_id=$2 and actor_sub=$3 and lease_until = $4` in a `finally`.
- The lease must outlast the longest legitimate run. Use a short lease (about 60 s) and **renew it before each provider call and repair round** with one `update … where lease_until >= now()`. A crashed process then frees the room within one lease instead of blocking it for the worst case. A failed renew means the lease was lost, so abort without recording `ok`.
- **Alternative if a second table is judged too much:** use a status column on `ai_layout_runs` (a `running` outcome, row inserted before the call and updated after). I reject it. It breaks "one row per attempt written in the same transaction as its audit row" (ticket AC5), it needs an UPDATE on an append-only history, and it needs a sweeper for crashed runs. A dedicated lease table is simpler and keeps the history clean.
- Why not `rooms.ai_run_lease_until`: it adds a column to the hottest table. `rooms` is `for update` locked by every layout save, so every lease renew would contend with saves.

### B. What never to store or log (R3, D111)
- **Never in `ai_layout_runs`:** the API key, key last 4, any `Authorization`/`x-api-key` header, the full system prompt, the catalog brief or JSON schema sent, the raw provider response, the plan JSON, and provider error bodies (they can echo key fragments, per the 119.2 consult).
- **Only the user's prompt goes in the row** (D115 requires it, and spec §4 says prompts are stored only here). It is not in audit `meta`, not in logs, and not in any error body.
- `reason` and `summary` are cleaned and truncated model text (`stripControl`, NFC, ≤ 200). A model-supplied `reason` could contain anything, so cap and clean it with the same helper `parseSizeSuggestion` uses (119.3). Never copy `Error.message`.
- Audit `meta` (via `writeAudit`): `{ run: <run id>, room: <room code>, step, outcome, provider, model }`. No prompt, no summary text, no reason text. This matches spec SYS-03 "small meta". The `reason` code can go in meta only if it is a simap code, not model text.
- Action names: `ai_layout.generated` (outcome ok) and `ai_layout.refused` (any other outcome, as the ticket words it). Entity `ai_layout_run`, `entityId` = the run id. Decide in the plan whether `provider_error`/`bad_output` count as "refused" or as a third action. The spec names only two actions, so the default is: `generated` = ok, `refused` = everything else.
- Logs: only `{event:"ai_call", provider, op, code, status}` as in the 119.2 consult. No prompt, no key.

### C. Transaction boundaries (never a tx across a provider call)
Order for both AI routes (all reads and writes via `orgQuery`, R6):

1. `withAuth` (admin). Validate the body (prompt ≤ 2,000, `readJson`, no extra keys) → 400/422 `invalid_request` etc. **These pre-validation failures are not AI attempts and are not recorded.** Spec: "every attempt" means an attempt that reached the model, so an empty or over-long prompt (rejected by the validator before the model) writes no run. Confirm this in the plan (Q2).
2. `readAiCredential` (119.1, a plain read, no tx held). `not_configured` or `needs_reentry` → 409 `ai_not_configured` (the 119.2 code). No run, no lock.
3. **Short read tx** (or plain pool queries): room exists (404), `disabled_at`, seats with occupants, device and pending-request flags, existing layout. Occupied → 409 `room_occupied`. `ExistingSeat` for `mapSeats` comes from here (same org-scoped read, as the 119.3 plan assumes).
4. **Acquire lease** (one statement, committed). 409 if held.
5. **Provider calls with no connection checked out.** For `generate`: call, `repairStep`, and up to 2 repair rounds (3 provider calls). Renew the lease before each call.
6. **One short final tx:**
   ```
   insert into ai_layout_runs ... returning id
   writeAudit(... action, entity 'ai_layout_run', entityId = id ...)
   ```
   If this tx fails, the user gets a 500 and no run or audit row exists. Acceptable and consistent with the ticket ("same transaction"). The lease release is a separate best-effort statement after the commit, in `finally`. A lease left behind by a crash simply expires.
7. Return the response. Provider failures map to 422/502 only (R7). Nothing after a write can emit 401/403.

Notes:
- The run and audit rows are written **after** the provider call, in one tx. This avoids a "pending" row and any UPDATE. The cost is that a process crash mid-call loses the attempt record. Say so in the plan as a known trade-off. Providers do bill for the call, but the Admin's key and the audit trail are their own.
- If the final tx fails after a successful generation, the draft is lost. Do not retry the provider. Return 500.
- `generate` writes **nothing** to `rooms`, `seats` or fixtures (AC3). The only writes are lock, run and audit. Test this with a DB assertion that `layout_version` and the seat/fixture row counts are unchanged.
- The run row must record the model and provider **at call time** (from the credential read in step 2), not re-read later, so a settings change mid-run cannot mislabel it.

### D. Size write under D116 (`layout_out_of_bounds`)
- Use a **separate route and a separate transaction** from the provider call. The `size` call (classify and suggest) is run + audit only. Confirming the size is a normal Admin write with no provider involved, so no lease is needed and it cannot repeat a provider call. Suggested: `PUT /api/rooms/[id]/layout/ai/size` (or a `confirm` sub-route). The ticket does not name this endpoint (Q1).
- Single transaction, same lock order as `saveRoomLayout` (room first, then seats if needed, catalog rows `for key share`/read in key order):
  1. `select layout_version, code, grid_w, grid_h, disabled_at from rooms where org_id=$1 and id=$2 for update` (404 if missing; refuse a disabled room the way layout save does).
  2. Optional `baseVersion` from the request: mismatch → 409 `layout_stale` (the existing code).
  3. Read the room's saved seats' tiles, fixtures' tiles and `floor_zones`, plus the catalog sizes for those items, to compute the **minimum size** (max over `tile_x + footprint w` and `tile_y + footprint h` at the stored rotation). This is a pure `src/lib` function to add. It is **not** in the 119.3 plan, so decide where it lives (Q3). For a room with no saved layout (`grid_w`, `grid_h` null) the minimum is 1×1 and the check always passes.
  4. If requested `w < min.w` or `h < min.h` → throw the refusal → 409 `layout_out_of_bounds` with `{ min_w, min_h }` in `details` (the same way other 409s carry details; check `apiError` for the details shape). Do this **before** the update.
  5. Bounds: `1 ≤ w,h ≤ 64` (same as `SIZE_JSON_SCHEMA`) → else 422 `invalid_request` field-level, in the validator, before any DB work.
  6. `update rooms set grid_w=$3, grid_h=$4, layout_version = layout_version + 1, updated_at = now() where org_id=$1 and id=$2 returning layout_version`.
  7. `writeAudit` action `room.size_set` or reuse `room.layout_save`? **Recommend a new action** `room.layout_size` with meta `{ w, h, from_w, from_h, ai_run: <run id> }`. "Audited as a room change" is satisfied, and it does not claim a layout was saved. The spec's "audited as a room change" needs a plan note.
- **Bump `layout_version`** so a stale editor cannot save over the new size silently, and return the new version so SIM-119.5 can update the editor's `baseVersion`. The ticket does not say this explicitly, so list it as an assumption.
- Which run does the size write belong to? The classify and suggest call wrote a run row (step `size`) and audit row. Linking the confirm to it via `ai_run` in meta needs the client to send the run id, and the server must check it exists in the same org and room. Simpler: do not link (Q5).
- Note: `rooms_grid_pair_check` is satisfied because both columns are written together.
- A too-small size also depends on seats the room holds right now. The seat lock is not needed (a seat's tile cannot change without `rooms ... for update`, because layout save takes the room lock first), so only the room lock is required. Verify this claim against `saveRoomLayout` (it locks the room first, then seats ascending).

### E. Concurrency and R6
- Every query goes through `orgQuery` with `org_id = $1` from the verified token; `room_id` from the URL is only ever used together with it. A foreign org's `room_id` returns 404 (no existence leak) before any lock or run write. Also guard `actor_sub`: a D86 super-admin has `ctx.sub` and no member row, which is fine because there is no FK.
- The cross-org check for the "already tried" read: `where org_id=$1 and room_id=$2` only. Never read another org's runs.
- Two concurrent `generate` calls on one room: one gets the lease, the other 409. Two concurrent `size` confirms: serialised by `rooms for update`.
- Lease vs layout save: a layout save during a generation is allowed (the draft returns stale, and the editor's `baseVersion`/`layout_seats_changed` checks catch it at save). Do not hold the room lock for the generation.

### F. schema-check and tests (R5, R2)
- `scripts/schema-check.mjs`: new section (SIM-119.1 uses 40, so this is 41) and the "later run applies it" line. Cases: columns and types; a valid insert; each check name (step, outcome, provider, model, prompt empty and 2,001 chars, reason and summary length, `outcome<>'ok'` without reason); duplicate `(org_id,id)`; lock table PK conflict and the lease upsert returning 0 rows when held and 1 row when expired; exact constraint and index name sets; `org_id not null` (R6 catalogue).
- `*.db.test.ts` (`pnpm test:db`): run + audit rows in one tx (kill the audit insert and prove the run row is not left behind); org scoping (A cannot read B's runs or locks); `generate` leaves rooms/seats/fixtures untouched; `layout_out_of_bounds` returns the minimum and writes nothing; success bumps the version and writes one audit row; concurrent lease acquire (two clients, one wins); lease expiry; the prompt text is not in any `audit_log.meta`.
- Handler unit tests with a fake `LayoutAi` (ticket plan): add one that the fake provider is called while **no `pool.connect()` client is checked out** (a fake pool counter), which proves "no transaction across the provider call".
- README entry in the existing style (near line 341), noting expand-only, no FK on `room_id`, kept indefinitely.

## Risks
1. **Lease and crash.** A crash mid-run loses the run row, and the lock blocks the room until the lease expires. Mitigated by a short renewed lease. Residual: an Admin waits up to one lease.
2. **Clock skew** between app instances matters only for `lease_until`. Compare with DB `now()`, never the app clock. Use `now() + interval` in SQL.
3. **Run and audit written after the call.** If the final tx fails, the call was paid but unrecorded. Accepted and documented.
4. **Prompt retention.** Prompts are kept indefinitely (the user said no UI warning). They may contain personal or confidential text. Mitigation: the `prompt` column is read only by the audit screen and the room's "already tried" read (which needs only `summary`, not `prompt`). Select `summary` only, never `prompt`, in the repair and "already tried" paths. A future purge needs a new migration, so mention that in the header.
5. **Hotspots (rebase):** `db/migrations/README.md`, `scripts/schema-check.mjs` (section 41), `src/lib/api/error.ts`, `src/ui/copy/api.ts` (new codes: `ai_prompt_invalid`, `room_occupied`, `ai_run_in_progress` or similar, `ai_not_configured` already from 119.2). Order the migration after 119.1's timestamp.
6. **Missing minimum-size function.** `layout_out_of_bounds` has no server implementation of "minimum size". If it is computed in `src/server` only, the editor and the 119.5 dialog cannot share it. Put it in `src/lib` (pure, testable) and reuse it.
7. **`apiFetch` re-sends once on 401/403.** A provider 401 must never become a simap 401 (R7). The mapping in the 119.2 consult handles it. Add a test that no AI route emits 401/403 except through `withAuth`.
8. **Lease renew inside the repair loop** adds a DB round trip per round. That is negligible at 1-3 rounds, but renew must not run inside a transaction either.

## Open questions
- **Q1 (non-blocking, needs a choice in the plan).** Which endpoint confirms and saves the size (D116)? Recommend `PUT /api/rooms/[id]/layout/ai/size`, a provider-free write. The ticket names only the `size` POST and "Saving the confirmed size at once".
- **Q2.** Are validator rejections (prompt empty or > 2,000 chars) recorded as runs? Recommend no (they never reach the model; nothing to audit but a 422).
- **Q3.** Where does `minimumGridSize(room layout, catalog)` live (new pure function in `src/lib/layout-editor/` or `layout-ai/`)? It is not in 119.3's file list.
- **Q4.** Code for the concurrent-run 409 (`ai_run_in_progress`?) and its copy.
- **Q5.** Should the size confirm carry the originating run id (linking size write to run)? Recommend no; keep it provider- and run-free.
- **Q6.** Does a size confirm bump `layout_version`? Recommended yes, with `baseVersion` optional.
- **Q7.** `ai_layout.refused` only for `prompt_invalid`, or for every non-ok outcome? Default above: every non-ok outcome.
- **Q8.** Does generation re-read seats after the provider call, or use the pre-call read? Recommend the pre-call read, because save's `layout_seats_changed` already catches changes, which keeps the DB out of the call loop.

Files read: /home/user/wt-SIM-119.4/work/tickets/SIM-119.4/ticket.md, /home/user/wt-SIM-119.4/docs/spec-v1.md (lines 147, 149, 838-881), /home/user/wt-SIM-119.4/work/decisions.md (D38, D110-D117, D190), /home/user/wt-SIM-119.4/db/migrations/README.md, /home/user/wt-SIM-119.4/db/migrations/20261120150000_init.sql, /home/user/wt-SIM-119.4/db/migrations/20261122120000_room_tile_layout.sql, /home/user/wt-SIM-119.4/db/migrations/20261208170000_music.sql, /home/user/wt-SIM-119.4/src/server/layout/save.ts, /home/user/wt-SIM-119.4/src/server/audit/write.ts, /home/user/wt-SIM-119.4/src/server/db/tx.ts, /home/user/wt-SIM-119.1/work/tickets/SIM-119.1/plan.md, /home/user/wt-SIM-119.3/work/tickets/SIM-119.3/plan.md, /home/user/wt-SIM-119.2/work/tickets/SIM-119.2/consult-api-platform-engineer.md.
