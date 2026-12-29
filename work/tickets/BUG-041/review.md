## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, all matched files use the correct format
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 3046 files, no violations
- `pnpm build`: exit 0; `pnpm check:dev-bundle`: exit 0, no dev-token strings in `.next/static`
- `pnpm test` (run alone): exit 0, 13326 passed, 7 skipped; same count as impl-log
- `pnpm test:db`: not run (no server or schema change)

### Regression evidence
In a scratch copy with the four source files from `origin/main`, the new `useFindColleague.test.ts` fails 9 of 9. T1
fails with `expected 'error' to be 'ready'` (the reported bug) and T5 because the lobby read was sent. The two access
refusal cases and T4 fail there only because the `incomplete` field did not exist; their behaviour is unchanged.

### Acceptance criteria
- [x] A failed lobby or room read keeps the other rows and shows a short notice — evidence: T1-T3, L1-L4, V1; browser
  run below; `screenshots/partial-results-390.png` looked at and matches
- [x] When every read fails the current error stays — evidence: T4, L1; browser cases "all fail" and "member list fails"
- [x] No lobby read is sent when no member matches — evidence: T5; browser: 1 request (the member list) for "zzz"

### Browser run (reviewer)
Real `FindColleague` with the real `createPresenceApi`, faked `apiFetch`, temporary dev page (removed), Chromium at
390 px and 1280 px. Same result at both widths, no page errors, no horizontal overflow.

| Case | Result |
|---|---|
| Lobby read 500 | Notice; found member "Checked in today", the others "Check-in unknown", also on the "No seat" row |
| Own seat room fails (network), member present in a lobby | Lobby row "Checked in today" first, own seat "Not in today"; correct, at most one active check-in per member (PRE-03) |
| One seat search fails | That member has no row, the others stay, notice |
| Only match, its seat search fails | Notice only; no "No colleague with that name" |
| All presence reads fail | Notice, seats with "Check-in unknown" |
| `forbidden`, signed out, `org_maintenance` on one seat or one room read | "Could not search. Try again.", no rows |
| Slow failing search overtaken by a newer one | Newer rows only, no notice, also after the old failure arrives |
| Pick with ArrowDown + Enter, and by click, with the notice shown | The intended row is picked; the notice does not shift the active option |
| Live regions | `role="status"` holds the notice only while the list is open and is emptied on a pick; the pick announcement stays in its own region |

### Issues
None.

### Notes checked
- The refusal list in `readsOutcome` covers every `ApiAccessCode` in `src/lib/api/fetch.ts` (`signed_out` is mapped to
  `unauthenticated` by both clients).
- A failed room that is only another member's seat room does not make a member "unknown". This gives no new false
  claim: a complete read of that room could not change that member's badge either.
- `CheckinPage.tsx` is unchanged; the `FindColleague` props and `FindTarget` are the same. Read and type-checked; the
  whole check-in page was not run in the browser.

### Scope
Every changed file is in the plan's list. No High path. No out-of-plan file.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- While a changed query loads, the previous rows stay visible (as before) but the notice goes away, so rows of an
  incomplete search show briefly without it (`useFindColleague.ts:97-99`). Follows the plan.

### Follow-ups (out of scope)
- The two in impl-log: the error line is not announced to screen readers; duplicate seat hits for overlapping names.

### Not verified
Real API, database or sign-in; a real screen reader; dark theme.
