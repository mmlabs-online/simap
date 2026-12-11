# Consult — api-platform-engineer — SIM-119.1

## Consult: SIM-119.1 AI settings API contract (read-only)

I read the ticket, spec LAY-08 and §4 OrgAiSetting, D110–D117 and D190, and the existing Admin settings route `src/app/api/org/settings/route.ts`. I also read `src/server/audit/write.ts` and `src/ui/theme/theme-api.ts`. I did not find the Settings page layout. A glob under `src/app/(app)` returned nothing, so the planner should locate the Settings shell.

### Findings
- **Pattern to copy.** `src/app/api/org/settings/route.ts` shows the house style:
  - `withAuth(handler, { tier: "admin" })`.
  - `getPool()` returning `apiError(503, "unavailable")`.
  - `readJson`, then `apiError(400, "invalid_request")`.
  - A validator from `@/lib/validate/*` that returns `{ ok, field }`, with 422 domain codes.
  - `Cache-Control: no-store`.
  - A server module that writes the row and calls `writeAudit(c, scope, ...)` inside the same transaction.
- **Auth codes (R7).** `withAuth` emits the 401/403 codes before the handler runs. A Manager or User gets 403 from the wrapper, so the handler needs no role check.
- **Audit.** `writeAudit(db, scope, { actorSub, action, entity, entityId, meta })` is the only entry point. Its comment says `meta` holds codes, field names and counts only. The existing action style is `org_settings.season_set`.
- **UI call pattern.** `theme-api.ts` is a factory over the bearer `apiFetch`:
  - Every method resolves to `{ ok, value } | { ok: false, code }` and never throws.
  - The error code is read from `body.error.code`.
  - `ApiAccessError` is mapped to a code.
- **`.env.example`.** It has no AI entry yet. Existing secret-like names are listed as `NAME=` with no value.
- **Spec behaviour.**
  - No row, or a key that cannot be decrypted, means the feature is off, never a 500.
  - The "needs re-entry" state must show on Settings → AI.
  - "Test connection" and model listing belong to SIM-119.2, so they are out of scope here.

### Recommendations

**Route.** Use one route file, `src/app/api/org/ai-settings/route.ts`, with GET, PUT and DELETE, all `tier: "admin"`, `dynamic = "force-dynamic"` and `no-store`. One resource per org matches the one-row-per-org table. It also keeps the path clear of `/api/org/settings`, which is `tier: "user"` for GET.

**GET** always returns 200 with this body shape:
```
{ provider: "anthropic"|"gemini"|null, model: string|null,
  configured: boolean, last4: string|null, needs_reentry: boolean }
```
- No row gives `configured: false`, `needs_reentry: false` and nulls.
- A row that decrypts gives `configured: true` and `last4`.
- A row that cannot be decrypted gives `configured: false`, `needs_reentry: true`, and still returns `provider`, `model` and `last4` for display.
- The key, ciphertext, IV and key version are never in the body.
- To tell if a key decrypts, GET attempts a decrypt and discards the plaintext. This is cheap, and it matches D117 ("cannot be decrypted"). Catch every crypto and keyring-parse error, including a missing or malformed `SIMAP_AI_KEYRING`, and map it to `needs_reentry`. If the keyring env is entirely unset, treat it the same way. Never throw.
- Add `needs_reentry` to the spec's "feature off" reading. Export one server helper, for example `readAiSetting(pool, scope)`, that SIM-119.2 and SIM-119.4 reuse. They must get the same answer on whether the feature is on.

**PUT** is an upsert (set or replace) with body `{ provider, model, api_key }`.
- Validator in `src/lib/validate/ai-settings.ts` (lib layer, pure):
  - `provider` is one of `anthropic` or `gemini`.
  - `model` is a trimmed, non-empty string with a length cap, for example 120, and a conservative charset (`[A-Za-z0-9._:/-]`). SIM-119.2 later narrows it. For now it is a free list.
  - `api_key` is a trimmed string with min and max length (for example 20 to 512), with no whitespace or control characters. It must not be echoed in any validator error. Return `field` names only.
  - Malformed body gives 400 `invalid_request`. Bad fields give 422 `invalid_provider`, `invalid_model` or `invalid_api_key`.
  - Reject unknown extra keys, or ignore them. Never reflect them.
