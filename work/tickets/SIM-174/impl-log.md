# Impl log — SIM-174

## Attempt 1
Files touched (all in plan): `src/lib/points/cross-org.ts` (+test; `CrossOrgSource` type lives here because the no-literals copy test flags `Promise<` in .tsx), `src/ui/auth/tokenStore.ts` (+test) `mintForOrg`, `src/ui/auth/cross-org-context.tsx`, `src/ui/auth/AuthGate.tsx` (provider), `src/ui/points/useCrossOrgTotal.ts` (+test), `CrossOrgTotal.tsx`, `CrossOrgTotalView.tsx` (+test), `PointsTabView.tsx` (+slot test), `PointsTab.tsx`, `src/ui/copy/points.ts`.
Tests added: as planned (cross-org, tokenStore mintForOrg x2, hook logic x3, view x4, tab slot x1).
Checks: typecheck, check:layers (no violations), format:check, test (7948 passed, 7 skipped) all green.
Out-of-plan files: none. No `src/server/**` or `src/app/api/**` change.
Follow-ups: reuse the live token for the current org; hook logic is tested via `loadCrossOrgTotal` (node env, no hook renderer).
Scope self-check: only plan files; only `GET /api/points/me` is called.

## Attempt 2 (REWORK)

Fixes only the review.md Attempt 1 issues and the security-review.md yellow.

### Files touched
- `src/ui/auth/cross-org-context.tsx`: new `useCrossOrgSourceFor(store, client)` hook that memoises the source on `[store, client]` (blocker: the source was a new object every Gate render, so each re-render re-minted tokens and re-fetched balances).
- `src/ui/auth/AuthGate.tsx`: calls that hook with the other hooks at the top of `Gate`; removed the inline per-render `crossOrgSource` object and the unused `CrossOrgSource` import.
- `src/ui/points/useCrossOrgTotal.ts`: `loadCrossOrgTotal` returns early when `orgs.length < 2` (no mint, no call) (should-fix).

### Tests added
- `src/ui/auth/cross-org-context.test.tsx`: same store and client give the same source across renders; a different store gives a new one. There is no DOM renderer, so `useMemo` is emulated (deps-aware cache) via `vi.mock("react")`.
- `src/ui/points/useCrossOrgTotal.test.ts`: fewer than 2 orgs makes no mint and no call.

### Checks
- format:check exit 0; typecheck exit 0; check:layers exit 0 ("1993 files, no violations"); test exit 0 (see the summary below).
-  Test Files  780 passed | 1 skipped (781)
-       Tests  7951 passed | 7 skipped (7958)

### Out-of-plan files
- `src/ui/auth/cross-org-context.test.tsx` (new test file for the stable-source fix); it adds no production scope.

### Follow-ups
- None new. The single-org loading flash is not removed (the card still shows "loading" until the org count is known); only the extra mint and call are.

### Scope self-check
Only the listed review issues were changed. The nits were left alone.

## Rebase onto main (after SIM-173)
- Conflict only in src/ui/points/PointsTabView.tsx; resolved by keeping both: `{p.crossOrg}` then `<RankingLink />`. No other conflicts, no other code changes.
- Checks after rebase: format:check pass, typecheck pass, check:layers pass (2005 files, no violations), test pass.
