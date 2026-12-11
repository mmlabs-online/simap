# SIM-119.2: AI provider adapters for Claude and Gemini, model listing and test connection

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | architecture, api, security |
| Gate | plan-approval |
| Depends on | SIM-119.1 |
| Needs Ming | M-127 |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/443 |

## Goal
simap can call Anthropic Claude or Google Gemini with an org's stored key through one provider interface, list the
models an Admin can pick, and test the key before relying on it.

## Scope reference
- `docs/spec-v1.md` LAY-08 AI layout generation (Admin); §4 OrgAiSetting / AiLayoutRun; §8 Config.
- `work/decisions.md` D110–D117; R1, R3, R6, R7, R2.

## Scope
- `src/server/ai/` interface `LayoutAi` (`suggestSize`, `generatePlan`) plus `anthropic.ts` and `gemini.ts` adapters
  over REST with `fetch` (no SDK, D112), structured JSON output with one shared JSON schema.
- Model listing from each provider with the org's key, filtered to models with JSON-schema output; curated fallback
  list when listing fails.
- "Test connection" on Settings → AI: one minimal request with the entered key.
- Provider errors mapped to domain codes `ai_key_invalid`, `ai_quota`, `ai_unavailable`, `ai_bad_output` (422/502),
  never 401/403 (R7). Timeouts on every call.

## Out of scope
- Prompts, plan schema and compiler (SIM-119.3); route handlers for generation (SIM-119.4).

## Acceptance criteria
- [ ] Both adapters send the org's decrypted key only server-side; the key never reaches the client or logs.
- [ ] The model picker on Settings → AI lists the provider's eligible models, or the curated list when listing fails.
- [ ] "Test connection" reports success, invalid key, quota or unavailable in plain English.
- [ ] A provider 401/403 maps to 422 `ai_key_invalid`, never to a simap 401/403.
- [ ] Adapter output is returned as `unknown` and parsed by a validator in `src/lib/` before use.

## Technical notes
- Blocked until Ming answers OQ-90 (D112, stack change) → M-127.
- Production needs outbound access to `api.anthropic.com` and `generativelanguage.googleapis.com`.

## Test plan
- Unit: adapters with a fake `fetch` (request shape, error mapping, timeout), model filter.
- Manual: test connection with a real key of each provider.

## Notes / answers from Ming
- Plan approved (2026-12-11, batch 2026-12-11-1); questions answered with the defaults (D191). Merge approved (2026-12-11, batch 2026-12-11-1).
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-01 user (brainstorm session): scope of LAY-08 settled (D110–D117). D111 (API keys stored in the DB) and D112
  (outbound REST calls) wait for Ming's OK (M-127, OQ-90).

## Handoff
- 2026-12-11 — claude (batch 2026-12-11-1) — plan approved (D191); waiting for SIM-119.1 (PR #441, High) to merge before build. Claim released.
- 2026-12-11 — claude (batch 2026-12-11-1) — DONE. Slice A implemented (port, Claude and Gemini adapters, lib schema subset, model filter, failure map; 124 tests). Review PASS. Security audit: no 🔴; the 🟡 timeout-bounds finding was fixed in rework 1, together with model-label hygiene. Agent calls: consult 2, planner 1, implementer 2, reviewer 1, security 1. Next: PR and auto-merge (medium, merge approved). Follow-ups for SIM-119.2b: routes send only `code` to the client; reuse API_KEY_RE for a typed key; per-org limiter proposal. Ming's real-key check (M-194): Gemini G1–G8 and the 1-token test call on Opus 5.5.
