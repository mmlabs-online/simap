Status: READY

# Plan — SIM-192: First check-in rule: settings and history UI

## Scope summary
Ticket scope: "Configurations → Cookies: the 'First check-in' switch and amount; relabel the early rule 'Early check-in bonus'." / "History: a label for the `checkin` source (work date only)." / "Copy in `src/ui/copy/`, written as cookies." Out of scope: "Schema and API (SIM-191)."

Spec PTS-02 (`docs/spec-v1.md:2214-2216`): "each auto rule (PTS-04, including the first check-in rule of D180 next to the early one) with its own on/off and points". Values are whole numbers 1-1000.
Spec PTS-04 (`:2235-2243`): the first check-in rule is "its own rule with its own on/off and points (default off for every org, 2 points when turned on, OQ-190)". An early first check-in writes both rows, "each reversible on its own (OQ-191)". "the API never returns the check-in time with points data, and no list shows who checked in (OQ-193)".
D180 / D181: Ming 2026-12-10 "theo mặc định hết", so OQ-186 to OQ-193 take their defaults.

What already exists on main (SIM-191), so this ticket does not redo it:
- `checkinOn` / `checkinPoints` in `PointsSettings`, defaults `false` / `2` (`src/lib/points/settings.ts:5-6,26-27`).
- The UI state already knows both keys: `BooleanKey` has `checkinOn` (`src/ui/points/points-state.ts:21-26`), `BOUNDS.checkinPoints` is 1-1000 (`:49`), `points-api.ts:18-24` types them.
- Copy `pointsCopy.sources.checkin: "First check-in"` (`src/ui/copy/points.ts:109`) and `history.otherSource` (`:91`); `sourceLabel` already resolves `checkin` (`src/ui/points/history-format.ts:34-36`).
- The server returns `createdAt: null` and `date` for `checkin` rows, same as `checkin_early` (SIM-191 security review).
So the missing UI is: the settings rows, the relabel, the history confirmation and tests.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin sees and saves the First check-in rule (off by default, 2 cookies) next to the Early check-in bonus. | `PointsSettingsView.test.tsx › first check-in rule sits before the early bonus, off, 2`: markup has a switch labelled "First check-in", unchecked, and a number input `value="2"` labelled "First check-in Cookies" (label wording per SIM-190), placed before the "Early check-in bonus" rule. `points-state.test.ts › checkinOn/checkinPoints round-trip`: draft to `settingsFromForm` keeps `checkinOn` and parses `checkinPoints`; `"0"` and `"1001"` give a field error. `points-api.test.ts › put sends 16 keys when the rule changed`. Manual in `pnpm dev`: toggle, set 3, Save, reload, value kept. |
| 2 | History shows "First check-in" rows with the date only. | `HistoryList.test.tsx › a first check-in row shows its date only, never a time` (source `checkin`, `createdAt: null`; HTML has "9 Dec 2026" and "First check-in", no time, no "From"). `history-format.test.ts › sourceLabel(checkin)` returns "First check-in"; `canReverse` is true for a positive `checkin` row (OQ-191). |
| 3 | Controls are keyboard-operable, labelled and work at 390 px. | Existing label tests updated in `PointsSettingsView.test.tsx` (every input has `<label for>`, 11 distinct labels, 5 switches with `aria-describedby`). The new rule reuses the `rule()` helper (native `input type=checkbox role=switch` and text input, so Tab / Space work). The helper stacks with `flex-col` below `sm`; manual check at 390 px width in `pnpm dev`: no horizontal scroll, controls reachable by Tab. |
| 4 | (Guard from the SIM-191 review, note 2) Saving other settings from a stale tab cannot turn the First check-in rule back off. | `points-api.test.ts › put omits checkinOn/checkinPoints when they equal the saved values` (body has 14 keys, none of the two) and `› put sends all 16 when either differs from saved`. |

