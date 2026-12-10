# Impl log — SIM-174

## Attempt 1
Files touched (all in plan): `src/lib/points/cross-org.ts` (+test; `CrossOrgSource` type lives here because the no-literals copy test flags `Promise<` in .tsx), `src/ui/auth/tokenStore.ts` (+test) `mintForOrg`, `src/ui/auth/cross-org-context.tsx`, `src/ui/auth/AuthGate.tsx` (provider), `src/ui/points/useCrossOrgTotal.ts` (+test), `CrossOrgTotal.tsx`, `CrossOrgTotalView.tsx` (+test), `PointsTabView.tsx` (+slot test), `PointsTab.tsx`, `src/ui/copy/points.ts`.
Tests added: as planned (cross-org, tokenStore mintForOrg x2, hook logic x3, view x4, tab slot x1).
Checks: typecheck, check:layers (no violations), format:check, test (7948 passed, 7 skipped) all green.
Out-of-plan files: none. No `src/server/**` or `src/app/api/**` change.
Follow-ups: reuse the live token for the current org; hook logic is tested via `loadCrossOrgTotal` (node env, no hook renderer).
Scope self-check: only plan files; only `GET /api/points/me` is called.
