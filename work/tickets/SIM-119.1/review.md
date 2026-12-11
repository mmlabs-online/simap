## Attempt 1 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "check-layers: 2161 files, no violations".
- `pnpm test`: exit 0, "Tests 8656 passed | 7 skipped (8663)". Matches impl-log.
- `pnpm build`: exit 0. Routes `ƒ /api/org/ai-settings` and `ƒ /configurations/ai` are built.
- `pnpm migrate:smoke`: the first run without `DATABASE_URL` exited 2 with "DATABASE_URL is not set" (the script needs a DB). The re-run with the local `DATABASE_URL` exited 0 with "migrate smoke ok".
- `pnpm schema:check` (local `postgres://simap:simap@127.0.0.1:5432/simap`): exit 0, "schema check ok". Includes "pass: 1 later run applies org_ai_settings" and all 23 section-40 checks.
- `pnpm test:db` (local DB): exit 0, "Test Files 69 passed (69)", "Tests 1123 passed (1123)". The flaky `src/server/layout/layout.db.test.ts` failure noted in impl-log did not happen in this run.
- Extra, optional AC4 command against the local DB: `node db/ai-keys-rotate.js` with a throwaway one-entry keyring printed "rotated 0, current 0, failed 0" (exit 0). With `SIMAP_AI_KEYRING=bad` it printed "SIMAP_AI_KEYRING is malformed" (exit 2). No key text was printed in either run.

### Acceptance criteria
- [x] An Admin saves provider, model and key. The API and page never return the key, only `…last4`, and no log line contains it.
  - Evidence: `route.test.ts` › "admin PUT -> 200 view with last4 and no api_key…" and "the key appears in no response body and no console call". The second test covers GET, PUT 200, PUT 503, DELETE, two 422s, an extra key and malformed JSON, with spies on every `console.*` method.
  - `settings.db.test.ts` › "save stores bytea, 12-byte IV, current version, last4; GET view has exactly five keys".
  - `settings.test.ts` › "ok credential: key readable but absent from JSON.stringify and util.inspect". `apiKey` is set non-enumerable at `src/server/ai/settings.ts:65`.
  - `AiSettingsView.test.tsx` › "configured: On, …abcd, key input empty and type=password".
  - The only logging in product code is `src/server/ai/keyring.ts:29` (`{event, code}`) and `db/ai-keys-rotate.js:57,74,80,91,95,104` (org id, counts and reason codes only).
- [x] A Manager or User gets 403 from the auth wrapper, and every query is scoped by the token's `org` (R6).
  - Evidence: `route.test.ts` › "user and manager -> 403 forbidden on GET/PUT/DELETE, server module not called". All three methods use `withAuth(…, { tier: "admin" })` (`route.ts:18,38,47`).
  - `settings.db.test.ts` › "two orgs: A never sees or touches B…".
  - Every SQL statement goes through `orgQuery` with `org_id = $1` (`settings.ts:35-40,103-126,162-166`), and so does the audit insert (`writeAudit`).
- [x] Set, replace and remove each write one audit row without the key value.
  - Evidence: `settings.db.test.ts` › "audit: set, replace, remove; remove with no row writes none; no key or last4 in meta".
  - The test asserts the exact meta: `{provider, model}`, then `{from_provider, from_model, provider, model}`, then `{provider, model}`. It also checks `entity_id` null and `actor_sub` = caller.
  - Code: `settings.ts:128-141,168-176`.
- [x] A key encrypted with an older keyring entry still decrypts, and after `pnpm ai-keys:rotate` every row uses the current version.
  - Evidence: `db/ai-keyring.test.ts` › "old version decrypts after a new current is prepended; failures are null".
  - `db/ai-keys-rotate.test.ts` covers the per-row transaction, keyset paging over more than 100 rows and the failed row.
  - `settings.db.test.ts` › "rotate: rows on v1 become v2, still decrypt with [v2] only; audit and updated_* unchanged; second run rotates 0".
- [x] A row that cannot be decrypted shows "API key needs re-entry", the feature reads as off, and no request answers 500.
  - Evidence: `settings.test.ts` › "unknown version, wrong key, tampered tag, keyring null -> needs_reentry", for both the view and `readAiCredential`.
  - `keyring.test.ts`: an unset or malformed env gives `null` and never throws.
  - `settings.db.test.ts`: a row copied across orgs gives `needs_reentry` (AAD).
  - `route.test.ts` › "keyring unavailable -> 503 ai_keyring_unavailable".
  - `AiSettingsView.test.tsx` › "needs_reentry: exact copy and Off". The copy is at `src/ui/copy/ai-settings.ts:8`.
  - DELETE never touches the keyring (`settings.ts:156-178`, by inspection).
  - Gap: the route test mocks the server module, so "GET with keyring unset → 200" is shown only by combining `keyring.test` and `settings.test`. That is acceptable.

