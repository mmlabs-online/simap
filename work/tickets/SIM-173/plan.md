Status: READY

# Plan — SIM-173: Monthly ranking: top 10 earned this month and own rank

## Scope summary
`docs/spec-v1.md` PTS-08 bullets 1–2 (:2274-2280):
> A Ranking view (from the Points tab and the Missions list) shows, inside the token's org only, the top 10
> members by points **earned** in the current UTC+7 calendar month (spending never lowers rank), and the viewer's
> own rank and points even outside the top 10. Rows: rank, pixel head, display name, points. Ties share a rank and are
> ordered by display name. Members with 0 earned, deactivated members and super-admin accounts are not listed. The
> previous month can be shown too (OQ-151).
> Every member of the org sees the ranking while points are on. It is never exported or shown on the Dashboard.

OQ-151 (:2924, answered by D167): "Default: current and previous UTC+7 month; members with 0 earned are not listed;
the viewer's own row shows "Not ranked yet" at 0."

PTS-01 (:2193-2194): "earned this month and earned all time (all rows except `purchase`) … A reversal counts in the
month of the row it reverses (OQ-149)." OQ-149 (:2917-2919): "a reversal counts in the ranking month of the row it
reverses." This answers the ticket's open question: reversals reduce the earned total of the reversed row's month.

PTS-10 (:2300-2304): no points data in exports or on the Dashboard; "Points, kudos and ranking are never used for
performance evaluation"; points never reveal arrival times or attendance.

D141 (`work/decisions.md`:148): "per-user score and ranking, inside one org only, never across orgs". R6 (CLAUDE.md).
Bullet 3 of PTS-08 (cross-org own total) is SIM-174, out of scope.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | API returns the top 10 and the viewer's own rank with the tie and exclusion rules, unit-tested | `src/lib/points/ranking.test.ts` (all cases listed below) green in `pnpm test`; `src/server/points/ranking.db.test.ts` › "own rank outside the top 10", "deactivated, left and removal-pending excluded", "super-admin viewer: own null" green in `pnpm test:db` (CI) |
| 2 | Earned sums ignore spending; reversals count as the ledger defines | `ranking.db.test.ts` › "purchases never lower the rank", "same-month reversal lowers earned", "later reversal nets into the original month", "net 0 after reversal is not listed"; SQL uses the same `source <> 'purchase' and earn_month = $2::date` filter as `src/server/points/balance.ts:25` |
| 3 | View shows current and previous month, reachable from both entry points | `src/ui/points/RankingView.test.tsx` (month toggle with `aria-pressed`, both labels); `PointsTabView.test.tsx` and `MissionsView.test.tsx` › "links to the ranking" (`href="/missions/ranking"`); manual in `pnpm dev`: My Portal → Points → "Monthly ranking", Missions → "Monthly ranking", toggle This month / Last month |
| 4 | No cross-org query; another org's data never appears (R6) | `ranking.db.test.ts` › "another org's members and rows never appear" (two orgs, org B has higher scores); code read: the only query goes through `orgQuery` with `org_id = $1` on both `points_ledger` and `members`; `pnpm check:layers` green |
| 5 | Keyboard-operable, labelled, usable at 390 px | `RankingView.test.tsx`: `<ol>` with `aria-labelledby` heading, toggle buttons are `<button type="button">` in a labelled group with `aria-pressed`, own row has the visible text "(You)", own-outside-top line rendered, name cell has `min-w-0 truncate`; manual: Tab through toggle and links, DevTools 390 px width shows no horizontal scroll |
| — | Points off → 409 and entry links hidden | `ranking.db.test.ts` › "points off: 409 points_off before any read"; `src/app/api/points/ranking/route.test.ts` › "points_off → 409"; `MissionsView` already renders nothing past the off branch, the Points tab is hidden when off (`resolvePortalView`) |
| — | Never exported or on the Dashboard | Reviewer runs `rg -n "points/ranking|RankingView|readRanking" src/app/api src/server src/ui` and sees only the files in this plan (no dashboard/export/CSV path) |

