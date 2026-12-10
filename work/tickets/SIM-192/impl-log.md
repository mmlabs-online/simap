## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| src/ui/copy/points.ts | `rules.checkinFirst`; early rule relabelled "Early check-in bonus" (setting and `sources.checkin_early`), hint says it is extra and paid even when First check-in is off. Uses SIM-190 wording (amount label stays `rules.pointsLabel` "Cookies"); no new helper. |
| src/ui/points/PointsSettingsView.tsx | One `rule("checkinOn", "checkinPoints", ...)` line before the early rule |
| src/ui/points/points-api.ts | `put(settings, saved?)` sends the 14-key body when checkinOn/checkinPoints equal saved |
| src/ui/points/PointsSettingsPage.tsx | passes `form.saved` to `put` |
| src/ui/points/PointsSettingsView.test.tsx | counts 11 / 5 / 11, checkinFirst in rule list, new order/default test |
| src/ui/points/points-state.test.ts | checkin round-trip and range tests |
| src/ui/points/points-api.test.ts | omit-when-unchanged and 16-keys-when-changed tests |
| src/ui/points/HistoryList.test.tsx | first check-in row, date only |
| src/ui/points/history-format.test.ts | checkin in granterText/canReverse, sourceLabel for both check-in sources |

### Tests added / changed
- PointsSettingsView.test.tsx › first check-in rule sits before the early bonus, off, 2 (+ updated label/switch counts)
- points-state.test.ts › checkin rule round-trips; checkinPoints range
- points-api.test.ts › omits the check-in keys when they equal the saved values; sends all 16 keys when the check-in rule changed
- HistoryList.test.tsx › a first check-in row shows its date only, never a time
- history-format.test.ts › canReverse / granterText / sourceLabel for checkin

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: "2082 files, no violations"
- format:check: "All matched files use the correct format."
- test: 815 files passed | 1 skipped; 8326 tests passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Protection against concurrent Admin edits for the other keys needs an API change (partial PUT or updatedAt precondition), as in the plan.
- Manual check at 390 px in `pnpm dev` not run here (no browser); the rule reuses the stacking `rule()` helper.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` on the commit.