### Focus checks
- **R2 (migration):** `db/migrations/20261211130000_org_ai_settings.sql` only creates the new table: no ALTER or DROP, no `begin`/`commit`, `set local lock_timeout = '5s'` at line 7.
  - All seven constraints are named (lines 19-25), and schema-check confirms the exact set of names.
  - The real columns and types in the local DB match the plan (checked with psql).
  - The README entry is at `db/migrations/README.md:188-193` and includes the rollback note.
- **R3 (secrets):** the response is the five-key view only. Audit meta never holds the key, last 4, ciphertext, IV or version. `loadKeyring` is lazy and logs only `{event:"ai_keyring", code:"malformed"}`. Parser errors carry a reason code only. The UI keeps the key in component state only and clears it after every response (`ai-settings-state.ts:214-236`).
  - **`.env.example` was not read**: a deny rule blocks it. The implementer says they appended only the name `SIMAP_AI_KEYRING=` with a comment and no value. **Ming must check `.env.example` by hand before merging** (High path).
- **Crypto:** AES-256-GCM with a fresh 12-byte `randomBytes` IV and the tag appended (`db/ai-keyring.js:56-60`). The AAD is the lower-case org id (line 48). Decryption looks up the key by `key_version`, and any failure returns `null` (lines 70-83). Encryption uses the current entry. `needs_reentry` comes from a trial decrypt on every read (`settings.ts:43-48`).
- **R7:** the PUT order is readJson → validate (400/422) → pool (503) → `saveAiSetting`. `saveAiSetting` returns `ai_keyring_unavailable` before `withTx` and before any connection (`settings.ts:98-99`). This is tested: "pool is never connected" and "keyring unavailable on save: nothing written". The route returns no 401/403 of its own.
- **Audit meta:** as planned, and asserted exactly in the DB test.
- **Rotation script:** the keyset page reads 100 rows at a time. Each row gets its own transaction with `lock_timeout` and `statement_timeout`, `FOR UPDATE`, and a fresh IV. `updated_*` is left alone and no audit row is written. Exit codes are 0, 1 and 2. A missing env exits 2 before any connection. The header comment documents the safe order.
- **R1:** `check:layers` is clean. Server files start with `import "server-only"`. The UI imports only `@/lib` and `../copy`. `src/server/ai/keyring.ts:2` uses a relative import into `db/`, which the plan accepted (A1).
- **UI copy:** all page strings are in `src/ui/copy/ai-settings.ts`. Error messages are in `src/ui/copy/api.ts`, and the nav and card labels are in `shell.ts` and `configurations.ts`.
- **Scope:** every changed file is in the plan's file list. There are no out-of-plan files.

### Issues
#### Issue 1 — 🟡 should-fix — weak schema check
- **Where**: `scripts/schema-check.mjs`, section 40, the "40 org_ai_settings columns and types" check.
- **Expected**: the check verifies each column's type and nullability.
- **Actual**: the condition is `JSON.stringify(cols) === … || <sorted column names> === "…"`. The fallback compares column names only, so a wrong type or a nullable column still passes. The first half also depends on the row order of `information_schema.columns`, which has no `order by`. The real schema is correct today: I checked it with psql.
- **Fix instruction**: drop the `||` fallback. Compare in an order-independent way, for example build `cols` from rows ordered by `column_name` and compare to an object with sorted keys, or check each expected `name → "type:NO"` entry.

#### Issue 2 — 🟡 should-fix — rotation counts a current-id row as "current" without decrypting it (from review-security.md, finding 1)
- **Where**: `db/ai-keys-rotate.js:44-48`.
- **Expected**: an operator who reuses an id with a different key (for example replaces `v1:<old>` with `v1:<new>`) sees `failed > 0`.
- **Actual**: rows whose `key_version === keyring.current` are counted as current on the id alone, so the run reports "failed 0". This follows the plan's "skip if already current", so it is not a plan violation. But it weakens the documented "check failed 0, then drop the old key" gate.
- **Fix instruction**: for current-version rows, also call `decryptKey`. Count the row as `current` only if the result is non-null; otherwise count it as `failed` and log `cannot decrypt org <id>`. Add a fake-client case: same id, different key → failed 1, and `main` returns 1.

