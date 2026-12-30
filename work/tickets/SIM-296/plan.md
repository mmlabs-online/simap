Status: READY

# Plan — SIM-296: Tug-of-war history, Cookie rules and showing the switch (GAM-22, PTS-05, PTS-13)

> **For Ming**
> - No migration, no new endpoint, no High path, so the Gate stays `none` and the Size stays S. `src/server/points/history.ts` changes, so the security review runs (review trigger, not a High path).
> - This PR lets Admins switch the game on. It stays off in every org until an Admin does.
> - **Merge only when** (ticket *Technical notes*, D258): SIM-290 and SIM-293 are already live in production one release earlier, and you have tried the match.
> - Defaults to show in the PR: see *Questions for Ming*.

## Scope summary
`docs/spec-v1.md`:
- GAM-22 *History* (4567): "**History** (PTS-05): "Tug-of-war play · Buffalo", "Tug-of-war won · Buffalo". **Cookie rules** (PTS-13): while the game is on, one row with the fee, the five rewards and "each opponent pays once a week"."
- GAM-22 (4569): "No NTF-01 notification and no PTS-14 pop-up: the sheet already shows the result."
- PTS-05 (3184-3185): "tug-of-war rows the machine's opponent (GAM-22 *History*)."
- PTS-13 (3441-3442): "while the game is on, one row with the fee, the five rewards and how often they pay. Read from the public tug-of-war setting (GAM-18)."
- GAM-18 *Settings*: "an on/off switch only (default **off**, no row = off). The fee and the five rewards are shown, not edited".
- D258 (1): "until SIM-296 the server refuses to switch the game on".

Out of scope: notifications, pop-ups, play lists, win boards (ticket); removing the player's name from the machine on the map while they stand there (not decided by Ming).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | History shows "Tug-of-war play · Buffalo" and "Tug-of-war won · Buffalo" with the right opponent | `history-format.test.ts` › tug-of-war labels; `lib/points/history.test.ts` › tug; `server/tug/history.db.test.ts` › own and Admin view |
| 2 | While the game is on, Cookie rules shows the fee, the five rewards and "each opponent pays once a week"; while off, nothing | `cookie-rules-rows.test.ts`, `CookieRulesView.test.tsx`; browser check of the real `CookieRulesPage` with a stubbed API, on and off (*Approach* 6b) |
| 3 | The section on Configurations → Gaming is visible, and the game is still off in every org | `GamingSettingsPage.test.tsx`; `settings.db.test.ts` › stays off; `plays.db.test.ts` › stays off |
| 4 | No notification and no pop-up for a play or a win | `celebration.test.ts` › tug rows; `history.db.test.ts` › no notification |

## Ming verification after merge
**Release**
1. Before merging: confirm the release holding SIM-290 and SIM-293 is live. The orchestrator checks the tag with `git ls-tree -r --name-only <live tag> | grep '^src/server/tug/plays.ts$'` (not checked at planning time).
2. Until the release with SIM-296 is live, do not use `pnpm dev:prod` from a checkout with SIM-296 (it could store "on" or create plays in production).
3. Before deploying SIM-296, read-only: `select org_id, updated_by, updated_at from tug_settings where enabled;` must return no row.
4. After the first play, never roll back below the release with SIM-290 (an older image counts rewards as earned). Rolling back from SIM-296 to the previous release is safe: it refuses new starts (`tug_off`) but still accepts results; it hides the switch, and a stored "on" applies again at the next upgrade.

