## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0, "Types generated successfully", tsc clean.
- `pnpm check:layers` — exit 0, "check-layers: 2479 files, no violations".
- `pnpm test` — exit 0, "Test Files 979 passed | 1 skipped (980); Tests 10214 passed | 7 skipped (10221)". Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only; no DB/SQL touched.

### Acceptance criteria
- [x] A regression test fails on `main` before the fix and passes after — evidence: `src/ui/announcements/OfficeScene.test.tsx:8-16`. Reviewer ran it in a scratch copy against `origin/main`'s `OfficeScene.tsx`/`officeScene.ts`: FAIL "expected +0 to be 5" (no `?v=` URL in markup). It passes with the branch code (full `pnpm test` green).
- [x] A repack that changes `meta.version` without updating the scene fails a test — evidence: reviewer set `OFFICE_ATLAS_VERSION` to `"000000000000"` in the scratch copy: `officeScene.test.ts › OFFICE_ATLAS_VERSION equals public/sprites/office.json meta.version` FAILS ("expected 'd8e281af82f4' to be '000000000000'") and `OfficeScene.test.tsx` FAILS too.
- [x] All checks pass — see Checks.

Further verification:
- Fix: `src/ui/announcements/OfficeScene.tsx:15` uses `officeSceneImageUrl()`; helper at `src/ui/announcements/officeScene.ts:8-12` builds `/sprites/office.png?v=${encodeURIComponent(OFFICE_ATLAS_VERSION)}`, same form as `src/ui/roomlayout/loadAtlas.ts:28` (`${IMAGE_URL}?v=${encodeURIComponent(version)}`). Constant `d8e281af82f4` equals `public/sprites/office.json` `meta.version` (line 7492).
- `office.json` is not imported into client code: no `import`/`require` of `office.json` in `src/`; `officeScene.ts` names it only in a comment. Tests read it via `node:fs`.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: all changes in `src/ui/announcements/**`, sibling imports only (check:layers clean). R4: changed files match the plan's file list exactly (plus ticket workflow files). R5: checks green; new helper and fix have tests.

### Blockers from review agents
None.

### Nits (do not block)
- None.

### Follow-ups (out of scope)
- None.
