## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1995 files, no violations".
- `pnpm test` — exit 0; "Test Files 779 passed | 1 skipped (780); Tests 7962 passed | 7 skipped (7969)".
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres) — exit 0; "Test Files 64 passed (64); Tests 1003 passed (1003)" (64 = 63 on origin/main + `src/server/points/ranking.db.test.ts`, 12 cases).
- Matches impl-log.md Attempt 1.

### Acceptance criteria
- [x] API returns top 10 and own rank with tie and exclusion rules, unit-tested — evidence: `src/lib/points/ranking.test.ts` (competition rank 1,1,3; folded-name order Ánh < Bình < Đức < Hà; cut at 10 with shared rank; own outside top 10; Not ranked yet; meId null → own null); `ranking.db.test.ts` › "own rank outside the top 10", "deactivated, left and removal-pending members are excluded and do not shift ranks", "super-admin viewer: list returned, own null", "ties share a rank and order by display name"; all green.
- [x] Earned sums ignore spending; reversals count as the ledger defines — evidence: `src/server/points/ranking.ts:41-43` uses `source <> 'purchase' and earn_month = $2::date` (same as `balance.ts:25`; `earn_month` of a reversal is copied from the reversed row by the trigger, migration 20261209120000 :55-64); db tests "purchases never lower the rank", "same-month reversal lowers earned", "later reversal nets into the original month; net 0 is not listed", "UTC+7 boundary", "every positive source counts" green.
- [x] View shows current and previous month, reachable from both entry points — evidence: `RankingView.test.tsx` › "toggle: two buttons in a labelled group, aria-pressed follows which"; `PointsTabView.test.tsx` › "links to the ranking"; `MissionsView.test.tsx` › "links to the ranking when on; no link when off or unknown"; page route `src/app/(app)/missions/ranking/page.tsx`. Manual `pnpm dev` walk not done by the reviewer (no browser); markup tests cover it.
- [x] No cross-org query; another org's data never appears (R6) — evidence: single aggregate query via `orgQuery` with `org_id = $1` on both `points_ledger` and the `members` join (`ranking.ts:39-46`); `myMemberId` is org-scoped by verified sub; db test "another org's members and rows never appear" green; caller identity only from `ctx.sub`/`ctx.access` (`route.ts:17`, route test asserts).
- [x] Keyboard-operable, labelled, usable at 390 px — evidence: `RankingView.test.tsx` (`<ol aria-labelledby>`, `type="button"` toggles in `role="group" aria-label="Month"` with `aria-pressed`, "(You)" + `aria-current`, sr-only "Rank N", decorative head `aria-hidden`, `min-w-0 flex-1 truncate` name cell). See Issue 1 for one 390 px edge.
- [x] Points off → 409 before any read; links hidden — `ranking.db.test.ts` › "points off: 409 points_off before any read"; `route.test.ts` › "points_off is 409"; `RankingPage` calls `markOff` on `points_off`.
- [x] Never exported or on the Dashboard — `rg "points/ranking|RankingView|readRanking|RankingLink" src` lists only plan files.

Scope: 21 changed source files, all in the plan's file list; no High path touched; no migration. No out-of-plan files.

### Issues
#### Issue 1 — 🟡 should-fix — a11y / 390 px
- **Where**: `src/ui/points/RankingView.tsx:99-102`
- **Expected**: the own row's "(You)" text stays visible at 390 px whatever the name length (ticket: "own row highlighted by text, not colour alone").
- **Actual**: "(You)" is inside the `truncate` name span, so a long display name clips it away; only bold weight, background colour and `aria-current` remain.
- **Fix instruction**: render "(You)" as a sibling `<span className="shrink-0 ...">` after the truncating name span (keep the leading space via a gap or `ml-1`), and keep the existing test asserting "(You)".

#### Issue 2 — 🟡 should-fix — correctness (React keys)
- **Where**: `src/ui/points/RankingView.tsx:91`
- **Expected**: unique keys per row.
- **Actual**: key `${rank}-${displayName}-${points}-${isMe}` collides when two non-viewer members share a display name and are tied (same rank and points), e.g. two "Nguyễn An"; React warns about duplicate keys.
- **Fix instruction**: the list is fully replaced per response, so use the array index (`key={idx}`) or `${idx}-${rank}`.

Neither issue blocks: no acceptance criterion fails outright and all checks are green.

### Rules (CLAUDE.md)
No violations found. R1: page imports only `@/ui`; server code reached only via `src/app/api/points/ranking/route.ts`; `src/server/points/ranking.ts` starts with `import "server-only"`; lib is pure; layers check green. R6: org-scoped single query, identity from token, super-admin gets no own row (D86). R7: read-only handler, 401/403 only from `withAuth`. R2: no schema change. R3: no config. R5: new logic tested. D36: copy in `src/ui/copy/ranking.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/points/RankingView.tsx:85`: `emptyPrevious` copy picks on `p.which`, fine; could use `data.which` for symmetry with the stale-check.
- `src/ui/copy/ranking.ts:24-41`: the month-name array is rebuilt on each call; could be a module constant (or reuse an existing month label helper if `pointsCopy` has one).

### Follow-ups (out of scope)
- None.