**First play (one test org)**
5. Admin turns the game on; a member checks in next to a machine, beats the sleepy cat twice and then the buffalo. History reads as in AC 1, the second cat win pays nothing, the Admin sees the same rows without **Reverse**, no bell, no cookie pop-up. Turn it off: no **Play**, no Cookie rules row.
6. Real devices (SIM-295, SIM-295.1, SIM-294.1 reviews): Android Back during a match asks and does not end it, also twice; iOS Safari tapping and holding never zoom or scroll, and an edge swipe; a screen reader reads the button, the busy state and one result; the map at 2x on a computer with a GPU; difficulty and warning time on a phone (OQ-383).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/points/history.ts` (constants after 79; `memberPage` 146-147) | Join `tug_plays`, select the opponent number | AC 1 | No |
| `src/lib/points/history.ts` (36-37, 86, 126) + `history.test.ts` | `tug?: { opponent }` on the item, `tug_opponent` on the row, mapping | AC 1 | No |
| `src/ui/points/history-format.ts` (103-136) + `.test.ts` (278-285) | "<source label> · <opponent>" | AC 1 | No |
| `src/ui/points/HistoryList.test.tsx` | Tug rows, member and Admin variants | AC 1 | No |
| `src/ui/points/cookie-rules-rows.ts` (after 53, 96, after 198) + `.test.ts` | `tugRule`, 7th argument, row | AC 2 | No |
| `src/ui/points/CookieRulesPage.tsx` (9, 30, 40, 44-70, 88) | Read the tug setting | AC 2 | No |
| `src/ui/points/CookieRulesView.test.tsx` | Row renders | AC 2 | No |
| `src/ui/copy/cookie-rules.ts` (after 98) | `costs.tug` | D36 | No |
| `src/lib/points/celebration.test.ts` | Tug rows never celebrate | AC 4 | No |
| `src/lib/tug/settings.ts` (1-3) | `true`, new comment | AC 3 | No |
| `src/ui/gaming/GamingSettingsPage.test.tsx` (54-74) | Expect the section | AC 3 | No |
| `src/server/tug/settings.db.test.ts` (65-85) | Pass `false`; default-flag and stays-off cases | AC 3 | No |
| `src/server/tug/plays.db.test.ts` (202-212) | Pass `false`; stays-off case | AC 3 | No |
| `src/server/tug/read.db.test.ts` (103-105, 153) | These two "off by default" reads rely on the constant and break | AC 3 | No |
| `src/server/tug/history.db.test.ts` | Create | AC 1, 4 | No |
| `src/test/db/tug.ts` (18-19, 41) | Two comments that become wrong | Constant is true | No |
| `src/app/dev/tug/cookies/{page.tsx,page.test.tsx,TugCookiesDemo.tsx}` | Create: history (member, Admin) and rules, as `src/app/dev/xidach/cookies/*` | Screenshots | No |
| `work/tickets/SIM-296/screenshots/*.png` | Create | UI PR rule | No |

**Not touched:** `db/**`, `src/app/api/**`, `src/server/tug/{settings,plays,read,store}.ts`, `CheckinPage.tsx`, `GamingSettingsPage.tsx`, `TugSection.tsx`, `TugSettings.tsx`, `sources.ts`, `celebration.ts`, `src/ui/copy/points.ts` (labels exist since SIM-290, lines 216-217).

Estimate: about 70 production lines, 110 demo lines, 220 test lines.

## Data model / migration
None. The ledger row already stores `ref` = `tug_plays.id` for both sources (`src/server/tug/plays.ts:237`, `:322`), and `tug_plays.opponent` holds `TUG_OPPONENTS.no`. The primary key `(org_id, id)` serves the join. Plays are never deleted (guard trigger), so old rows keep their opponent after a machine or room is removed.

## API contract
No new endpoint. History items gain one optional key; `GET /api/tug/settings` is read as it is.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/me/history` | unchanged | tug items gain `tug: { opponent }` | unchanged | own rows |
| GET | `/api/admin/points/members/[id]/history` | unchanged | same | unchanged | Admin |

`opponent` is the `TugOpponentId` (`"cat"` … `"dragon"`). No play id, seed, input, `hold`, result or `ref` is added.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `lib/points/history.test.ts` › tug | `tug_opponent` 1..5 maps to the five ids; null or unknown number (6) gives no `tug` key |
| `ui/points/history-format.test.ts` › entryLabel tug-of-war (extend) | 5 opponents × 2 sources, e.g. "Tug-of-war play · Buffalo", "Tug-of-war won · Sleepy cat"; no `tug` key gives the plain label (the existing two cases); `canReverse` false for both |
| `ui/points/HistoryList.test.tsx` › tug rows | Member and Admin variants show the same text; no Reverse button |
| `ui/points/cookie-rules-rows.test.ts` › tug-of-war row | Exact row: price 50 (compare with `TUG_FEE`), the exact details strings with the five rewards, the weekly line contains "Each opponent pays once a week"; absent by default and with `false`; no page with cookies off; `tugRule` false when `enabled` or `pointsOn` is false, true during the event ranking |
| `ui/points/CookieRulesView.test.tsx` | Row with "Price: 50 cookies" and both lines renders |
| `ui/gaming/GamingSettingsPage.test.tsx` | Replace 54-62: an Admin sees `tugSettingsCopy.loading` in development, production and test. In 63-74 also assert Manager and User get no `tugSettingsCopy.loading` |
| `server/tug/settings.db.test.ts` › not available | Both cases pass `false` as the 5th argument (`saveTugSettings(pool, scope, ACTOR, true, false)`) |
| › default flag | With points on and no 5th argument: turning on works, one audit row; with points off: `points_off`, no row |
| › stays off | Org with no row: `readTugSettingsView(...).enabled` false. Org with a row stored by on-then-off: false |
| `server/tug/plays.db.test.ts` › not available | Pass `false` to `startPlay` (6th argument): `tug_off`, no ledger row |
| › stays off, default flag | No `tug_settings` row, and a row with `enabled = false`: `startPlay(..., w.deps)` gives `tug_off`, no play, no ledger row. With a stored on: 201 |
| `server/tug/read.db.test.ts` | 105 and 153: switch the world off with `tugSwitch(w, false)` for "off by default", and add one assert that `false` passed as `available` reports `enabled: false` with a stored on |
| `server/tug/history.db.test.ts` › own and Admin view | `seedPaidWin` cat, a lost/running buffalo `seedPlay`, `seedPaidWin` buffalo: `listOwnHistory` and `listMemberHistory` give the same `tug.opponent` on play and reward rows; the exact key set has no `ref` or play id |
| › unpaid second win | A second won cat play of the week (not paid): one more play row, no reward row |
| › org and member scope | A ledger row whose `ref` is another org's play, or another member's play, gets no `tug` key |
| › paging | Page size 1 returns every row once with a check-in row between (no uuid cast error) |
| › no notification | After a real `startPlay` and a `sendResult` (seeded play with a winning input) the org has 0 `notifications` rows |
| `lib/points/celebration.test.ts` › tug rows | `tug_reward` and `tug_play` never celebrate; alone they give `move`; beside a grant only the grant counts |
| `app/dev/tug/cookies/page.test.tsx` | Not served outside development |

## Approach
1. **History (R6).** In `history.ts`:
   - `HISTORY_TUG_COLUMNS = ", tp.opponent as tug_opponent"`.
   - `HISTORY_TUG_JOIN = "left join tug_plays tp on tp.org_id = l.org_id and tp.id = case when l.source in ('tug_play', 'tug_reward') then l.ref::uuid end and tp.member_id = l.member_id"`.
   - Add both to `memberPage` only (own and Admin). `readHistoryEntry` and `listGrantedBy` never return tug rows.
   - Cast only inside the `case`: check-in refs are dates. At most one play per row, so paging is unchanged.
2. **Mapping and label.** `toHistoryItem` uses `opponentByNo` (`@/lib/tug/play`). `entryLabel`: `if (item.tug) return \`${sourceLabel(item.source)} · ${tugOpponentNames[item.tug.opponent]}\``; add `tug?` to its parameter type. `HistoryList` and `ReverseRowPanel` already go through `entryLabel`.
3. **Cookie rules.**
   - `tugRule({ enabled, pointsOn }) => enabled && pointsOn`; `buildCookieRules(..., xidach, tug = false)`; push after the xì dách row: `{ key: "tug", label, details: [rewards, weekly], amount: price(TUG_FEE) }`.
   - Fee and rewards come from `TUG_FEE` and `TUG_OPPONENTS` (`@/lib/tug/rules`), names from `tugOpponentNames` (`ui/copy/tug.ts`), money wording from `cookies()`. No copied number.
   - Copy (`cookieRulesCopy.costs.tug`):
     - `label`: "Play a match on a tug-of-war machine"
     - `rewards(list)`: `A win pays: ${list}.` which reads "A win pays: Sleepy cat 50 cookies, Buffalo 100 cookies, Monkey 200 cookies, Elephant 300 cookies, Dragon 500 cookies."
     - `weekly`: "Each opponent pays once a week (Monday to Sunday, UTC+7)."
   - The page adds `createTugApi(apiFetch).get()` (`../gaming/tug-api`) to its `Promise.all`; `tug: tug.ok && tugRule(tug.value)`. A failed read drops only this row. One new request cannot be avoided: the public points settings carry no game flags, and PTS-13 says to read the tug-of-war setting (as SiLoteri, pet battles and xì dách do).
4. **Switch.** Last commit: `TUG_AVAILABLE: boolean = true` with the comment "The game can be switched on. `false` hides the section and the map, and refuses the switch and new plays; a running play still finishes." Keep the `available` parameters.

   Readers of the constant and their effect once true:

   | Reader | Effect |
   |---|---|
   | `server/tug/settings.ts:79` (`saveTugSettings`) | An Admin can turn it on (still needs cookies on) |
   | `server/tug/plays.ts:130` → `store.ts:78` | Start depends on points, the stored switch and the event ranking only |
   | `server/tug/read.ts:43,120` | `GET /api/tug` and `/api/tug/me` report the stored switch |
   | `ui/gaming/GamingSettingsPage.tsx:50` | The section shows and reads `/api/tug/settings` |
   | `ui/checkin/CheckinPage.tsx:678` | In a room with a machine the page reads `/api/tug?roomId=`; with the game off nothing is drawn (`map-scene.ts:38,97`, `RoomMap.tsx:1257`) |
   | API routes | Pass no `available` (asserted by route tests) |
   | DB tests | See the table above; `src/test/db/tug.ts:85` and the unit test `plays.test.ts:49` pass `true`, unchanged |
   | Demos | None reads it (`/dev/gaming`, `/dev/tug`, `/dev/tug/map` render the components directly) |

5. **Why it stays off in every org.**
   - No row: `return rows[0]?.enabled ?? false;` (`src/server/tug/settings.ts:20`), and a start is refused at `store.ts:78`.
   - Existing row: the only writer is `saveTugSettings`, and `if (!available) return ... "not_allowed"` (`settings.ts:91`) has refused storing `true` in every released image. The column default is `false` (`20261229110000_tug.sql:30`) and no migration inserts rows. The pre-deploy query (Ming step 3) confirms it.
6. **One-off checks**, recorded in `impl-log.md`, temporary files removed afterwards.
   - **6a. End to end on the local database** (cluster 16/simap, port 5433; a shell `DATABASE_URL`, never read `.env*`; UTF8 database). A temporary `src/server/tug/e2e-tmp.db.test.ts` run with `pnpm test:db <file>`, with **no** `available` argument anywhere and a 90 s test timeout:
     1. `tugWorld`, then delete its `tug_settings` row; a start gives `tug_off`.
     2. `saveTugSettings(pool, scope, ACTOR, true)`; add a player with 200 cookies.
     3. Real `startPlay` (cat), wait until the bot's `endTick` can have been played (3 s + 50 ms a tick), real `sendResult` with `winning(...)`: paid 50.
     4. Same again: won, `rewardPaid: false`, fee taken.
     5. Buffalo: won, paid 100.
     6. `entryLabel` over `listOwnHistory` and `listMemberHistory` gives, newest first: "Tug-of-war won · Buffalo" (+100), "Tug-of-war play · Buffalo" (−50), "Tug-of-war play · Sleepy cat" (−50), "Tug-of-war won · Sleepy cat" (+50), "Tug-of-war play · Sleepy cat" (−50). Balance 200. No notification row.
     7. Turn it off; a start gives `tug_off`, the history is unchanged.
   - **6b. Browser, stubbed API** (the real `GamingSettingsPage` and `CookieRulesPage`, scratch files outside the repo): Cookie rules row present with `enabled: true` and absent with `false`; Gaming section by keyboard (Tab, Space, Tab, Enter or Space sends exactly one `PUT`; the saved message shows), 390 px without sideways scroll (SIM-292 note).
7. **Screenshots** (1280 and 390 px): `/dev/tug/cookies?state=member|admin|rules`, `/dev/gaming` for the section.
8. **Before the PR:** all Checks, `pnpm test:db`, `pnpm check:dev-bundle` after the build. Search again for `TUG_AVAILABLE`, `tug_off` and `not_allowed` in tug tests.

**Rules:** R1 (UI uses lib and the API only), R6 (join repeats `org_id` and the member), R7 (no new 401/403), D36, R4, R5.

### What turning the game on shows for the first time
| Surface | Change | From |
|---|---|---|
| Configurations → Gaming | The Tug-of-war card (visible to Admins from the deploy, switch off) | This ticket |
| Room map, members | Only after **on**: **Play** by a free machine, opponent on a busy machine, player's name, win line, spoken announcements, the sheet | Built, SIM-294 to SIM-295.1 |
| My Portal → Cookies; Members → Cookies (Admin) | `tug_play` / `tug_reward` rows with the opponent; never a **Reverse** button | Labels exist; opponent in this ticket |
| Cookie rules | One row | This ticket |
| Top đại gia, Kẻ hủy diệt cookie | Balances move; fees count as spend | Built (SIM-290) |
| Map items page and layout editor | No change: the item "machine tug" has been placeable since SIM-290 | - |
| Wardrobe, shop, CSV export, history filters | None: no items; export has no points data; history has no source filter | - |
| Notifications, push, cookie pop-up | None (`server/tug` calls only the room signal; sources not in `CELEBRATED_SOURCES`) | - |
| Presence, help texts, "coming soon" | No "coming soon" or placeholder found in `src/`; no presence or help text mentions the game | - |

Both ledger sources already have a name (`ui/copy/points.ts:216-217`).

### Earlier follow-ups
**Do now**
| Item | From | Why |
|---|---|---|
| Pass `false` in the "not available" DB tests | SIM-292 plan and reviews, SIM-293 | Otherwise the refusal loses coverage (ticket note) |
| Keyboard saving on the real Gaming page | SIM-292 review | Ticket note; step 6b |
| Opponent name in history | SIM-290 plan, SIM-293 plan | AC 1 |

Already closed: **Play** behind the zoom control on a phone (SIM-295.1 Issue 3, fixed: `tug-board.ts:183-187`); slack rope hump (SIM-301); week-start test timing (SIM-293 attempt 1b).

**Not needed now** (list in the PR body as follow-ups)
| Item | From | Why not now |
|---|---|---|
| Several taps in one 50 ms step can win sometimes without bracing; cap one counted pull per tick | SIM-289 review | Needs script-like bursts, accepted under OQ-381. **Cheapest before the first real play**: later it needs rules version 2. A change of match rules, not in this scope (question 4) |
| Short lock timeout for tug writes | SIM-293 security 1 | Harmless: nothing is written and a re-send is safe |
| A start can slip through at the moment of switching off; others can infer a loss from the room read; no per-member limit on reads | SIM-293 security 2-4 | Accepted by plan or spec text |
| In Hold to play, a click from Enter or assistive technology pulls nothing; Space after the result can scroll a low window; 844×390 result footer cuts the rope | SIM-294 review | Sheet behaviour, outside this scope. The Enter one is the first to fix (accessibility); Space works |
| Keyboard focus falls to the page while paying and sending | SIM-294.1 | Same |
| Name tags cover screens and each other; win line covers a neighbour's pill; **Play** behind a scene item; zoom control covers the map's bottom left | SIM-295, SIM-295.1 | Cosmetic, partly existing map behaviour |
| `runner.test.ts` and `routes-guarded.test.ts` can time out on a slow runner | SIM-294.1 review | Test robustness, its own `/solo` |
| "10" typed in two copy strings; room count breaks at 390 px | SIM-292 review | Cosmetic |
| `sprites:tug`, `demo:tug` not in `CLAUDE.md` → Commands | SIM-291, SIM-294 | Needs Ming's consent |

## Specialist input used
None: fast lane, no consult. From the twin (SIM-288 plan, review, impl-log):
- Adopted: join and label pattern; constant flipped last; `false` passed explicitly; demo page; release and pre-deploy query; end-to-end run with the default flag.
- Adopted from its review nit 4: demo amounts must be consistent (reward rows match `TUG_OPPONENTS`, each beside its −50 play row).
- Adopted as a limit: the `CookieRulesPage` wiring had no test there; step 6b checks it in a browser.
- Not applicable: hiding results of a running round (a tug history row shows no result), banker/player names, its second-tab and runbook findings.

## Assumptions
- The cat reads "Sleepy cat" in history, as in the sheet and settings (GAM-19 name).
- A win that paid nothing shows only its "play" row, since "won" is the reward row.
- The Cookie rules row also shows during the event ranking and when no machine is placed: the spec says "while the game is on".
- History is not available while cookies are off (PTS-05).
- An Admin reading a member's history sees which opponent each play was against (PTS-05 lets an Admin read every row).
- No hotspot: no other open ticket is known to edit these files. SIM-288 is already in `history.ts`, `cookie-rules-rows.ts` and `CookieRulesPage.tsx`; build on the current `main`.
- A full run in a browser with a real sign-in is not possible locally; it is Ming step 5.

### Questions for Ming (not blocking; show the defaults in the PR)
| # | Question | Default |
|---|---|---|
| 1 | Cookie rules wording | "Play a match on a tug-of-war machine" · 50 cookies · "A win pays: Sleepy cat 50 cookies, …" · "Each opponent pays once a week (Monday to Sunday, UTC+7)." |
| 2 | History name of the first opponent | "Sleepy cat", not "Cat" |
| 3 | The map item is named "machine tug" in Map items | Keep (renaming needs a migration) |
| 4 | Cap counted pulls at one per 50 ms before the game is first switched on? | **No** (needs bursts only a script can do). If yes: a separate small ticket, merged before any org turns the game on |

## Blocking questions
None. Merging waits for the two conditions at the top.

## Split proposal
None. Production code is about 70 lines; with demo and tests about 400, mostly tests.
