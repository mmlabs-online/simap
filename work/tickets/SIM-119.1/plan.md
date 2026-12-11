Status: READY

# Plan — SIM-119.1: AI settings: encrypted per-org provider key, keyring rotation and Settings → AI page

Gate: plan-approval (High paths `db/migrations/**` and `.env.example`). Ming approves in the batch round
(batch 2026-12-11-1). Never auto-merged.

## Scope summary
Sources quoted:

- Spec §4 (line 147), **OrgAiSetting**: "org (one per org), provider (`anthropic` / `gemini`), model, key ciphertext, key
  IV, key version, key last 4, updated by, updated at | BYOK AI setting for LAY-08 (D111, D117). The key is encrypted
  with the current keyring key (`org_id` as AAD), never returned (only last 4) and never logged. No row, or a key that
  cannot be decrypted = feature off for the org."
- Spec LAY-08 (lines 841-848): "Settings → AI (Admin, clean UI kit, D52): provider (Claude / Gemini), model (listed from
  the provider with the org's key, filtered to models with JSON-schema output; fallback curated list), API key
  (write-only; shows `…last4`), "Test connection", remove key. The key is stored encrypted (AES-256-GCM, `org_id` as
  AAD), never returned and never logged (D111). Every set/change/remove is audited without the key value."
  And: "Key encryption uses a keyring (`SIMAP_AI_KEYRING`, ids + keys; first = current); each row stores its key version;
  `pnpm ai-keys:rotate` re-encrypts every row with the current key (D117). A stored key that cannot be decrypted shows
  "API key needs re-entry" on Settings → AI and the feature is off for that org until the Admin enters the key again;
  never a 500."
- Spec §8 Config (lines 2716-2719): "`SIMAP_AI_KEYRING` (LAY-08, D117) holds the master keys that encrypt per-org AI API
  keys (ids + keys, first = current); it also comes from the deployment env file. Per-org AI API keys are stored
  encrypted in the DB (D111), not in env."
- Spec SHL-05 (line 1181) / OQ-108 (D147): "Later Admin-only org settings pages (for example Settings → AI, LAY-08) are
  added as Configurations sub-entries, not as separate nav entries."
- Spec SYS-03 (line 1052): "Every change writes an audit row in the same transaction: actor `sub`, action, entity, id,
  small meta. The row holds no secrets and no tokens."
- D111: "simap stores the key encrypted (AES-256-GCM, `node:crypto`, `org_id` as AAD), never returns it (only `last4`),
  never logs it. No key → feature off for that org."
- D117: "a keyring env (`SIMAP_AI_KEYRING`, ids + keys; first = current); each row stores `key_version`; decrypt by
  version, encrypt with current; `pnpm ai-keys:rotate` re-encrypts all rows with the current key, after which the old
  key can be dropped from env. A stored key that cannot be decrypted shows "API key needs re-entry" and turns the
  feature off for that org (never a 500)."
- D190 (2026-12-11): "D111 approved as the R3 exception for per-org AI API keys stored encrypted in the DB (OQ-69 (c));
  D110–D117 confirmed as a whole. Answers spec OQ-90." So M-127 is answered and nothing in this ticket waits on Ming.

Out of scope (ticket): calling providers, model listing, "Test connection" (SIM-119.2); the editor flow (SIM-119.4/.5).

