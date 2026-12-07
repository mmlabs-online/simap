# Consult — ux-architect — SIM-142 (2026-12-07)

**Findings**
- SIM-141 effect types are not in the tree yet. `src/lib/season.ts` has no `effects`/`Effect` symbol, and `theme-state.ts` and `theme-api.ts` handle the season only. The plan depends on SIM-141's names (`SEASONS[].effects`, kinds `snowfall` and `season-cursor`, and `GET`/`PUT` carrying `effects`). `docs/art/style-guide.md` was not read.
- Current Theme form (`src/ui/theme/ThemeSettingsView.tsx`, `ReadyForm`): Card, then a label + `<select>` block with the `Current:` line and the hint, then a Preview section, then a footer with status and Save.
- `ThemeForm` in `theme-state.ts` is `{saved, draft, status, errorCode}`. `isDirty` is `draft !== saved`, and `runSave` / `settleSave` / `publish` all carry the season only.
- `SeasonPreview` is colours only. Its caption says "Seasons do not add decorations", which becomes false with SHL-06.
- The repo has no switch component. Checkboxes use `<label className="flex min-h-control cursor-pointer items-center gap-2 text-label text-text-primary"><input type="checkbox" className="size-5 flex-none">` (`src/ui/devices/AssignDeviceDialog.tsx` line 66; tests assert `min-h-control` and `size-5`).
- Spec: SHL-06: one switch per effect the chosen season defines, under the dropdown; "None" or a season without effects shows none. OQ-128 (D153): picking a season turns on all its effects in the form, nothing applies until Save, existing Christmas orgs start with no effects (no backfill); saving None clears the effects. Effects are decoration only.

**Recommendations**
1. Layout. After the select and its hint lines, add `<fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">` with `<legend className="text-label font-semibold text-text-primary">Effects</legend>`.
   - The fieldset appears only when the draft season defines at least one effect.
   - Each effect is one row: `<label className="flex min-h-control cursor-pointer items-start gap-3">`, the switch, then a text block with the name (`text-label text-text-primary`) and a hint (`text-label text-text-secondary`), linked with `aria-describedby`.
   - One column at every width inside the Card's `max-w-3xl`; 390 px needs no breakpoint; the text block takes `min-w-0 flex-1` so it wraps.
   - Fieldset between the select block and Preview, keeping the `gap-6` rhythm.
2. Switch control: native `<input type="checkbox" role="switch">` (keyboard, label click, checked state free).
   - 44 px hit area via the label `min-h-control`.
   - Track and knob in Tailwind (`appearance-none` + `checked:` variants, or a `peer` span).
   - Not colour alone: knob position plus On/Off text; visible name is the label text.
   - Focus ring on the input (`focus-visible:outline-focus`).
   - A shared `Switch` in `src/ui/` only if reused; otherwise local in `src/ui/theme/`.
   - The AssignDeviceDialog checkbox is an acceptable fallback; prefer `role="switch"` (the spec's word).
3. Copy in `src/ui/copy/theme.ts`:
   - `effectsLabel: "Effects"`.
   - `effects: { snowfall: { label: "Snowfall", hint: "Pixel snowflakes fall over every page. Hidden for members who prefer reduced motion." }, "season-cursor": { label: "Season cursor", hint: "Replaces the mouse arrow with a stocking. Touch devices are not affected." } }`.
   - `effectsHint: "Applies to every member, like the colours. Members cannot turn effects off."`.
   - `effectOn: "On"`, `effectOff: "Off"` only if visible state text is wanted.
   - `previewCaption` → "Colours only. Effects show after you save."
   - `savedOn` unchanged ("Theme saved. It is on for all members.").
   - Key copy by effect kind with `Record<EffectKind, …>` for exhaustiveness; render effects from the season entry (`SEASONS` lookup), not hard-coded Christmas.
4. States.
   - Hidden: season None or a season with no effects (no fieldset, no text).
   - Disabled while `status === "saving"`, like the select.
   - Picking a season turns on every effect it defines (OQ-128); None or a season without an effect drops it from the draft.
   - Picking the saved season again computes the draft from the pick rule (all on), not the saved effects.
   - Dirty = season differs or effect set differs (compare as sets).
   - After settle, the form takes the server's `{season, effects}`; saved status via `savedOn` / `savedOff` in the `role="status"` region.
   - `ThemeViewProps` gains `onToggleEffect(kind, on)`; `theme-state` gains `selectDraft` (resets effects), `toggleEffect`, `effectsFor(season)`; `runSave`/`publish` carry `{season, effects}` (`publish` feeds `season-sync`).
5. Preview: colours only; no animated snow or cursor; do not set `data-season-snow` / `data-season-cursor` on the preview panels (global CSS from SIM-143/144 could apply). Update the caption only; static icons are a follow-up.
6. Accessibility: fieldset + legend; visible labels with hints via `aria-describedby`; 44 px height; no announcement needed when switches appear (optional `aria-live="polite"`); track colours from tokens (`bg-workspace-primary` on, neutral border off), checked under the Christmas palette.
7. Tests: `ThemeSettingsView.test.tsx` SSR checks (no switches for None; two for Christmas with `role="switch"`, checked states, disabled while saving; `forbidden` shows none); `theme-state.test.ts` and `theme-flow.test.tsx` for pick, toggle, dirty, save; an `effectsFor` case with a fixture season without effects.

**Risks**
- 401/403 and 422 come from SIM-141; the UI handles 422 (effect not defined) through `apiErrorMessage`.
- `isDirty` comparing only season keys would keep Save disabled after an effect-only change (main correctness trap).
- An old tab's Save sends no effects; SIM-141 says missing keeps the stored value. Confirm the PUT body shape.
- `previewCaption` is stale; tests may pin the old string.
- `appearance-none` switch styling needs literal class strings for Tailwind.
- Select and switches both disabled while saving: no race.
- 390 px: no overflow if hint text wraps (`min-w-0`).

**Open questions**
- Visible On/Off text next to the switch, or knob position only? (Recommend visible text; not in the spec.)
- Heading "Effects" or none? (Recommend the legend at `text-label`.)
- Stored key `season-cursor` shown as "Season cursor": yes per SHL-06.
- Should the "Current:" line show effects (e.g. "Current: Christmas, snowfall on")? Optional; planner decides.
