Verdict: PASS

## Attempt 1 — 2026-12-10

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — "2082 files, no violations".
- `pnpm format:check` — "All matched files use the correct format."
- `pnpm test` — exit 0; 8326 passed | 7 skipped (matches impl-log). This includes `src/ui/copy/cookie-copy.test.ts`, the SIM-190 copy guard.
- `pnpm build` — exit 0.

### Acceptance criteria
- [x] Admin sees and saves First check-in (off, 2) next to the Early check-in bonus.
  - Evidence: `src/ui/points/PointsSettingsView.tsx:151` adds `rule("checkinOn","checkinPoints", checkinFirst)` before the early rule.
  - Evidence: test `PointsSettingsView.test.tsx › first check-in rule sits before the early bonus, off, 2` checks order, an unchecked switch, `value="2"` and the "First check-in Cookies" label.
  - Evidence: `points-state.test.ts › checkin rule round-trips` and `› checkinPoints range`.
  - Evidence: `points-api.test.ts › sends all 16 keys when the check-in rule changed`.
  - The defaults (false / 2) already come from SIM-191 (`src/lib/points/settings.ts`).
- [x] History shows "First check-in" rows with the date only.
  - Evidence: `HistoryList.test.tsx › a first check-in row shows its date only, never a time` (`createdAt: null`, "9 Dec 2026", no time, no "From").
  - Evidence: `history-format.test.ts` covers `sourceLabel("checkin")`, `canReverse` and `granterText`.
- [x] Controls are keyboard-operable, labelled and work at 390 px.
  - Evidence: the new rule reuses the `rule()` helper (native switch and input, `flex-col` stack).
  - Evidence: updated label tests (11 controls each with `<label for>`, 5 switches with `aria-describedby`, 11 distinct labels).
  - Manual 390 px check not run, as the impl-log says. This is code reuse only; list it with the PR's Ming verification.
- [x] Guard (plan criterion 4): a stale tab cannot turn the check-in rule off.
  - Evidence: `points-api.ts` `put(settings, saved?)` sets `keepCheckin` only when `saved` is given and both `checkinOn` and `checkinPoints` equal the saved values. Then it skips exactly those two keys, so the body has 14 keys.
  - If either differs, or `saved` is absent, all 16 keys are sent.
  - `PointsSettingsPage.tsx:85` passes `form.saved`.
  - Tests: `points-api.test.ts › omits the check-in keys when they equal the saved values` (14 keys, neither present) and `› sends all 16 keys when the check-in rule changed` (covers both `checkinOn` and `checkinPoints`).

Specific checks:
- The 14-key body is exactly the legacy set. `validatePointsSettingsPut` (`src/lib/validate/points.ts`) accepts all 16 `POINTS_SETTINGS_COLUMNS` keys or those minus `CHECKIN_RULE_KEYS` (`checkinOn`, `checkinPoints`). The UI omits exactly those two, and the test asserts length 14.
- Copy fits SIM-190: the labels use "Cookies" (`rules.pointsLabel`) and the hints use "cookies". No second helper was added, and the copy guard passes.
- Edit that the plan did not list but the approved defaults cover: `sources.checkin_early` relabelled to "Early check-in bonus", so history matches the setting.

### Issues
None.

### Rules (CLAUDE.md)
- R1: changes only in `src/ui/**`; `check:layers` is clean.
- D36: new copy is in `src/ui/copy/points.ts`.
- R4: all 9 src files are in the plan's file list; no out-of-plan files. The `work/tickets/SIM-192/*` files are the ticket's own.
- R5: checks are green and the new logic has tests.
- R2, R3, R6 and R7: not touched (UI only).
- No violations found.

### Blockers from review agents
None. No security-review trigger paths are touched.

### Nits (do not block)
- `PointsSettingsView.test.tsx` asserts `value="2"` with a loose `<input ... value="2">` match. It is not tied to the First check-in input, though the order and switch checks make a false pass unlikely.

### Follow-ups (out of scope)
- Ming verification after merge: as an Admin on the hosted app, turn First check-in on, check in as a member, and see a date-only "First check-in" row in the Cookies history. Also check the settings page at 390 px (no horizontal scroll, Tab and Space work).
- The plan's follow-ups remain: a partial PUT or `updatedAt` precondition for the other keys (needs an API change), and an optional DB test for a `checkin` row through `readHistoryEntry`.
