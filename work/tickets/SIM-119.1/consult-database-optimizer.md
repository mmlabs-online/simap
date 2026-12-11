# Consult — database-optimizer — SIM-119.1

DB consult for SIM-119.1 (read-only; nothing edited).

## Findings
- Spec §4 OrgAiSetting (spec line 147) matches the ticket column list: one row per org, provider `anthropic`/`gemini`, model, ciphertext, IV, key version, last 4, updated by/at.
- Closest style models are `/home/user/wt-SIM-119.1/db/migrations/20261206150000_org_settings.sql` and `20261209120000_points_ledger.sql`. Their conventions:
  - Header comment with ticket and decision ids.
  - `set local lock_timeout = '5s';`.
  - Explicit constraint names `<table>_<cols>_pkey|_check`.
  - `org_id uuid not null`.
  - No FK to Identity orgs and no FK on actor uuids.
  - No `begin`/`commit` in the file (the runner refuses them).
- A new table with `org_id` as the primary key is R6-compliant:
  - `schema:check` section 2 only checks that `org_id` is not null, that FKs include `org_id`, and that unique indexes lead with `org_id`.
  - A single-column PK is exempt from the unique-index check (`not i.indisprimary`).
- Audit goes through `writeAudit(db, scope, {...})` in `/home/user/wt-SIM-119.1/src/server/audit/write.ts`.
  - It must run inside the write's transaction.
  - `meta` is "codes, field names and counts only".
  - `audit_log.entity_id` is a nullable uuid, and `org_settings` has no row id.
- `/home/user/wt-SIM-119.1/scripts/schema-check.mjs` has two kinds of per-table checks:
  - "1 later run applies <name>" checks on the migration log lines.
  - Numbered behavioural sections (for example 28 for `org_settings`). The file has 4515 lines and I only read lines 1-1456, so I could not see the latest section number. Grep for the highest `// NN` header before adding one.
- The `counts()` seed list in `schema-check.mjs` does not need the new table.
- `package.json` has `migrate`, `schema:check` and `test:db` wired through `--env-file-if-exists=.env.local`. A `pnpm ai-keys:rotate` script entry is new.
- CLAUDE.md "Commands" must list `ai-keys:rotate`, and `.claude/loop.config.md` Checks must stay in sync (CLAUDE.md says so).

## Recommendations

**1. Migration** (suggested name `2026121xxxxxxx_org_ai_settings.sql`, timestamp after `20261211120000`)
- Expand-only: one new table, no change to existing objects, and the previous image never reads it. No backfill, trigger or seed, so no org has AI configured until an Admin saves a key. The rollback note is "ignores the table; a later migration drops it".
- Columns:
  - `org_id uuid not null`.
  - `provider text not null`.
  - `model text not null`.
  - `key_ciphertext bytea not null`. It holds the ciphertext plus the GCM tag, or a separate `key_tag bytea`. Decide this in the plan: spec lists only "ciphertext, IV, version, last 4", so keeping the 16-byte tag appended to the ciphertext avoids an extra column. If a `key_tag` column is added, record it as a spec §4 change.
  - `key_iv bytea not null`.
  - `key_version text not null`. Keyring ids are strings, so do not use an integer. Check the format, e.g. `~ '^[A-Za-z0-9_-]{1,32}$'`.
  - `key_last4 text not null`.
  - `updated_by uuid not null`. Actor `sub`, no FK; a memberless D86 super-admin has no member row. `updated_at timestamptz not null default now()`.
- Constraints:
  - `org_ai_settings_pkey primary key (org_id)`.
  - `org_ai_settings_provider_check check (provider in ('anthropic','gemini'))`.
  - `org_ai_settings_model_check check (model = btrim(model) and char_length(model) between 1 and 100)`.
  - `org_ai_settings_iv_check check (octet_length(key_iv) = 12)`.
  - `org_ai_settings_ciphertext_check check (octet_length(key_ciphertext) between 17 and 4096)`. This is a plausible range if the tag is appended.
  - `org_ai_settings_last4_check check (char_length(key_last4) between 1 and 4)`. Keys can be shorter than 4 characters in tests, though real keys are not. The API validator should enforce a minimum key length.
  - `org_ai_settings_key_version_check` as above.
- Indexes: none beyond the PK. Access is always by `org_id`, and the rotate script scans a handful of rows. Do not add an index on `key_version`.
- No "remove" tombstone. D111 says no key means the feature is off, so remove is a `DELETE` of the row, audited. This means the table needs no append-only guard; do not add one.
- Decide up front whether to store `provider`/`model` only while a key exists. The ticket scope has no model-without-key state (key columns are `not null`), so saving a provider and model requires a key in the same request. Say so in the plan.

**2. API write semantics**
- Set and replace are a single `insert ... on conflict (org_id) do update`, scoped by the token `org`, in one transaction with `writeAudit`.
- Audit actions: `ai_setting.set`, `ai_setting.replaced` (or one `ai_setting.saved` with `meta.replaced: true`) and `ai_setting.removed`. Use entity `org_ai_setting` and `entityId = null` (or the org id, which is a uuid).
- Audit `meta` is `{provider, model, key_last4?, key_version}` and never the ciphertext, IV or key. The last4 is already shown in the UI, but keep it out of the audit unless the spec wants it. Recording `key_changed: boolean` is safer.
- Replacing only the model or provider without a key would re-encrypt nothing. Decide whether PATCH-without-key is allowed. If it is, AAD is unchanged, so only provider and model update and the key columns are left alone.
- 401/403 only from the auth wrapper before the write (R7). A decrypt failure is not an error response: return 200 with `needs_reentry: true`.
- `needs_reentry` is computed at read time by trying to decrypt, or just by checking whether `key_version` is in the keyring. Prefer the cheap keyring-version check for GET. A GET that decrypts on every call is wasteful, and a tamper/AAD mismatch only surfaces at use time (SIM-119.2). SIM-119.2 must also map a decrypt failure to "feature off".

