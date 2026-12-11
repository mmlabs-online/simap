# SIM-119.1: AI settings: encrypted per-org provider key, keyring rotation and Settings → AI page

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, api, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-127 |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/441 |

## Goal
An org Admin chooses an AI provider and model and saves the org's own API key, stored encrypted, so LAY-08 can call
the provider with that org's key.

## Scope reference
- `docs/spec-v1.md` LAY-08 AI layout generation (Admin); §4 OrgAiSetting / AiLayoutRun; §8 Config.
- `work/decisions.md` D110–D117; R1, R3, R6, R7, R2.

## Scope
- Forward-only migration: `org_ai_settings` (org_id PK, provider, model, key_ciphertext, key_iv, key_version,
  key_last4, updated_by, updated_at).
- Server crypto (`src/server/ai/keyring.ts`): AES-256-GCM with `node:crypto`, `org_id` as AAD; keyring from env
  `SIMAP_AI_KEYRING` (ids + keys, first = current); decrypt by `key_version`, encrypt with current (D117).
- `pnpm ai-keys:rotate` script: re-encrypts every row with the current key.
- API (Admin only, org-scoped, audited without the key value): read setting (`provider`, `model`, `configured`,
  `last4`, `needs_reentry`), set/replace, remove.
- Settings → AI page (clean UI kit, D52): provider, model (free list until SIM-119.2 adds provider listing; curated
  fallback list), write-only key field, remove. Copy in `src/ui/copy/ai-settings.ts`.
- `SIMAP_AI_KEYRING` name in `.env.example` (no value).

## Out of scope
- Calling the providers, model listing and "Test connection" (SIM-119.2). The editor flow (SIM-119.4/.5).

## Acceptance criteria
- [ ] An Admin saves provider, model and key; the API and page never return the key, only `…last4`; no log line
      contains it.
- [ ] A Manager or User gets 403 from the auth wrapper; every query is scoped by the token's `org` (R6).
- [ ] Set, replace and remove each write one audit row without the key value.
- [ ] A key encrypted with an older keyring entry still decrypts; after `pnpm ai-keys:rotate` every row uses the
      current version.
- [ ] A row that cannot be decrypted (missing or wrong keyring entry) shows "API key needs re-entry", the feature
      reads as off, and no request answers 500.

## Technical notes
- High paths: `db/migrations/**`, `.env.example`, possibly `src/server/**/config.*` → plan approval, never auto-merged.
- Secrets in the DB need Ming's OK (OQ-69 (c), D111) → M-127.

## Test plan
- Unit: encrypt/decrypt round trip, wrong AAD (other org) fails, old version decrypts, rotate, bad keyring entry →
  needs re-entry; validator for the settings body; handler role checks.
- DB: `pnpm test:db` for the migration and org scoping.
- Manual: save, reload, replace, remove on Settings → AI.

## Notes / answers from Ming
- Plan approved (2026-12-11, batch 2026-12-11-1); questions answered with the defaults (D191).
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-01 user (brainstorm session): scope of LAY-08 settled (D110–D117). D111 (API keys stored in the DB) and D112
  (outbound REST calls) wait for Ming's OK (M-127, OQ-90).

## Handoff
- 2026-12-11 — claude (batch 2026-12-11-1) — DONE. Implemented. Review PASS. The security audit found no 🔴; its 3 🟡 findings were fixed in rework 1 (rotation decrypt check, key input autocomplete, schema-check types). Agent calls: consult 2, planner 1, implementer 2, reviewer 1, security auditor 1. Tier high, so Ming merges. Ming: look at `.env.example` by hand (agents are blocked from reading it); then M-192 (set `SIMAP_AI_KEYRING`). Follow-ups: ship the rotation script in the image (Dockerfile, plan A4); provider in the AAD (D111 change); suggest revoking the key at the provider in the remove-confirm copy.
- 2026-12-11 — claude (batch 2026-12-11-1) — DONE. Implemented. Review PASS. The security audit found no 🔴; its 3 🟡 findings were fixed in rework 1 (rotation decrypt check, key input autocomplete, schema-check types). The migration was renamed to `20261211160000` after SIM-202's chat_images migrations; schema-check section 41. Agent calls: consult 2, planner 1, implementer 2, reviewer 1, security auditor 1. Tier high, so Ming merges. Ming: look at `.env.example` by hand (agents are blocked from reading it); then M-192 (set `SIMAP_AI_KEYRING`). Follow-ups: ship the rotation script in the image (Dockerfile, plan A4); provider in the AAD (D111 change); suggest revoking the key at the provider in the remove-confirm copy. SIM-119.4's migration must sort after `20261211160000`, with schema-check section 42.
