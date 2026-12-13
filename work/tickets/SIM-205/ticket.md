# SIM-205: Per-org limits on AI calls (models, test, size, generate)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | plan-approval |
| Depends on | SIM-119.5b |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/468 |

## Goal
Stop one Admin, or a stolen Admin token, from running up provider cost or probing provider keys through simap. Every AI route gets a per-org limit and answers 429 with `Retry-After` when it trips.

## Scope reference
Spec LAY-08 and Settings → AI. D114 (no quota) needs a decision from Ming first (M-195), because this ticket adds limits. Follow-ups:
- SIM-119.2b security 🟡1 / F1;
- SIM-119.4b security follow-up (parallel generate runs on many rooms, size `runId` reused for 24 h);
- D194.

## Scope
- A per-org limiter in `src/server/**`, checked after validation and before any key read or provider call, on:
  - `POST /api/org/ai-settings/models`;
  - `POST /api/org/ai-settings/test`;
  - `POST /api/rooms/[id]/layout/ai/size`;
  - `POST /api/rooms/[id]/layout/ai/generate`.
- Limits as Ming decides in M-195. Proposed default:
  - models and test together: 10 calls per minute per org;
  - generate: at most 2 at once per org and 50 per day per org, counted from `ai_layout_runs` (step `layout`);
  - size: 30 per hour per org.
- Answer 429 with a new code `ai_rate_limited` (if no existing code fits) and a `Retry-After` header. Never 401/403 (R7).
- UI copy for the new code in `src/ui/copy/api.ts`, shown by the existing error paths (Settings → AI and the AI dialog).
- A log line per typed-key call, `{event:"ai_key_probe", org, op}`, with no key.

## Out of scope
- Billing, quotas per plan, or a settings page for the limits.
- Changing the lease (one run per room stays as is).

## Acceptance criteria
- [ ] Each of the 4 routes answers 429 `ai_rate_limited` with `Retry-After` once the org's limit is reached, and makes no provider call and no key read.
- [ ] Limits are per org: one org at its limit does not affect another (R6).
- [ ] The daily and concurrent generate limits count from `ai_layout_runs` and the lease table (DB clock), so they hold across server restarts and several instances.
- [ ] No route returns 401/403 outside `withAuth` (R7). The new 429 never triggers `apiFetch`'s retry.
- [ ] The UI shows a clear message for `ai_rate_limited` in Settings → AI and in the AI dialog.
- [ ] All checks pass.

## Technical notes
- The models and test limiter has no DB table today. Choose in-memory per instance (simple, resets on restart) or a DB counter (needs a migration, which is a High path). The plan must pick one and say why.
- Files (expected): the 4 route files, a new `src/server/ai/limits.ts`, `src/lib/api/error.ts`, `src/ui/copy/api.ts`, and the copy and tests.

## Test plan
- Unit: limiter windows with a fake clock, per-org isolation, the 429 shape and `Retry-After`.
- DB: daily and concurrent generate counts from `ai_layout_runs` and the leases.
- Route: each route with the limiter tripped makes no provider call.

## Notes / answers from Ming
- 2026-12-13 Ming: "đồng ý giới hạn theo con số đề xuất" — M-195 answered (D201): per org, models + test 10/min; size 30/hour; generate at most 2 at once and 50/day; 429 `ai_rate_limited` with `Retry-After`.

- Plan approved (2026-12-13, batch 2026-12-13-2); all batch questions by default.
- Merge approved (2026-12-13, batch 2026-12-13-2) — D202 (High, named by Ming).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the batch 2026-12-11-2 follow-ups (Ming: "tạo ticket cho 4 mục đó luôn").

### 2026-12-13 — claude — DONE
- Agent calls: 5, tokens ~0.40M (api-platform-engineer×1 62k, planner×1 103k, implementer×1 84k, reviewer×1 ~45k, security auditor×1 55k).
- Done: per-org AI limits (D201/D202): new `ai_call_log` table (expand-only migration 20261213140000) with strict advisory-locked counters for models+test (10/min) and size (30/h); generate 2 at once (live leases) and 50 per rolling 24 h; 429 `ai_rate_limited` with DB-clock Retry-After on all four routes before any key read; dialog/Settings copy. Review PASS attempt 1; security no 🔴/🟡.
- In progress / next: PR; merge approved by Ming (High, named; D202).
- Gotchas: generate concurrency is soft under a burst (follow-up: enforce in acquireLease); optional lock_timeout inside advisory-lock transactions; expect append conflicts with SIM-119.6 and SIM-119.6c (README, schema-check, error codes, copy).
- 2026-12-13 — claude — DONE → MERGED. PR #468 squash-merged by agent (batch 2026-12-13-2; real tier high; Ming named it, D202 / workspace D19; CI green, no conflict; merging to main does not deploy).
