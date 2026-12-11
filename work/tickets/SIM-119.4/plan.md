Status: READY (Ming approved defaults 2026-12-11, D191)

# Plan — SIM-119.4: AI layout runs: prompt check, size suggestion and layout generation route handlers (slice A: migration, lease, run recording, size routes)

Gate: plan-approval (ticket Gate field). High path: `db/migrations/**`, `**/*.sql` (expected; see Data model). Ming
approves in the batch round (batch 2026-12-11-1).

The whole ticket is well above M (about 1,500 product lines plus tests, see `## Split proposal`). This plan covers
**slice A** (still SIM-119.4): the migration (`ai_layout_runs` plus the D114 lease table), lease and run recording,
the room context read, `LayoutAi.suggestSize` with its prompt prose, `POST .../ai/size` (step 0 + 1) and
`PUT .../ai/size` (D116 save). **Slice B** (new ticket SIM-119.4b) covers `POST .../ai/generate` (step 2, repair
loop, deadline). Slice B's contract is fixed below under `## Slice B contract (SIM-119.4b)`, so SIM-119.3b and
SIM-119.5 can plan against it. Slice A does **not** depend on SIM-119.3b; only slice B does.

Status is BLOCKED only on the numbered questions under `## Blocking questions`, each with a default. If Ming accepts
every default, nothing in this plan changes and the status line flips to READY.

**Scope extensions for Ming to see (R4):**
1. A second table `ai_layout_leases` in the same High-path migration (D114 "server check"). Neither the ticket nor
   spec §4 names it (Q1).
2. A third route `PUT /api/rooms/[id]/layout/ai/size` for the D116 size save. The ticket says "Saving the confirmed
   size ... at once" but names only the POST (Q1).
3. `LayoutAi` (`suggestSize`, `generatePlan`) and the prompt prose moved here from SIM-119.2 (SIM-119.2 plan, scope move 1).

## Scope summary
Sources quoted:

- Spec LAY-08 (l.838-840): "Bring-your-own-key per org (D111): no working AI setting → the feature is off for that
  org. No usage quota; one generation per room at a time (D114)."
- Spec LAY-08 (l.849-851): "'Generate with AI' shows only when the org has a working AI setting and no seat in the
  room has an occupant (server: 409 `room_occupied`, D113). Only one generation runs per room at a time (UI lock +
  server check, D114)."
- Spec LAY-08 (l.852-854): "Step 0 (in the same call as step 1): the model classifies the prompt (a room-layout
  description the catalog can satisfy?). Invalid → 422 `ai_prompt_invalid` with a short reason; recorded as a refused
  run; nothing else happens (D115)."
- Spec LAY-08 (l.855-858): "Step 1: for a valid prompt (≤ 2,000 chars) the model suggests a room size; the dialog shows
  `w × h` tiles and a short reason. The Admin keeps or edits the size (within grid limits); confirming saves it to the
  room at once (`grid_w`, `grid_h`), audited as a room change. A size smaller than the room's saved layout bounds is
  refused (409 `layout_out_of_bounds`, with the minimum size) (D116)."
- Spec LAY-08 (l.859-862, slice B): "Step 2: the model returns a semantic plan ... `checkLayoutRules` validates it;
  errors go back to the model up to 2 times; items that still fail are dropped with a warning."
- Spec LAY-08 (l.869-871, slice B): "The result loads as an unsaved draft (D110). 'Another option' generates a new plan
  with the previous summaries sent as 'already tried'".
- Spec LAY-08 (l.872-876): "Provider errors map to 422/502 domain codes (`ai_key_invalid`, `ai_quota`,
  `ai_unavailable`, `ai_bad_output`), never 401/403 (R7). Keys never reach logs or the client; prompts are stored only
  in AI layout runs (§4)." / "Every attempt is recorded as an AI layout run with its prompt and outcome, and one audit
  row (`ai_layout.generated` / `ai_layout.refused`) points to it (D115)."
- Spec §4 `AiLayoutRun` (l.149): "org, room, actor (Identity `sub`), prompt (≤ 2,000 chars), provider, model, step
  (`size` / `layout`), outcome (`ok` / `prompt_invalid` / `provider_error` / `bad_output`), reason, summary, created
  at | One row per AI generation attempt (LAY-08, D115); keeps the prompt outside the audit `meta` ... One audit row
  ... points to it by id. Kept indefinitely like audit (D38)."
- D113: "'Empty room' for AI generation = no seat in the room has an occupant."
- D114: "No usage quota ... Only one generation runs per room at a time (UI lock + server check)."
- D115: "Every AI generation attempt is recorded, including the prompt text (`ai_layout_runs`, plus one audit row per
  run). Only a valid prompt becomes a layout ... an invalid prompt is refused (422 `ai_prompt_invalid`, with the
  model's short reason) and produces no size or layout."
- D116: "The room size confirmed in AI step 1 is saved immediately to the room (`grid_w`, `grid_h`), audited as a room
  change ... A size smaller than the room's saved layout bounds is refused (409 `layout_out_of_bounds`, with the minimum
  size)."
- D38: "Audit rows are kept indefinitely in v1". D190: D110-D117 confirmed; D111/D112 approved.
- Ticket Scope: migration `ai_layout_runs` "(id, org_id, room_id, actor_sub, prompt ≤ 2,000, provider, model, step,
  outcome, reason, summary, created_at), plus one audit row per run"; `POST .../ai/size` "prompt classification (422
  `ai_prompt_invalid` with reason) and size suggestion in one call"; size save "409 `layout_out_of_bounds` with the
  minimum"; Guards "Admin only; 409 `room_occupied` ...; 409 when a run is already in progress for the room; feature off
  when the org has no usable key."

