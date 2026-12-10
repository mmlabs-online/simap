# SIM-197: Configurations → Cookies: music prices

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | api, ui, security |
| Gate | none |
| Depends on | SIM-194 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/422 |

## Goal
An Admin sets the lounge upload, queue and skip prices on Configurations → Cookies, and every member can read them.

## Scope reference
- `docs/spec-v1.md` PTS-12 *Prices*; PTS-02. D182 (decision 8).

## Scope
- Points settings API reads and writes the three prices (whole numbers 0–1000, else 422), audited with the other
  settings (one row per Save, old and new values). Public read for members.
- A "Music" group on the Cookies settings page with three number fields; 0 reads "free". Copy in `src/ui/copy/`.

## Out of scope
- Charging (SIM-195, SIM-196); lounge panel (SIM-198).

## Acceptance criteria
- [ ] An Admin saves the three prices; out-of-range or non-integer values are 422 with field errors.
- [ ] Each Save writes one audit row with old and new values.
- [ ] Members read the prices through the public settings read; Managers and Users cannot change them (wrapper 403).
- [ ] The page is keyboard operable, labelled, and works at 390 px.

## Technical notes
- Files: points settings validator, `src/server/points/settings*`, the Cookies settings page under
  `src/app/**/configurations/`, `src/ui/copy/`.

## Test plan
- Unit: validator ranges, form state.
- Manual: change prices as Admin, read them as a User.

## Notes / answers from Ming
- 2026-12-10: D182 (answers 1–8) and D183 ("theo mặc định hết": OQ-194 option (a), OQ-195 to OQ-204 defaults).

- 2026-12-10: Plan approved (2026-12-10, batch 2026-12-10-6). Ming: "duyệt hết, theo mặc định; cho merge SIM-195, SIM-196, SIM-197, SIM-198" — every blocking question takes its default.
- Merge approved (2026-12-10, batch 2026-12-10-6).

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 4 (planner sonnet ~68k, implementer ~70k, reviewer ~58k, security-ai-generated-code-auditor ~35k; fast lane, no consult; in/out split not reported)
- Done: price keys in settings, validator, member read check, Music group on Configurations → Cookies; review PASS attempt 1, no security findings; PR #422.
- In progress / next: CI, then merge under the batch rule (Medium, merge approved).
- Gotchas: manual 390 px / keyboard check not done (Ming after merge).
