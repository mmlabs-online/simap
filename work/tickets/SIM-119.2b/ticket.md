# SIM-119.2b: AI settings routes for model listing and test connection, plus the Settings → AI model picker

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, ui, security |
| Gate | plan-approval |
| Depends on | SIM-119.1, SIM-119.2 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/447 |

## Goal
Admins can load the provider's model list and test the connection with a typed key or the stored key before saving.
Split from SIM-119.2 (slice B of its plan, batch 2026-12-11-1).

## Scope reference
`docs/spec-v1.md` LAY-08; D111, D112, D190; SIM-119.2 `plan.md` → `## Split proposal` (full contract).

## Scope
- `POST /api/org/ai-settings/models` `{provider, api_key?}` → 200 `{models, source}`. It falls back to the curated list on any failure.
- `POST /api/org/ai-settings/test` `{provider, model, api_key?}` → 200 or 422/502 `ai_*`.
- Both routes are Admin-only and `no-store`. Validators go in `src/lib/validate/ai-settings.ts`. They choose between the typed key and the stored key.
- Settings → AI: a model picker, a Test connection button and a result line. The typed key is kept until Save or Remove, which is an exception to the SIM-119.1 "clear after every response" rule.
- A possible `ai_not_configured` code.

## Out of scope
- The provider port and adapters (SIM-119.2).
- A rate limiter: propose it as a follow-up only.

## Acceptance criteria
- [ ] As in the SIM-119.2 plan `## Split proposal`. No route returns 401/403 except through `withAuth` (R7). The key never appears in a URL, log or response (R3).

## Technical notes
- Ming manual check after merge: Test connection and Load models with a real key of each provider. This also checks the unverified Gemini facts.

## Test plan
- Unit and route tests: Admin only, typed vs stored key, fallback to curated, error mapping.

## Notes / answers from Ming

- Plan approved (2026-12-11, batch 2026-12-11-2): defaults 1–6 accepted (D194).
- Merge approved (2026-12-11, batch 2026-12-11-2).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the SIM-119.2 split proposal (batch 2026-12-11-1).
- 2026-12-11 — claude (batch 2026-12-11-2) — DONE. Added `POST /api/org/ai-settings/models` and `/test` (Admin only, typed key first, stored key only for the same provider), `resolveAiKey`, and the Settings model picker with Load models and Test connection. Review: REWORK once (a blur-triggered load swallowed the first Save click), then PASS. Security: no 🔴; 🟡2 fixed (key cleared on provider change; prefix deny-list for cross-provider keys); 🟡1 (per-org limiter) stays follow-up F1 (D194). Post-PASS fix: `keepFocus` for Safari/Firefox. Agent calls: consult 2, planner 1, implementer 3, reviewer 2, security 1. Tier medium, merge approved (D194).
