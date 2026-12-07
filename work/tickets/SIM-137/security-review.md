# SIM-137 — security review (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: no blockers** (no 🔴, no 🟡). Read-only review; commands not re-run.

- Init script (`src/lib/season.ts:110`, `src/app/layout.tsx:47-51`): nonce from `x-nonce`, CSP `'nonce-…' 'strict-dynamic'` unchanged; script body is a module-time constant (only `JSON.stringify` of fixed values); storage values used only after `UUID_RE` / `SEASONS` checks; writes only `documentElement.dataset.season`. `christmas.css` has no `url()`/`@import`.
- Device keys: `simap.season:<orgUuid>` (season key) and `simap.season.last` (org UUID); no tokens or PII; writes validated. `device-keys.ts` holds only names and a regex.
- Auth/identity: `/api/me` `org` accepted only as a UUID; `season` via `parseSeason`; token handling untouched (`AuthGate.tsx:258-259`, `DevGate.tsx:133-134`).
- Org scoping: `orgId` from the verified token's org; re-check uses `GET /api/org/settings` (withAuth, scoped); org-switch race prevented by `flushSync` unmount (`AuthGate.tsx:464`) and `stop()` abort (`season-sync.ts:60,80-81`); storage events filtered to the current org's key (`season.ts:92`).

🟢 Notes (no change needed):
- `season.ts:17-19`: `simap.season.last` survives sign-out (by design, OQ-104); low sensitivity.
- `accountId.ts:3`: comment could point to the season keys (cosmetic).
- `scripts/check-tokens.mjs` allowlist for `src/styles/seasons/**` disables a style check only; token test still enforces the 7-token and AA rules.
- `publishSeason.ts:19`: same-origin scripts can fire `simap:season-publish`; only drops an in-flight re-check.
