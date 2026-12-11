# Consult: api-platform-engineer — SIM-119.4

# Consult: api-platform-engineer — SIM-119.4 (AI layout size + generate routes)

Sources read: ticket, spec LAY-08 (l.838-881) and §4 (l.147-149), D110-D117 and D190, the 119.1 plan (READY), the 119.3 plan (slice A, BLOCKED on Q1), the 119.2 consults (not yet a plan), `src/lib/api/error.ts`, `src/server/http/with-auth.ts`, `src/app/api/rooms/[id]/layout/route.ts`, `src/server/layout/save.ts`, `draft.ts` `resizeRoom`. Provider details are not my concern here; they follow the 119.2 consults.

## Findings

1. **A room-size save has no existing server path.** `PUT /layout` saves size only together with a full layout, under `rooms ... for update` and `baseVersion` (`save.ts:62-70`). `resizeRoom` (`draft.ts:296`) holds the editor rule: a full-room floor stretches, other zones are clipped, items never shift, and out-of-range sizes are refused with `layout_out_of_bounds`. D116 needs the same rule on the server. If it is skipped, a saved shrink leaves a floor zone outside the grid and the next normal save fails. `LAYOUT_LIMITS.grid` is the cap.
2. **Spec §4 has no "running" outcome** (`ok` / `prompt_invalid` / `provider_error` / `bad_output`), and AC5 wants one run row plus one audit row written in the same transaction. So the D114 "run already in progress" guard cannot be a run row. It needs a separate mechanism.
3. **The size and generate calls are separate HTTP calls with no server state between them.** Without a check, a client can call `generate` with any prompt and skip step 0. That would break D115 ("only a valid prompt becomes a layout").
4. **`withAuth` already covers R7.** Its 401/403 all happen before the handler. A thrown error becomes 500 `internal`. For a super-admin non-GET it writes an `access.super_admin` row before the handler, which is an auth-wrapper effect and is fine. So R7 only constrains the handler: it must never emit 401/403, and every provider failure must map to 422/502 (119.2 does this in its port).
5. **`ApiErrorBody.error`** carries only `rooms`, `room`, `cells`, `limit`, `cap`, `remaining` and `field`. It has no place for `reason` (D115) or the minimum size (D116). `room_occupied` and the `ai_*` codes do not exist yet (119.2 adds the four `ai_*` provider codes and probably `ai_not_configured`).
6. **Neighbouring layout API is camelCase** (`baseVersion`, `LayoutSaveValue`), and the 119.3 `AiLayoutResult` is camelCase too. The 119.1 settings API is snake_case. The layout AI routes sit next to `/layout`, so they should follow it.
7. **Gateway timeouts are the real deadline.** 119.2 suggests 60 s per generate call, so 3 calls can reach 180 s. Typical reverse proxies cut idle responses at 60-100 s. The deployment's proxy timeout is unknown, so the overall deadline is a decision for Ming (Q4).

## Recommendations

### A. Route contract (all `withAuth(..., { tier: "admin" })`, `no-store`, `force-dynamic`, UUID check then 404 `not_found`, as in `/layout/route.ts`)

Three routes under `src/app/api/rooms/[id]/layout/ai/`. The ticket names two; the size save needs its own call, because the Admin edits the size between suggestion and confirmation.

| Route | Request | 200 |
|---|---|---|
| `POST .../ai/size` | `{ prompt }` | `{ runId, w, h, reason, sizeReason, room: { w, h, minW, minH, layoutVersion } }` |
| `PUT .../ai/size` | `{ w, h, baseVersion }` | `{ w, h, layoutVersion }` (new version) |
| `POST .../ai/generate` | `{ runId, tried?: string[] }` | `AiGenerateResponse` (section E) |

