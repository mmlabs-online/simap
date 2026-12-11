# Security review: SIM-119.4

## SIM-119.4 security review: AI size-suggestion endpoint (slice A, POST only)

**Verdict: no 🔴 blockers and no 🟡 should-fix findings. Three 🟢 notes below.** I only read the code. I ran no checks, tests or git commands, so this review does not count as the green-checks gate (R5).

### Your seven questions

1. **Admin authorization and org scoping: no problem found.**
   - The route uses `withAuth(..., { tier: "admin" })` (`route.ts:20-38`). A lower tier gets 403 `forbidden` from the wrapper (`with-auth.ts:81`) before the handler runs.
   - Every query goes through `orgQuery`, which fails if the SQL has no `org_id = $1` and binds `$1` to the token's org (`org-scope.ts:21-24`). That covers the room read (`layout.ts:80`), the seat query (`context.ts:55`), the lease acquire, renew and release (`lease.ts:26,48,66`) and the run insert (`runs.ts:42`).
   - A room id from another org gives the same 404 `not_found` as a room that does not exist (`context.ts:47`, then `size.ts:49`), so the lookup does not reveal whether the room exists. This happens before any lease or run is written.
   - The only check that runs before the room lookup is `ai_not_configured` (`size.ts:44-45`). It depends only on the caller's own org, so it reveals nothing about other orgs.

2. **Prompt injection: no problem found.**
   - `SIZE_SYSTEM` is fixed text (`prompts.ts:4-10`). The user's prompt only goes into the user message, inside a `<<<DESCRIPTION … DESCRIPTION>>>` block. Any `<<<` or `>>>` in the prompt is replaced first (`prompts.ts:13,20-22`), so the prompt cannot close its own block.
   - The call uses JSON-schema output and gives the model no tools (`layout-ai.ts:24-32`), so there is no risk of the model triggering actions.
   - The output is checked by `parseSizeSuggestion`. Width and height must be integers from 1 to 64 (`validate/layout-ai.ts:51-53`), and the size is then clamped (`size-fit.ts:12-13`).

3. **Model reason text: no problem found.**
   - `cleanText` turns control characters (including newlines) into spaces, collapses whitespace, applies NFC and cuts to 200 code points (`validate/layout-ai.ts:33-36`). `cut()` trims and cuts again before the insert (`runs.ts:26-30`).
   - Model text never goes into audit meta. `code` is added only when `reasonIsCode` is set (`runs.ts:69`), and the `prompt_invalid` and `ok` paths do not set it (`size.ts:93,96-100`).
   - The client gets the cleaned reason, and the DTO comment says to render it as plain text (`lib/layout-ai/api.ts:5`).

4. **Prompt or key leaking: no problem found.**
   - The prompt is stored only in `ai_layout_runs.prompt`. Audit meta holds only `run, room, step, outcome, provider, model, code?` (`runs.ts:62-70`). Error bodies hold only `code`, `field`, `reason` (model text) and `runId`.
   - `withAuth` logs only `err.code` when an error is unhandled (`with-auth.ts:116-117`), so a Postgres check-constraint error (whose `detail` would contain the row with the prompt) is not logged.
   - The lease-release failure log is a fixed event name (`lease.ts:70`). The key stays inside `createAiProvider(credential)`, and `size.ts` reads only `provider` and `model`.

5. **Lease race or lock leak: no problem found.**
   - Acquire is a single `INSERT … ON CONFLICT DO UPDATE … WHERE expires_at <= now()` (`lease.ts:24-30`), which Postgres runs atomically, using the database clock.
   - Release is in a `finally` that covers every path after the acquire, including `recordRun` throwing (`size.ts:58-123`). It deletes only its own `lease_id`, so a late release cannot free a newer holder's lease (`lease.ts:66`). If the release fails, the error is swallowed and the lease expires within 90 s.
   - Nothing before the acquire takes a lock or holds a database client, and no transaction is open during the provider call.

6. **Input size: bounded.**
   - The body is capped at 8 KB both by the declared `Content-Length` and while streaming (`read-json.ts:9-23`).
   - The body may contain only `prompt`; the prompt must be 1 to 2,000 code points, NFC, with no control characters except newline and tab (`layout-ai-run.ts:14-27`). The database check backs this up (`migration:24`). Output is capped at 8,000 tokens and the call at 60 s (`layout-ai.ts:8-9`).

7. **401/403 after a side effect: none.**
   - The handler returns only 400, 404, 409, 422, 502 and 503 (`route.ts:23-35`).
   - `aiFailureStatus` maps every failure to 422 or 502 (`lib/ai/failure.ts:38`). After the lease is taken, the only answers are 409, 422, 502, or 500 if `recordRun` throws.

### Findings

- 🟢 **Catalog text is not neutralised like the prompt.** `src/lib/layout-ai/brief.ts:117,122` puts item and seat-set names (via `JSON.stringify`) into the user message above the description block. `neutralise()` (`src/server/ai/prompts.ts:13`) is applied only to the prompt. So a custom item name containing `DESCRIPTION>>>` or instruction-like text goes to the model as is.
  - Risk: low. The names are written by Admins of the same org (the same trust level as the prompt author), there are no tools, and the output must match the schema.
  - Fix: in `sizeUserMessage`, run the brief through `neutralise` too: `neutralise(input.briefText)`. Also put the catalog in its own delimited block, and add one line to `SIZE_SYSTEM` saying the catalog is data as well. Slice B's plan prompt will reuse `briefText`, so it is worth doing now.

- 🟢 **Model reasons can carry invisible or bidi characters.** `src/lib/validate/layout-ai.ts:30` removes only C0 and C1 control characters. Format characters such as U+202A–U+202E, U+2066–U+2069 and U+200B–U+200F pass through into `reason` and `sizeReason`, the run row (`runs.ts:52-53`) and the 422 and 200 bodies (`size.ts:94,109-110`).
  - Risk: the text could be visually spoofed if the UI or a future audit screen shows it. Plain-text rendering already prevents XSS.
  - Fix: also replace `/[​-‏‪-‮⁠-⁩﻿]/g` with nothing in `cleanText`, then collapse whitespace as now.

- 🟢 **The 8 KB body cap can reject a prompt the spec allows.** `src/app/api/rooms/[id]/layout/ai/size/route.ts:13`: 2,000 code points of 4-byte characters (emoji, some CJK) plus the JSON wrapper is more than 8,192 bytes, so the request gets a plain 400 `invalid_request` with no `field`. Vietnamese text (mostly 1–3 bytes per character) fits.
  - This is not a security hole; the cap is a correct DoS bound.
  - Fix: either raise `BODY_MAX` to `AI_PROMPT_MAX * 4 + 64` (about 8,064 + 64 bytes), or leave it and record the limit in the spec.

### Follow-ups (out of scope)
- The plan (§API contract, Approach step 10) puts a `PUT` size-save handler in the same `route.ts`, but the worktree file has only `POST`. If the PUT was intentionally moved to SIM-119.4c, record that in the handoff. Otherwise it is missing, and it needs its own security review (the room lock, the `baseVersion` check, 409 `layout_out_of_bounds` with `min`).
- There is no per-org rate limit: the lease limits each room, not the org. An Admin can start one run per room at a time across all rooms, each kept indefinitely with its prompt and charged to the org's own key. This follows D114 ("no usage quota"); I mention it only so the decision is visible as storage grows.
- If two prompts that differ only by lone UTF-16 surrogates are both stored, they become U+FFFD when encoded for Postgres. This does no harm; it only means the stored prompt can differ from what was sent.