## Consult open questions, settled
| # | Question | Decision | Source |
|---|---|---|---|
| 1 | GCM tag storage | Append the 16-byte tag to `key_ciphertext` (`ciphertext ‖ tag`). No `key_tag` column. Documented in the migration comment and in `db/ai-keyring.js`. | Spec §4 and the ticket list exactly "key ciphertext, key IV, key version, key last 4". A tag column would be a §4 change; appending keeps the spec as written. |
| 2 | `key_version` type | `text`, the keyring entry id, with check `~ '^[A-Za-z0-9_-]{1,32}$'` (same regex as the keyring parser, drift-guard test). | D117: "ids + keys … each row stores `key_version`; decrypt by version". Ids are named, so a text id keeps rows correct when old entries are reordered or dropped. |
| 3 | PUT without a key | Not allowed. Every PUT carries `provider`, `model` and `api_key`. Changing only the model means entering the key again. | Spec LAY-08 asks for "API key (write-only; shows `…last4`)" and set/change/remove. It has no model-only update, so the simple form applies (caller: keep it simple unless the spec requires it). |
| 4 | Rotation audit actor | The rotation writes **no** audit row and leaves `updated_by`/`updated_at` alone. It prints counts only (rotated / already current / failed). | SYS-03 audits changes by an actor `sub`, and `audit_log.actor_sub` is `uuid not null` (`db/migrations/20261120150000_init.sql:212`). A rotation is an operator re-encryption: provider, model and last 4 do not change. Spec LAY-08 audits only "set/change/remove", and D117 asks for no rotation audit. Operator data jobs (migrator, GAME-020 look copy) also write no audit rows. Non-blocking; see Assumptions A3. |
| 5 | `needs_reentry` method | Trial decrypt on every read (GET and `readAiCredential`), plaintext discarded on GET. Any failure counts the same way: keyring env missing or malformed, unknown version, wrong key, bad tag, AAD mismatch. | Spec and D117: "A stored key that **cannot be decrypted**". A keyring-membership check would miss a wrong key under the same id, a row copied across orgs, or tampering. One row, one AES-GCM op: negligible cost. GET and SIM-119.2/.4 share one function, so they always agree whether the feature is on. |
| 6 | Route path | `/api/org/ai-settings` (GET, PUT, DELETE in one route file). | The spec and decisions name no path. Precedent: the org-level settings resource `/api/org/settings`. Table name `org_ai_settings`. |
| 7 | Keyring-unavailable code | PUT with `SIMAP_AI_KEYRING` unset or malformed → **503 `ai_keyring_unavailable`**, decided before any write. GET and DELETE never depend on the keyring: GET returns 200 (`needs_reentry: true` if a row exists), DELETE works. | Spec: "never a 500". R7: no 401/403 from handlers. This is a server configuration state, not a refusal of the Admin's input, so 503 fits better than 409/422. Precedent: 503 `images_unavailable` for missing Drive config (`src/lib/api/error.ts:65`). |
| 8 | Audit meta | Entity `org_ai_settings`, `entityId: null`. `org_ai_settings.set` meta `{provider, model}`. `org_ai_settings.replace` meta `{from_provider, from_model, provider, model}`. `org_ai_settings.remove` meta `{provider, model}`. Never the key, last 4, ciphertext, IV or key version. DELETE with no row writes no audit row. | Spec: "audited without the key value". SYS-03: "small meta … no secrets". `writeAudit` comment (`src/server/audit/write.ts:6`): "codes, field names and counts only". Precedent `org_settings.season_set` with `entityId: null` (`src/server/org-settings/org-settings.ts:58-69`). `key_changed` is dropped because every PUT carries a key. |
| DB-6 | `last4` length | Exactly 4: the validator needs `api_key` of 20-512 printable ASCII characters, and the DB check is `char_length(key_last4) = 4`. | Real provider keys are long. A minimum keeps last 4 meaningful. |
| DB-7 | `updated_by` for a D86 super-admin | `ctx.sub`, no FK (a super-admin may have no member row). | R6/D86. Precedent `org_settings.updated_by` (`src/server/org-settings/org-settings.ts:54`). |
| API-5 | User-tier "AI on/off" read | None in this ticket. "Generate with AI" is Admin-only (LAY-08 title "(Admin)"), so SIM-119.5 can use this Admin GET's `configured`. | Spec LAY-08 heading. |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin saves provider, model and key; the API and page never return the key, only `…last4`; no log line contains it. | `src/app/api/org/ai-settings/route.test.ts`: "admin PUT → 200 view with last4, body has no api_key", "no response body (GET/PUT/DELETE/400/422/503) contains the key string", "console.* spies never see the key (success and validator failure)". `src/server/ai/settings.db.test.ts`: "GET view has exactly {provider, model, configured, last4, needs_reentry}". `src/ui/ai-settings/AiSettingsView.test.tsx`: "shows …last4, key input empty, type=password". `src/server/ai/settings.test.ts`: "credential apiKey is non-enumerable (JSON.stringify / util.inspect omit it)". |
| 2 | A Manager or User gets 403 from the auth wrapper; every query is scoped by the token's `org` (R6). | `route.test.ts`: "user and manager → 403 forbidden on GET/PUT/DELETE, server module not called". `settings.db.test.ts`: "two orgs: A's GET/DELETE never sees or touches B". Code review: every SQL in `src/server/ai/settings.ts` goes through `orgQuery`. |
| 3 | Set, replace and remove each write one audit row without the key value. | `settings.db.test.ts`: "first save → one `org_ai_settings.set` row, meta exactly {provider, model}", "second save → one `.replace` row with from_*", "remove → one `.remove` row; remove with no row → none", "no audit meta JSON contains the key or its last 4". |
| 4 | A key encrypted with an older keyring entry still decrypts; after `pnpm ai-keys:rotate` every row uses the current version. | `db/ai-keyring.test.ts`: "old version decrypts after a new current is prepended". `db/ai-keys-rotate.test.ts`: fake-client unit cases. `settings.db.test.ts`: "rotate: rows on v1 → all v2; still decrypt with keyring [v2] only; second run rotates 0". Command: `node db/ai-keys-rotate.js` against a local DB (reviewer optional). |
| 5 | A row that cannot be decrypted (missing or wrong keyring entry) shows "API key needs re-entry", the feature reads as off, and no request answers 500. | `settings.test.ts`: "unknown version / wrong key / tampered tag / env unset / env malformed → view needs_reentry true, configured false; readAiCredential → needs_reentry". `settings.db.test.ts`: "row copied to another org → needs_reentry (AAD)". `route.test.ts`: "GET with keyring unset → 200 needs_reentry; DELETE works; PUT → 503 ai_keyring_unavailable (never 500)". `AiSettingsView.test.tsx`: "needs_reentry renders the exact copy 'API key needs re-entry' and 'Off'". |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Locally, also
`pnpm schema:check` and `pnpm test:db` against `docker compose -f compose.dev.yml up -d` (migration ticket).