- `prompt`: string, NFC, trimmed, 1 to 2,000 code points. Control characters other than newline are refused with 400 `invalid_request`. Count code points, so it matches DB `char_length`.
- Reject unknown keys. Use `readJson` with a small body cap (about 8 KB).
- Nothing is saved by `POST size` except the run row and its audit row (AC1). Nothing is saved to the layout by `generate` (AC3).
- **Step 0 and 1 in one provider call** (spec): one structured call returning `SizeSuggestion`. `valid:false` gives **422 `ai_prompt_invalid`**. Body: `{ error: { code, reason, runId } }`. `reason` is the model's text, already sanitized by `parseSizeSuggestion` (≤200 chars, NFC, no control chars), and the UI must render it as plain text. Add `reason?: string` and `runId?: string` to `ApiErrorBody`. The refusal is recorded (step `size`, outcome `prompt_invalid`) and a refused audit row is written. Nothing else happens (D115).
- **Size from the model:** `parseSizeSuggestion` returns `bad_output` for 0 or 65. I recommend the route clamps to `[3x4 .. LAYOUT_LIMITS.grid]` instead, because the 3x4 floor comes from `roomFrame` (a perimeter room needs 3x4). That gives a usable suggestion, not a 502 for a slightly-off number. Q5.
- `minW`/`minH` in the 200 let the UI block a too-small edit before it asks. The authoritative check is the PUT.
- **`PUT size` (D116)**, one transaction in `save.ts` style: `rooms ... for update` (404), check `baseVersion` (409 `layout_stale`), compute the minimum from stored seats and fixtures (footprint-aware, from `catalogSpecs`) and refuse with **409 `layout_out_of_bounds`** and `{ error: { code, min: { w, h } } }` (add `min?: { w: number; h: number }` to `ApiErrorBody`). Then apply the `resizeRoom` floor rule, update `grid_w`/`grid_h`/`floor_zones`, and **bump `layout_version`**, so an editor open with an older draft gets `layout_stale` on save and cannot overwrite the new size. Write an audit row in the same transaction ("audited as a room change"; use one new action, for example `room.layout_resize`, meta `{ from: "WxH", to: "WxH", run: runId }`). If `w`/`h` equal the stored size, return 200 with no write, no bump and no audit, so the call is idempotent. Prefer sharing the resize and bounds logic with `src/lib/layout-editor/draft.ts` in `src/lib` (pure) instead of a second copy.
- `generate` takes the size from the saved room (resolved grid), not from the request. The saved size is the source of truth (D116 "saved immediately"), and it is one less field to validate.

### B. Ordering inside each handler (R7 and side effects)

Size step (`POST size`), in this order. Everything before the first write is a pure refusal:
1. `withAuth` (all 401/403 live here).
2. Parse and validate the body (400 `invalid_request`). Then the pool (503 `unavailable`).
3. `readAiCredential`: `not_configured` or `needs_reentry` gives 409 `ai_not_configured` (the 119.2 code). Never 401/403.
4. Read the room (404). Check occupancy (409 `room_occupied`, any seat with `occupant_id`). Do this **before** any provider call, so a refusal costs nothing.
5. Acquire the room lease (section C). Conflict gives 409 `ai_run_in_progress`.
6. Provider call(s), outside any transaction (the 119.2 consult requires this).
7. One short transaction: insert the run row, insert the audit row. Then release the lease (in `finally`).
8. Respond.

Only steps 5 and 7 write, and from step 5 on the handler emits only 200, 409, 422 or 502. No 401/403 is possible after the lease, since `withAuth` already ran. Add the standard test: a spy on the routes that no code path returns 401/403 except through `withAuth` (119.2 plans the same).

**Generate** adds, between steps 3 and 5: load the run named by `runId` and require it belongs to this org, room and `actor_sub`, has `step = size` and `outcome = ok`, and is not older than a set age (24 h suggested). Otherwise return **422 `ai_prompt_invalid`** with `reason: "prompt not checked"`. The prompt is then read from that run row, not sent again. This enforces D115 server-side, rules out a client-supplied prompt that differs from the checked one, and shrinks the body. "Another option" reuses the same `runId` with a new `tried` list. If the Admin edits the prompt, the dialog starts again at `POST size`.

