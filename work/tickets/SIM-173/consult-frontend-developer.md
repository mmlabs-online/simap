## Findings (SIM-173 consult, read-only)

**Ledger and earned-sum rules already exist, so reuse them.**
- `src/server/points/balance.ts:14-35` is the reference earned sum: `sum(amount) filter (source <> 'purchase' and earn_month = $3::date)`, scoped by `org_id = $1` through `orgQuery`.
- Reversals are negative `reversal` rows. The BEFORE INSERT trigger copies the reversed row's `earn_month` (`db/migrations/20261209120000_points_ledger.sql:52-66`). So a reversal lowers the month of the row it reverses, which is the ticket's default answer.
- The ledger sum is also the earned definition. Spending (`purchase`, negative) is excluded by the filter, so it never lowers rank.
- The index already exists for this query: `points_ledger_org_month_member_idx (org_id, earn_month, member_id) include (amount) where source <> 'purchase'` (migration lines 48-50). **No new migration is needed.** The ranking SQL must repeat `source <> 'purchase'` so the partial index is used.
- Month key: `earnMonthUtc7(now)` in `src/lib/points/month.ts:4` gives `YYYY-MM-01`. The previous month needs a small pure helper in `src/lib/points/ranking.ts`. Do the year rollover on the string (Jan gives the prior Dec). Do not use `Date` month arithmetic. Unit-test the Jan case.

**Server pattern to copy.**
- Route: `src/app/api/points/me/history/route.ts` uses `withAuth(..., { tier: "user" })`, `getPool()`, `apiError`, and `Cache-Control: no-store`.
- Points-off gate: `isOff` in `src/server/points/history.ts:38` returns `POINTS_OFF` (409 `points_off`). It runs before any query, and the ranking must do the same (PTS-05 / OQ-143). Reuse `readPointsSettings`.
- Caller identity: `myMemberId` (`src/server/notifications/read.ts:24-38`) returns null for `access === "super_admin"`. A super-admin viewer therefore has no own row. Return `own: null` and still show the top 10, as `readOwnBalance` does for zeros (history.ts:106-117).

**Exclusion rules.**
- Deactivated: follow the `readMemberPoints` definition at history.ts:176, `status = 'active' and left_org_at is null and removal_requested_at is null`. The mentionable query only checks `status = 'active'`, which is weaker, so do not copy it.
- Super-admin: a D86 super-admin has no `members` row (`myMemberId` returns null), so a join from `members` excludes them. If a real member row ever carries super-admin status, there is nothing to key on in `members`. Confirm this in the plan (see open questions).
- 0 earned: use `having sum(amount) > 0`. A month with reversals can leave a net total of 0 or less, and those members are not listed. This is the same as "not listed".

**Tie rule and own rank.**
- Compute the rank in SQL with `rank() over (order by earned desc)`, then order by `earned desc, lower(display_name), id`. Ties share a rank (1,1,3).
- Take the top 10 by `rank <= 10` or `limit 10`. These differ: the spec says top 10 rows, and a tie at position 10 would be cut by `limit`. Decide this and test it. I suggest `limit 10` after the ordering, with the shared rank shown, because the spec says "top 10 members".
- Own row: select it from the same ranked CTE (`where member_id = me`), so it is outside the limit but still has its true rank.
- Keep the pure helper in `src/lib/points/ranking.ts` (rank-with-ties, display-name ordering, exclusions). This follows the ticket's file list. If the SQL computes the rank, the helper must be the same logic. Either do the ranking in the helper over the aggregated rows (fetch all members' sums for the month, which is acceptable for org-sized data), or keep SQL as the single source and unit-test the helper only for ordering and rank assignment. The first option is easier to unit-test and avoids two implementations. The risk is large orgs, but the number of ranked rows is bounded by org size.
- Name ordering: use a deterministic collation (`lower(display_name), id`), as in `mentionable.ts:40-42`. Null or blank display names need a fallback label. `members.display_name` is nullable in `loadMember` (history.ts:138).

**R6 / R7.**
- Every query goes through `orgQuery` with `org_id = $1` and the token org. The month comes from a validated query param (`current|previous`), never the body.
- Add a `test:db` case with two orgs that proves org B members never appear.
- R7: the only 401/403 comes from `withAuth`. Domain refusals are 409 `points_off` and 400 `invalid_request`. Nothing is written, so there is no late 401/403.
- PTS-10: the response carries no `ref`, no timestamps, no check-in info and no email. It returns only rank, `memberId` (or none), display name, character, points, and own row. It is never exported and not on the Dashboard. Add no CSV or Dashboard hooks.

