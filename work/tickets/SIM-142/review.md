## Attempt 1 — 2026-12-07
Verdict: PASS

Reviewed: commit cb96ff8a on `claude/quirky-allen-7ggpiy`, `git diff origin/main...HEAD` (24 src files; the 5 `work/` files are
batch/ticket bookkeeping, not implementation).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1688 files)
- `pnpm typecheck && pnpm check:layers` — exit 0, "Types generated successfully"; "check-layers: 1583 files, no violations"
- `pnpm test` — exit 0, "Test Files 622 passed | 1 skipped (623); Tests 6416 passed | 7 skipped (6423)"
- `pnpm build` — exit 0, route table printed, no errors

All match the implementer's impl-log claims.

### Acceptance criteria
- [x] AC1 Theme page shows Snowfall and Season cursor only for Christmas; picking Christmas turns both on; None shows none; Save stores them — evidence: `src/ui/theme/ThemeSettingsView.tsx:111` (fieldset only when `seasonEffects(draft.season).length > 0`, rows from the season entry), `src/ui/theme/theme-state.ts:54` (`selectDraft`, OQ-128), `src/ui/theme/theme-api.ts:55` (PUT always sends `{season, effects}`); tests `ThemeSettingsView.test.tsx:80` "christmas draft: fieldset …", `:92` "None draft: no fieldset, no role=switch", `theme-state.test.ts:44` "selectDraft: picking a season turns all its effects on …", `theme-flow.test.tsx:109` "save effects: pick christmas, turn snowfall off, PUT {season, effects} …" — all pass.
- [x] AC2 Admin's tab and other tabs at once; other members on next `/api/me` or tab-visible re-read — evidence: `src/ui/shell/publishSeason.ts` (commitSeasonState + publish event), `src/ui/shell/season-sync.ts` onStorage → `seasonStateFromStorageEvent` (`src/lib/season.ts:175`, re-reads the other key) and visible re-read → `commitSeasonState`; `src/lib/identity/flow.ts:159` (`/api/me` effects) → AuthGate/DevGate session → `SeasonController` deps include `effectsKey`. Tests `publishSeason.test.ts:26`, `season-sync.test.ts:75`, `:95`, `:122`, `flow.test.ts:265` pass. The manual two-tab check in plan AC2 was not run; the unit coverage of every path is sufficient for this ticket, and the same check is listed under Ming verification below.
- [x] AC3 Attributes present before hydration on reload and sign-in for the last org; org without effects leaves none — evidence: `src/lib/season.ts:209` (`SEASON_INIT_SCRIPT`, inner try, season→effects table and dataset map embedded from lib constants; same root-layout script for every route, `src/app/layout.tsx`); tests `season.test.ts:369` "sets data-season-snow / data-season-cursor = on … (account org, then .last)", `:384` "no effects entry, empty entry, unknown keys …", `:398` "effects key getItem throws …" pass.
- [x] AC4 Attributes never exist without `data-season`; switching org applies or removes — evidence: single runtime write path `applySeasonStateToRoot` (`src/lib/season.ts:146`) filters through `effectiveEffects`; init script only sets effects inside the listed-season branch. Tests `season.test.ts:196` "applySeasonStateToRoot: … null season removes all …", `:236` "commitSeasonState for another org replaces or removes the attributes", `:392` "effects entry with no/unlisted season sets nothing", `:253` storage-event cases pass.
- [x] AC5 Managers and Users see "Only admins", no switches — evidence: forbidden view unchanged and `ThemeSettingsView.test.tsx:33` `not.toContain('role="switch"')` passes.

### Ming verification after merge (from plan.md, not verified here)
- Deployed app, Christmas + both effects saved, two tabs: toggle Snowfall off, Save; the other tab's `<html>` loses `data-season-snow` at once. Sign out: sign-in `<html>` keeps the last org's attributes. Nothing visible until SIM-143/SIM-144 ship.
- An org that had Christmas before this release shows no effect attributes until an Admin turns effects on (OQ-128).

### Reported deviations
1. Switch is a native `<input type="checkbox" role="switch">` with `appearance-none` + `after:` knob (`src/ui/theme/ThemeSettingsView.tsx:164-171`) instead of sr-only + `peer-focus-visible:`. Acceptable: `src/ui/screen-tokens.test.ts:143` forbids `peer-focus-visible:`, and the global rule `src/app/globals.css:212` (`:where(… input …):focus-visible` outline in `--color-focus`) gives the visible focus ring on the input itself. The plan's semantics (native checkbox, role=switch, label, `aria-describedby` hint, disabled while saving, knob position as a non-colour cue, token colours) are all kept.
2. `MeResult.me.effects` optional, `viewForMe` defaults `[]` (`src/lib/identity/flow.ts:58`, `:95`). Acceptable: `readMeResult` always fills it (`flow.ts:159`), so the optional is only for existing test literals; `MeView`/`DevView` ready keep `effects` required, and `[]` matches plan Assumption 4. Test `flow.test.ts:73` covers the default.

### Scope
Every changed src file is in plan.md's file list; `src/app/layout.tsx` is a comment-only change as planned. No High path touched. No out-of-plan files.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: new logic in `src/lib/season.ts` (pure), UI imports only `@/lib`; check:layers clean. R3: no config. R4: no snow/cursor drawing. R5: checks green, new logic has tests. D36: copy in `src/ui/copy/theme.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/copy/theme.ts` `previewCaption: "Colours only. Effects show after you save."` is not true until SIM-143/SIM-144 ship; fine if they merge in the same release window (batch 2026-12-07-1).
- `src/ui/theme/ThemeSettingsPage.tsx` `loaded.data as SeasonState` cast mirrors the previous `as Season | null`; `useLoaded` typing could carry it instead.

### Follow-ups (out of scope)
- None.