## Ming verification after merge
- Put `SIMAP_AI_KEYRING` (format in `.env.example`; key from `openssl rand -base64 32`) in the deployment repo's env
  file and pass it to the app service. Until then, Settings → AI shows "off" and Save answers 503
  `ai_keyring_unavailable`. This is expected and safe.
- On production: save a real key on Settings → AI, reload, check `…last4`, replace, remove. Check the Audit log for
  three `org_ai_settings.*` rows.
- Rotation in production (when wanted): add the new entry **first** in `SIMAP_AI_KEYRING` and keep the old one. Redeploy.
  Run `pnpm ai-keys:rotate` with the production `DATABASE_URL` and keyring (from a checkout; the image does not ship the
  script, see A4). Check "failed 0" and that a second run shows "rotated 0". Only then drop the old entry.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261211130000_org_ai_settings.sql` | create | New `org_ai_settings` table (spec §4). Timestamp after `20261211120000`. | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | modify | Schema entry in the existing style (near line 177): expand-only, tag appended, rollback note. | No |
| `db/ai-keyring.js` | create | Plain Node ESM (`// @ts-check`, `node:crypto` only): keyring parse, encrypt, decrypt. Shared by the server and the rotate script, which cannot import a `server-only` TS module (precedent `db/migrator.js:2`). | No |
| `db/ai-keyring.test.ts` | create | Unit tests for the crypto core (vitest already includes `db/**/*.test.ts`). | No |
| `db/ai-keys-rotate.js` | create | `pnpm ai-keys:rotate`: exports `rotateAiKeys` and runs `main()` when invoked directly (guard pattern `scripts/check-layers.mjs:84`; CLI style `db/migrate.js`). | No |
| `db/ai-keys-rotate.test.ts` | create | Unit tests with a fake client. | No |
| `src/server/ai/keyring.ts` | create | `import "server-only"` wrapper: reads `SIMAP_AI_KEYRING` lazily (never at import), memoized by raw value; re-exports typed encrypt/decrypt. | No (not `config.*`) |
| `src/server/ai/keyring.test.ts` | create | Env missing/malformed → `null`; never throws; no key material in any thrown or logged value. | No |
| `src/server/ai/settings.ts` | create | `getAiSettingView`, `readAiCredential`, `saveAiSetting`, `removeAiSetting` (interface below). | No |
| `src/server/ai/settings.test.ts` | create | Unit tests with a fake db (needs re-entry paths, non-enumerable key). | No |
| `src/server/ai/settings.db.test.ts` | create | `pnpm test:db`: scoping, audit rows, AAD across orgs, rotate end to end. | No |
| `src/app/api/org/ai-settings/route.ts` | create | GET/PUT/DELETE, `withAuth(…, { tier: "admin" })`, `no-store` (pattern `src/app/api/org/settings/route.ts:1-38`). | No |
| `src/app/api/org/ai-settings/route.test.ts` | create | Role checks, codes, no key in bodies or logs (pattern `src/app/api/org/settings/route.test.ts`). | No |
| `src/lib/ai-settings.ts` | create | `AI_PROVIDERS`, `AiProvider`, `AI_MODEL_RE`, `CURATED_MODELS`, `AiSettingView`, `EMPTY_AI_SETTING`, `readAiSettingView(body)` (UI body reader). | No |
| `src/lib/ai-settings.test.ts` | create | Body reader and curated list shape. | No |
| `src/lib/validate/ai-settings.ts` | create | `validateAiSettingPut(body)`. | No |
| `src/lib/validate/ai-settings.test.ts` | create | Validator edge cases. | No |
| `src/lib/api/error.ts` | modify | Add `invalid_provider`, `invalid_model`, `invalid_api_key`, `ai_keyring_unavailable` to `API_ERROR_CODES`. | No |
| `src/ui/copy/api.ts` | modify | Messages for the four codes (`satisfies Record<ApiErrorCode, string>`, line 165). | No |
| `src/ui/copy/ai-settings.ts` | create | Page copy (D36), including the exact "API key needs re-entry". | No |
| `src/ui/ai-settings/ai-settings-api.ts` | create | `createAiSettingsApi(apiFetch)`: get/put/remove, never throws (mirror `src/ui/theme/theme-api.ts:1-70`). | No |
| `src/ui/ai-settings/ai-settings-api.test.ts` | create | Call shapes, error-code mapping, body never logged. | No |
| `src/ui/ai-settings/ai-settings-state.ts` | create | Pure form state: init from view, provider change resets model, `canSave`, key cleared after every response. | No |
| `src/ui/ai-settings/ai-settings-state.test.ts` | create | State tests. | No |
| `src/ui/ai-settings/AiSettingsView.tsx` | create | Presentational view (clean kit: `Card`, `Button`, `FilledInput`, like `src/ui/theme/ThemeSettingsView.tsx`). | No |
| `src/ui/ai-settings/AiSettingsView.test.tsx` | create | Render states. | No |
| `src/ui/ai-settings/AiSettingsPage.tsx` | create | Container: Admin gate and data hook (pattern `src/ui/theme/ThemeSettingsPage.tsx:24-70`). | No |
| `src/ui/index.ts` | modify | `export { AiSettingsPage }` (next to line 39-41). | No |
| `src/app/(app)/configurations/ai/page.tsx` | create | Route page rendering `AiSettingsPage` (like `configurations/theme/page.tsx`). | No |
| `src/lib/nav.ts` | modify | `NavId`/`ConfigChildId` add `"ai"`; `AI_SETTINGS_PATH = "/configurations/ai"`; child after `announcements` (lines 14-80), icon `smart_toy`, `minTier: "admin"`. | No |
| `src/lib/icons.ts` | modify | Add `"smart_toy"` alphabetically between `"sell"` and `"space_dashboard"`. | No |
| `src/ui/copy/shell.ts` | modify | Nav label `ai: "AI"` (line 74). | No |
| `src/ui/copy/configurations.ts` | modify | Card description for `ai`. | No |
| `src/lib/nav.test.ts` | modify | Expected child lists/paths gain `ai` (lines ~61-183). | No |
| `src/ui/NavGroup.test.tsx` | modify | Expected paths gain `/configurations/ai` (line ~43). | No |
| `src/ui/AppShellView.test.tsx` | modify | Same (line ~469). | No |
| `src/ui/configurations/ConfigurationsView.test.tsx` | modify | Same (lines ~20, 35). | No |
| `scripts/schema-check.mjs` | modify | "1 later run applies org_ai_settings" (after line 279), and new section `// 40 org ai settings (SIM-119.1)` after section 39 (ends line 4465). | No |
| `.env.example` | modify | `SIMAP_AI_KEYRING=` (no value) with a format comment. | **Yes** |
| `package.json` | modify | `"ai-keys:rotate": "node --env-file-if-exists=.env.local db/ai-keys-rotate.js"`. | No |
| `CLAUDE.md` | modify | Commands list: add `pnpm ai-keys:rotate`. Loop-config Checks unchanged (not a check). | No |

