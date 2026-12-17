## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| src/ui/announcements/officeScene.ts | Added OFFICE_ATLAS_VERSION (d8e281af82f4) and officeSceneImageUrl() |
| src/ui/announcements/OfficeScene.tsx | Background URL now uses officeSceneImageUrl() (the fix) |
| src/ui/announcements/officeScene.test.ts | Constant equals office.json meta.version; URL format test |
| src/ui/announcements/OfficeScene.test.tsx (new) | Regression test; written first and confirmed failing before the fix ("expected +0 to be 5") |

### Tests added / changed
- OfficeScene.test.tsx › every prop background carries ?v=<office.json meta.version>
- officeScene.test.ts › OFFICE_ATLAS_VERSION equals public/sprites/office.json meta.version
- officeScene.test.ts › officeSceneImageUrl URL-encodes the version

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: Types generated successfully, tsc exit 0
- check:layers: 2479 files, no violations
- test: 10214 passed | 7 skipped (10221)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +55 / -3 lines