**Pixel head (data to serve).**
- `PixelHead` (`src/ui/checkin/PixelHead.tsx:12`) takes `{ atlas, character: CharacterLook }`, and its `aria-hidden` is fine because the name is beside it.
- The server must resolve the look as `mentionable.ts` does: select `m.pixel_look_v2`, call `readLookOptions(db, scope)` once, then `characterOfStored({ v2, v1: null, seed: m.id }, opts)` (mentionable.ts:35,47-51).
- It returns only the resolved `character`. Do not return the raw look.
- The atlas comes from `loadAtlas`, as in `WhosHere.tsx:2,69`. Reuse the same loader hook.

**UI entry points.**
- Points tab: `src/ui/points/PointsTab.tsx` and `PointsTabView.tsx`. Add a link or button to the Ranking view next to the `PointsCard`. The view uses the `useLoaded` + api factory pattern (`points-member-api.ts`). Add a `ranking(month)` call there plus a mock in `points-member-api.test.ts`.
- Missions list: `src/ui/missions/MissionsPage.tsx` and `MissionsView.tsx`. The tabs come from `missionsTabsFor`/`missions-state.ts` (`?tab=` query). Either add a link in `MissionsView`'s header, or a "ranking" tab. A tab changes the state/tab tests, so a link is lighter.
- Route for the Ranking view: a new page, e.g. `src/app/(app)/points/ranking/page.tsx`. Check the existing page folder convention before choosing. Pages import only ui/lib (R1). The `?month=previous` selection could use the same `router.replace` pattern as the missions tabs.
- Gate: `usePointsGate` / `markOff` on `points_off` (as in PointsTab.tsx:20-27).
- Copy: `src/ui/copy/points.ts` (D36), including a "not for performance evaluation" line, per PTS-10.
- Accessibility: use a semantic `<ol>` or a `<table>` with a caption. The own row is highlighted by a "You" text label plus an optional style (not colour alone). A month switch as a labelled segmented control or tabs with `aria-pressed`/`aria-selected`. A live status for loading and errors. At 390 px, the row is a flex row with `min-w-0` and a truncated name.

## Recommendations (by acceptance criterion)
1. API (AC1, AC2, AC4): `GET /api/points/ranking?month=current|previous`. Response: `{ month: "YYYY-MM", items: [{ rank, memberId, displayName, character, points }], own: { rank, points } | null }`. Add `validatePointsRankingQuery` in `src/lib/validate/points.ts` with a strict allow-list.
2. Server `src/server/points/ranking.ts`: gate on `isOff`, one aggregate query joined to active `members`, ranking via the helper, and a single `readLookOptions` call.
3. Tests: unit for the helper (ties 1,1,3; name order; zero/negative excluded; month rollover Dec/Jan). `*.db.test.ts` for: purchases do not lower the rank, reversal lowers the original month's total, deactivated excluded, super-admin viewer gets `own: null`, two-org isolation, own rank outside the top 10, points off gives 409. Route test in the style of `points-routes.test.ts`.
4. UI (AC3, AC5): a `RankingView` (pure) plus a container, with the month toggle, both entry links, and view-markup tests as in `PointsTabView.test.tsx`.
5. Check `pnpm check:layers` for the new `src/app/api/points/ranking/route.ts`, then run `pnpm typecheck`, `pnpm test`, `pnpm test:db` and `pnpm format:check`.

## Risks
- Tie at position 10: `limit 10` versus `rank <= 10` gives different outputs. Pick one and pin it in a test.
- Two implementations of the rank (SQL and helper) can drift. Use only one.
- The aggregate scans a month's ledger rows for the org. The partial index covers it. A very large org is not a concern for v1.
- Leaking points data: the ranking is visible to all members, so the response must not include more than the listed fields (R6 / PTS-10). Keep `memberId` out of the response unless the UI needs it for the own-row highlight. Prefer `own` as a separate field plus an `isMe` flag on the item.
- SIM-170 and SIM-149 are dependencies. I did not check that they are merged in this worktree. The current points code exists, so likely yes.

## Open questions
- Is a member who also has super-admin access possible (a row in `members` plus `org_access == "super_admin"`)? The ranking SQL cannot see the token's `org_access` for other members. If it can happen, the exclusion needs a stored flag, which would need a decision from Ming.
- Tie at 10: show all tied rows (more than 10) or cut at 10?
- Month toggle as a query param on a page route, or as local state only (the spec just says the previous month "can be shown")?
- Should the ranking show a member whose net earned for the month is 0 or less after reversals? Recommended: no, same as "0 earned".

Key files: `/home/user/simap-wt173/src/server/points/balance.ts`, `/home/user/simap-wt173/src/server/points/history.ts`, `/home/user/simap-wt173/src/server/chat/mentionable.ts`, `/home/user/simap-wt173/src/lib/points/month.ts`, `/home/user/simap-wt173/src/ui/checkin/PixelHead.tsx`, `/home/user/simap-wt173/src/ui/points/PointsTab.tsx`, `/home/user/simap-wt173/src/ui/missions/MissionsPage.tsx`, `/home/user/simap-wt173/db/migrations/20261209120000_points_ledger.sql`.
