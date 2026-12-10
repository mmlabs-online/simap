SIM-173 consult (read-only). Stack and R6 fit. The ledger, month key, index and pixel-head UI all exist. Nothing new is needed in the DB.

## Findings (evidence)

**Spec.** PTS-08 bullets 1–2 are at docs/spec-v1.md:2274-2280 and match the ticket. OQ-151 (current and previous UTC+7 month, 0-earned not listed) is at :2924. PTS-10 (:2299-2302) says no points data in exports or on the Dashboard, and no attendance reveal.

**Ledger, schema and the earned rule.**
- db/migrations/20261209120000_points_ledger.sql:12-42 defines `points_ledger`.
  - `source` is one of checkin_early, device_return_on_time, profile_complete, mission, kudos, grant, reversal, purchase.
  - `purchase` and `reversal` are negative. All other sources are positive.
- The trigger at :52-71 copies a reversal's `earn_month` from the row it reverses (OQ-149). A reversal is therefore netted into the original month, and it cannot go negative across months.
- :49-50 has an index `(org_id, earn_month, member_id) include (amount) where source <> 'purchase'`. It was built for this ranking, so a single `group by member_id` query is index-served.
- The earned rule already exists at src/server/points/balance.ts:23-25. It is `sum(amount) filter (source <> 'purchase' and earn_month = $3::date)`, with the month from `earnMonthUtc7(now)` in src/lib/points/month.ts:4. The ranking must use the same filter so rank agrees with the Points card.
- The ticket's open question (do reversals reduce earned?) is already answered by this code: yes, they reduce it.
- Edge case: a member whose month sum is <= 0 after a reversal must be excluded. A plain "> 0" filter in the HAVING clause covers it. "0 earned" should mean `sum <= 0`, not only no rows.

**Members.**
- src/server/points/auto.ts:59-60 defines "active" as `status='active' and left_org_at is null and removal_requested_at is null`. Reuse this exact predicate. Do not use `status='active'` alone, as chat's listMentionable does at src/server/chat/mentionable.ts:38.
- Super-admin callers (D86) have no member row. `myMemberId` returns null for `access === 'super_admin'` (src/server/notifications/read.ts:30). They are excluded for free, because the ranking only joins `members`. Their own-rank is null, and `readOwnBalance` returns zeros the same way (src/server/points/history.ts:104-117).
- A genuine member who also carries a super-admin grant is not a case in the token model, because the token's `access` is either "member" or "super_admin".

**Reusable server pieces.**
- Pattern to copy: `isOff` and `POINTS_OFF` (409 `points_off`) in src/server/points/history.ts:19-40. Every points read returns 409 while points are off.
- `orgQuery(db, scope, sql, [params])` prepends `org_id = $1`. The scope comes from the token (R6).
- Routes follow src/app/api/points/me/route.ts and src/app/api/points/me/history/route.ts: `withAuth(..., { tier: "user" })`, `force-dynamic`, `Cache-Control: no-store`, and a query validator in src/lib/validate/points.ts (400 `invalid_request`).
- Name sorting: src/lib/search/foldSql (fold.ts:40) is available for accent-insensitive ordering. The existing mention sort uses `lower(display_name), id`.

**Pixel head.**
- The DTO needs `character: CharacterLook`. Compute it as in src/server/chat/mentionable.ts:35,47-51: select `m.id, m.pixel_look_v2`, call `readLookOptions(db, scope)` once, then `characterOfStored({v2, v1: null, seed: m.id}, opts)`.
- The UI component is src/ui/checkin/PixelHead.tsx. It is aria-hidden and takes `atlas` from `useAtlas` (src/ui/roomlayout/useAtlas, used in CheckinPage.tsx:250). The name stays next to it.

**UI entry points.**
- Points tab: src/ui/points/PointsTab.tsx and the pure view PointsTabView.tsx:18-46. A "Ranking" link can be added next to the PointsCard.
- Missions: src/ui/missions/MissionsPage.tsx and MissionsView.tsx. The view has a TabBar, with tabs from `missionsTabsFor` and `resolveMissionsTab` in missions-state, and `?tab=` handled via `missionsTabHref`.
  - Either add a link in the MissionsView header area, or add a "ranking" tab.
  - A link to a separate route is simpler and fits "a Ranking view reached from both".