#### Issue 3 — 🟡 should-fix — password-manager autofill on the key field (from review-security.md, finding 2)
- **Where**: `src/ui/ai-settings/AiSettingsView.tsx:141-149`.
- **Expected**: browsers do not offer to save the provider key as a site password.
- **Actual**: `type="password"` with `autoComplete="off"`. Browsers ignore "off" on password fields. The plan named `autoComplete="off"`, so this is plan-conformant.
- **Fix instruction**: use `autoComplete="new-password"` and add `data-1p-ignore` and `data-lpignore="true"`. Update the `AiSettingsView.test.tsx` assertion to match.

None of these blocks: all checks are green, every AC has evidence, and nothing is out of plan. The orchestrator or Ming can have them fixed before merging or as a follow-up.

### Rules (CLAUDE.md)
No violations found (R1, R2, R3, R4, R5, R6, R7). The rotation script's cross-org pass is the documented operator exception: it handles ciphertext only and sums nothing.

### Blockers from review agents
None. `review-security.md` has no 🔴 findings. Its two 🟡 findings are copied above as Issues 2 and 3.

### Nits (do not block)
- 🟢 `AiSettingsView.test.tsx:60` builds the expected string with `'autoComplete="off"'.toLowerCase().replace("c", "C")`. Write the literal instead.
- 🟢 Section 40 does not test `null org_id` → 23502. The primary key implies NOT NULL, so this is minor.
- 🟢 Pass `{ authTagLength: 16 }` to `createCipheriv` and `createDecipheriv` as defence in depth (`db/ai-keyring.js:58,75`; security note 3).
- 🟢 The rotation loop's `begin` (`db/ai-keys-rotate.js:31`) is outside the try. If the connection drops, `main` prints "unexpected error" without the counts so far.

### Follow-ups (out of scope)
- Ship `db/ai-keyring.js` and `db/ai-keys-rotate.js` in the image (plan A4; `Dockerfile` is a High path).
- SIM-119.2: `encodeURIComponent(model)` when the model goes into a provider URL path (security note 5).
- D111/spec: consider binding the provider into the AAD (security note 4).
- Remove-key confirm copy: suggest revoking the key at the provider (security note 7).

### Ming verification after merge (carry in the PR)
- Check `.env.example` by hand. The reviewer could not read it: the name `SIMAP_AI_KEYRING=` should be there with no value.
- Put `SIMAP_AI_KEYRING` in the deployment env file. Until then, Save answers 503 `ai_keyring_unavailable` and the status shows Off.
- On production: save, reload (`…last4`), replace, remove, then check for three `org_ai_settings.*` audit rows.
- To rotate: add the new entry first and redeploy. Run `pnpm ai-keys:rotate` from a checkout and wait for "failed 0". A second run should show "rotated 0". Then drop the old entry.

## Addendum (orchestrator, 2026-12-11): 🟡 findings fixed in 68aa599c
- Issue 1 (schema-check types): fixed. Each column's name → type:nullable is compared, independent of row order.
- Issue 2 (rotation counted a current-version row without decrypting it): fixed. Every row is trial-decrypted first; tests cover the same id with a different key (failed 1) and a dropped connection at `begin`.
- Issue 3 (key input autocomplete): fixed. The input uses `autoComplete="new-password"`, `data-1p-ignore`, `data-lpignore="true"` and a non-credential name.
- Nit: `authTagLength: 16` is now pinned.
- Checks re-run by the implementer: format:check, typecheck, check:layers, test (8658 passed), build, migrate:smoke, schema:check and test:db (1123 passed) are all green. Verdict stays PASS.

## Addendum (orchestrator, 2026-12-11): 🟡 findings fixed in 68aa599c; merge with main
- Issue 1 (schema-check types): fixed. Each column's name → type:nullable is compared, independent of row order.
- Issue 2 (rotation counted a current-version row without decrypting it): fixed. Every row is trial-decrypted first; tests cover the same id with a different key (failed 1) and a dropped connection at `begin`.
- Issue 3 (key input autocomplete): fixed. The input uses `autoComplete="new-password"`, `data-1p-ignore`, `data-lpignore="true"` and a non-credential name.
- Nit: `authTagLength: 16` is now pinned.
- After merging main: the migration is renamed to `20261211160000_org_ai_settings.sql` (it must sort after SIM-202's chat_images migrations), and schema-check section 40 → 41. All checks were re-run green (see impl-log). Verdict stays PASS.
