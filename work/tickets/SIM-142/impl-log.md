## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| src/lib/season.ts | SeasonState, attribute contract, effects cache, applySeasonStateToRoot/commitSeasonState/seasonStateFromStorageEvent/readOrgSetting (replace the old three), init script sets effect attributes |
| src/lib/session.ts, src/lib/identity/flow.ts, dev-flow.ts | Session/MeView/DevView carry effective effects from /api/me |
| src/ui/auth/AuthGate.tsx, DevGate.tsx | Fill session.effects |
| src/ui/shell/SeasonController.tsx, season-sync.ts, publishSeason.ts | Apply/sync/publish SeasonState |
| src/ui/theme/theme-state.ts, theme-api.ts, ThemeSettingsView.tsx, ThemeSettingsPage.tsx | Form state (OQ-128), PUT {season, effects}, switches UI, wiring |
| src/ui/copy/theme.ts | D36 copy for effects, new previewCaption |
| src/app/layout.tsx | Comment only |
| tests: season, flow, dev-flow, season-sync, publishSeason, theme-state, theme-api, ThemeSettingsView, theme-flow | R5 |

### Tests added / changed
All tests listed in plan.md "Tests to write" added or ported (same names).

### Checks (actual output summary)
- typecheck: clean; check:layers: "1583 files, no violations"
- format:check: "All matched files use the correct format."
- test: "Test Files 622 passed | 1 skipped; Tests 6416 passed | 7 skipped"
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Manual two-tab check (plan AC2) not run here.

### Scope self-check
- Could the diff be smaller? No.
- Deviation: the switch is a native checkbox styled with `appearance-none` (no sr-only + `peer-focus-visible:`), because `screen-tokens.test.ts` forbids `focus-visible:` classes; the global input focus ring applies. `MeResult.me.effects` is optional (viewForMe defaults `[]`) so existing literals compile.