## Data model / migration
`db/migrations/20261211130000_org_ai_settings.sql`, in the style of `20261206150000_org_settings.sql`: a header comment
(SIM-119.1, LAY-08, D111, D117, D190; expand-only; the previous image never reads it; no seed, backfill or trigger;
GCM tag appended to `key_ciphertext`; AAD = lower-case `org_id` text; `key_version` = keyring id), then
`set local lock_timeout = '5s';`, no `begin`/`commit`.

Table `org_ai_settings`:
| Column | Type | Null | Default |
|---|---|---|---|
| `org_id` | uuid | not null | — |
| `provider` | text | not null | — |
| `model` | text | not null | — |
| `key_ciphertext` | bytea | not null | — (ciphertext ‖ 16-byte tag) |
| `key_iv` | bytea | not null | — |
| `key_version` | text | not null | — |
| `key_last4` | text | not null | — |
| `updated_by` | uuid | not null | — (actor `sub`, no FK) |
| `updated_at` | timestamptz | not null | `now()` |

Constraints (explicit names):
- `org_ai_settings_pkey primary key (org_id)`
- `org_ai_settings_provider_check check (provider in ('anthropic','gemini'))`
- `org_ai_settings_model_check check (model = btrim(model) and char_length(model) between 1 and 100)`
- `org_ai_settings_iv_check check (octet_length(key_iv) = 12)`
- `org_ai_settings_ciphertext_check check (octet_length(key_ciphertext) between 17 and 4096)`
- `org_ai_settings_key_version_check check (key_version ~ '^[A-Za-z0-9_-]{1,32}$')`
- `org_ai_settings_last4_check check (char_length(key_last4) = 4)`

No FK (org ids come from Identity; actor may be memberless), no extra index (always accessed by PK; rotation scans a
handful of rows), no append-only guard (remove = `DELETE`, D111 "No key → feature off"). R6 catalogue (schema-check
section 2) covers it: `org_id not null`, the single-column PK is exempt from the unique-index rule.

Downgrade: none (forward-only, R2). Rollback = previous image, which ignores the table. A later migration can drop it.