### C. Concurrency (D114): lease row, not a run row

- Add to the migration a small table `ai_layout_leases(org_id uuid not null, room_id uuid not null, lease_id uuid not null, actor_sub uuid not null, expires_at timestamptz not null, primary key (org_id, room_id))`, with an FK to `rooms` on delete cascade (so a forced room delete, ROO-01, is not blocked).
- Acquire: `insert ... on conflict (org_id, room_id) do update set lease_id=$new, actor_sub=$sub, expires_at=now()+$ttl where ai_layout_leases.expires_at < now() returning lease_id`. No row returned means 409 `ai_run_in_progress`.
- TTL = overall deadline + 30 s. A crashed process frees itself.
- Release: `delete ... where org_id=$1 and room_id=$2 and lease_id=$3`. Matching `lease_id` means a late release cannot delete a later holder's lease.
- Both the size call and the generate call take the lease (one generation per room, D114). The two calls are never in flight at the same time for one room, but the Admin may click "Another option" twice or two Admins may race.
- Rejected options:
  - Session advisory lock on a held pool connection: pins a connection for up to 2 minutes and leaks on abort.
  - In-process `Map`: not correct across instances, and lost on restart.
  - A `running` row in `ai_layout_runs`: needs a spec §4 change (a fifth outcome) and a second write per run.
- This table is outside the ticket's scope list. Record it in the plan (R4) and a one-line §4 note. It lives in the same High-path migration, so it goes through the plan approval anyway.
- R6: both new tables get `org_id`, every query through `orgQuery`, and `schema-check` section 41 covers them (exact constraint names, as in 119.1).

### D. Order of the run-row write relative to the provider calls

- **Write the run + audit after the last provider call, in one transaction.** Never open a transaction around the provider calls and never write a "pending" row. This matches AC5 and the spec's four outcomes.
- Cost: a process crash mid-call leaves no row. Accepted: the lease expires, and the org's provider dashboard shows the call. Document it.
- **The recording write must not use `req.signal`.** If the browser tab closes, the provider calls abort, but the run row and the lease release still happen. Outcome `provider_error`, reason `client_aborted`. Test with an aborted signal: row exists, lease gone.
- Outcome mapping:
  - plan accepted (even with dropped items) → `ok`;
  - any provider failure → `provider_error`, `reason` = the `ai_*` code;
  - unusable output → `bad_output`, `reason` = the field name.
- Audit: `ai_layout.generated` for `ok`, and `ai_layout.refused` for the other three. Meta `{ run, step, outcome }`. The prompt is never in the meta (§4 keeps it in the run row).
- Each run row stores `provider`, `model` (from the credential), `step`, `summary` (plan summary for `ok` layout runs; the size reason for `ok` size runs).
- The key never reaches this module's logs. Log `{ event: "ai_layout_run", step, outcome, provider }` at most.

### E. Generate loop, deadline and response DTO

**Overall deadline** (a constant in `src/server/ai/`, with `now()` injected for tests):
- `T_total` (suggest 120 s, see Q4). `deadline = now() + T_total`.
- Before each call: `remaining = deadline - now()`. Per-call `timeoutMs = min(callCap, remaining)` and `signal = req.signal`. The 119.2 port combines the two with `AbortSignal.any` and the timeout.
- Round 0 always runs. Skip a **repair** round when `remaining < 15 s` (suggest) or `req.signal.aborted`.
- **Always degrade from a compiled result, never fail it.** The first compile always yields a valid layout (failing items are left out, per the 119.3 plan). So on a repair-round provider error, a bad output or a deadline hit, finish with the last compile: failing items become `dropped_item` warnings, outcome `ok`, `reason` = `repair_skipped:<code>` or `deadline`. Only a failure in round 0 returns an error.
- Interface need for **SIM-119.3b**: `repairStep` today decides `repair` or `done` only from `round`. 119.4 needs a way to finish now (for example `repairStep(state, output, { canRepair: false })`, or `finishRepair(state)`), so the loop can stop on the deadline without another model call. Put this in the 119.3b plan.
- Provider failure in round 0 maps to 422 `ai_key_invalid` / `ai_quota` or 502 `ai_unavailable` / `ai_bad_output` (the 119.2 mapping), never 401/403.
- `tried`: at most 5 strings, each cleaned like `summary` (control characters out, NFC, ≤200 code points). They come from the client, so they are untrusted: put them in the user message inside a delimited block, never in the system prompt.
- Occupancy is read at the start (step 4) and the protected-seat snapshot comes from the same read (`hasDevice`, `hasPendingRequest`, org-scoped). Re-read `layout_version` in the final recording transaction and return it as `baseVersion`. The editor's normal save then catches drift (`layout_stale`, `layout_seats_changed`).