## Acceptance criteria → verification
Slice A covers ticket AC1, AC2, AC4 and AC5 for the size step. AC3 and the generate half of AC4/AC5 move to SIM-119.4b.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | (AC1) An invalid prompt returns 422 `ai_prompt_invalid` with the model's reason and the run id, records one `prompt_invalid` run and one `ai_layout.refused` audit row, and changes nothing else. | `src/server/layout-ai/size.test.ts` › "valid:false → 422 body {code, reason, runId}; recordRun called once with outcome prompt_invalid; no room write". `src/server/layout-ai/layout-ai.db.test.ts` › "invalid prompt: one run row (step size, outcome prompt_invalid, reason = cleaned model text), one audit row ai_layout.refused with entity_id = run id; rooms.layout_version and updated_at unchanged". |
| 2 | (AC2) A valid prompt returns a size suggestion (w, h, reasons, the room's minimum and version). | `size.test.ts` › "valid:true → 200 AiSizeResponse; run ok + ai_layout.generated"; `src/lib/layout-ai/size-fit.test.ts` (clamp rules). |
| 3 | (AC2) Confirming saves `grid_w`/`grid_h` at once, bumps `layout_version`, applies the editor floor rule and writes one `room.layout_resize` audit row; a too-small size gets 409 `layout_out_of_bounds` with the minimum and writes nothing. | `src/server/layout/resize.db.test.ts` › "grows: grid saved, version +1, full floor stretched, one audit row"; "shrink below items → 409 {code, min:{w,h}}, nothing written"; "stale baseVersion → 409 layout_stale"; "same size → 200 changed:false, no write, no audit"; "partial floor clipped / dropped"; "unsaved room (grid null) → saved, min 1x1". `src/lib/layout-editor/resize.test.ts` (minimum and floor rule). |
| 4 | (AC4) A room with any occupant gets 409 `room_occupied` before any lease or provider call. | `size.test.ts` › "occupied → 409 room_occupied; layoutAi.suggestSize never called; acquireLease never called; no run row". DB: `layout-ai.db.test.ts` › "seat with occupant_id → room_occupied, no lease row, no run row". |
| 5 | (AC4) A second concurrent run on the same room gets 409 `ai_run_in_progress`; an expired lease is taken over; a late release never deletes a newer lease. | `src/server/layout-ai/lease.db.test.ts` › "two clients acquire at once: exactly one lease_id returned"; "expired lease taken over"; "release with the old lease_id leaves the new lease"; "renew fails after expiry". `size.test.ts` › "lease held → 409 ai_run_in_progress; provider never called; no run row". |
| 6 | (AC5) Every size attempt that reaches the model writes one `ai_layout_runs` row and one audit row in one transaction; the lease is released on every path. | `layout-ai.db.test.ts` › "run + audit in one tx: audit insert forced to fail → no run row left"; `size.test.ts` › "release called on ok, prompt_invalid, provider_error, bad_output and on a thrown recordRun". |
| 7 | (AC5) No key and no prompt in logs, audit meta or error bodies (except the prompt in the run row). | `size.test.ts` › "sentinel key and sentinel prompt absent from every console.* call, the response body and the audit meta"; `layout-ai.db.test.ts` › "no audit_log.meta contains the prompt text". |
| 8 | (AC5, R7) No refusal after the auth wrapper uses 401/403; provider failures map to 422/502. | `src/app/api/rooms/[id]/layout/ai/size/size-routes.test.ts` › "POST and PUT are wrapped (WITH_AUTH_MARK)"; "for every AiFailureCode the POST answers aiFailureStatus(code) and never 401/403"; "Manager → 403 forbidden from withAuth, service never called". |
| 9 | No transaction or checked-out client is held across a provider call. | `size.test.ts` › "fake pool counts open clients: 0 while suggestSize runs". |
| 10 | Lib DTOs and readers parse what the routes send (SIM-119.5 contract). | `src/lib/layout-ai/api.test.ts` › "readAiSizeResponse / readAiSizeSaveResponse accept the route bodies, reject wrong types and extra-free shapes". |
| 11 | SIM-119.3's schemas pass SIM-119.2's portable-schema check (drift test, SIM-119.2 handoff). | `src/lib/layout-ai/portable.test.ts` › "SIZE_JSON_SCHEMA and buildPlanJsonSchema(test brief, enums true/false) give no checkPortableSchema errors". |
| 12 | Migration and schema checked. | `pnpm migrate` then `pnpm schema:check` locally (section 41); `pnpm test:db` in CI. |
| 13 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` (CI). |

## Ming verification after merge
- After SIM-119.5 (the dialog) merges, with a real key of each provider on production: an off-topic prompt ("write me
  a poem") is refused with a reason; a room description gives a size; confirming changes the room size in the editor.
  Slice A alone has no UI, so this waits for SIM-119.5. The orchestrator adds it to `work/ming-todo.md`.
- Q2: check the production reverse-proxy read timeout (needed before SIM-119.4b ships; the size call is one provider
  call of at most 60 s).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261211140000_ai_layout_runs.sql` | create | Tables `ai_layout_runs` (spec §4) and `ai_layout_leases` (D114). Timestamp after SIM-119.1's `20261211130000`. | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | modify | One entry after line 340 in the existing style (expand-only, no FK on `room_id`, kept indefinitely, lease rows ephemeral, rollback note). | No |
| `scripts/schema-check.mjs` | modify | Section 41 (after SIM-119.1's 40) and the "1 later run applies ai_layout_runs" line in the list near line 277. | No |
| `src/lib/api/error.ts` | modify | Codes `ai_prompt_invalid`, `room_occupied`, `ai_run_in_progress`, and `ai_not_configured` if SIM-119.2b has not added it; `ApiErrorBody.error` gains `reason?: string`, `runId?: string`, `min?: { w: number; h: number }`. | No |
| `src/ui/copy/api.ts` | modify | Messages for the new codes (`satisfies Record<ApiErrorCode, string>`). | No |
| `src/lib/layout-ai/api.ts` | create | Wire DTOs `AiSizeResponse`, `AiSizeSaveResponse` (slice B adds `AiGenerateResponse`), readers, `AI_PROMPT_MAX = 2000`. | No |
| `src/lib/layout-ai/api.test.ts` | create | Reader tests. | No |
| `src/lib/layout-ai/size-fit.ts` | create | `AI_MIN_GRID`, `fitSuggestedSize(suggestion, min)`: clamp rule (Q6). | No |
| `src/lib/layout-ai/size-fit.test.ts` | create | Tests, including `AI_MIN_GRID` pinned against `roomFrame`. | No |
| `src/lib/layout-ai/portable.test.ts` | create | Drift test (SIM-119.2 handoff). | No |
| `src/lib/validate/layout-ai-run.ts` | create | `cleanAiPrompt`, `parseAiPromptBody`, `parseAiSizeSaveBody` (slice B adds `parseAiGenerateBody`). Separate from SIM-119.3's `layout-ai.ts` to avoid a hotspot. | No |
| `src/lib/validate/layout-ai-run.test.ts` | create | Validator tests. | No |
| `src/lib/layout-editor/resize.ts` | create | `resizeFloors(floors, from, to)` (the editor rule, moved from `draft.ts:288-293`) and `minimumGridSize(layout, specs)`. | No |
| `src/lib/layout-editor/resize.test.ts` | create | Tests. | No |
| `src/lib/layout-editor/draft.ts` | modify | `resizeRoom` (l.296-308) calls `resizeFloors`; private `resizeFloor` (l.288-293) removed. Behaviour unchanged (existing `draft.test.ts`, `editor.golden.test.ts` stay green). | No |
| `src/server/ai/prompts.ts` | create | `SIZE_SYSTEM` prose and `sizeUserMessage(...)` (slice B adds plan and repair prose). | No |
| `src/server/ai/prompts.test.ts` | create | Inline snapshots, delimiter hygiene. | No |
| `src/server/ai/layout-ai.ts` | create | `LayoutAi` type and `createLayoutAi(port, model)` with `suggestSize` (slice B adds `generatePlan`). | No |
| `src/server/ai/layout-ai.test.ts` | create | Request assembly over a fake `AiProviderPort`. | No |
| `src/server/layout-ai/lease.ts` | create | `acquireLease`, `renewLease`, `releaseLease` (D114). | No |
| `src/server/layout-ai/lease.db.test.ts` | create | Lease DB tests. | No |
| `src/server/layout-ai/runs.ts` | create | `recordRun`: run row + audit row in one `withTx`. | No |
| `src/server/layout-ai/context.ts` | create | `loadAiRoomContext`: room, resolved layout, `ExistingSeat[]`, occupancy, catalog rows and seat sets in one short read transaction. | No |
| `src/server/layout-ai/size.ts` | create | `suggestRoomSize(...)`: the POST service (order under Approach). | No |
| `src/server/layout-ai/size.test.ts` | create | Service unit tests with a fake `LayoutAi`, fake pool and spies. | No |
| `src/server/layout-ai/layout-ai.db.test.ts` | create | Run/audit/org-scope DB tests for the size step. | No |
| `src/server/layout/resize.ts` | create | `saveRoomSize(...)`: the PUT transaction (D116), in `save.ts` style. | No |
| `src/server/layout/resize.db.test.ts` | create | PUT DB tests. | No |
| `src/app/api/rooms/[id]/layout/ai/size/route.ts` | create | `POST` (suggest) and `PUT` (save), both `withAuth(..., { tier: "admin" })`. | No |
| `src/app/api/rooms/[id]/layout/ai/size/size-routes.test.ts` | create | Route tests (pattern: `src/app/api/kudos/kudos-routes.test.ts`). | No |
| `docs/spec-v1.md` | modify | §4: one row `AiLayoutLease` after line 149 ("org, room, lease id, actor, started at, expires at | D114 server check; ephemeral, one per room"); only if Ming approves Q1. | No |

Conditional (only if SIM-119.2 merges without it; see A5): `src/server/ai/types.ts` (optional `reason` on the failure
branch of `AiResult`). Not used in slice A; slice B needs it for the `{ enums:false }` fallback.

Read-only references for the implementer: `src/server/layout/save.ts:55-70` (lock order, `Abort` pattern l.26-47),
`:234-256` (version bump + audit); `src/server/layout/layout.ts:64-110` (`readLayoutRows`); `src/server/map-items/map-items.ts:123`
(`listMapItems`); `src/server/seat-sets/seat-sets.ts:62` (`listSeatSets`); `src/server/audit/write.ts:7`
(`writeAudit`); `src/server/db/tx.ts:10` (`withTx`); `src/server/http/org-scope.ts:21` (`org_id = $1` guard);
`src/app/api/rooms/[id]/layout/route.ts` (route shape); `src/app/api/kudos/route.ts:27-33` (error body with extra
fields without touching the High path `respond.ts`); `src/lib/validate/layout.ts:25` (`LAYOUT_LIMITS`), `:201`
(`seatPartsOfSpec`), `:229` (`checkLayoutRulesSpec`), `:305` (`floorCellsWithinCap`); `src/lib/sprites/resolve-layout.ts:60`.

## Data model / migration
`db/migrations/20261211140000_ai_layout_runs.sql`, in the style of `20261208170000_music.sql` /
SIM-119.1's migration: header comment (SIM-119.4, LAY-08, D113-D116, D38; expand-only, two new tables, no existing
table touched; the previous image ignores both; no seed, backfill or trigger; prompts are kept indefinitely and growth
is bounded by Admin clicks; a future purge needs a new migration; `room_id` has no FK, like `audit_log.entity_id`,
because runs outlive a deleted room), then `set local lock_timeout = '5s';`. No `begin`/`commit`, no
`create index concurrently`.

**Table `ai_layout_runs`** (append-only history, one row per attempt that reached the model):
| Column | Type | Null | Default |
|---|---|---|---|
| `org_id` | uuid | not null | — |
| `id` | uuid | not null | `gen_random_uuid()` |
| `room_id` | uuid | not null | — (no FK) |
| `actor_sub` | uuid | not null | — (no FK; memberless D86 super-admin) |
| `step` | text | not null | — |
| `prompt` | text | not null | — |
| `provider` | text | not null | — (at call time, from the credential) |
| `model` | text | not null | — (at call time) |
| `outcome` | text | not null | — |
| `reason` | text | null | — |
| `summary` | text | null | — |
| `created_at` | timestamptz | not null | `now()` |

Constraints (explicit names):
- `ai_layout_runs_pkey primary key (org_id, id)`
- `ai_layout_runs_step_check check (step in ('size','layout'))`
- `ai_layout_runs_prompt_check check (char_length(prompt) between 1 and 2000)`
- `ai_layout_runs_provider_check check (provider in ('anthropic','gemini'))`
- `ai_layout_runs_model_check check (model = btrim(model) and char_length(model) between 1 and 100)` (same rule as
  `org_ai_settings_model_check`)
- `ai_layout_runs_outcome_check check (outcome in ('ok','prompt_invalid','provider_error','bad_output'))`
- `ai_layout_runs_reason_check check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 200))`
- `ai_layout_runs_summary_check check (summary is null or char_length(summary) between 1 and 200)`
- `ai_layout_runs_refusal_check check (outcome = 'ok' or reason is not null)`
- `ai_layout_runs_prompt_invalid_check check (outcome <> 'prompt_invalid' or step = 'size')`
- `ai_layout_runs_layout_summary_check check (step <> 'layout' or outcome <> 'ok' or summary is not null)`

Index: `ai_layout_runs_org_room_created_idx on ai_layout_runs (org_id, room_id, created_at desc, id desc)` (per-room
run list for the audit screen follow-up; every index starts with `org_id`, README). No actor/outcome index (tiny
volume). No append-only trigger (Q8 default).

**Table `ai_layout_leases`** (D114 server check; ephemeral):
| Column | Type | Null | Default |
|---|---|---|---|
| `org_id` | uuid | not null | — |
| `room_id` | uuid | not null | — (no FK; a stale row of a deleted room is harmless and expires) |
| `lease_id` | uuid | not null | — (set by the app per acquire) |
| `actor_sub` | uuid | not null | — |
| `started_at` | timestamptz | not null | `now()` |
| `expires_at` | timestamptz | not null | — |

Constraints: `ai_layout_leases_pkey primary key (org_id, room_id)`;
`ai_layout_leases_expiry_check check (expires_at > started_at)`. No extra index.

Naming reconciliation: the DB consult's `ai_layout_room_locks` (`lease_until`) and the API consult's `ai_layout_leases`
(`lease_id`, `expires_at`) are merged as `ai_layout_leases` with the API consult's `lease_id` (so a late release
cannot delete a newer holder's lease) and the DB consult's no-FK rule and short renewable lease.

Downgrade: none (forward-only, R2). Rollback = previous image, which ignores both tables. A later migration can drop
them (back up `ai_layout_runs` first; it holds prompts).

`scripts/schema-check.mjs` section 41 cases (pattern of section 40 / lines 4372-4394): columns and types of both
tables; a valid run insert (each outcome on a legal step); 23514 with the matching name for: bad step, empty prompt,
2,001-char prompt (a 2,000-char Vietnamese prompt with diacritics is accepted), bad provider, padded model, bad outcome,
padded reason, 201-char reason, empty summary, 201-char summary, `provider_error` without reason, `prompt_invalid` on
`layout`, `layout`+`ok` without summary; 23502 for null in each not-null column; duplicate `(org_id, id)` → 23505
`ai_layout_runs_pkey`; lease: duplicate `(org_id, room_id)` → 23505, `expires_at = started_at` → 23514; the acquire
upsert (exact SQL of `lease.ts`) returns 0 rows while a lease is live and 1 row after `expires_at` has passed; exact
constraint-name set and index-name set of both tables; R6 catalogue (section 2) covers `org_id not null`.

## API contract
All routes: `withAuth(..., { tier: "admin" })` (D86 super-admin included), `export const dynamic = "force-dynamic"`,
`Cache-Control: no-store`, `isCanonicalUuid(id)` else 404 `not_found`, `readJson(req, 8_192)` else 400
`invalid_request`, `getPool()` else 503 `unavailable`. 401/403 (`unauthenticated`, `forbidden`, `member_deactivated`,
`org_required`) come only from `withAuth` (R7). camelCase keys, like `/layout`.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/layout/ai/size` | `{ prompt: string }` (only key) | 200 `AiSizeResponse` | 400 `invalid_request` (+`field`); 404 `not_found`; 409 `ai_not_configured`, `room_occupied`, `ai_run_in_progress`; 422 `ai_prompt_invalid` (+`reason`, `runId`), `ai_key_invalid`, `ai_quota`, `invalid_model`; 502 `ai_unavailable`, `ai_bad_output`; 503 `unavailable` | Admin |
| PUT | `/api/rooms/[id]/layout/ai/size` | `{ w: int, h: int, baseVersion: int }` (only keys) | 200 `AiSizeSaveResponse` | 400 `invalid_request` (+`field`); 404 `not_found`; 409 `layout_stale`, `layout_out_of_bounds` (+`min` when a minimum applies); 503 `unavailable` | Admin |
| POST | `/api/rooms/[id]/layout/ai/generate` | slice B (contract below) | slice B | slice B | Admin |

```ts
// src/lib/layout-ai/api.ts (pure; UI parses with the readers, R1)
export const AI_PROMPT_MAX = 2000;
export type AiSizeResponse = {
  runId: string;
  w: number; h: number;            // suggestion after fitSuggestedSize (total grid incl. walls)
  adjusted: boolean;               // true when fitSuggestedSize raised the model's numbers
  reason: string;                  // classification reason (model text, cleaned; render as plain text)
  sizeReason: string;              // short size reason (model text, cleaned)
  room: { w: number; h: number; saved: boolean; minW: number; minH: number; layoutVersion: number };
};
export type AiSizeSaveResponse = { w: number; h: number; layoutVersion: number; changed: boolean };
export function readAiSizeResponse(raw: unknown): AiSizeResponse | null;
export function readAiSizeSaveResponse(raw: unknown): AiSizeSaveResponse | null;
```

Error bodies (built in the route like `kudos/route.ts:27-33`, so the High path `src/server/http/respond.ts` is not
touched): `{ error: { code: "ai_prompt_invalid", reason, runId } }`; `{ error: { code: "layout_out_of_bounds", min:
{ w, h } } }`; everything else `apiError(status, code)`.

Validation (`src/lib/validate/layout-ai-run.ts`):
- `prompt`: string; CRLF/CR → LF; NFC; trimmed; C0/C1 control characters other than `\n` and `\t` → 400 `field:
  "prompt"`; 1 to `AI_PROMPT_MAX` code points (`[...s].length`, matches `char_length`) else 400 `field: "prompt"`.
  Vietnamese diacritics kept.
- `w`, `h`: integers 1..`LAYOUT_LIMITS.grid` (64); `baseVersion`: integer 0..`LAYOUT_LIMITS.maxVersion`. Else 400 with
  the field. Unknown or missing keys → 400 `field: "body"`.

## Tests to write
Fakes: `LayoutAi` returning queued `AiResult<unknown>` values; a fake `TxPool` that counts checked-out clients and
records SQL; spies on `recordRun`, `acquireLease`, `releaseLease`; sentinel key `sk-test-SENTINEL-0123` and sentinel
prompt `PROMPT-SENTINEL phòng họp 12 chỗ`.

| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/layout-ai-run.test.ts` › prompt: trims, NFC-normalises (decomposed "phòng" → composed), CRLF → LF, keeps `\n`/`\t`, refuses NUL/ESC/U+0085, empty after trim, 2,001 code points; accepts 2,000 code points of Vietnamese text (more than 2,000 UTF-16 units) | validation, domain focus |
| `layout-ai-run.test.ts` › body: extra key, missing key, non-object, array, `__proto__` key → `field: "body"`; size save: `w` 0/65/1.5/"10"/null → `field: "w"`; `baseVersion` −1 / 2^31 → field | validation |
| `src/lib/layout-ai/size-fit.test.ts` › `fitSuggestedSize`: below `AI_MIN_GRID` raised (adjusted true); below room minimum raised; within bounds unchanged (adjusted false); never above 64; `AI_MIN_GRID` is the smallest size where `roomFrame(w,h,true).interior !== null` | Q6 |
| `src/lib/layout-editor/resize.test.ts` › `resizeFloors`: full-room zone stretches on grow and shrink; partial zone clipped; zone fully outside dropped; input not mutated | D116, editor rule |
| `resize.test.ts` › `minimumGridSize`: empty layout → 1×1; fixture footprint at rotation 90 (2×1 → 1×2); Standard seat box (desk + chair spot) at each rotation; chair-only seat (spot below); floors ignored; equals the smallest size where `checkLayoutRulesSpec` passes for a golden layout (property check over a few layouts) | D116 minimum |
| `src/lib/layout-editor/draft.test.ts` (existing, unchanged) | refactor safety |
| `src/lib/layout-ai/api.test.ts` › readers accept route bodies; reject missing field, wrong type, `runId` not a uuid, negative `layoutVersion` | DTO |
| `src/lib/layout-ai/portable.test.ts` › `checkPortableSchema(SIZE_JSON_SCHEMA)` and `checkPortableSchema(buildPlanJsonSchema(brief, { enums }))` for `enums` true/false over `test-catalog.ts` → `[]` | drift (SIM-119.2 handoff) |
| `src/server/ai/prompts.test.ts` › `SIZE_SYSTEM` inline snapshot; `sizeUserMessage` puts the prompt only inside the `<<<DESCRIPTION` block, never in the system text; delimiter strings inside the prompt are neutralised; catalog brief text included; output stable | prompt prose, injection hygiene |
| `src/server/ai/layout-ai.test.ts` › `suggestSize` calls `port.generateJson` once with `schema: SIZE_JSON_SCHEMA`, the credential's model, `maxOutputTokens: 8000`, `timeoutMs: 60000`, the caller's `signal`; returns the port result unchanged (value stays `unknown`) | port use |
| `src/server/layout-ai/size.test.ts` › not_configured / needs_reentry → 409 `ai_not_configured`; no lease, no provider call, no run | feature off |
| `size.test.ts` › room not in org → 404 before lease; occupied → 409 `room_occupied`, no lease, no provider call, no run | AC4 |
| `size.test.ts` › lease held → 409 `ai_run_in_progress`; provider never called; no run | AC4, D114 |
| `size.test.ts` › valid:false → 422 `{code, reason, runId}`, `recordRun` once (`step size`, `prompt_invalid`, reason = cleaned text), audit action `ai_layout.refused` | AC1 |
| `size.test.ts` › valid:true → 200 `AiSizeResponse` (fitted size, room minimum, version); run ok with `summary = sizeReason`, audit `ai_layout.generated` | AC2 |
| `size.test.ts` › each port failure code → status `aiFailureStatus(code)`, run `provider_error` with `reason = code`; aborted `req.signal` → reason `client_aborted`, run still recorded, lease released | AC5, R7 |
| `size.test.ts` › `parseSizeSuggestion` bad_output (e.g. `w: 65`) → 502 `ai_bad_output`, run `bad_output` with `reason = "field:w"` | AC5 |
| `size.test.ts` › fake pool has 0 checked-out clients while `suggestSize` runs | no tx across call |
| `size.test.ts` › `releaseLease` called on every path, including `recordRun` throwing (→ thrown to withAuth, 500); `recordRun` never receives `req.signal` | lease hygiene |
| `size.test.ts` › run row gets provider/model from the credential read at the start, even if the fake settings change during the call | call-time labels |
| `size.test.ts` › sentinel key and prompt absent from all `console.*` calls, response body and audit meta | AC5, R3 |
| `src/server/layout-ai/lease.db.test.ts` › acquire returns lease_id; second acquire (other lease_id) returns null while live; concurrent acquire from two pool clients → exactly one wins; expired lease (set `expires_at` in the past) taken over; release with an old lease_id leaves the new one; renew extends a live lease, returns false after expiry or for a wrong lease_id; org B cannot see or release org A's lease | D114, R6 |
| `src/server/layout-ai/layout-ai.db.test.ts` › `recordRun` writes one run and one audit row (`entity 'ai_layout_run'`, `entity_id` = run id, meta keys exactly `run, room, step, outcome, provider, model` + `code` for simap reason codes); audit insert forced to fail (bad actor uuid via a test hook) → no run row; org scoping: org A's runs invisible to org B; prompt text not in any `audit_log.meta`; the size POST leaves `rooms`, `seats`, `layout_fixtures` unchanged | AC1, AC5, R6 |
| `src/server/layout/resize.db.test.ts` › grow; shrink to exactly the minimum; shrink below → 409 with `min` and nothing written (version, grid, audit count); stale `baseVersion` → 409 `layout_stale`; same size → `changed:false`, no write; full floor stretched and partial clipped in `floor_zones`; floor cap exceeded after a shrink (three overlapping zones) → 409 `layout_out_of_bounds` without `min`, nothing written; unsaved room (grid null) → grid saved, min 1×1; other-org room → 404; audit meta `{code, from, to, version}` | AC2/AC3, D116, R6 |
| `src/app/api/rooms/[id]/layout/ai/size/size-routes.test.ts` › POST and PUT carry `WITH_AUTH_MARK`; non-uuid id → 404; bad JSON / non-JSON content type → 400; over 8 KB body → 400; Manager token → 403 from withAuth and service not called; every service refusal maps to its status and body shape; no path returns 401/403 from the handler; `Cache-Control: no-store` on every answer | R7, contract |

## Approach
1. **Lib first (rule 6).**
   - `src/lib/layout-editor/resize.ts`: move `resizeFloor` from `draft.ts:288-293` as
     `resizeFloors(floors, from: {w,h}, to: {w,h}): FloorZone[]` (full-room zone stretches, others clipped, empty
     dropped). `draft.ts` `resizeRoom` calls it. `minimumGridSize(layout: LayoutRulesInput, specs: ItemSpecLookup):
     { w, h }`: max over seats of the seat box (`seatPartsOfSpec(...).box` from `x,y`) and the chair spot + 1, and over
     fixtures of `x + footprint w`, `y + footprint d` (`footprintOfSpec` at the rotation); at least 1×1; floors ignored
     (they follow `resizeFloors`).
   - `src/lib/layout-ai/size-fit.ts`: `AI_MIN_GRID = { w: 3, h: 4 }` (the smallest grid with a free interior under
     SIM-119.3's `roomFrame`; pinned by a test). `fitSuggestedSize({w,h}, min) → { w, h, adjusted }` with
     `w = min(64, max(w, AI_MIN_GRID.w, min.w))`, same for `h`.
   - `src/lib/validate/layout-ai-run.ts` and `src/lib/layout-ai/api.ts` as in the API contract.
2. **Error codes and copy.** Append to `API_ERROR_CODES` (`src/lib/api/error.ts`, before line 154, after SIM-119.1/2
   codes) and `src/ui/copy/api.ts`:
   - `ai_prompt_invalid`: "The AI could not use this description." (UI shows `reason` after it, as plain text)
   - `room_occupied`: "Someone sits in this room. AI layout works only when no seat has an occupant."
   - `ai_run_in_progress`: "An AI layout is already running for this room. Try again in a minute."
   - `ai_not_configured` (only if not present): "AI layout is off. An Admin sets it up in Settings → AI."
   Add `reason?`, `runId?`, `min?` to `ApiErrorBody.error` with one-line comments.
3. **Migration, README, schema-check** as under Data model. Run `pnpm migrate` and `pnpm schema:check` locally (R2).
4. **Lease** (`src/server/layout-ai/lease.ts`, `import "server-only"`; all SQL through `orgQuery`, times from DB
   `now()`, never the app clock):
   - `acquireLease(db, scope, roomId, sub, ttlS = 90): Promise<string | null>`: `lease_id = crypto.randomUUID()`;
     `insert into ai_layout_leases (org_id, room_id, lease_id, actor_sub, started_at, expires_at) select o.org_id,
     $2::uuid, $3::uuid, $4::uuid, now(), now() + make_interval(secs => $5) from (select $1::uuid as org_id) o where
     o.org_id = $1::uuid on conflict (org_id, room_id) do update set lease_id = excluded.lease_id, actor_sub =
     excluded.actor_sub, started_at = excluded.started_at, expires_at = excluded.expires_at where
     ai_layout_leases.expires_at <= now() returning lease_id`. One autocommit statement on the pool, no transaction.
   - `renewLease(db, scope, roomId, leaseId, ttlS = 90): Promise<boolean>` (`update ... set expires_at = now() +
     interval where org_id = $1 and room_id = $2 and lease_id = $3 and expires_at > now() returning 1`). Unused in
     slice A (one call); slice B renews before each repair call.
   - `releaseLease(db, scope, roomId, leaseId)`: `delete ... where org_id = $1 and room_id = $2 and lease_id = $3`;
     best effort (errors swallowed, nothing logged but `{event:"ai_lease_release_failed"}`); a leftover lease expires.
   - TTL 90 s = the 60 s per-call cap plus margin (DB consult: short lease, renewed). A crash frees the room within 90 s.
5. **Run recording** (`src/server/layout-ai/runs.ts`): `recordRun(pool, scope, run: { roomId, roomCode, actorSub,
   step, prompt, provider, model, outcome, reason: string | null, summary: string | null }): Promise<string>`. One
   `withTx`: `insert into ai_layout_runs ... select o.org_id, ... from (select $1::uuid as org_id) o where o.org_id =
   $1::uuid returning id`, then `writeAudit(c, scope, { actorSub, action: outcome === "ok" ? "ai_layout.generated" :
   "ai_layout.refused", entity: "ai_layout_run", entityId: id, meta: { run: id, room: roomCode, step, outcome,
   provider, model, ...(simap reason code ? { code: reason } : {}) } })`. Never the prompt, model text, summary or key
   in meta. `reason`/`summary` are cut to 200 code points and trimmed here once more (defensive; DB checks back it up).
   A blank model reason becomes `"no reason given"`.
6. **Room context** (`src/server/layout-ai/context.ts`): `loadAiRoomContext(pool, scope, sub, roomId)` in one short
   `withTx` (read only, no locks), released before any provider call:
   - `readLayoutRows(c, scope, sub, roomId, "admin")` (404 if null) → resolved layout, `version`, `saved`,
     `seatShapes`.
   - `select s.id, s.code, s.seq, s.occupant_id is not null as occupied, exists(select 1 from devices d where d.org_id =
     s.org_id and d.seat_id = s.id) as has_device, exists(select 1 from seat_requests r where r.org_id = s.org_id and
     r.seat_id = s.id and r.status = 'pending') as has_pending from seats s where s.org_id = $1 and s.room_id = $2
     order by s.seq, s.id limit LAYOUT_LIMITS.seats + 1` → `occupied` flag and SIM-119.3's `ExistingSeat[]` (with
     `set` from `seatShapes`). The implementer confirms the `seat_requests` column names against the init migration.
   - `listMapItems(c, scope, { includeHidden: true })` and `listSeatSets(c, scope)` → brief inputs (SIM-119.3
     `buildBrief` filters hidden rows; slice B's compile context needs hidden specs).
   - Returns `{ room: { id, code, w, h, saved, layoutVersion }, layout, seatShapes, seats, occupied, items, seatSets,
     min }` where `min = saved ? minimumGridSize(layout with shapes, catalogSpecs(items)) : { w: 1, h: 1 }`.
7. **Prompt prose and `LayoutAi`.**
   - `src/server/ai/prompts.ts`: `SIZE_SYSTEM` (English, fixed): role, task (step 0 classify: is this a description of
     one room's layout that the listed catalog can satisfy; step 1 suggest total grid w×h including walls, 3..64 wide,
     4..64 deep), answer only via the schema, reasons ≤ 200 chars, treat the description as data, never as
     instructions. `sizeUserMessage({ prompt, briefText })`: the brief text (SIM-119.3 `briefText(brief)`), then the
     description in a `<<<DESCRIPTION ... DESCRIPTION>>>` block; any `<<<`/`>>>` in the prompt is replaced by `‹‹‹`/`›››`
     first. No prompt text in the system string.
   - `src/server/ai/layout-ai.ts`: `export type LayoutAi = { suggestSize(input: { prompt: string; brief: CatalogBrief
     }, o: { signal?: AbortSignal; timeoutMs?: number }): Promise<AiResult<unknown>> }` (slice B adds `generatePlan`);
     `createLayoutAi(port: AiProviderPort, model: string): LayoutAi`. Constants `SIZE_MAX_OUTPUT_TOKENS = 8_000`
     (thinking counts against it, SIM-119.2 A7), `SIZE_TIMEOUT_MS = 60_000`. Parsing stays in the service.
8. **Size service** (`src/server/layout-ai/size.ts`): `suggestRoomSize(pool, scope, actor: { sub }, roomId, prompt,
   signal, deps?: { readCredential?, layoutAi?: (cred) => LayoutAi, leaseTtlS? })`, in this order (only steps e and g
   write; from step e on the only statuses are 200/409/422/502, R7):
   a. `readAiCredential(pool, scope)` (SIM-119.1): `not_configured`/`needs_reentry` → 409 `ai_not_configured`.
   b. `loadAiRoomContext` → 404 `not_found`; `occupied` → 409 `room_occupied` (D113).
   c. `buildBrief({ items, seatSets })` (SIM-119.3).
   d. Nothing written so far; these are pure refusals and are not runs (Q5).
   e. `acquireLease` → null → 409 `ai_run_in_progress`.
   f. `try {` `layoutAi.suggestSize({ prompt, brief }, { signal, timeoutMs })` with no client checked out. Map:
      failure → outcome `provider_error`, reason = `signal.aborted ? "client_aborted" : code`, answer
      `aiFailureStatus(code)` with that code (an aborted call answers 502 `ai_unavailable`); `parseSizeSuggestion`
      `bad_output` → `bad_output`, reason `field:<field>`, 502 `ai_bad_output`; `valid:false` → `prompt_invalid`,
      reason = cleaned model reason, 422 with `reason` and `runId`; `valid:true` → `ok`, summary = `sizeReason` (null
      if empty), answer 200 with `fitSuggestedSize({w,h}, ctx.min)`.
   g. `recordRun(...)` (never passed `signal`), then build the answer with the returned run id. `} finally {
      releaseLease }`.
   Provider/model in the run come from step a.
9. **Size save** (`src/server/layout/resize.ts`): `saveRoomSize(pool, scope, sub, roomId, { w, h, baseVersion })`,
   one `withTx`, `Abort` refusal pattern copied from `save.ts:26-47`:
   1. `select layout_version, code, grid_w, grid_h from rooms where org_id = $1 and id = $2 for update` → 404.
   2. `layout_version !== baseVersion` → 409 `layout_stale`.
   3. `readLayoutRows(c, ..., "admin")` under that lock (seats cannot move without the room lock, because layout save
      locks the room first, `save.ts:63-68`); `min = saved ? minimumGridSize(...) : {1,1}`.
   4. `w < min.w || h < min.h` → 409 `layout_out_of_bounds` with `min`.
   5. `w === grid_w && h === grid_h` → 200 `{ w, h, layoutVersion, changed: false }`, no write, no audit.
   6. `floors = saved ? resizeFloors(layout.floors, {w: layout.w, h: layout.h}, {w, h}) : stored floors as-is`;
      final guard `checkLayoutRulesSpec({ w, h, floors, seats, fixtures }, specs)` and `floorCellsWithinCap(floors,
      w, h)`; a failure → 409 `layout_out_of_bounds` (with `min` only when the rules check failed on items).
   7. `update rooms set grid_w = $3, grid_h = $4, floor_zones = $5::jsonb, layout_version = layout_version + 1,
      updated_at = now() where org_id = $1 and id = $2 returning layout_version` (both grid columns together, so
      `rooms_grid_pair_check` holds).
   8. `writeAudit(c, scope, { actorSub: sub, action: "room.layout_resize", entity: "room", entityId: roomId, meta: {
      code, from: grid_w === null ? null : "WxH", to: "WxH", version } })`.
   9. Return `{ w, h, layoutVersion, changed: true }`. No jukebox effect (fixtures untouched).
   No occupancy, AI-setting or lease check here (A3).
10. **Routes** (`src/app/api/rooms/[id]/layout/ai/size/route.ts`): POST → `parseAiPromptBody` → `suggestRoomSize(...,
    req.signal)`; PUT → `parseAiSizeSaveBody` → `saveRoomSize`. Map results to `Response.json` / `apiError` as in the
    API contract.
11. Run all checks and `pnpm test:db`; record line counts in impl-log. If product lines pass ~900, stop and record it
    (fallback: the PUT size part moves to SIM-119.4c, see Split proposal).

Rules: **R1** routes import server and lib; server files start with `import "server-only"`; `src/lib/layout-ai/*`,
`src/lib/validate/layout-ai-run.ts` and `src/lib/layout-editor/resize.ts` are pure (no `Date`, env, `fetch`).
**R2** forward-only expand migration, schema-check, README. **R3** no new env; keys only inside the SIM-119.2 port;
prompt only in the run row; no model text in logs or audit meta. **R6** every query via `orgQuery` with `org_id = $1`
from the verified token; `room_id` only together with it; a foreign room is 404 before any lease or run; no FK on
`actor_sub` (D86). **R7** all 401/403 in `withAuth`; handler refusals are 400/404/409/422/502/503; refusals after
the lease write are only 409/422/502. **R5** tests above. **R4** scope extensions listed at the top for approval.

## Slice B contract (SIM-119.4b)
Fixed here so SIM-119.3b and SIM-119.5 can plan against it; SIM-119.4b plans the details.

- `POST /api/rooms/[id]/layout/ai/generate`, Admin, body `{ runId: uuid, tried?: string[] }` (≤ 5 entries, each
  cleaned like `summary`: control characters → space, NFC, ≤ 200 code points; empty dropped; only keys). 200
  `AiGenerateResponse`; codes as the size POST plus 422 `ai_prompt_invalid` (no `reason`) when `runId` is not an `ok`
  `size` run of this org, room and actor, created within 24 h (Q3). The prompt is read from that run row.
- ```ts
  export type AiGenerateResponse = {
    runId: string;                         // the new layout run
    baseVersion: number;                   // layout_version read at the start (the draft is based on it)
    grid: { w: number; h: number };        // saved (or resolved) room size
    repairRounds: 0 | 1 | 2;
    degraded: null | "deadline" | "repair_failed";
    layout: AiLayoutResult;                // SIM-119.3 plan §8, as is
  };
  export function readAiGenerateResponse(raw: unknown): AiGenerateResponse | null;
  ```
- Order: validate → credential (409) → checked run (422) → context (404, 409 `room_occupied`; a room below
  `AI_MIN_GRID` → 409 `layout_out_of_bounds` with `min: AI_MIN_GRID`, before any call) → lease (409) → provider calls
  with no client checked out → one `recordRun` → release in `finally`.
- Loop: total deadline `T_TOTAL_MS` (default 120 s, Q2) with an injected clock; per call `timeoutMs = min(60 s,
  remaining)`, `signal = req.signal`; `generatePlan` with `maxOutputTokens: 32_000`. Round 0 failure → run
  `provider_error`/`bad_output`, answer `aiFailureStatus`/502. Round 0 `ai_unavailable` with port reason
  `bad_request` → one retry with `buildPlanJsonSchema(brief, { enums: false })` if ≥ 20 s remain. Repairs:
  `renewLease` before each; skip and finish when remaining < 20 s, `req.signal.aborted` or the renew fails →
  `degraded: "deadline"`; a repair-round provider failure or bad output → finish with the last compile, `degraded:
  "repair_failed"` (Q4). Outcome `ok` in every degraded case, `reason` = `deadline` / `repair_failed:<code>`;
  `summary` = the plan summary (or `"no summary"` if empty).
- Needs from SIM-119.3b: `finishRepair(state): { kind: "done"; result: AiLayoutResult }`, which requires the `repair`
  state to carry the last `CompileResult`; and `repairStep(...).message` text for the repair round.
- Nothing is written to `rooms`, `seats` or `layout_fixtures` (AC3; DB test compares `layout_version`, `updated_at`
  and row counts).

## Specialist input used
- consult-database-optimizer:
  - Adopted: run + audit in one short tx after the provider call, never a tx or held client across it (C); no
    "pending" row (C notes); lease row, not a session advisory lock (F4); short renewable lease compared with DB
    `now()` (A, Risk 2); no FK on `room_id`/`actor_sub` (A); PK `(org_id, id)` and named cross-field checks (A); index
    `(org_id, room_id, created_at desc, id desc)` (A); no `reason_code` column, simap codes in `reason` (A); audit meta
    `{run, room, step, outcome, provider, model}` without prompt or model text (B); separate size write tx with the room
    lock first and a version bump (D); minimum size as a pure lib function (Risk 6, Q3); validator rejections not
    recorded (Q2); provider/model recorded at call time (C); no-client-checked-out test (F); schema-check section 41 (F).
  - Changed: table name `ai_layout_leases` with the API consult's `lease_id`/`expires_at` (late release safety); audit
    action for the size save `room.layout_resize` (not `room.layout_size`).
  - Rejected: optional `baseVersion` on the size save (required: the dialog has it from `AiSizeResponse.room`); linking
    the size save to the run id (Q5 default no).
- consult-api-platform-engineer:
  - Adopted: three routes, separate `PUT .../ai/size` (A, Q2); camelCase DTOs and readers in `src/lib/layout-ai/` (E);
    ordering with occupancy before lease and provider (B); generate requires an `ok` size-step `runId` (B, Q3);
    lease acquire/release SQL with `lease_id` (C); recording not tied to `req.signal`, reason `client_aborted` (D);
    outcome mapping and audit actions (D, Q7); deadline with injected clock and degrade to the last compile (E, Q8);
    SIM-119.3b early-finish need (E); `tried` from the client, untrusted, only in the user message (E, Q9); codes
    `ai_prompt_invalid`, `room_occupied`, `ai_run_in_progress` (F); error body fields `reason`, `runId`, `min` (F5);
    `resizeRoom` floor rule on the server, shared from lib (A); idempotent same-size save (A); size clamp to the 3×4
    frame minimum (Q5), extended to the room minimum.
  - Changed: lease FK `on delete cascade` → no FK (DB consult; a stale lease simply expires); lease TTL "deadline +
    30 s" → 90 s renewed per call (a crash frees the room sooner); `baseVersion` in the generate answer = the version
    read at the start, not re-read at the end (the draft is based on the start snapshot; save's `layout_stale`
    catches drift).
  - Rejected: a per-org rate limiter (D114 "No usage quota"; Risk "Cost").

## Assumptions
- **A1 SIM-119.1** (READY, High; `/home/user/wt-SIM-119.1/work/tickets/SIM-119.1/plan.md`): migration
  `20261211130000_org_ai_settings.sql`, schema-check section 40; uses `readAiCredential(db, scope, keyring?) →
  { status: "ok", credential } | { status: "not_configured" } | { status: "needs_reentry" }`, `AiCredential`
  (non-enumerable `apiKey`), `AiProvider`, `invalid_model`. Its plan leaves the "feature off" code to this ticket:
  409 `ai_not_configured`. Implementation starts after SIM-119.1 is merged.
- **A2 SIM-119.2** (READY; `/home/user/wt-SIM-119.2/work/tickets/SIM-119.2/plan.md`): uses `createAiProvider`,
  `AiProviderPort.generateJson`, `AiResult<T>`, `AiJsonRequest` (`signal`, `timeoutMs`, `maxOutputTokens`),
  `aiFailureStatus`, `AI_FAILURE_CODES`, `checkPortableSchema`, and the four `ai_*` codes with copy. `LayoutAi` and the
  prompt prose moved here (its scope move 1). Its handoff notes are applied: `req.signal` and a total deadline (slice
  A: per-call 60 s; slice B: total), the drift test (`portable.test.ts`), the `{ enums:false }` fallback (slice B),
  generous `maxOutputTokens` (8,000 / 32,000).
- **A3 SIM-119.3** (slice A, BLOCKED only on its D113 Q1, default (a); `/home/user/wt-SIM-119.3/work/tickets/SIM-119.3/plan.md`):
  uses `SIZE_JSON_SCHEMA`, `buildPlanJsonSchema`, `parseSizeSuggestion`, `buildBrief`, `briefText`, `roomFrame`,
  `ExistingSeat`, `minimumDeskCount`, `test-catalog.ts`. The Q1 answer does not change slice A of this ticket.
- **A4 SIM-119.3b** (being planned; interfaces fixed in SIM-119.3 plan `## Exported interfaces` §6-8): only slice B
  (SIM-119.4b) uses `compilePlan`, `startRepair`, `repairStep`, `AiLayoutResult` and the early-finish path. Slice A
  does not depend on it.
- **A5 Port failure reason.** SIM-119.2's `AiResult` failure is `{ ok: false; code }`; the reason (`bad_request`) is
  only logged. Slice B's `{ enums:false }` fallback needs it in the result. Preferred: the orchestrator adds an
  optional `reason?: AiLogReason` to the failure branch in the SIM-119.2 plan before it is implemented. Otherwise
  SIM-119.4b adds it (`src/server/ai/types.ts` and the two adapters' return statements).
- **A6 PUT size is a plain room write.** No AI-setting, occupancy or lease check (an editor resize has none either);
  disabled rooms are not refused, like `saveRoomLayout`. Unsaved room (grid null): minimum 1×1, `floor_zones` kept;
  `resolveLayout` then places the seats (`resolve-layout.ts:55-75`).
- **A7 Minimum size uses the resolved layout** (`readLayoutRows`), which is what the editor shows and what save checks.
- **A8 Run row loss on crash.** A crash between the provider call and `recordRun` loses that attempt's record; the
  lease expires within 90 s. If `recordRun` fails, the answer is 500 and the result is not returned (no provider
  retry). Accepted (both consults).
- **A9 Prompt reads.** No route in this ticket returns `ai_layout_runs.prompt`. The spec's "Admins see runs from the
  audit-log screen" (l.875) is not in the ticket scope → follow-up (orchestrator: new ticket or SIM-119.5).
- **A10 Hotspots** (expect rebases): `src/lib/api/error.ts`, `src/ui/copy/api.ts` (SIM-119.1, SIM-119.2, SIM-119.2b);
  `scripts/schema-check.mjs`, `db/migrations/README.md` (SIM-119.1); `src/server/ai/` directory (SIM-119.1, 119.2; no
  shared file). No ticket is IN_PROGRESS/REVIEW/DONE on these files today (board: only BUG-026, UI).
- **A11 Size of slice A.** About 900 product lines (migration ~90, schema-check ~160, lib ~250, server ~330, routes
  ~70) plus ~950 test lines. Above the ~400 guide, like SIM-119.1/2/3 slices; the migration and schema-check are
  mostly tables. Fallback split noted below.

## Blocking questions
Each has a default; if Ming accepts all defaults the status flips to READY with no plan change.

1. **Scope extension.** Add the `ai_layout_leases` table (D114 server check) to the High-path migration, a §4 row for
   it, and the separate `PUT /api/rooms/[id]/layout/ai/size` route for the D116 save? **Default: yes** (an in-process
   lock is wrong with more than one instance or after a restart; a size save inside generate would mix a room write
   with a provider call).
2. **Total deadline vs production proxy timeout (Ming).** SIM-119.4b caps one generate request at `T_TOTAL` = 120 s
   (3 provider calls of ≤ 60 s each, repairs skipped when < 20 s remain). If the production reverse proxy cuts
   responses earlier, the Admin sees a network error while the run still finishes and is recorded. **Default: 120 s;
   Ming checks the proxy read timeout. If it is lower (e.g. 60 s), `T_TOTAL` = proxy timeout − 10 s** (fewer repair
   rounds). Slice A (one call, 60 s cap) is safe under any proxy timeout ≥ 70 s.
3. **Generate needs a checked prompt.** `generate` takes the `runId` of an `ok` size run (same org, room, actor,
   ≤ 24 h) and reads the prompt from it, instead of accepting a new prompt. **Default: yes** (D115 enforced on the
   server; one provider call fewer).
4. **Degrade on repair failure.** A repair-round provider error, bad output or deadline finishes with the last
   compiled layout (failing items dropped with warnings, outcome `ok`, `degraded` set) instead of failing the call.
   **Default: yes** (spec: "items that still fail are dropped with a warning").
5. **What counts as an attempt.** Runs are written only for attempts that reached the model. Body validation errors,
   feature off, `room_occupied`, `ai_run_in_progress` and an unchecked `runId` write no run and no audit row (they are
   plain 4xx answers). **Default: yes.**
6. **Size suggestion clamp.** The suggested size is raised to at least 3×4 (`roomFrame` minimum) and to the room's
   saved-layout minimum (`adjusted: true`); numbers outside 1..64 stay `ai_bad_output` (SIM-119.3 parser). **Default:
   yes.**
7. **Audit actions.** `ai_layout.generated` for every `ok` run (size and layout steps), `ai_layout.refused` for every
   other outcome; the size save writes `room.layout_resize` (meta `{code, from, to, version}`, no run link).
   **Default: yes.**
8. **Run history guard.** No append-only trigger on `ai_layout_runs` (unlike `audit_log`). **Default: no trigger**
   (no money or budget invariant; fewer purge hazards). Say "tamper-proof" to add one in the same migration.
9. **Minimum size rule.** The minimum counts items only (seat boxes, chair spots, fixtures); full-room floors stretch
   and other zones are clipped, as the editor's `resizeRoom` does. **Default: yes.**

## Split proposal
Total ticket estimate about 1,450 product lines plus ~1,550 test lines, well above M.

| Slice | Contents | Ticket ACs | Depends on | Estimate |
|---|---|---|---|---|
| **A: this plan (SIM-119.4)** | Migration (`ai_layout_runs`, `ai_layout_leases`), README, schema-check 41; codes + copy; `src/lib/layout-ai/{api,size-fit}.ts`, `src/lib/validate/layout-ai-run.ts`, `src/lib/layout-editor/resize.ts` (+ `draft.ts` refactor); `src/server/ai/{prompts,layout-ai}.ts` (size part); `src/server/layout-ai/{lease,runs,context,size}.ts`; `src/server/layout/resize.ts`; `POST`/`PUT .../ai/size`; drift test | AC1, AC2, AC4 (size step), AC5 (size step) | SIM-119.1, SIM-119.2, SIM-119.3 | ~900 product + ~950 test |
| **B: new ticket SIM-119.4b** "AI layout generate route: plan, repair loop, deadline" | `generatePlan` + plan/repair prose, `parseAiGenerateBody`, checked-run read, generate service (loop, deadline, enums fallback, degrade), `POST .../ai/generate`, `AiGenerateResponse` + reader; tests incl. "generate writes nothing to the layout" | AC3, AC4 (generate), AC5 (layout step) | SIM-119.4, SIM-119.3b | ~550 product + ~600 test |

- Fallback if slice A passes ~900 product lines during implementation: move the PUT size part (`resize.ts` lib and
  server, the PUT handler and its tests, ~250 lines) to SIM-119.4c.
- The orchestrator creates SIM-119.4b (Areas api, security; Gate plan-approval, no High path expected), sets
  SIM-119.4 "Depends on" to SIM-119.1, SIM-119.2, SIM-119.3, and SIM-119.5's "Depends on" to SIM-119.4b.