- Allow `api_key` to be omitted only when a decryptable row already exists and the Admin is changing provider or model. Then keep the existing ciphertext and last4. A provider change with no new key must be refused with 422 `invalid_api_key`, because a Claude key does not work for Gemini. If this partial update is too much for M size, drop it and require the key on every PUT. Decide this in the plan.
- Response is 200 with the same shape as GET (`no-store`), never the key. The same rule applies to the 4xx bodies.
- If the keyring is unusable at save time (env unset or malformed), return 503 `ai_keyring_unavailable` from the server module. This is a domain or config refusal, not an auth code, and it happens before any write, so it is fine under R7. Do not use 500.
- The write and its audit row run in one transaction. Encrypt with the current key and a fresh 12-byte random IV, `org_id` as AAD, and store the 16-byte tag. Either append the tag to the ciphertext or add a column. The ticket's column list has no `key_tag`, so append it to `key_ciphertext` and document that. `key_last4` is the last four characters of the trimmed key.
- `updated_by` is `ctx.sub`.

**DELETE** is idempotent and returns 200 with the GET shape, now empty. An alternative is 204, but the house style returns JSON, so choose 200.
- It deletes the row scoped by `org_id`.
- It writes an audit row only when a row existed. If no row existed, return the empty state and write no audit row.
- A row that cannot be decrypted is still deletable. Remove must never depend on the keyring.

**Error code summary.** Auth codes (401 `unauthenticated`, 403 `forbidden`, 403 `member_deactivated`, 403 `org_required`) come only from `withAuth`. The route adds 400 `invalid_request`, 422 `invalid_provider`, `invalid_model` and `invalid_api_key`, 503 `unavailable`, and 503 `ai_keyring_unavailable`. There is no 409 here. A late 401 or 403 after a write would let `apiFetch` re-send the write (R7), so do all validation and keyring checks before the transaction, and let nothing in the handler return 401 or 403.

**Audit (SYS-03).** Use entity `org_ai_settings` and `entityId: null`, because the PK is `org_id` and the entity id column is a uuid that the org id already scopes. Actions:
- `org_ai_settings.set`, on first save.
- `org_ai_settings.replace`, when a row existed.
- `org_ai_settings.remove`.

`meta` holds `{ provider, model }` on set and replace, plus `from_provider`, `from_model` and `key_changed: boolean` on replace. For remove, use `{ provider, model }`.
- Do not put `last4` in `meta`, to keep the audit trail minimal. The ticket says "without the key value", and `last4` is not the key, but leaving it out costs nothing. A later "key changed" is already visible through `key_changed`.
- Add a DB test that asserts `meta` is exactly the expected key set, like `photo.db.test.ts` does.

**R3: never log or echo the key.**
- The route code and `keyring.ts` must not `console.*` the body, request, ciphertext or caught errors verbatim. Log only `{ code }`.
- Crypto errors should be wrapped in a typed `AiKeyError` with a fixed message, so Node error text cannot leak.
- Check the shared request and error logging, `readJson` and `withAuth`, for body logging. I did not verify this, so the implementer should grep for it.
- Tests should assert the key string appears in no response body and no spy'd `console` output, including on validator failure.
- Make `api_key` non-enumerable in any debug object. Never put it in a URL or query.

