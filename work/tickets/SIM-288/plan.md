Status: READY

# Plan — SIM-288: Xì dách history, Cookie rules and showing the switch (GAM-17, PTS-05, PTS-13)

> **For Ming**
> - No migration, no new endpoint, no High path. This PR lets Admins switch the game on.
> - **Do not merge it, and do not let a batch auto-merge it, before the release with SIM-280 and SIM-284 has been cut.** Otherwise that release would contain both (*Release checklist*).
> - One question with a default: during a running round, an Admin can see bets and the bank in a member's history (*Questions for Ming*).

SIM-284 to SIM-287 are **not built yet**. Their names here come from their plans and consults.

## Scope summary
`docs/spec-v1.md`:
- GAM-17 *History* (4249): "A player's rows name the banker ("Xì dách held · banker Lan", "Xì dách returned · won 20 from Lan"); the banker's rows name the players and each result. So an Admin who opens a member's history sees who won from whom."
- GAM-17 *Notifications* (4251): "None in NTF-01 or Web Push, and no PTS-14 pop-up."
- GAM-17 *Cookie rules* (4252): "While the game is on, one row says that the opener is the banker and sets the bet range, what each hand pays, that 2 × the bet is held, and that a tie moves nothing."
- GAM-17 (4239, 4254): "`xidach_return` (+ what is left after the result; no row when nothing is left)"; rounds are "never on the Dashboard, in exports".
- PTS-05 (3085): "xì dách rows the banker or the players". PTS-13 (3340): "Read from the public xì dách setting (GAM-13)." PTS-14 (3398): xì dách rows are not celebrated.
- D255: "the history names the other member"; "Xì dách" and the hand names stay Vietnamese. OQ-371 default: no notification or report of large results.

D260 (highest bet, five empty rounds) is built in SIM-284. It is only a precondition here.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A player's rows name the banker and the result; the banker's rows name the players and each result | `history-format.test.ts` › xì dách labels; `history.db.test.ts` (xidach) › finished round |
| 2 | An Admin who opens a member's history sees the same names | Same DB test through `listMemberHistory`; `HistoryList.test.tsx` › xì dách rows |
| 3 | Cookie rules row while the game is on | `cookie-rules-rows.test.ts`, `CookieRulesView.test.tsx`; read the `CookieRulesPage` wiring; demo page |
| 4 | No notification and no cookie celebration | `celebration.test.ts` › xì dách rows; `history.db.test.ts` (xidach) › no notification |
| 5 | The switch is visible in Configurations → Gaming, and the server accepts it | `GamingSettingsPage.test.tsx` in every mode; `settings.db.test.ts` › default flag |
| 6 | A running round shows nothing hidden (*Technical notes*) | `history.db.test.ts` (xidach) › running round; grep: the new SQL never names `deck`, `cards`, `banker_cards` or `ended` |

## Ming verification after merge
### Release checklist
Release **N** holds SIM-280 and SIM-284, better also SIM-285 to SIM-287. Release **N+1** holds SIM-288.

1. **Cut N from a `main` commit without SIM-288.** Deploy it, check it is live, and write its tag in this ticket's *Notes*.
2. **Merge SIM-288** after N is cut and every other xì dách ticket is on `main`.
3. **Until N+1 is live, nobody uses `pnpm dev:prod`** from a checkout with SIM-288: it could store "on" or open rounds in production.
4. **Before N+1, run this read-only query.** Expected: no row. An org listed here starts playing as soon as N+1 is live.
   `select org_id, updated_by, updated_at from xidach_settings where enabled;`