## Ming verification after merge
None (everything is checkable locally; `pnpm test:db` runs in CI).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/ranking.ts` | create | Pure rules: `RANKING_TOP = 10`, `RankingWhich`, `previousEarnMonth`, `rankingMonth`, `compareRankRows`, `rankRows` (exclusion + competition rank + name order), `topAndOwn`, DTO types `RankingItem`/`RankingDto` | no |
| `src/lib/points/ranking.test.ts` | create | Unit tests for the above (AC1) | no |
| `src/lib/validate/points.ts` | modify (append ~15 lines after `validatePointsListQuery`, :161) | `validateRankingQuery(params)` → `current` (absent/empty) or `previous`; repeated or other value → fail (400) | no |
| `src/lib/validate/points.test.ts` (or the existing validator test file for points; Grep `validatePointsListQuery` in `*.test.ts` and append there) | modify | Validator cases | no |
| `src/server/points/ranking.ts` | create (`import "server-only"`) | `readRanking(db, scope, sub, access, which, now)`: off gate, one org-scoped aggregate query, `myMemberId`, `readLookOptions` + `characterOfStored`, ranking via lib | no |
| `src/server/points/ranking.db.test.ts` | create | `test:db` cases (AC1, AC2, AC4) | no |
| `src/app/api/points/ranking/route.ts` | create | `GET /api/points/ranking?month=current|previous` | no |
| `src/app/api/points/ranking/route.test.ts` | create | withAuth mark, 400, 409, 200 + no-store, verified sub/access passed | no |
| `src/ui/points/points-member-api.ts` | modify (add one method in the returned object after `myHistory`, :138-139, plus a `readRanking` body reader near :52-75) | `ranking(which)` client call | no |
| `src/ui/points/points-member-api.test.ts` | modify (append one `it`) | reader accepts a valid body, rejects a malformed one | no |
| `src/ui/copy/ranking.ts` | create | All ranking copy (D36). A separate file keeps `src/ui/copy/points.ts` untouched (SIM-174 hotspot) | no |
| `src/ui/points/RankingLink.tsx` | create | One shared entry link (`next/link`, `href={RANKING_PATH}`), used by both entry points so each host file gets a one-line change; exports `RANKING_PATH = "/missions/ranking"` | no |
| `src/ui/points/RankingView.tsx` | create | Pure view: heading, not-evaluated line, month toggle, list, own line, states | no |
| `src/ui/points/RankingView.test.tsx` | create | Markup tests (AC3, AC5) | no |
| `src/ui/points/RankingPage.tsx` | create (`"use client"`) | Container: gate, month state, `useLoaded`, `useAtlas`, `markOff` on `points_off` | no |
| `src/ui/index.ts` | modify (one export line after :48) | `export { RankingPage } from "./points/RankingPage";` for the page route | no |
| `src/app/(app)/missions/ranking/page.tsx` | create | Page route, imports `RankingPage` from `@/ui` (R1), same shape as `src/app/(app)/missions/page.tsx` | no |
| `src/ui/points/PointsTabView.tsx` | modify (minimal: import + one `<RankingLink />` line right after the ready `PointsCard` block, :36-38) | Entry point 1 | no |
| `src/ui/points/PointsTabView.test.tsx` | modify (minimal: narrow the `not.toMatch(/rank/i)` at :35 to the `<dl>…</dl>` slice so the card still proves "no rank"; add one `it` for the link) | The new link text contains "ranking" | no |
| `src/ui/missions/MissionsView.tsx` | modify (import + one `<RankingLink />` line after the not-evaluated line, :56) | Entry point 2 (only rendered when gate is on: the off/unknown branches return earlier) | no |
| `src/ui/missions/MissionsView.test.tsx` | modify (append one `it`) | Link present when on, absent when off/unknown | no |

No file matches a High path in `.claude/loop.config.md`. `src/server/**` changes trigger the security reviewer (Areas: security).

## Data model / migration
None. `points_ledger` and the partial index `points_ledger_org_month_member_idx (org_id, earn_month, member_id) include (amount) where source <> 'purchase'` (`db/migrations/20261209120000_points_ledger.sql:49-50`) already serve this query. Do not add a migration (R2).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/ranking` | query `month` = `current` (default when absent or empty) or `previous`; any other value or a repeated param → 400 | 200 `{ which: "current"\|"previous", month: "YYYY-MM", items: [{ rank: number, displayName: string, character: CharacterLook, points: number, isMe: boolean }] (≤ 10), own: { rank: number\|null, points: number } \| null }`, header `Cache-Control: no-store` | 200; 400 `invalid_request`; 409 `points_off`; 503 `unavailable` (no pool); 401/403 only from `withAuth` (R7) | `withAuth(..., { tier: "user" })`: every active member; a D86 super-admin passes as Admin |

Field rules:
- No `memberId`, email, photo, seat, device, `ref` or timestamps in the body (PTS-10). `character` is the resolved look only (never the raw `pixel_look_v2`).
- `own` is `null` when the caller has no member row (super-admin, `myMemberId` returns null). For a member: the ranked entry's `{ rank, points }` when listed (in or outside the top 10), otherwise `{ rank: null, points: 0 }` ("Not ranked yet", OQ-151).
- `which` echoes the request so the client can ignore a stale response after toggling.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/ranking.test.ts` › previousEarnMonth: `2026-12-01`→`2026-11-01`, `2026-01-01`→`2025-12-01`; throws on `2026-13-01`/`2026-12-02`/`x` | month rollover on the string (UTC+7 months, no Date month math) |
| … › rankingMonth: `current` = `earnMonthUtc7(now)`; `previous` at `2026-12-31T17:30:00Z` (UTC+7 = 1 Jan 2027) = `2026-12-01` | UTC vs UTC+7 boundary (Domain focus) |
| … › rankRows drops earned 0 and negative | 0-earned exclusion, net ≤ 0 after reversal |
| … › ties share a rank (competition 1,1,3) and next distinct score skips | tie rule |
| … › tied rows ordered by display name with diacritics folded (`Ánh` < `Bình` < `Đức` < `Hà`), then raw name, then memberId | "ordered by display name", Vietnamese names |
| … › topAndOwn: own inside top 10 (isMe true on that item, own = its rank/points) | own rank |
| … › topAndOwn: own outside top 10 (12 rows, me 12th) → top has 10 items, none isMe; own = {rank: 12, points} | own rank outside top 10 |
| … › topAndOwn: tie across position 10 → exactly 10 items, 10th and the cut 11th share the rank; own for the 11th keeps that rank | boundary tie (see Assumptions) |
| … › topAndOwn: me not listed → own {rank: null, points: 0}; meId null → own null | Not ranked yet / super-admin |
| `src/lib/validate/points.test.ts` (or existing points validator test) › validateRankingQuery: absent/empty → current; `previous` ok; `PREVIOUS`, `2026-11`, `last`, repeated `month` → fail | strict allow-list (400) |
| `src/server/points/ranking.db.test.ts` › points off: 409 points_off before any read | PTS-05/OQ-143 gate |
| … › purchases never lower the rank | AC2 |
| … › same-month reversal lowers earned | AC2, OQ-149 |
| … › later reversal nets into the original month (grant created `2026-11-10T03:00Z`, reversal created `2026-12-02T03:00Z`; `now` = `2026-12-15`: previous month net 0 → not listed, current month unaffected) | AC2, OQ-149 |
| … › UTC+7 boundary: a row at `2026-11-30T17:30:00Z` counts in December, a row at `2026-11-30T16:59:00Z` in November | month key |
| … › every positive source counts (`checkin_early`, `device_return_on_time`, `profile_complete`, `mission`, `grant`) all count | earned definition |
| … › ties share a rank and order by display name (set names with `update members set display_name = …`) | AC1 end to end |
| … › own rank outside the top 10 (12 members) | AC1 |
| … › deactivated (`status <> 'active'`), left (`left_org_at` set) and removal-pending (`removal_requested_at` set) members are excluded; a deactivated member above everyone does not shift ranks | AC1 exclusions |
| … › super-admin viewer (`access = "super_admin"`): top list returned, own null | AC1 super-admin |
| … › another org's members and rows never appear (org B with higher totals; result for org A lists only org A names and ranks) | AC4, R6 |
| … › response carries only the DTO keys (`Object.keys` of item = rank, displayName, character, points, isMe) | PTS-10 |
| `src/app/api/points/ranking/route.test.ts` › GET goes through withAuth (same mark check as `points-routes.test.ts:63`) | R7 |
| … › bad `month` → 400 invalid_request, service not called | validation |
| … › `points_off` result → 409 | gate |
| … › 200 body + `Cache-Control: no-store`; verified `ctx.sub`/`ctx.access` and `which` passed to `readRanking` | R6 identity from token |
| `src/ui/points/points-member-api.test.ts` › ranking: GET `/api/points/ranking?month=previous`; malformed body → `internal` | client |
| `src/ui/points/RankingView.test.tsx` › ready: `<ol>` labelled, rows show rank, name, points; PixelHead span aria-hidden | AC5 |
| … › own row in top 10 has visible "(You)" text and `aria-current="true"` | own highlight not by colour alone |
| … › own outside top 10: separate line "Your rank: 12 · 40 points" after the list | AC1 in UI |
| … › own rank null: "Not ranked yet"; own null (super-admin): no own line | OQ-151 |
| … › toggle: two `type="button"` buttons in `role="group"` with `aria-label`, `aria-pressed` follows `which` | AC3, AC5 |
| … › empty list: empty copy; loading: aria-busy; error: alert + retry button; gate off: off copy, no list | states |
| … › not-evaluated line present (`pointsCopy.tab.notEvaluated`) | PTS-10 |
| … › name cell has `min-w-0` and `truncate` | 390 px |
| `src/ui/points/PointsTabView.test.tsx` › links to the ranking (`href="/missions/ranking"`) | AC3 entry 1 |
| `src/ui/missions/MissionsView.test.tsx` › links to the ranking when on; no link when off or unknown | AC3 entry 2, points-off hiding |

## Approach
1. **Lib** `src/lib/points/ranking.ts` (pure, lib → lib only):
   - `previousEarnMonth(m: "YYYY-MM-01")`: parse year/month from the string, decrement with Jan → Dec of year-1, zero-pad; throw on non-matching input. `rankingMonth(which, now)` = `earnMonthUtc7(now)` (`src/lib/points/month.ts:4`) or its previous.
   - `type RankRow = { memberId: string; displayName: string; earned: number }`. `compareRankRows`: `earned` desc, then `foldText(displayName)` (`src/lib/search/fold.ts:5`) asc by code unit, then raw `displayName`, then `memberId`. `rankRows(rows)`: filter `earned > 0`, sort, assign competition rank (rank = 1 + count of rows with strictly higher earned).
   - `topAndOwn(ranked, meId: string | null, limit = RANKING_TOP)` → `{ top: (row & {rank, isMe})[], own }` with the `own` rules from the API contract.
   - DTO types (`RankingWhich`, `RankingItem`, `RankingDto`; `CharacterLook` from `@/lib/sprites/character`).
   - This is the single ranking implementation (no `rank() over` in SQL), so SQL and helper cannot drift (frontend consult risk).
2. **Validator** `validateRankingQuery` in `src/lib/validate/points.ts`, same `one()` handling as `validatePointsListQuery` (:137-141).
3. **Server** `src/server/points/ranking.ts` (`import "server-only"` first):
   - `if (!(await readPointsSettings(db, scope)).enabled) return POINTS_OFF;` (import `POINTS_OFF`/`PointsOff` from `./history`; `isOff` there is private, so do not edit `history.ts`).
   - One query through `orgQuery` (`$1` = token org):
     ```sql
     with e as (
       select member_id, sum(amount)::int as earned from points_ledger
        where org_id = $1 and source <> 'purchase' and earn_month = $2::date
        group by member_id having sum(amount) > 0)
     select m.id, m.display_name, m.pixel_look_v2, e.earned
       from e join members m on m.org_id = $1 and m.id = e.member_id
      where m.status = 'active' and m.left_org_at is null and m.removal_requested_at is null
     ```
     Active predicate is the one at `src/server/points/history.ts:176` / `src/server/points/auto.ts:59-60` (not the weaker `status = 'active'` of `mentionable.ts:38`). `$2` = `rankingMonth(which, now)`.
   - `me = await myMemberId(db, scope, sub, access)` (`src/server/notifications/read.ts:24-38`; null for super-admin).
   - `rankRows` → `topAndOwn`. Call `readLookOptions(db, scope)` once only when `top` is non-empty, then `characterOfStored({ v2: r.pixel_look_v2, v1: null, seed: r.id }, opts)` (pattern `src/server/chat/mentionable.ts:47-51`). Map to the DTO without `memberId`. `month` = `$2.slice(0, 7)`.
   - `now: Date = new Date()` parameter for tests (as `readMemberBalance`).
   - Nothing is written, so R7 cannot be violated by a late 401/403.
4. **Route** `src/app/api/points/ranking/route.ts`: copy `src/app/api/points/me/history/route.ts` (force-dynamic, NO_STORE, `getPool` 503, `apiError(400, "invalid_request")`, `apiError(r.status, r.code)`), calling `readRanking(pool, ctx.scope, ctx.sub, ctx.access, q.value)`. No member id is read from the request (R6).
5. **Client** `ranking: (which: RankingWhich) => call(`/api/points/ranking?month=${which}`, readRanking)` with a reader checking `which`, `month` string, `items` array, `own` null or record.
6. **UI**:
   - `src/ui/copy/ranking.ts`: `rankingCopy` = title "Monthly ranking", link "Monthly ranking", toggle label "Month", "This month", "Last month", list label, `you: "(You)"`, `yourRank(rank, points)`, `notRanked: "Not ranked yet"`, `points(n)` with singular/plural, `empty` ("No one has earned points this month yet."), `loading`, `retry`, `off` title/body, `zone: "(UTC+7)"`, `monthLabel(yyyyMm)`.
   - `RankingView` (pure props: `gate`, `which`, `onWhich`, `status`, `data`, `errorCode`, `onRetry`, `atlas`): heading `<h1>`; `pointsCopy.tab.notEvaluated` (import only, no edit); toggle group; `<ol aria-labelledby>` rows as flex `min-w-0` with rank, `<PixelHead atlas character />` (`src/ui/checkin/PixelHead.tsx`, tolerates `atlas === null`), name `min-w-0 truncate`, points; own row `aria-current="true"` + "(You)" text + a style class; own line after the list when not in `top`; polite `role="status"` live text; error `role="alert"` + retry `Button`; loading `aria-busy`. Show loading while `data && data.which !== which`.
   - `RankingPage` (`"use client"`): `usePointsGate()`, `useState<RankingWhich>("current")`, `load = useCallback(() => api.ranking(which), [api, which])`, `useLoaded(load)` (`src/ui/characters/useLoaded.ts`), `useAtlas()` (`src/ui/roomlayout/useAtlas.ts`), `useEffect` → `gate.markOff()` on `points_off` (as `PointsTab.tsx:20-27`). Wrapped in `page-content` like `MissionsView`.
   - `RankingLink`: `next/link` (pattern `src/ui/portal/MySeatView.tsx:100-105`), visible text from `rankingCopy.link`, focus-visible ring.
   - Page `src/app/(app)/missions/ranking/page.tsx`: under `/missions/` so the Missions nav item stays active (`isActive` prefix rule, `src/lib/nav.ts:137-140`); `src/lib/nav.ts` is not changed.
   - Entry points: one line each in `PointsTabView` and `MissionsView` (both are only rendered while points are on).
7. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` locally if Postgres is up (CI runs it).

Rules: R1 (page imports `@/ui` only; server code only via the route; lib stays pure), R6 (org-scoped single query, identity from token, no cross-org read; D141), R7 (only `withAuth` returns 401/403; read-only), R3 (no config), R5 (tests above), D36 (copy file), PTS-10 (no export/Dashboard wiring, not-evaluated line, no timestamps).

## Specialist input used
- api-platform-engineer: adopted the earned filter reuse from `balance.ts`, the stronger active predicate, super-admin exclusion via the `members` join + `myMemberId`, `having sum > 0`, `now` parameter, `current|previous` param, DTO without `memberId`/raw look, all listed `test:db` cases, no migration. Adopted "own: null vs {rank:null}" choice as: null for super-admin, `{rank: null, points: 0}` for unranked members (matches OQ-151 "Not ranked yet"). Adopted a separate route over a Missions tab.
- frontend-developer: adopted ranking in the lib helper over aggregated rows (single implementation), string-based month rollover with a Jan test, `limit 10` cut with shared rank shown, own row from the full ranked set, `<ol>` + "You" text, labelled toggle with `aria-pressed`, `min-w-0 truncate`, `markOff` on `points_off`, not-evaluated line, a `ranking()` method in `points-member-api.ts`. Rejected putting copy in `src/ui/copy/points.ts` (SIM-174 hotspot; a separate `ranking.ts` copy file is still D36-compliant). Rejected `lower(display_name)` ordering: diacritics-folded order via `foldText` fits Vietnamese names (Domain focus). Rejected a `?month=` URL param on the page: local state is enough for "can be shown too" and avoids a Suspense/searchParams wrapper.
- Both: "is a member with super-admin access possible" — answered by D86 (`work/decisions.md`:93): a token's `org_access` is either `member` or `super_admin`, and super-admin tokens have no member row; the ranking cannot list them. Not blocking.

## Assumptions
- **Tie style: competition ranking (1, 1, 3).** The spec says only "Ties share a rank"; competition ranking keeps "own rank" meaningful outside the top 10. Ming can ask for dense ranking at plan review (one-line change in `rankRows` + tests).
- **Tie across position 10: cut at exactly 10 rows** ("top 10 members"); the shared rank is shown, and a cut member still sees their (equal) rank in the own line.
- Name order inside a tie folds case and diacritics (`foldText`), then raw name, then member id (stable).
- Month selection: `current` and `previous` only (OQ-151); no arbitrary month. Toggle state is local (not in the URL).
- Own row: member listed → their rank and points; member not listed (0 or net ≤ 0, or removal pending) → "Not ranked yet" (points not shown); super-admin → no own line. A deactivated caller never reaches the handler (`withAuth` → `member_deactivated`).
- The previous month's ranking can change after the fact when a later reversal nets into it (OQ-149); expected, no copy for it.
- No `points` data reaches the Dashboard or exports: nothing in this plan touches those paths.
- **Hotspots (batch 2026-12-10-2):** `src/ui/points/PointsTabView.tsx` and `src/ui/points/PointsTabView.test.tsx` are also edited by SIM-174; changes here are limited to one import + one JSX line and a narrowed assertion + one `it`, so a rebase is trivial. `src/ui/copy/points.ts` is **not** edited (new `src/ui/copy/ranking.ts` instead). `src/ui/points/points-member-api.ts` may also be touched by SIM-174 (own-balance per org); this plan adds one method and one reader. `src/ui/index.ts` gets one export line.
- Dependencies SIM-146, SIM-149, SIM-170 are MERGED (`work/backlog.md`:336-342).

## Blocking questions
None. Non-blocking choices Ming may override at review, each with the default this plan uses:
1. Tie style — default competition (1, 1, 3); alternative dense (1, 1, 2).
2. Tie at position 10 — default cut at 10 rows; alternative show every member tied at rank ≤ 10.
3. Ranking page URL — default `/missions/ranking` (Missions nav stays highlighted); alternative a top-level `/ranking`.
4. Super-admin viewer — default sees the list with no own line; alternative a short "Super admins are not ranked" note.

## Split proposal
None. Estimate: ~450 changed product lines and ~500 test lines, one implement/review cycle. If the implementation runs well past that, the natural split is API (lib, validator, server, route, tests) then UI (copy, view, page, links).