**Response for SIM-119.5** (camelCase, JSON-safe; the 119.3 `AiLayoutResult` as-is plus metadata):
```
200 {
  runId: string,
  baseVersion: number,          // layout_version the draft was generated against
  grid: { w, h },               // = layout.w/h, saved size
  repairRounds: 0 | 1 | 2,
  degraded: null | "deadline" | "repair_failed",   // so the UI can say "partly repaired"
  layout: AiLayoutResult        // w,h,floors,fixtures,seats,removedSeatIds,unplacedSeatIds,warnings,summary
}
```
- Put `AiGenerateResponse`, `AiSizeResponse` and a reader (`readAiGenerateResponse(unknown)`) in `src/lib/layout-ai/` so UI code (pages to ui to lib, R1) can parse it without importing server code. Follow the pattern of `readAiSettingView`.
- Error bodies stay `{ error: { code, ... } }`. Add UI copy for every new code in `src/ui/copy/api.ts` (`satisfies Record<ApiErrorCode, string>`).

### F. Error codes to add (hotspot with 119.1/119.2: `error.ts`, `copy/api.ts`; expect a rebase)

`ai_prompt_invalid` (422), `room_occupied` (409), `ai_run_in_progress` (409). From 119.2: `ai_not_configured` (409), `ai_key_invalid` / `ai_quota` (422), `ai_unavailable` / `ai_bad_output` (502). `layout_out_of_bounds` and `layout_stale` already exist. All are non-auth codes.

### G. Tests worth adding beyond the ticket's list

- Handler unit tests with a fake `LayoutAi` and fake clock:
  - invalid prompt records a refused run, writes no layout, and 422 carries `reason`;
  - generate with an unknown, other-actor, other-room, other-org or `prompt_invalid` run → 422;
  - repair stops on deadline and returns the degraded result; an aborted `req.signal` still records and releases;
  - second concurrent call → 409 and its provider is never called; the lease is released on every path, including a thrown error;
  - occupied room → 409 before any provider call or lease (assert 0 provider calls).
- DB tests: PUT size (too small, `min` correct, stale version, no-op on same size, floor zones stretched/clipped, audit row, version bump); the lease (second acquire fails, expired lease is taken over, late release does not delete a newer lease); org scoping (R6) for runs and leases; **generate leaves `rooms`, `seats`, `layout_fixtures` untouched** (compare `layout_version` and `updated_at`); run row and audit row both exist or neither does.
- Secret hygiene: a sentinel API key and a sentinel prompt string must not appear in logs or any response body, including the audit `meta`.

## Risks