4a. **Postgres logging (SIM-284 security review).** Before N+1, the shared Postgres must not log statements or bind parameters for role `simap`: the whole deck is a bind parameter at the deal. Run all of `work/ming-todo.md` M-288 (2): the `show` commands connected as `simap` to database `simap`, the per-database settings in `pg_db_role_setting`, and the preloaded libraries.
5. **Backup.** Check that the `backup` step of `deploy-simap` is green for N+1 and keep that dump. N+1 has no xì dách migration, but it is the last state without rounds.
6. **Deploy N+1.** The switch is off in every org without a stored "on".
7. **From the first round on, never roll back below N.** An older image cannot finish rounds and counts returned cookies as earned.
8. **Rolling back from N+1 to N is safe.** Turn the game off first if possible, because N hides the switch. N refuses new rounds and bets but still finishes and pays running ones. A stored "on" works again at the next upgrade.

### First real round (about 10 minutes, one test org, an Admin and three members)
1. **Prepare.** Cookies on, event ranking off (no round opens while it is on), a table in an enabled room, everyone checked in there and next to it. Note each balance.
2. **Switch on** in Configurations → Gaming. Cookie rules now lists xì dách.
3. **Play.** One member opens (range 1 to 10, bank 60) and two bet 5 and 10. Before the reveal, each one's own history says "held" with names and no result.
4. **Finish.** At the reveal, compare the cards with the paid amounts. The balance changes of the three add up to 0.
5. **Read.** Each player's row names the banker and the result; the banker's rows name both players. The Admin sees the same in Members → Cookies, without **Reverse**. No bell and no cookie pop-up.
6. **Leave.** In a second round a player closes the tab. The round still ends and pays.
7. **Cancel.** Open a round and cancel it: the bank comes back, "no bets".
8. **Switch off.** No round can be opened and the Cookie rules row is gone. Then decide about real orgs.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/points/history.ts` (after 79, 121-122) | `HISTORY_XIDACH_COLUMNS` and `HISTORY_XIDACH_JOIN` in `memberPage` | AC 1, 2, 6 | No |
| `src/lib/points/history.ts` (34-35, 73-75, 107-113) + `.test.ts` | `xidach` on the item, one row column, mapping | AC 1, 2 | No |
| `src/ui/points/history-format.ts` (57-89) + `.test.ts` (188-195) | Labels | AC 1, 2 | No |
| `src/ui/copy/points.ts` (after 177) | Label parts | D36 | No |
| `src/ui/points/HistoryList.test.tsx` | Rows with `onReverse` | AC 2 | No |
| `src/ui/points/HistoryList.tsx` (100) | **Only if** the 390 px check overflows: wrap long names | Six names in one row | No |
| `src/ui/points/cookie-rules-rows.ts` (after 48, 85-91, after 184) + `.test.ts` | `xidachRule`, last argument, row | AC 3 | No |
| `src/ui/points/CookieRulesPage.tsx` | Read the xì dách setting | AC 3 | No |
| `src/ui/points/CookieRulesView.test.tsx` | Row renders | AC 3 | No |
| `src/ui/copy/cookie-rules.ts` (after 89) | `costs.xidach` | D36 | No |
| `src/ui/copy/no-literals.test.ts` (38-55) | `"cookie-rules.ts"` entry with the exact strings | D255 exception | No |
| `src/lib/points/celebration.test.ts` | Xì dách rows | AC 4 | No |
| `src/lib/xidach/settings.ts` (1-3) | `true`, new comment | AC 5 | No |
| `src/ui/gaming/GamingSettingsPage.test.tsx` (46-61) | Expect the section | AC 5 | No |
| `src/server/xidach/settings.db.test.ts` (65-85) | `false` passed explicitly; default flag case | AC 5 | No |
| `src/server/xidach/rounds.db.test.ts` (101-129) | Replace the "cannot be switched on" block | AC 5 | No |
| `src/server/xidach/history.db.test.ts` | Create | AC 1, 2, 4, 6 | No |
| `src/test/db/xidach.ts` (15-16, 33) | Two comments that become wrong | Constant is true | No |
| `src/app/dev/xidach/cookies/{page.tsx,page.test.tsx,XidachCookiesDemo.tsx}` | Create: history (member, Admin) and rules | Screenshots | No |
| `work/tickets/SIM-288/screenshots/*.png` | Create | UI PR rule | No |

**Not touched:** `db/**`, `src/app/api/**`, `celebration.ts`, `sources.ts`, `reversals.ts`, `GamingSettingsPage.tsx`, `MemberPointsDialog.tsx`, services in `src/server/xidach/`. The `available` parameters stay: they keep the refusal testable and are the way back. Comments in `rounds.ts` and `store.ts` stay true.

## Data model / migration
None. The primary keys of `xidach_rounds`, `xidach_hands` and `members`, and `xidach_hands_round_seat_key`, serve the join.

## API contract
No new endpoint. Two answers gain an optional key; `GET /api/xidach/settings` (any member) is read as it is.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/me/history` | unchanged | xì dách items gain `xidach` | unchanged | own rows |
| GET | `/api/admin/points/members/[id]/history` | unchanged | same | unchanged | Admin |

```ts
/** GAM-17: only on `xidach_hold` and `xidach_return` rows whose round the row's member was in. */
xidach?: {
  role: "banker" | "player";
  /** For a player: the banker. For the banker: the players in seat order, [] when nobody bet.
   *  `amount`: cookies this row's member won (+) or lost (-) against that person, 0 = tie, null = round not finished. */
  others: { displayName: string | null; amount: number | null }[];
};
```
No member id, bet, seat, round id, status, card or hand name is added.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `lib/points/history.test.ts` › xidach | Key present for both roles and an empty list; absent when the column is null |
| `history-format.test.ts` › xì dách labels | Every line of the *Wording* table; 1, 2 and 6 players; "Đặng Thị Huệ"; null name; "1,234"; missing key gives the source label; `canReverse` false for both sources |
| `HistoryList.test.tsx` | Admin and member variants show the same label; no Reverse button |
| `server/xidach/history.db.test.ts` › finished round | Fixed deck: win, lose and tie, 1 × and 2 ×; `listOwnHistory` equals `listMemberHistory` on `xidach`; a player sees only the banker and their own amount; the banker sees all in seat order |
| › nothing left | A player who lost 2 × the bet and a banker who lost the whole bank have only the hold row, and it carries the amounts |
| › running round | In `betting`, `players`, `banker` and past the deadline but unresolved: names, every `amount` null, exact key set, own and Admin view. After the finish: amounts |
| › cancelled round | Hold and return with `others: []` |
| › left members | A deactivated member and one with `left_org_at` are still named, and an Admin can still read their history |
| › org scope | A ref to another org's round or hand, or to a round the member was not in, gives no `xidach` key; the names of another org never appear |
| › paging | Page size 1 returns every row once, with check-in, gift and pet battle rows between (no uuid cast error) |
| › no notification | After a finished and a cancelled round the org has 0 `notifications` rows |
| `celebration.test.ts` | Hold and return never celebrate; alone they give `move`; beside a grant only the grant counts |
| `cookie-rules-rows.test.ts` | Row present with the exact texts, absent by default, no page with cookies off; `xidachRule` false when `enabled` or `pointsOn` is false |
| `CookieRulesView.test.tsx` | The row and its lines render without a price |
| `GamingSettingsPage.test.tsx` | Replace 46-52: an Admin sees `xidachSettingsCopy.loading` in development, production and test. Manager and User: no section and no request |
| `settings.db.test.ts` | "Not available": pass `false` in both cases (66-84). New: with the default flag, turning on works and writes one audit row; with cookies off it gives `points_off` |
| `rounds.db.test.ts` | Delete the first case (103-112, covered by `settings.db.test.ts`). Second: pass `false` to `openRound` and `placeBet`, still `xidach_off`. New: both work with the default flag |
| `dev/xidach/cookies/page.test.tsx` | Not served outside development |

Before coding, search again for `XIDACH_AVAILABLE`, `cannot be switched on` and `not_allowed` in xì dách tests: SIM-284 to SIM-287 may add more.

## Approach
### 1. Reading the round
One `left join lateral (…) x on true` in `memberPage`, next to the pet battle join, giving one jsonb column. The subquery is a `union all`:
- **Banker:** `xidach_rounds r` with `r.org_id = l.org_id`, `r.id = <ref>` and `r.banker_id = l.member_id`; the players from `xidach_hands` joined to `members`, aggregated `order by seat`, `[]` when none; amount `-h.amount`.
- **Player:** `xidach_hands h` with `h.org_id = l.org_id`, `h.id = <ref>` and `h.member_id = l.member_id`; then its round and the banker's `members` row; amount `h.amount`.

Rules:
- `<ref>` is `case when l.source in ('xidach_hold', 'xidach_return') then l.ref::uuid end`. Never cast outside the `case`: check-in refs are dates.
- Every joined table repeats `org_id = l.org_id` (R6). There is no filter on member status.
- Amount is `case when r.status = 'finished' then … end`. The hand is also null until then.
- **Consistency.** Result, status and return rows are written in one transaction (SIM-284) and read in one statement, so a return never appears without its result.
- **Paging** is unchanged: the join gives at most one row per ledger row, so cursor and limit still work.
- **Performance.** At most 51 rows are read, each with one round, up to 6 hands and up to 6 names, all by key. Other rows get a null key and read nothing. Run `explain (analyze, buffers)` once on a member with about 5,000 rows, a third of them xì dách, and record it in `impl-log.md`. If the round lookup runs for more rows than the page, read the page in a subquery first and join after it.

### 2. What a running round shows
| Reader | Sees | Why it is allowed |
|---|---|---|
| Player | Banker's name, own hold | Known at the table |
| Banker | Players' names, own hold | The banker already sees names and bets |
| Admin | The same rows: names, hold amount | Names are on the map. The amount was already in the ledger (question 1) |
| Manager, User | Nothing | No route gives them another member's history |

Nobody gets a card, a total, whether a hand ended, or a result early. An overdue round shows no result until it is resolved, normally by the member's own balance read (GAM-15).

### 3. Wording
Built in `entryLabel`, in the third person so that it reads the same for the member and an Admin.

| Row | Label |
|---|---|
| Player, hold | Xì dách held · banker Lan |
| Player, hold, nothing came back | Xì dách held · banker Lan · lost 40 |
| Player, return | Xì dách returned · won 20 from Lan / lost 20 to Lan / tie with Lan |
| Banker, hold | Xì dách held · as banker · with Lan, Huệ, Minh |
| Banker, hold, nobody has bet, or cancelled | Xì dách held · as banker |
| Banker, hold, nothing came back | Xì dách held · as banker · lost 40 to Lan, lost 60 to Huệ |
| Banker, return | Xì dách returned · as banker · lost 20 to Lan, won 40 from Huệ, tie with Minh |
| Banker, return after a cancel | Xì dách returned · no bets |
| No `xidach` key | Xì dách held / Xì dách returned |

- **Nothing came back:** a hold where all amounts are known and their sum equals the row's own amount. No extra flag from the server is needed. Without this rule a total loss would never show a result.
- All players are listed, in seat order. A missing name reads "a colleague". Numbers use `cookieNumber`.

### 4. Every place that lists history
| Place | Result |
|---|---|
| My Portal → Cookies | Own rows, through `HistoryList` |
| Members → Cookies (Admin) | The same component and label, `variant="admin"` |
| Reverse button and panel | Never: both sources are in `isNotReversible` |
| A Manager's list of own grants; answers to a grant or reversal | Only `grant`, `mission` and `reversal` rows; unchanged |
| CSV export | Seats, devices and members only (`csv.ts:3`); no points data; unchanged |
| Celebration | Reads the own history; `CELEBRATED_SOURCES` is an explicit list without xì dách; test only |

**Deleted or deactivated members:** no code deletes a `members` row, and foreign keys from rounds and hands prevent it. Leaving the org only sets `left_org_at`. So names remain, and an Admin can still open such a member's history.

### 5. Cookie rules
- `xidachRule({ enabled, pointsOn }) => enabled && pointsOn`; last argument `xidach = false` of `buildCookieRules`; row `xidach` after the pet battle row, with `amount: null`.
- The page adds `createXidachApi(apiFetch).get()` to its `Promise.all`. If that read fails, only this row is missing.
- Label: "Play a round of xì dách at a table". Details:
  - "The member who opens a round is the banker and sets the bet range. Everyone else plays against the banker."
  - "A winning hand pays 1 × the bet; ngũ linh, xì dách and xì bàng pay 2 × the bet. The same applies when the banker wins."
  - "2 × your bet is held until the round ends. That is the most you can lose. The banker's bank is held too."
  - "A tie moves nothing."

### 6. Switch
Set `XIDACH_AVAILABLE` to `true` **as the last commit**. New comment: "The game can be switched on. `false` hides the section and refuses the switch, new rounds and bets; running rounds still finish."

### 7. Before opening the PR
Rebase; check that SIM-284 (with D260 and the event hold check), SIM-285, SIM-286 and SIM-287 are on `main`; compare ledger refs, `amount` sign and test helpers with the merged code. If one is missing, stop. Run all Checks, `pnpm test:db`, and `pnpm check:dev-bundle` after the build.

### 8. Screenshots
`next dev` and Playwright, 1280 and 390 px: `/dev/xidach/cookies` (member history, Admin history, a banker row with six long Vietnamese names, rules) and `/dev/gaming` for the section. The PR body repeats the merge condition at the top.

**Rules:** R1 (UI uses only lib and the API), R6 above, R7 (no new 401 or 403), D36 with the D255 exception, R4, R5.

## Specialist input used
No consult exists for SIM-288. From earlier ones:
- `SIM-282/consult-api-platform-engineer.md`: show the switch also when a stored "on" exists. **Not adopted**, as in SIM-282: the constant alone decides.
- `SIM-280` and `SIM-283` security reviews: never select secret columns; **adopted** in *Reading the round*.
- `SIM-267/plan.md`: join, label and rules row pattern; **adopted**.

The security review runs, because the ticket has the area and `src/server/` changes.

## Assumptions
- "The banker's rows name the players and each result" is met by the pair of rows: the hold has the names, the return the results. The spec's own player example works the same way.
- The hold row of a finished round does not repeat the result when a return row exists.
- The Cookie rules row also shows while the event ranking blocks new rounds or no table is placed: the spec says "while the game is on".
- History is not available while cookies are off (PTS-05). Rounds that finish then appear once cookies are on again.
- Two members with the same name look the same in the list, as in gift and battle rows.
- **Hotspots:** SIM-296 (tug-of-war) changes the same history, Cookie rules, copy and Gaming files; build it after this one. SIM-284 changes `rounds.db.test.ts` and `src/test/db/xidach.ts`; SIM-285 to SIM-287 add copy exceptions and pages under `src/app/dev/xidach/`.

### Questions for Ming (not blocking the build)
| # | Question | Default |
|---|---|---|
| 1 | While a round runs, an Admin can work out a member's bet or bank from the held amount in their history, even when that Admin plays at the same table. The spec shows bets only to the player and the banker. Accept? | **Yes.** An Admin may read every ledger row (PTS-05), and no card or result is shown. Alternative: a small ticket that hides the amount from Admins until the round ends |
| 2 | In which org is the first real round played? | One test org, before any real org is switched on |

## Blocking questions
None for building. **Merging** waits for step 1 of the release checklist.

## Split proposal
None. Estimate: about 150 production lines, 110 demo lines and 380 test lines. If the PR must wait long for release N, the labels and Cookie rules can merge earlier and the constant with its tests (about 60 lines) can follow alone.
