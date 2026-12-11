# Implementation log — SIM-199

## Attempt 1

### Files touched
| File | Required because |
|---|---|
| `src/app/(app)/missions/rules/page.tsx` (new) | OQ-209 route |
| `src/ui/points/CookieRulesPage.tsx` (new) | client container, three parallel reads, markOff |
| `src/ui/points/CookieRulesView.tsx` (new) | pure view, criteria 4 and 5 |
| `src/ui/points/cookie-rules-rows.ts` (new) | pure row builder |
| `src/ui/points/points-member-api.ts` | `readPublicSettings` + `publicSettings()`; `settings()` untouched |
| `src/ui/points/RankingLink.tsx` | `RULES_PATH` export for SIM-200 |
| `src/ui/copy/cookie-rules.ts` (new) | D36 copy |
| `src/ui/index.ts` | export `CookieRulesPage` (R1) |
| tests: `CookieRulesView.test.tsx`, `cookie-rules-rows.test.ts`, `cookie-rules.test.ts`, `points-member-api.test.ts`, `src/lib/points/history.test.ts` | plan test list (pinned 16-key test in history.test.ts) |

### Tests added
All listed in the plan; names match the plan table.

### Checks
- pnpm typecheck: exit 0
- pnpm check:layers: "2124 files, no violations"
- pnpm format / format:check: exit 0
- pnpm test: "Tests 8534 passed | 7 skipped"
- pnpm build: exit 0, `/missions/rules` listed
- 390 px static render with the built CSS: scrollWidth 390 = viewport (no horizontal scroll); screenshot `.cache/rules-390.png` (not committed). The cookie sprite does not load in the static render (expected).

### Out-of-plan files
None.

### Follow-ups
- Plan A1/A2/A6 wording and behaviour differences from the spec (refund lines, kudos budget 0 hides Send a cookie, in-page off card) to be flagged in the PR.
- Missions nav highlight on `/missions/rules` not checked in a running app (no `pnpm dev` session).
- Row builder drops `label` details for the shop link when the items read fails (by design, A9).

### Scope self-check
Only plan files changed; no API, server, schema or backlog change.

## Attempt 2 (REWORK)

- Issue 1: Send a cookie limits now count sends ("You can send 3 sends per week", "at most 2 sends per month", singular forms) in `src/ui/copy/cookie-rules.ts`; tests updated in `cookie-rules.test.ts` and `cookie-rules-rows.test.ts`.
- Issue 2: refund line now "If someone else skips your track, you get back half ..."; refund test updated.
- Nits: `aria-label` (copy `refunds.label` = "Refunds") on the refund list in `CookieRulesView.tsx`; the missing-key test now removes the key instead of setting `undefined`.
- Files: `src/ui/copy/cookie-rules.ts`, `src/ui/copy/cookie-rules.test.ts`, `src/ui/points/cookie-rules-rows.test.ts`, `src/ui/points/CookieRulesView.tsx`.