**Encryption (D111, D117).**
- AES-256-GCM, `node:crypto`, 12-byte IV, `org_id` as AAD, in `src/server/ai/keyring.ts` (starts with `import "server-only"`).
- `SIMAP_AI_KEYRING` format: an explicit, documented format such as `id:base64key,id2:base64key2`. First is current. Each key decodes to exactly 32 bytes, otherwise it is a keyring error. Ids are `[A-Za-z0-9_-]+` and unique.
- `key_version` is the keyring id string (text column), not an index, so that reordering or dropping old entries does not misattribute rows.
- Decrypt looks up by `key_version`. A missing id, a failed auth tag, or a wrong AAD (a row copied across orgs) all give the same typed error, which becomes `needs_reentry`.
- `.env.example`: add `SIMAP_AI_KEYRING=` with a comment on the format (no value) and the "first = current" rule. This is a High path, so it needs plan approval. Also note it in the spec §8 and the deployment doc (spec line ~2717 already mentions it).
- Rotation script `pnpm ai-keys:rotate`:
  - It re-encrypts in a transaction per row, with `select ... for update`.
  - It is idempotent.
  - It skips and reports rows that cannot be decrypted (counts only, never values), and exits non-zero if any exist.
  - It must not log keys.
  - It reads the DB directly, outside the R1 layers. Check how the existing `scripts/` handle `server-only`.
  - Add a `package.json` script.

**UI page and calls (R1).**
- Page under pages code. Copy goes in `src/ui/copy/ai-settings.ts`. Add `src/ui/ai-settings/ai-settings-api.ts` that mirrors `createThemeApi` over `apiFetch` (never throws, error code from `body.error.code`). A pure body reader goes in `src/lib/` so the UI and tests share the type.
- Page flow:
  - On load, GET.
  - If `needs_reentry`, show "API key needs re-entry" and an empty key field.
  - Show `…last4` as read-only text when configured.
  - The key input is `type="password"`, `autoComplete="off"`, write-only, and cleared after any response (success or failure). Never pre-fill it.
  - Save calls PUT.
  - Remove calls DELETE after a confirm.
  - On 403, show the standard forbidden state. The Settings entry is visible to Admin only, but server enforcement is the real gate.
- Keep the model as a free-text field or a curated select until SIM-119.2. Note that PUT stores whatever validates.
- `apiFetch` re-sends once on 401/403. A PUT retry re-encrypts and writes again, which is harmless but double-audits only if the first 401 came after a write. R7 prevents that.

### Risks
- **High paths.** `db/migrations/**` and `.env.example` need plan approval, and the PR is never auto-merged.
- **Keyring misconfiguration.** A typo in the keyring could silently turn the feature off for every org on deploy. Surface it as `needs_reentry` in the UI, and report it in `readyz` or the logs as a count only. Consider a boot-time warning that does not fail startup.
- **Key rotation order.** Dropping an old key from the env before running `ai-keys:rotate` strands every row on that key. The README or deploy note must say: add the new key first, run rotate, then drop the old one.
- **Tag storage.** If the tag is appended to `key_ciphertext`, a later migration cannot easily split it. Decide now and document it in the migration comment.
- **R6.** Every query, including the rotate script's per-row work, uses `org_id`. The script is the only cross-org pass. It touches only ciphertext and never returns plaintext. That is an operational job, not an org-data read or sum, but the plan should say so explicitly given R6.
- **Timing and side-channel.** GET decrypting on every call is cheap. The error text must not distinguish "wrong AAD" from "unknown version" in any response.
- **Free-text model.** Until SIM-119.2, a typo only makes the later provider call fail. It does not affect security.

### Open questions
1. Route path: `/api/org/ai-settings` (recommended) or `/api/admin/ai-settings`? The repo has `/api/admin/points/*` and `/api/org/settings`. The spec does not say.
2. May PUT omit `api_key` to change only the model, or must every PUT carry a key (simpler)?
3. Tag storage: appended to `key_ciphertext` (recommended, keeps the ticket's column list) or a separate `key_tag` column?
4. `key_version` as text keyring id (recommended) or an integer?
5. Does GET for a Manager or User need a reduced "AI on/off" form for the room editor ("Generate with AI" visibility)? The ticket says Admin only. If SIM-119.4 needs a user-tier flag, that should be a separate route later, not a leak here.
6. A missing or malformed `SIMAP_AI_KEYRING` on PUT: 503 `ai_keyring_unavailable` (recommended) or a 409 domain refusal?
7. Audit `meta` for replace: include the old and new provider and model (recommended), or only `key_changed`?