- **Reverse-proxy timeout** below `T_total` would cut the response while the run continues. The Admin sees a network error, the run row still lands, and a retry hits the lease (409 until expiry). Mitigation: the lease TTL equals the deadline plus margin; the UI treats a dropped connection as "try again in a minute". Ming should check the proxy timeout (Q4).
- **Size save without the draft** bumps `layout_version` and changes the room before any layout exists. If the Admin then abandons the dialog, the room keeps the new size. This is what D116 asks for ("lưu ngay"), but 119.5 must reload the layout after the PUT.
- **Seat snapshot is taken at the start** of a run of up to two minutes. A device or request added in that window is not protected in the draft. The final `layout_version` check and the normal save's `layout_seats_changed` limit the damage, but they do not cover a device added to an existing seat. Accept and note it, or re-read protection flags at the end and add warnings.
- **The lease table is a scope extension** outside the ticket text and spec §4. Needs plan approval (High path anyway).
- **`tried` and the model's `reason`/`summary` are untrusted text.** The UI must never render them as HTML; the server must keep them out of the system prompt.
- **Cost / abuse:** D114 has no quota, and the size call is one paid call per click. The lease limits one run per room, but not many rooms. The 119.2 consult proposed an in-memory limiter for its probe routes; I would not add one here (D114), but it is a one-line decision for Ming.
- **Depends on unplanned shapes:** `generateJson` result union (119.2), `repairStep` early-finish (119.3b), and `AiLayoutResult` (119.3b). If they change, the loop code changes with them. Hotspot files: `error.ts`, `copy/api.ts`, `schema-check.mjs`, `db/migrations/README.md`.
- **Size:** two migrations tables, three routes, the loop, the PUT size transaction, lib DTO + reader and tests are likely above the M guide. Fallback split: 119.4a = migration, lease, `POST size` and `PUT size`; 119.4b = `generate` loop.

## Open questions

1. **Q1 (blocking for the plan, small):** OK to add the lease table (and `ai_layout_leases` §4 note) as the D114 mechanism? The alternative is an in-process lock, which is only correct for a single instance. Is simap deployed as one instance?
2. **Q2:** Is a separate `PUT .../ai/size` the right shape for "confirming saves it at once"? Or should the confirmation ride inside `generate` (`{ runId, w, h }`)? I recommend separate, because it matches the spec's dialog step and the audit "as a room change".
3. **Q3:** Should `generate` require a prior `ok` size-step `runId` (my recommendation, enforces D115), or accept a bare prompt and re-classify (one extra provider call)?
4. **Q4:** Overall deadline `T_total` (120 s suggested) and the production proxy's read timeout.
5. **Q5:** Clamp an out-of-range model size to `[3x4 .. grid max]` (recommended), or treat it as `ai_bad_output`?
6. **Q6:** Minimum size for `layout_out_of_bounds`: items only (seats + fixtures, footprint-aware), with full-room floors stretched and other floor zones clipped as the editor does (recommended), or must partial floor zones also stay inside?
7. **Q7:** Audit action names for the size save (`room.layout_resize`?), and whether `ok` size-step runs also write `ai_layout.generated` (recommended: yes; non-ok runs write `ai_layout.refused`).
8. **Q8:** Should a repair-round provider failure degrade to the last compiled result (recommended), or fail the whole call with the provider code?
9. **Q9:** `tried` from the client (spec wording, recommended) or derived server-side from earlier `ok` runs of the same room, actor and prompt?

Files read (absolute paths): /home/user/wt-SIM-119.4/work/tickets/SIM-119.4/ticket.md, /home/user/wt-SIM-119.4/docs/spec-v1.md (l.147-149, 838-881), /home/user/wt-SIM-119.4/work/decisions.md, /home/user/wt-SIM-119.4/src/lib/api/error.ts, /home/user/wt-SIM-119.4/src/server/http/with-auth.ts, /home/user/wt-SIM-119.4/src/app/api/rooms/[id]/layout/route.ts, /home/user/wt-SIM-119.4/src/server/layout/save.ts, /home/user/wt-SIM-119.4/src/lib/layout-editor/draft.ts, /home/user/wt-SIM-119.1/work/tickets/SIM-119.1/plan.md, /home/user/wt-SIM-119.3/work/tickets/SIM-119.3/plan.md, /home/user/wt-SIM-119.2/work/tickets/SIM-119.2/consult-api-platform-engineer.md, /home/user/wt-SIM-119.2/work/tickets/SIM-119.2/consult-software-architect.md.