## Ming verification after merge
- On the hosted app, as an Admin, turn the First check-in rule on, check in as a member, and see a "First check-in" row (date only) in My Portal → Cookies history.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/copy/points.ts` | Add `rules.checkinFirst` `{label: "First check-in", hint}`; change `rules.checkinEarly.label` to "Early check-in bonus" and its hint to say it is extra cookies on top of the First check-in, paid on its own even when the First check-in rule is off (PTS-04). Change `sources.checkin_early` to "Early check-in bonus" so history matches the setting (see Assumptions). Drop the "provisional" status of `sources.checkin` (keep the key). Amounts written as cookies. | Scope: switch, relabel, copy | no |
| `src/ui/points/PointsSettingsView.tsx` | In the "Automatic ..." group (`:150-158`) add `rule("checkinOn", "checkinPoints", pointsCopy.rules.checkinFirst)` before the early rule (`:151`). No other change. | Criterion 1 | no |
| `src/ui/points/points-api.ts` | `put(settings, saved?)`: when `saved` is given and `checkinOn` and `checkinPoints` both equal the saved values, build the body without those two keys (the 14-key form the API accepts, `src/lib/validate/points.ts:68`). Otherwise send all 16. Response parsing unchanged. | Note 2 of the SIM-191 security review (see Approach 4) | no |
| `src/ui/points/PointsSettingsPage.tsx` | `onSave` passes `form.saved` as second argument to `props.api.put` (`:85`). | Same | no |
| `src/ui/points/PointsSettingsView.test.tsx` | Update counts (10 to 11 controls and labels, 4 to 5 switches), add `pointsCopy.rules.checkinFirst` to the rule list (`:121-125`), add the new test. | Criteria 1, 3 | no |
| `src/ui/points/points-state.test.ts` | Add check-in rule round-trip and range cases. | Criterion 1 | no |
| `src/ui/points/points-api.test.ts` | Add the two put-body tests. | Criterion 4 | no |
| `src/ui/points/HistoryList.test.tsx`, `src/ui/points/history-format.test.ts` | Add `checkin` row cases (the existing list at `history-format.test.ts:60` gets `checkin` if it iterates sources). | Criterion 2 | no |

No High path is touched, so there is no approval gate.

## Data model / migration
None (schema is SIM-191).

## API contract
None. The existing `PUT /api/admin/points/settings` is used as SIM-191 defined it: a body of exactly 16 keys, or the 14 legacy keys (the stored check-in values are kept).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `PointsSettingsView.test.tsx › first check-in rule sits before the early bonus, off, 2` | Switch unchecked, input 2, order, labels name the rule |
| `PointsSettingsView.test.tsx` (updated) labels, switches, distinct labels | Keyboard and label criteria, counts 11 / 5 / 11 |
| `points-state.test.ts › checkin rule round-trips` | `formFromSettings` and `settingsFromForm` for both keys |
| `points-state.test.ts › checkinPoints range` | `"0"`, `"1001"`, `"abc"` give the whole-number error; `"1"` and `"1000"` pass |
| `points-api.test.ts › put omits the check-in keys when unchanged` | 14-key body, no `checkinOn` / `checkinPoints` |
| `points-api.test.ts › put sends 16 keys when the rule changed` | Admin change is sent |
| `HistoryList.test.tsx › a first check-in row shows its date only, never a time` | History label and privacy |
| `history-format.test.ts › sourceLabel and canReverse for checkin` | Label and per-row reversal |

## Approach
1. Copy first, written as cookies. Use the SIM-190 helpers and names; do not add a second plural or amount formatter.
2. Add the one `rule(...)` line in `PointsSettingsView.tsx`. The helper already gives the switch, the numeric input, `aria-describedby` and the mobile stack, so a11y and 390 px come from reuse.
3. Update and add the view, state and history tests.
4. Last-write-wins decision (SIM-191 security review, note 2). "Send only changed keys" for every key does not fit: the API takes exactly 16 or 14 keys (`src/lib/validate/points.ts:68`), and a general partial PUT or an `updatedAt` precondition changes the API, which this ticket excludes ("Schema and API (SIM-191)"). What does fit, at about 15 lines in the UI, is to use the 14-key form that SIM-191 already accepts whenever the two new keys are unchanged. Then a tab loaded before another Admin turned the rule on cannot turn it off by saving some other field. The other 14 keys keep today's last-write-wins behaviour and the audit shows the change. The broader fix is listed under follow-ups below.
5. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
Rules: R1 holds (changes only in `src/ui/**` and its copy); R3, R6, R7 are not touched (no server code); R4: stay in this file list.

## Specialist input used
None (fast lane, no consult step). The SIM-191 security review (`work/tickets/SIM-191/security-review.md`, note 2 and its follow-up) was used for Approach 4.

## Assumptions
- This plan builds on the SIM-190 plan: its cookie wording, the `cookies()` helper and its kept keys. SIM-192 is implemented after SIM-190 merges. **I could not read that plan**: this session has no shell, so `git show origin/ticket/SIM-190:work/tickets/SIM-190/plan.md` was not possible and the plan is not in the working tree. I used only `work/tickets/SIM-190/ticket.md` (Scope: every currency word in `src/ui/copy/` becomes Cookie / Cookies with correct plural, the Configurations entry reads "Cookies", URLs and code names stay). The implementer must read the SIM-190 plan and merged code first, then align the new strings: the exact label for the amount input (`rules.pointsLabel`), which keys SIM-190 kept or renamed in `src/ui/copy/points.ts`, and the helper name and signature. Any test string in this plan that mentions "Cookies" is to be matched to what SIM-190 merged.
- The `checkin` and `checkin_early` history labels are in the same `sources` map; I relabel `checkin_early` to "Early check-in bonus" so the setting and the history agree. The ticket names only the setting; revert that one line if SIM-190 already fixed the history wording.
- Hotspots: `src/ui/copy/points.ts`, `src/ui/points/PointsSettingsView.tsx` and `PointsSettingsView.test.tsx` are also edited by SIM-190 (in this batch, earlier). Expect a rebase on those three files.
- The `HistoryList` needs no code change: `sourceLabel` already handles `checkin` and the server sends `createdAt: null`. If the Cookies tab of SIM-190 changes `HistoryList` markup, the new test follows it.
- In the (rare) case of a 2xx with an unreadable body, `put` returns the sent settings, which are the stale saved check-in values; this matches the existing fallback and is not worth more code.

## Blocking questions
None.

## Split proposal
None. About 100 changed lines, mostly tests.

## Follow-ups (outside this ticket)
- Real protection against concurrent Admin edits for all keys: a partial-update PUT (only changed keys) or an `updatedAt` precondition returning 409, with the settings page reloading on conflict. It needs an API change, so it belongs in a new ticket for the API owner (SIM-191 area), then a small UI follow-up.
- Optional DB test from the SIM-191 review: a `checkin` row through `readHistoryEntry`.