`scripts/schema-check.mjs` section 40 cases: the columns and types exist. A valid insert is accepted. Duplicate
`org_id` → 23505 `org_ai_settings_pkey`. Bad provider, blank model, padded model, 101-char model, 11- and 13-byte IV,
16-byte ciphertext, bad `key_version` (`"a b"`, 33 chars, `""`), last4 of 3 and 5 chars → 23514 with the matching
check name. Null in each not-null column → 23502. The set of seven constraint names is exact (pattern at lines 4372-4394).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/org/ai-settings` | — | 200 `AiSettingView` | 503 `unavailable` (no pool) | Admin (incl. D86) |
| PUT | `/api/org/ai-settings` | `{ provider, model, api_key }` (JSON, all required, no other keys) | 200 `AiSettingView` (saved) | 400 `invalid_request`; 422 `invalid_provider` / `invalid_model` / `invalid_api_key`; 503 `unavailable`; 503 `ai_keyring_unavailable` | Admin |
| DELETE | `/api/org/ai-settings` | — | 200 `EMPTY_AI_SETTING` (idempotent) | 503 `unavailable` | Admin |

`AiSettingView` (snake_case keys as in the ticket):
`{ provider: "anthropic"|"gemini"|null, model: string|null, configured: boolean, last4: string|null, needs_reentry: boolean }`
- No row: `{null, null, false, null, false}`.
- Row that decrypts: `configured: true, needs_reentry: false`, with provider, model and last4.
- Row that does not decrypt: `configured: false, needs_reentry: true`, provider, model and last4 still shown.
- Never present: the key, ciphertext, IV, key version.

401/403 (`unauthenticated`, `forbidden`, `member_deactivated`, `org_required`) come only from `withAuth` (R7).
Every response has `Cache-Control: no-store`; `export const dynamic = "force-dynamic"`. Order in PUT: `readJson` →
validate → pool → `saveAiSetting`, which checks the keyring and encrypts **before** opening the transaction. No 401/403,
and no refusal after a write.

### Exported server interface (for SIM-119.2 and SIM-119.4)
`src/server/ai/settings.ts` (server-only; `Db` = `{ query(text, values) }` as in `org-settings.ts:7`; `TxPool` from
`@/server/db/tx`; `Keyring` type from `src/server/ai/keyring.ts`):

```ts
export type AiCredential = { readonly provider: AiProvider; readonly model: string; readonly apiKey: string };
export type AiCredentialResult =
  | { status: "ok"; credential: AiCredential }
  | { status: "not_configured" }
  | { status: "needs_reentry" };

