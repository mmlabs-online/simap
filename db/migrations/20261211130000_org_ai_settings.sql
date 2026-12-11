-- SIM-119.1 (LAY-08, D111, D117, D190): one row per org with the org's BYOK AI provider setting. Expand-only: a new
-- table; no existing table, column or constraint changes. The previous image never reads it. No seed, backfill or
-- trigger. The provider key is stored encrypted with AES-256-GCM: the 16-byte GCM tag is appended to `key_ciphertext`
-- (ciphertext || tag), `key_iv` is the 12-byte IV, the AAD is the lower-case `org_id` text and `key_version` is the id
-- of the keyring entry (SIMAP_AI_KEYRING) that encrypted it. `key_version` has the same format as the keyring id
-- (drift guard in db/ai-keyring.test.ts). The key is never returned; `key_last4` is the only visible part.
set local lock_timeout = '5s';

create table org_ai_settings (
  org_id uuid not null,
  provider text not null,
  model text not null,
  key_ciphertext bytea not null,
  key_iv bytea not null,
  key_version text not null,
  key_last4 text not null,
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  constraint org_ai_settings_pkey primary key (org_id),
  constraint org_ai_settings_provider_check check (provider in ('anthropic', 'gemini')),
  constraint org_ai_settings_model_check check (model = btrim(model) and char_length(model) between 1 and 100),
  constraint org_ai_settings_iv_check check (octet_length(key_iv) = 12),
  constraint org_ai_settings_ciphertext_check check (octet_length(key_ciphertext) between 17 and 4096),
  constraint org_ai_settings_key_version_check check (key_version ~ '^[A-Za-z0-9_-]{1,32}$'),
  constraint org_ai_settings_last4_check check (char_length(key_last4) = 4)
);
