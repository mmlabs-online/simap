# SIM-149 security review (security-ai-generated-code-auditor)

(Saved by the orchestrator from the auditor's read-only report, 2026-12-09. Files read directly; no checks run by the auditor.)

**Verdict: no 🔴, no 🟡.**

## Checked (🟢)
- `superAdmin` session flag is a UI hint only: set once on exact `access === "super_admin"` from a valid 200 `/api/me` (`src/lib/identity/flow.ts:163`), passed via `viewForMe` (:98), `AuthGate.tsx:261`, `DevGate.tsx:136`, typed `superAdmin?: true` (`src/lib/session.ts:15`); read only in `PortalPage.tsx:38` to suppress the profile-check call. No tier/gating code reads it; server authority unchanged (`tier.ts:45-53`). Forged or missing flag only changes whether one idempotent POST is sent.
- Profile-check skipped for super-admin; `fired` ref one call per mount (`useProfileCheckOnce.ts:11-15`); endpoint idempotent, always 204.
- No tokens/secrets in logs or client storage; only a boolean added (R3).
- D127: Grant/Points buttons and admin vs manager mode from `session.tier` + gate (`MembersPage.tsx:36-40,119`); `canGrantTo` (`grant-form.ts:71-73`) reads only status/left/removal; server enforces (`grants.ts:120,123`).
- Text-only rendering: no `dangerouslySetInnerHTML`/`innerHTML`; reasons as JSX text (`HistoryList.tsx:93`), names via copy functions/props.
- Request ids: `crypto.randomUUID()` per grant dialog mount (keyed by member) and per reverse step (`GrantPointsDialog.tsx:104,112,136`, `MemberPointsDialog.tsx:193`); rotate after definite answers, kept after unknown (`request-id.ts:4-14`) — D168; busy refs block double submit.
- PTS-10: only `item.date` rendered, no Date/time-zone conversion (`history-format.ts:10-16`); `createdAt` never rendered.
- apiFetch re-send safe: POST bodies always carry `requestId` (`points-member-api.ts:128-132,153-154`); `ApiAccessError` → unknown outcome keeps the id.

## Notes (💭)
1. Grant retry after an edit following an unknown outcome reuses the id → server replays the original (safe; notice uses `entry.amount`). Possible follow-up: lock or label the form after an unknown outcome (`GrantPointsDialog.tsx:166-170`).
2. `readPage` casts `items` without per-row validation (`points-member-api.ts:46-50`); robustness only.
3. A super-admin can open My Portal → Points; GETs without a member row may show an error/empty state (`PointsTab.tsx:17-18`); UX question.

## Follow-ups
- Lock/label the grant form after an unknown outcome.
- Hide Grant on the caller's own row once the session carries a member id (server already refuses).