/** The one "is AI on for this org" answer. Never throws on keyring or crypto problems; DB errors propagate. */
export function readAiCredential(db: Db, scope: OrgScope, keyring?: Keyring | null): Promise<AiCredentialResult>;
/** GET body; same decrypt path as readAiCredential, plaintext discarded. */
export function getAiSettingView(db: Db, scope: OrgScope, keyring?: Keyring | null): Promise<AiSettingView>;
export function saveAiSetting(
  pool: TxPool, scope: OrgScope, actorSub: string,
  input: { provider: AiProvider; model: string; apiKey: string }, keyring?: Keyring | null,
): Promise<{ ok: true; value: AiSettingView } | { ok: false; code: "ai_keyring_unavailable" }>;
export function removeAiSetting(pool: TxPool, scope: OrgScope, actorSub: string): Promise<AiSettingView>;
```
`keyring` defaults to `loadKeyring()` (tests inject one). `credential.apiKey` is defined with
`Object.defineProperty(…, { enumerable: false })`, so `JSON.stringify`, spreads and `util.inspect` omit it. Callers
(SIM-119.2 adapters, SIM-119.4 routes) read it only to build the outbound request header, never log it, and map
`not_configured` / `needs_reentry` to "feature off" (SIM-119.4 picks the code). `AiProvider`, `AiSettingView`,
`CURATED_MODELS` and `AI_MODEL_RE` live in `src/lib/ai-settings.ts`, so the UI and SIM-119.2 share them.

`db/ai-keyring.js` (plain ESM, JSDoc types):
- `parseKeyring(raw: string | undefined) → { ok: true, keyring } | { ok: false, reason: "missing" | "malformed" }`.
  Format: `<id>:<base64 32-byte key>[,<id>:<base64>…]`, first = current. Entries and the whole value are trimmed. Ids
  match `KEY_VERSION_RE = /^[A-Za-z0-9_-]{1,32}$/` and are unique. Keys are canonical standard base64 that decodes to
  exactly 32 bytes; at least one entry. Errors never include raw values.
- `encryptKey(keyring, orgId, plaintext) → { ciphertext: Buffer /* ct‖tag */, iv: Buffer /* randomBytes(12) */, version }`.
  Uses the current entry, `aes-256-gcm`, `setAAD(Buffer.from(orgId.toLowerCase(), "utf8"))`.
- `decryptKey(keyring | null, orgId, { ciphertext, iv, version }) → string | null`. `null` for any failure: no
  keyring, unknown version, IV not 12 bytes, ciphertext under 17 bytes, auth failure. Never throws, never logs.

`src/server/ai/keyring.ts`: `loadKeyring(env = process.env): Keyring | null` (memoized per raw string). Logs once
per raw value `{ event: "ai_keyring", code: "malformed" }` when malformed. Nothing else is logged; "missing" is silent.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `db/ai-keyring.test.ts` › parse: single and multi entry, first is current; trims spaces | D117 format |
| `db/ai-keyring.test.ts` › parse: unset, empty, duplicate id, bad id (`a b`, 33 chars), missing `:`, non-canonical base64, 31/33-byte key → `ok:false` and the result has no key text | keyring errors |
| `db/ai-keyring.test.ts` › round trip; ciphertext length = plaintext + 16; two encryptions of one key differ (fresh IV) | AES-GCM, IV reuse risk |
| `db/ai-keyring.test.ts` › other org's AAD → null; uppercase org id decrypts (lower-cased AAD) | AAD |
| `db/ai-keyring.test.ts` › encrypted with v1, keyring `[v2, v1]` → decrypts; keyring `[v2]` → null; same id with a different key → null; flipped tag byte → null; null keyring → null | AC4, AC5 |
| `db/ai-keyring.test.ts` › `KEY_VERSION_RE` source appears in the migration file text (drift guard, like `src/lib/season.ts:3`) | DB/code agreement |
| `db/ai-keys-rotate.test.ts` › fake client: rows on v1 → re-encrypted to current, per-row `begin`/`select … for update`/`update … where org_id = $1`/`commit`; rows already current are skipped; keyset paging by `org_id` with limit 100 | rotation |
| `db/ai-keys-rotate.test.ts` › undecryptable row: rolled back, not deleted, counted as failed; summary `rotated N, current M, failed K`; exit code 1 when failed > 0 | rotation failures |
| `db/ai-keys-rotate.test.ts` › keyring unset/malformed or no `DATABASE_URL` → exit 2 before any query; no log line contains a key, plaintext, or base64 keyring text | R3 |
| `src/server/ai/keyring.test.ts` › unset → null silently; malformed → null and one `{event, code}` log; valid → keyring; never throws at import | config safety |
| `src/server/ai/settings.test.ts` › no row → not_configured / empty view | AC5 |
| `src/server/ai/settings.test.ts` › unknown version, wrong key, tampered tag, keyring null → `needs_reentry`; view `configured:false, needs_reentry:true` with provider, model, last4 | AC5 |
| `src/server/ai/settings.test.ts` › ok credential: `JSON.stringify(result)` and `util.inspect(result)` do not contain the key; `credential.apiKey` reads it | AC1 |
| `src/server/ai/settings.test.ts` › saveAiSetting with keyring null → `{ok:false, code:"ai_keyring_unavailable"}` and the pool is never connected | AC5, R7 |
| `src/server/ai/settings.db.test.ts` › save → row stored (bytea, 12-byte IV, version = current id, last4) and GET view configured | AC1 |
| `src/server/ai/settings.db.test.ts` › audit: set meta exactly `{provider, model}`; replace meta exactly `{from_provider, from_model, provider, model}`; remove `{provider, model}`; remove with no row → no audit row; no meta JSON contains the key or last4; `actor_sub` = caller | AC3 |
| `src/server/ai/settings.db.test.ts` › two orgs: A's GET returns A's last4; A's DELETE leaves B's row; B's ciphertext/iv/version copied into A's row → A `needs_reentry` (AAD) | AC2, R6 |
| `src/server/ai/settings.db.test.ts` › rotate: two orgs saved with keyring `[v1]`; `rotateAiKeys` with `[v2, v1]` → both rows v2, `updated_by`/`updated_at` unchanged, no audit row added; GET with `[v2]` decrypts; second run rotates 0 for these orgs | AC4 |
| `src/lib/validate/ai-settings.test.ts` › ok body; non-object / array / extra key → `body`; provider `openai`, `""`, non-string → `provider`; model blank, padded, 101 chars, `a b`, Vietnamese `mô-hình` → `model`; api_key 19 / 513 chars, inner space, newline, non-ASCII → `api_key`; result never echoes the key | validation, domain focus |
| `src/lib/ai-settings.test.ts` › `readAiSettingView` accepts the five-key shape, rejects missing/extra-typed fields; every `CURATED_MODELS` entry matches `AI_MODEL_RE` | UI reader |
| `src/app/api/org/ai-settings/route.test.ts` › user and manager → 403 `forbidden` on GET/PUT/DELETE, module not called; D86 super-admin → 200 | AC2, R7 |
| `src/app/api/org/ai-settings/route.test.ts` › admin GET → 200 view, `no-store`, scope o1; PUT → 200, module gets scope o1, sub s1, `{provider, model, apiKey}`; DELETE → 200 empty | contract |
| `src/app/api/org/ai-settings/route.test.ts` › malformed → 400 `invalid_request`; bad fields → 422 codes; module not called | validation |
| `src/app/api/org/ai-settings/route.test.ts` › module returns keyring unavailable → 503 `ai_keyring_unavailable`; no pool → 503 `unavailable` after validation | AC5 |
| `src/app/api/org/ai-settings/route.test.ts` › the key string appears in no response body (200, 400, 422, 503) and no `console.*` spy call | AC1, R3 |
| `src/ui/ai-settings/ai-settings-api.test.ts` › GET/PUT/DELETE paths and methods; PUT body is `{provider, model, api_key}`; error code read from `body.error.code`; `ApiAccessError` mapped; never throws | UI calls |
| `src/ui/ai-settings/ai-settings-state.test.ts` › init from view; provider change resets model to the first curated model; `canSave` needs provider, model and a non-empty key; key is cleared after success and after failure | form rules |
| `src/ui/ai-settings/AiSettingsView.test.tsx` › forbidden state; not configured → "Off"; configured → "…abcd" and "On"; needs_reentry → "API key needs re-entry" and "Off"; key input `type="password"`, `autoComplete="off"`, empty value; Remove only when a row exists; error code → `apiErrorMessage` | AC1, AC5 |
| nav and shell tests (`src/lib/nav.test.ts`, `src/ui/NavGroup.test.tsx`, `src/ui/AppShellView.test.tsx`, `src/ui/configurations/ConfigurationsView.test.tsx`) › AI is the last Configurations child, Admin only, at `/configurations/ai` | SHL-05 / OQ-108 |
| `scripts/schema-check.mjs` › section 40 (listed in Data model) | migration |

## Approach
1. **Migration and schema check.** Write the migration as specified. Add the README entry. Add the schema-check
   line and section 40. Run `pnpm migrate`, `pnpm schema:check` locally (R2).
2. **Crypto core** `db/ai-keyring.js` and tests. Use plain ESM so the rotate script and the server share one
   implementation; no duplicate crypto code. The import from `src/server/ai/keyring.ts` is relative
   (`../../../db/ai-keyring.js`). `check-layers` treats `db/` as outside the layers, with precedent at
   `src/test/db/global-setup.ts:6`.
3. **Server wrapper** `src/server/ai/keyring.ts`. It reads env lazily inside `loadKeyring`, never at module top
   level, so a missing or malformed keyring cannot break startup or imports (consult risk).
4. **Server module** `src/server/ai/settings.ts`. All SQL goes through `orgQuery` (R6).
   - Read: `select provider, model, key_last4, key_ciphertext, key_iv, key_version from org_ai_settings where org_id = $1`,
     then `decryptKey`.
   - Save: parse the keyring (null → `ai_keyring_unavailable`) and encrypt before `withTx`. Inside the transaction:
     take the per-org advisory lock (precedent `src/server/announcements/announcements.ts:68-75`, key
     `'simap.ai_settings:'`), select the old provider and model, then `insert … on conflict (org_id) do update`
     (`updated_by = actorSub`, `updated_at = now()`), then `writeAudit` (set or replace).
   - Remove: `withTx` → `delete … where org_id = $1 returning provider, model`, then audit only if a row was deleted.
   - Never log anything here. Never `select key_*` for any other purpose.
5. **Validator and lib types.** `validateAiSettingPut` returns `{ ok, field }` like `src/lib/validate/season.ts`.
   - Provider is in `AI_PROVIDERS`.
   - Model matches `AI_MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:\/@-]{0,99}$/` (format only, not list membership, so
     SIM-119.2's listed models pass).
   - api_key matches `/^[\x21-\x7E]{20,512}$/`, with no trimming or other transformation.
   - `CURATED_MODELS` (fallback until SIM-119.2): anthropic `claude-sonnet-4-5`, `claude-opus-4-1`, `claude-haiku-4-5`;
     gemini `gemini-2.5-pro`, `gemini-2.5-flash`. SIM-119.2 owns the list from then on.
6. **Route** `src/app/api/org/ai-settings/route.ts`. Copy the org settings route, with all three methods at
   `tier: "admin"`. Error codes go in `src/lib/api/error.ts` and messages in `src/ui/copy/api.ts`. Suggested messages:
   - `invalid_provider`: "Choose Claude or Gemini."
   - `invalid_model`: "Choose a model from the list."
   - `invalid_api_key`: "Enter the full API key (20 to 512 characters, no spaces)."
   - `ai_keyring_unavailable`: "AI keys cannot be saved right now. Ask the simap operator to set up the key store."
7. **Rotate script** `db/ai-keys-rotate.js`.
   - Exports `rotateAiKeys({ client, keyring, log })`. `main()` reads `DATABASE_URL` and `SIMAP_AI_KEYRING`, exits 2 if
     either is missing or malformed before connecting, and uses one `pg.Client`.
   - Pages by keyset: `select org_id … where org_id > $1 order by org_id limit 100`.
   - Each row runs in its own transaction: `set local lock_timeout = '5s'`, `set local statement_timeout = '30s'`,
     `select … where org_id = $1 for update`, skip if already current, decrypt, encrypt with the current key (fresh IV),
     then `update … set key_ciphertext, key_iv, key_version where org_id = $1`. Leave `updated_*` alone.
   - A failed row is rolled back and logged as `cannot decrypt org <org_id>` (the org id is not secret).
   - Prints one summary line and exits 1 if any row failed.
   - The header comment documents the safe order: add the new key, redeploy, rotate, check failed 0, then drop the old
     key. This is the only cross-org pass, an operator job like the migrator. It reads and writes ciphertext only, never
     returns plaintext, and sums nothing across orgs (R6 note).
8. **UI.**
   - `AiSettingsPage`: Admin gate via `atLeast(session.tier, "admin")` like `canManageTheme`. Below Admin it shows the
     standard no-access view and mounts no data hook.
   - `AiSettingsView` in the clean kit has:
     - a status line (On / Off / "API key needs re-entry");
     - a provider select (Claude / Gemini);
     - a model select (`CURATED_MODELS[provider]`, plus the stored model as an extra option if it is not listed);
     - the saved key as read-only "…last4";
     - a write-only key input;
     - Save;
     - "Remove key" with a confirm, following the withdraw confirm in `src/ui/announcements/AnnouncementDialogs.tsx`.
   - The key value lives only in component state and is cleared after every response. It is never put in a URL,
     storage or logs.
   - Add the nav entry, icon, labels and test list updates.
9. **Config and docs.** Add to `.env.example` (High path):
   ```
   # AI provider key encryption (LAY-08, D111/D117). Server only; deployment env file.
   # Format <id>:<base64 32-byte key>[,<id>:<base64>...]; first entry = current; ids [A-Za-z0-9_-]{1,32}.
   # New key: openssl rand -base64 32. Rotate: add new entry first, run pnpm ai-keys:rotate, then drop the old one.
   # Unset = AI settings cannot be saved and stored keys read as "needs re-entry".
   SIMAP_AI_KEYRING=
   ```
   Add the `package.json` script and the `CLAUDE.md` Commands entry.
10. Run every check and `pnpm test:db`. Record the line counts in impl-log.

Rules: R1 (route → server/lib; UI → lib; server files start with `server-only`; `db/` is plain Node), R2 (forward-only
expand migration), R3 (env name only; key never logged or returned; D111/D190 exception for encrypted keys in DB),
R5 (tests listed), R6 (`orgQuery` everywhere; rotation note), R7 (only `withAuth` emits 401/403; keyring refusal is 503
before any write).

## Specialist input used
- consult-database-optimizer: adopted the column types and constraint names, `bytea`, the tag appended, the text
  version with a format check, no index, DELETE for remove, per-row `FOR UPDATE` rotation with keyset paging, rotation
  leaving `updated_*` alone, a fresh IV, schema-check cases, and the R6 DB test. Changed: last4 check is exactly 4
  (validator minimum 20) instead of 1-4. Rejected: the `--check` script mode (not in scope; a re-run is idempotent and
  reports counts). Rejected: the keyring-membership-only `needs_reentry` (does not match "cannot be decrypted"). Rejected:
  a `key_version` guard on the rotation update (the `FOR UPDATE` row lock already serialises it against PUT).
- consult-api-platform-engineer: adopted one route with GET/PUT/DELETE, the response shape, the trial decrypt, a shared
  helper for SIM-119.2/.4, the validator codes, 503 `ai_keyring_unavailable`, idempotent DELETE with 200, audit meta
  with from/to and without last4, the non-enumerable key, the UI api factory, and the password field cleared after
  every response. Rejected: PUT without a key (spec does not require it). Rejected: `key_changed` in meta (always true
  now). Path `/api/org/ai-settings` confirmed.

## Assumptions
- A1 **Shared crypto in `db/`.** `src/server/ai/keyring.ts` (the ticket's named file) is a thin `server-only` wrapper.
  The AES-GCM code itself sits in `db/ai-keyring.js`, because the rotate script runs as plain Node and cannot import a
  `server-only`/`@/` TS module. Precedent: `db/migrator.js`. If `pnpm build` refuses the relative import from
  `src/server`, the implementer records it and stops (no duplicate crypto).
- A2 **Model field.** "free list until SIM-119.2" is read as a select over `CURATED_MODELS`. The API accepts any model
  id matching `AI_MODEL_RE`, so SIM-119.2's provider listing needs no API change.
- A3 **No rotation audit.** See question 4. If Ming wants an audit trail for rotations, a follow-up can add a fixed
  system actor uuid (default: none). Recorded as non-blocking.
- A4 **Production rotation.** The image ships only `db/migrate.js`, `db/migrator.js` and the migrations (`Dockerfile`
  lines 26-27). Running `ai-keys:rotate` inside the deployed image needs a `Dockerfile` change (High path, not in this
  ticket's scope). Follow-up: "ship `db/ai-keyring.js` and `db/ai-keys-rotate.js` in the image". Until then Ming runs it
  from a checkout with the production env. Agents never run it against production (Guardrails).
- A5 **Hotspots with the batch** (2026-12-11-1; expect rebases):
  - SIM-119.2 edits `src/ui/ai-settings/*`, `src/lib/ai-settings.ts` (`CURATED_MODELS`), `src/lib/api/error.ts` and
    `src/ui/copy/api.ts`.
  - SIM-119.4 adds a later migration (timestamp after `20261211130000`) and edits `scripts/schema-check.mjs` (section
    41), `db/migrations/README.md`, `src/lib/api/error.ts` and `src/ui/copy/api.ts`.
  - SIM-119.5 may read the GET `configured` flag.
  - No ticket is IN_PROGRESS, REVIEW or DONE on these files today (board: only BUG-026 DONE, unrelated).
- A6 **Size.** About 650 product lines (migration 30, crypto 110, rotate 120, server 170, route 60, lib/validator 90, UI
  250, nav/copy 30) plus about 750 test lines. That is above the ~400 guide, but most of it is boilerplate that copies
  existing patterns. See the fallback split.
- A7 GET for a row whose `provider` is valid but whose `model` is no longer curated still shows it (the stored value is
  an extra option). No migration is needed when the curated list changes.

## Blocking questions
None. D190 answered OQ-90 / M-127. Every consult question is settled above from the spec, decisions or repo
precedent.

## Split proposal
None planned. If the implementer's diff passes about 800 product lines, stop and record it. The fallback split is:
- (a) SIM-119.1: migration, crypto core, rotate script, server module, route, `.env.example` and docs. This keeps
  SIM-119.2/.4's dependency (`readAiCredential`) intact.
- (b) SIM-119.1b: the Settings → AI page, nav entry, copy and UI tests.