- Both pages already handle the gate via `usePointsGate()` and `markOff`.
- Existing page and view tests use the pattern `*View.test.tsx`. src/ui/points/points-member-api.ts:90 `createPointsMemberApi` is where the client method belongs.
- The page route lives under src/app/** and must use only ui and lib (R1). Check where `/missions` is wired, in src/app/missions or similar.

## Recommendations

1. **Pure lib** `src/lib/points/ranking.ts` (AC1, ticket tie rule).
   - `rankRows(rows: {memberId, displayName, earned}[]): RankedRow[]`:
     - Drop rows with `earned <= 0`.
     - Sort by earned desc, then display name asc, with a stable tiebreak on member id.
     - Use standard competition ranking: equal points share a rank, and the next distinct score is 1 + the number of rows ahead (1,1,3). Alternatively use dense ranking.
     - The spec says only "ties share a rank", so the plan must state which one it picks. Competition ranking is the usual reading and is needed for own rank outside the top 10.
   - `topAndOwn(ranked, meId, limit=10)`.
   - A month-key validator `current|previous` or `YYYY-MM`, plus a helper `previousEarnMonth(now)`. `month.ts` has only the current-month helper.
   - Unit tests: tie, exclusion, 0, negative, sort-by-name and own outside the top 10.
2. **Server** `src/server/points/ranking.ts`, starting with `import "server-only"`.
   - Run one org-scoped query:
     `select m.id, m.display_name, m.pixel_look_v2, sum(l.amount)::int e from points_ledger l join members m on m.org_id=l.org_id and m.id=l.member_id where l.org_id=$1 and l.source<>'purchase' and l.earn_month=$2::date and <active predicate> group by m.id having sum(l.amount)>0`
   - Rank in JS, or with `rank() over` in SQL. The org is bounded in size, so JS ranking is fine and reuses the lib helper that the unit tests cover.
   - Own row: use `myMemberId`. If the caller is a super-admin or has no member row, return `me: null`. If the caller is deactivated or has 0 earned, return `me: null` or `{rank: null, points: 0}`. The plan must pick one shape.
   - Check `isOff` first (409).
   - Pass `now` as a parameter, as `readMemberBalance` does, to make it testable.
3. **Route** `src/app/api/points/ranking/route.ts`: `GET ?month=current|previous` (or `YYYY-MM` restricted to the two allowed months). It returns 400 on anything else, with no-store. All 401/403 stay in `withAuth` (R7). Do not trust any body or query member id: own identity comes from `ctx.sub`.
4. **DTO** (exact fields): `{month: "YYYY-MM", top: [{rank, memberId?, displayName, character, points, isMe}], me: {rank, points} | null}`.
   - Consider not exposing `memberId`. It is not needed. Tolerate duplicate display names via `isMe` and the row index.
   - Do not include email, seat, device or check-in times. This honours PTS-10 and means no attendance can be inferred. The `checkin_early` source adds points, but the ranking exposes only totals.
5. **UI** `src/ui/points/Ranking*.tsx`.
   - A pure `RankingView` plus a container, with a month toggle (current / previous, real buttons or a TabBar, `aria-pressed` or `aria-selected`).
   - Render an ordered list or table with rank, PixelHead, name and points.
   - Highlight the own row with text such as "You", plus a visual style (AC5).
   - Show the own row after the list when outside the top 10, labelled with its rank.
   - Give the polite live status, loading, error with retry and empty copy the same shape as MissionListFrame.
   - At 390 px the row must truncate the name (`min-w-0 truncate`).
   - Copy goes in `src/ui/copy/points.ts` (D36).
   - Include a "not used for performance evaluation" line, as PTS-10 requires, and reuse `pointsCopy.tab.notEvaluated`.
   - Add the page route and the links from both PointsTabView and MissionsView.
6. **Tests.**
   - Unit: lib (AC1).
   - `ranking.db.test.ts`, run with `pnpm test:db`:
     - purchases ignored;
     - a reversal in the same month reduces earned;
     - a reversal in a later month is netted into the original month;
     - another org's rows never appear (AC4);
     - deactivated, left and removal-pending members are excluded;
     - the UTC+7 month boundary (a row at 2026-12-31T17:30Z falls into the next month).
   - Route test in the points-routes.test.ts style: `withAuth` mark, 409 when off, 400 on a bad month.
   - View markup test.
7. **Docs.** Update the layer notes if a new route needs one, and keep the `.claude/loop.config.md` checks unchanged. No migration is needed. Do not add one (R2).

## Risks
- **Stale rank (low).** Rank for the viewer is computed over the whole org on every call. An org-wide aggregate is O(members). That is fine at this scale, and the index covers it.
- **Cross-org leak (high if missed).** The query must carry `l.org_id = $1` and `m.org_id = l.org_id`, and `group by` must not span orgs. Do not ever rank across orgs. SIM-174's cross-org total is a separate browser-side feature (D161).
- **Reversal semantics.** A reversal of a grant after the month is netted into the original month and the rank changes retroactively. This is expected under OQ-149, but worth a note in the copy or the plan. The previous-month view can therefore change after the fact.
- **Display name collisions and rank change.** Two members with the same name and score order by id. The order is stable but arbitrary.
- **Privacy.** Names plus pixel looks are visible to every member, as the spec intends. Do not return `photo` data. Never add this to CSV or the Dashboard (a test for the export or Dashboard code paths is cheap insurance, perhaps just a grep).
- **Points off.** Ranking must return 409 `points_off` and hide the entry links when `gate.state === "off"`.
- **Atlas load.** PixelHead needs the sprite atlas. `useAtlas` must tolerate `atlas === null` (it renders an empty circle), so the rows are readable without it.

## Open questions
1. Rank style for ties: competition (1,1,3) or dense (1,1,2)? Default suggestion is competition.
2. Does the "previous month" toggle take the form `?month=previous` or `?month=YYYY-MM`? Default: the `current|previous` form, so no arbitrary older month can be requested.
3. Should the viewer's own row, when they have 0 earned or are excluded (super-admin), show a "No points yet this month" message, or nothing? Default: a short message for members, nothing for super-admins.
4. Should the previous-month ranking be hidden when the org enabled points mid-month and there are no rows? Default: empty-state copy.
5. Should the Missions entry be a link or a new tab (the `?tab=` mechanism)? Default: a link to a dedicated route, which keeps `missionsTabsFor` untouched. This is for planning only.

Files referenced (all under /home/user/simap-wt173): docs/spec-v1.md, db/migrations/20261209120000_points_ledger.sql, src/server/points/balance.ts, src/server/points/history.ts, src/server/points/auto.ts, src/server/notifications/read.ts, src/server/chat/mentionable.ts, src/lib/points/month.ts, src/app/api/points/me/route.ts, src/app/api/points/me/history/route.ts, src/app/api/points/points-routes.test.ts, src/ui/checkin/PixelHead.tsx, src/ui/points/PointsTab.tsx, src/ui/points/PointsTabView.tsx, src/ui/missions/MissionsPage.tsx, src/ui/missions/MissionsView.tsx, src/ui/missions/MissionListFrame.tsx.