**3. Keyring rotation script (D117)**
- Run it over a direct connection, not a transaction pooler (same rule as the migrator). Reuse the pattern of `scripts/migrate-dev.mjs`/`db/target.js` for the URL and its safety checks.
- Batching and locking:
  - Rows are few (one per org), so batching is for correctness rather than speed.
  - Use batches of e.g. 100 orgs, keyset-paged by `org_id` (`where org_id > $last order by org_id limit 100`).
  - Per row, in its own short transaction: `select ... from org_ai_settings where org_id = $1 for update`, decrypt with the row's version, encrypt with the current key, then `update ... where org_id = $1 and key_version = $old`.
  - Row-level `FOR UPDATE` per org, never a table lock, so a concurrent Admin "replace" on that org waits for the rotation to commit or is waited on by it. Add `set local lock_timeout = '5s'` and `statement_timeout`.
  - Keep the guard `and key_version = $old_version` (or compare the whole ciphertext) so a concurrent replace that already wrote the current version is not overwritten with stale plaintext.
  - Skip rows already at the current version, which makes the script idempotent and resumable.
  - Never hold one transaction across all rows. A failed row (undecryptable) is logged by `org_id` only and skipped, and the script exits non-zero at the end, with no plaintext or key in the log. Do not delete such rows.
- AAD is `org_id` (same bytes as at encrypt time, e.g. the lower-case uuid string). Use a fresh random 12-byte IV on every re-encrypt (never reuse an IV with the same key).
- Update `updated_at`? Do not change `updated_by`. Prefer leaving `updated_at`/`updated_by` alone, since a rotation is not an Admin edit; write one audit row per rotated org (`ai_setting.rekeyed`) or one summary row with counts. `audit_log.actor_sub` is `not null uuid`, so a script run has no actor sub. Either use a fixed system uuid (decide which) or skip per-row audit and log counts only. Raise this in the plan.
- After a successful run, report counts of rotated, already-current and failed rows, and print nothing else.
- Failure to handle: the keyring env missing or malformed means the script must exit before touching the DB. It must verify that every key is exactly 32 bytes and that ids are unique.

**4. schema:check additions (`scripts/schema-check.mjs`)**
- Add `"1 later run applies org_ai_settings"`.
- Add a numbered section with these cases:
  - Columns exist.
  - Valid insert accepted.
  - Duplicate `org_id` is refused with 23505 `org_ai_settings_pkey`.
  - Bad provider is refused with 23514 `org_ai_settings_provider_check`.
  - Blank and over-long model are refused with 23514 `org_ai_settings_model_check`.
  - Wrong IV length is refused with 23514 `org_ai_settings_iv_check`.
  - A bad ciphertext length and a bad `key_version` format are refused with the matching check names.
  - Last4 is refused when empty or over 4 characters.
  - Null in any key column is refused (23502).
- Section 2 (R6 catalogue) covers the new table automatically.
- Add the `org_ai_settings` org-scoping DB test to `pnpm test:db`: two orgs, with a read and a delete for org A leaving org B untouched.
- Add a unit test that sets the version ids and rotation as in the test plan, plus a test that `needs_reentry` is true for a missing keyring id.

**5. Other**
- `.env.example`: add `SIMAP_AI_KEYRING=` with no value, plus a comment on the format. Add a `ai-keys:rotate` row to the CLAUDE.md Commands list and `package.json`.
- Add a README entry in `db/migrations/README.md` in the existing style, with expand-only and rollback notes.
- Keep `key_ciphertext` and `key_iv` out of every `select` that feeds a DTO or a log. Only the decrypt path (SIM-119.2 and the rotate script) selects them. Add a test that the GET response has no `key*` field other than `last4`.
- Use `bytea` columns, not base64 text. The `pg` driver returns `Buffer`.

## Risks
- A very large or missing `SIMAP_AI_KEYRING` at startup. The API must not throw at import time. A missing keyring means "feature off, needs re-entry" for reads and a clear 4xx/409 refusal for set (never 500).
- Reusing an IV or a non-random IV breaks GCM. Use `crypto.randomBytes(12)` each time.
- Rotation racing with an Admin replace. Without the `FOR UPDATE` plus version guard, a stale ciphertext could overwrite a fresh key.
- The old key being dropped from the env before rotation finishes makes every old-version row "needs re-entry". Document the order: add the new key first, rotate, verify zero old versions, then drop the old key. A script option like `--check` (count rows by version, no writes) would let the operator verify before dropping the key.
- The audit log is append-only and indefinite (D38), so nothing secret may go in `meta`.
- High path: `db/migrations/**` and `.env.example` need plan approval and are never auto-merged.
- Secret-in-DB is an R3 exception approved by D111/D190 (M-127).

## Open questions
1. Is the GCM tag stored appended in `key_ciphertext` (my suggestion) or in a new column? Does spec §4 need a one-line update?
2. `key_version` as text keyring id (suggested) rather than integer?
3. Is PATCH of provider/model without re-entering the key allowed, or does every save require the key?
4. Rotation audit: per-org rows with a system actor uuid, a summary row, or no audit (logs with counts only)? `audit_log.actor_sub` is `not null`.
5. Should `needs_reentry` on GET be keyring-membership only, or a real trial decrypt?
6. Is `last4` required to be 4 characters (validator minimum key length), or is 1-4 acceptable in the check?
7. Super-admin (D86) actor: `updated_by` is the token `sub` even when memberless, which fits no FK. Confirm.
