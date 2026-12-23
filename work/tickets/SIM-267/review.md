## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
On HEAD 2e20e68f, own throwaway Postgres 16.
- `pnpm format:check`: exit 0, all matched files use the correct format
- `pnpm typecheck` and `pnpm check:layers`: exit 0; 2728 files, no violations
- `pnpm test`: exit 0; 1070 files passed, 1 skipped; 11647 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: exit 0; 104 files, 1814 tests passed (same as impl-log)

### Acceptance criteria
- [x] The three labels with the opponent's name. Evidence: `history-format.test.ts` *battle labels*, `history.db.test.ts` *battle rows name the opponent*. Own database probe: win, draw and void, both fighters, own and Admin reads, with the opponent deactivated and gone. Seen in the production build at 1280 and 390 px.
- [x] An Admin sees the same rows, no Reverse. Evidence: `HistoryList.test.tsx`; the real Admin dialog in the production build has one Reverse button, on the kudos control row, and none on the battle or event rows.
- [x] Cookie rules. Evidence: `cookie-rules-rows.test.ts`, `CookieRulesView.test.tsx`; the real page in the production build with faked reads (table below).
- [x] Pet battles section in production. Evidence: `GamingSettingsPage.test.tsx`; production build: Admin sees it; Manager and User get "Only admins can change Gaming settings." and send no settings request.
- [x] No notification, no pop-up. Evidence: `play.db.test.ts` *a finished match writes no notification*; own probe: 0 notifications after win, draw and void; in the browser new battle rows open no dialog, while a control grant does (+7 only, battle payout not counted).
- [x] Name read within the org (R6). Evidence: `src/server/points/history.ts:75-79`, both joins bound to `l.org_id`; `history.db.test.ts`; own probe below.

### Own probes
| Probe | Result |
|---|---|
| Ref of another org, an unfought match, a missing match, or a challenge nobody accepted | Row listed, no `battle` key, own and Admin |
| Non-uuid `ref` on check-in, mission, profile and event rows | Page reads normally |
| Non-uuid `ref` on a battle row (inserted by hand) | The read fails; see nit 1 |
| Duplicates | None; row count equals the ledger count |
| Paging by 1, 3 and 7 with 40 battle and event rows at one timestamp | 59 of 59 rows once each, own and Admin |
| Query plan, about 5,000 matches and 13,000 ledger rows | Ledger by `points_ledger_org_member_created_idx`, 21 rows; matches by `pet_battles_pkey`; 1.6 ms. Also correct without nested loops, without hash join and index scan, and with a generic plan |
| Cookie rules: on, limits 37 and 4,321 | Those numbers, plus every other amount, came from the faked settings |
| Cookie rules: battles off, `pointsOn` false, 500, 503, network error, malformed body | No battle row, rest of the page shown |
| Cookie rules: cookies off | "Cookies are turned off" |
| Cookie rules: slow battle read | Whole page keeps its loading state, then shows the row; see nit 2 |
| 390 px, 83-character Vietnamese name | Wraps, no page overflow |
| `/dev/pet-battle`, `/dev/gaming` in production | 404 |

The browser probes used the production bundle with Identity and `/api/*` faked, so UI and database were tested apart, not in one signed-in session.

### Privacy
Ledger readers are only under `src/server/points`; no battle data in dashboard, export, audit reads, search or AI code. A match is readable by its two fighters only (404 for a third member, also with Admin tier); viewers of the room see a result for 10 s (GAM-11). The new names appear only in the member's own history and the Admin read.

### Feature completeness (GAM-08 to GAM-12)
No missing criterion found on this tree, apart from the known open items (SIM-270, M-266, follow-ups of SIM-264 to SIM-266). Basis: spec read against the server code, copy and the list of passing tests. GAM-11 map drawing and match sheets were not run again in a browser here; the SIM-265.1 and SIM-266 logs cover them. The GAM-11 performance line is still unproven on a real phone (M-266).

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found. Every changed file is in the plan's list.

### Blockers from review agents
None. `security-review.md`: PASS, one should-fix on release order (see Follow-ups).

### Nits (do not block)
1. `src/server/points/history.ts:76`: a battle row with a non-uuid `ref` makes the whole history read fail. Only the server writes these refs (the match id), and gift and lottery rows behave the same.
2. `src/ui/points/CookieRulesPage.tsx:40-46`: a battle settings read that never answers keeps the whole page loading. Same as the existing SiLoteri, mission and wardrobe reads.
3. `src/ui/points/HistoryList.tsx:101`: a name of 60 characters with no space runs under the amount and is cut off at 390 px. Existing layout, same for kudos and gifts.
4. `src/server/points/history.db.test.ts` *a match id of another org…*: the bystander fought neither match, so the fighter condition alone makes it pass; it does not prove `pb.org_id = l.org_id`. The code is right, and member ids are per org.

### Follow-ups (out of scope)
- Do not release this before SIM-270 (still BACKLOG): with this change an Admin can turn battles on from the production page, while opening and cancelling has no rate limit. SIM-270 itself asks for "before or together".
- `src/server/points/history.ts:36`: the `reversed` check scans the whole ledger on each history read (seen in my plan too; older than this ticket).

### Ming verification after merge
The three steps in plan.md *Ming verification after merge*: the pre-release query for orgs that already have battles on, the section after the release, and one real match with two members.
