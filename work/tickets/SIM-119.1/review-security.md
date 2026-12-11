# Security review: SIM-119.1

## Security review: SIM-119.1 (BYOK AI key, AES-256-GCM, `SIMAP_AI_KEYRING`, rotation, Settings → AI)

**Verdict: no blockers.** There are 2 should-fix findings and 5 notes. I could not run git diff, the checks or the tests because I had no Bash in this session. I reviewed the files you listed in /home/user/wt-SIM-119.1, plus the shared helpers they depend on: `with-auth.ts`, `org-scope.ts`, `read-json.ts` and `audit/write.ts`. I did not read `.env*`.

### 🔴 Must-fix
None.

### 🟡 Should-fix

**1. The rotation script counts a row as "current" without checking that it decrypts.** /home/user/wt-SIM-119.1/db/ai-keys-rotate.js:44-48
- **Risk:** a row whose `key_version` matches the current id is skipped on the id string alone. Suppose an operator reuses an id with a new key, e.g. replaces `v1:<old>` with `v1:<new>` instead of adding `v2`. Every row then fails to decrypt, but the run still reports `failed 0`. The documented gate is "check failed 0, then drop the old key", so the operator drops the only key that could still decrypt those rows. Every org then shows "needs re-entry".
- **Fix:** decrypt current-version rows too. Count them as `current` only when `decryptKey` returns a value. Otherwise count them as `failed` and log `cannot decrypt org <id>`. Add a unit case: same id with a different key → failed 1, exit 1.

**2. The key input invites password managers to store the provider key.** /home/user/wt-SIM-119.1/src/ui/ai-settings/AiSettingsView.tsx:144-145
- **Risk:** browsers ignore `autoComplete="off"` on `type="password"` fields. Chrome, Safari and others will offer to save the API key as the admin's "password" for the simap site, and may autofill it later into this or other password fields. That puts the provider key in browser and sync storage, outside the "component state only" promise.
- **Fix:** use `autoComplete="new-password"`, plus `data-1p-ignore` and `data-lpignore="true"` (and give the field a `name` that does not look like a credential). Update the AiSettingsView test that currently asserts `autoComplete="off"`.

### 🟢 Notes

3. **Tag length is not pinned (defence in depth).** /home/user/wt-SIM-119.1/db/ai-keyring.js:58,75
   - Today the tag is always the last 16 bytes because of the `> TAG_BYTES` check at line 73, so truncated tags are not reachable.
   - Still, pass `{ authTagLength: 16 }` to `createCipheriv` and `createDecipheriv`, so a future refactor cannot reopen Node's acceptance of short GCM tags.

4. **AAD binds the org but not the provider.** /home/user/wt-SIM-119.1/db/ai-keyring.js:48 and /home/user/wt-SIM-119.1/src/server/ai/settings.ts:100
   - Someone who can write to the DB could switch `provider` and make SIM-119.2 send an Anthropic key to Gemini, or the reverse.
   - DB write access already defeats most controls, so this is low priority.
   - Binding `org_id|provider` would close it. It is a spec (D111) change, so it is a follow-up, not this ticket.

5. **Model id format, a follow-up for SIM-119.2.** /home/user/wt-SIM-119.1/src/lib/ai-settings.ts:6
   - `AI_MODEL_RE` allows `/`, `.`, `:` and `@`, so `a/../../v1beta/files` passes.
   - SIM-119.2 must use `encodeURIComponent(model)` when it puts the model into a provider URL path (Gemini `models/{model}:generateContent`). Otherwise it can reach other endpoints on the provider host with the org's key.
   - Only an Admin can set the model, against their own key, so this is not exploitable in this ticket.

6. **A crash mid-rotation is safe but prints no counts.** /home/user/wt-SIM-119.1/db/ai-keys-rotate.js:31,103-105
   - Each row runs in its own transaction under `FOR UPDATE`. A partial run leaves every row on either the old or the new version, and both decrypt with `[new, old]`. A re-run is idempotent.
   - The `FOR UPDATE` lock serialises the script with a concurrent PUT upsert, and there is no deadlock: PUT takes the advisory lock and then the row lock, rotation takes only the row lock.
   - If the connection drops, `begin` at line 31 (outside the try) throws to `main`. `main` prints only "unexpected error", with no counts. That is acceptable, but printing counts so far in that catch would help the operator. The runbook should say: re-run until `failed 0`.

7. **Removing a key does not revoke it at the provider.** /home/user/wt-SIM-119.1/src/server/ai/settings.ts:156-178
   - DELETE removes the row, but the ciphertext stays in dead tuples and backups. It is encrypted, so that is acceptable.
   - Suggest the Remove-confirm copy also tells the Admin to revoke the key in the provider console if it may be compromised.

### Checked and clean
- **Secrets in code and client bundles:** none hardcoded. The `SIMAP_AI_KEYRING` name has no public prefix and is read lazily only in `src/server/ai/keyring.ts:24-33`. The UI imports only `@/lib` and `../copy`. `db/ai-keyring.js` is reached only through the server-only wrapper. Test keys are derived inside the tests.
- **Key or keyring in logs, errors, responses or audit:**
  - `loadKeyring` logs only `{event, code}`.
  - The rotation script logs only the org id, counts and `missing`/`malformed`.
  - `withAuth` logs only `err.code`, so pg `detail` text ("Failing row contains …") never reaches the logs.
  - Responses carry only the five view keys plus `last4`, all with `no-store`.
  - The audit meta is `{provider, model}` (plus `from_*` on replace). It never holds the key, last 4, IV, ciphertext or version.
  - `credential.apiKey` is non-enumerable.
  - `readJson` never logs the body.
- **Crypto:**
  - Fresh 12-byte `randomBytes` IV on every encrypt, so no IV reuse.
  - The tag is appended on encrypt and checked through `setAuthTag` and `final()`. Any failure gives `null`, and the GET answers `needs_reentry` instead of a 500.
  - The AAD is the lower-cased org id on both the server path and the rotation path. Postgres returns uuids in lower case, so the two agree.
  - Keyring parsing is strict: id regex, unique ids, canonical base64 round-trip, exactly 32 bytes.
  - Error results carry only a reason code.
- **Authorization and R6:**
  - GET, PUT and DELETE are all `withAuth(..., { tier: "admin" })`. 401/403 come only from the wrapper (R7).
  - Every SQL in `settings.ts` goes through `orgQuery` with `org_id = $1`, including the upsert, the advisory lock and `writeAudit`.
  - The rotation script's cross-org scan is the documented operator exception.
- **Unsafe defaults, timing and oracles:**
  - Keyring unset → PUT 503 `ai_keyring_unavailable` before any connection or write; GET → `needs_reentry`; DELETE still works. This fails closed.
  - All decrypt failures collapse into one Admin-only state, so there is no useful oracle.
  - The only comparisons are on non-secret version ids.
- **Input:**
  - The key regex `^[\x21-\x7E]{20,512}$` rules out CR/LF, so the key cannot inject headers in SIM-119.2.
  - Exact-key body check, and a 16 KB body cap.
  - The DB ciphertext cap (4096 bytes) is far above 512 + 16.

### Follow-ups (out of scope)
- SIM-119.2: encode the model id in provider URLs (note 5).
- D111 / spec: consider binding the provider into the AAD (note 4).
- The existing plan item A4 (ship the rotation script in the image) is unchanged.
