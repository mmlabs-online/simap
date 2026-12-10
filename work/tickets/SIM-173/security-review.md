# SIM-173 security review

## Attempt 1

## Security review: SIM-173, attempt 1 (monthly points ranking)

**Verdict: no blockers and nothing to fix before PASS.** There are two notes below. This was a read-only review with Read and Grep only. I had no Bash in this run, so I did not run the checks (`pnpm typecheck`, `pnpm test`, `pnpm test:db`, `pnpm check:layers`). The orchestrator still needs a green run of those for R5.

### Findings

**🟢 R6 org scoping holds** (`/home/user/simap-wt173/src/server/points/ranking.ts:37-48`)
- There is one `orgQuery`. The ledger is filtered by `org_id = $1`, and the `members` join is tied to the same org with `m.org_id = $1 and m.id = e.member_id`. That stops a member id from another org from joining in.
- The settings read (`readPointsSettings`), `myMemberId` and `readLookOptions` each go through `orgQuery` with `org_id = $1`.
- Nothing reads or sums points across orgs. The test at `ranking.db.test.ts:183-193` proves another org's data does not appear and does not shift ranks.

**🟢 R7 holds** (`/home/user/simap-wt173/src/app/api/points/ranking/route.ts:12-23`)
- The route uses `withAuth` with `tier: "user"`. The auth wrapper returns 401/403 (including the `member_deactivated` gate, `with-auth.ts:94-95`) before the handler runs.
- The handler itself only returns 400 `invalid_request`, 503 `unavailable` and 409 `points_off`. It is read-only, so there is no side effect for a late 401/403 to follow.
- The viewer is the verified `ctx.sub` and `ctx.access`, never a value from the request.
- Responses carry `Cache-Control: no-store`.

**🟢 Input validation** (`/home/user/simap-wt173/src/lib/validate/points.ts:168-175`)
- `month` accepts only `current` or `previous` (empty means `current`). A repeated parameter is refused.
- The month date is computed on the server from `now` (`lib/points/ranking.ts:46-49`), so a caller cannot ask for any other month.

**🟢 Points-off gate comes first** (`/home/user/simap-wt173/src/server/points/ranking.ts:35`)
- `POINTS_OFF` (409) is returned before any ledger or member read. The test is at `ranking.db.test.ts:61-67`.
- The UI shows an "off" card and calls `markOff` (`RankingPage.tsx:22-26`, `RankingView.tsx:31-41`). The server is still what enforces it.

**🟢 PTS-10: the response carries no extra personal data**
- Each item holds exactly rank, display name, character (made only of look refs and colours, with no id or seed in the output: `CharacterLook` in `lib/sprites/character.ts:29-38`), points and `isMe`. `own` holds only rank and points.
- No member id, sub, email or timestamp is returned. The test at `ranking.db.test.ts:195-207` pins the item keys.
- The member id is used only as the server-side seed for a derived look, the same as in chat, mentionable and layout.
- A search for "ranking" across `src/` finds nothing in Dashboard, export or CSV code, so the ranking is not exported or on the Dashboard.
- Check-in points count toward the ranking only as a monthly total. That is allowed by spec §PTS check-in text and PTS-10, because no arrival times or per-day rows are exposed.

**🟢 Earned sums and exclusions** (`ranking.ts:41-46`)
- Purchases are excluded. Reversals are always negative and can never reverse a purchase: the DB enforces this in `db/migrations/20261209120000_points_ledger.sql:33-34,60-62`, so a reversal cannot push "earned" up. Reversals count in the month of the row they reverse (`earn_month`).
- Members with a net total of 0 or less, deactivated members, members who left and members pending removal are dropped in SQL, so they never take a rank.

**🟢 R1 layers**
- UI files (`RankingView.tsx`, `RankingPage.tsx`, `RankingLink.tsx`) import only `@/lib/**` and `../` UI modules.
- The page `src/app/(app)/missions/ranking/page.tsx` imports only `@/ui`.
- `src/server/points/ranking.ts` starts with `import "server-only"`.

**💭 Note: super-admin handling has one edge case** (`/home/user/simap-wt173/src/server/points/ranking.ts:44-46,49`)
- A memberless D86 super-admin gets the list with `own: null` (test at `ranking.db.test.ts:174-181`). They have no ledger rows, so they are excluded as the spec requires.
- The edge case: some super-admin subs also own a member row in the org. That case exists in `missions-api.db.test.ts:511`. Super-admin status lives only in the token, and `members` has no column for it. So that person's member row is still ranked, while `myMemberId` returns null for `access === "super_admin"`. In that session they would see their own row without the "You" marker and with no own-rank line.
- This leaks no data and is consistent with `history.ts`. It is a gap in what the spec means by "super-admin accounts are not listed" when the account is also a member.
- Suggested action: none for this ticket. Add a follow-up or a line in `work/decisions.md` saying that super-admins without a member row are excluded by construction, and that a super-admin who is also a member is ranked as a member.

**💭 Note: test coverage gaps** (`/home/user/simap-wt173/src/app/api/points/ranking/route.test.ts`)
- There is no route-level test that a `member_deactivated` caller gets 403 before `readRanking` runs. This is covered generically by `withAuth`.
- There is no route test that a repeated `?month=` returns 400. This is covered by `validateRankingQuery`'s unit test in `src/lib/validate/points.test.ts`.
- Optional. This does not block PASS.

### Follow-ups (out of scope)
- Ask Ming to decide whether a super-admin who also has a member row should be left out of the ranking. Doing that would need super-admin status stored per member, which is a new decision.
- Performance, not security: the query groups `points_ledger` by `(org_id, earn_month, source)` for each request. Check that an index on `(org_id, earn_month)` exists once orgs have large ledgers.

### Files reviewed
- /home/user/simap-wt173/src/server/points/ranking.ts
- /home/user/simap-wt173/src/server/points/ranking.db.test.ts
- /home/user/simap-wt173/src/lib/points/ranking.ts
- /home/user/simap-wt173/src/lib/validate/points.ts
- /home/user/simap-wt173/src/app/api/points/ranking/route.ts
- /home/user/simap-wt173/src/app/api/points/ranking/route.test.ts
- /home/user/simap-wt173/src/app/(app)/missions/ranking/page.tsx
- /home/user/simap-wt173/src/ui/points/RankingPage.tsx
- /home/user/simap-wt173/src/ui/points/RankingView.tsx
- /home/user/simap-wt173/src/ui/points/RankingLink.tsx
- /home/user/simap-wt173/src/ui/points/points-member-api.ts
- Supporting files: `src/server/http/org-scope.ts`, `src/server/notifications/read.ts` (`myMemberId`), `src/lib/character-look/resolve.ts`, `db/migrations/20261209120000_points_ledger.sql`
