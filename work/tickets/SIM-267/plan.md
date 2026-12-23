Status: READY

# Plan — SIM-267: Pet battle history labels and Cookie rules (GAM-12, PTS-13)

**In short**
- One small PR, merged last. No migration, no new endpoint, **no High path**. Predicted tier: Medium.
- Four changes: opponent name on battle history rows; a battle row on Cookie rules; the Gaming section shown in production; tests that pin "no reversal, no pop-up, no notification".
- SIM-264, SIM-265, SIM-265.1 and SIM-266 are **not built yet**. Their names are taken from their plans.

## Scope summary
From `docs/spec-v1.md`:
- **GAM-12** *History*: ""Pet battle stake · vs Lan", "Pet battle won · vs Lan", "Pet battle returned · vs Lan". An Admin sees these rows in a member's history like any other row. There is no public match list, win count or list of losers."
- **GAM-12** *Not earned*: the three sources "are never reversed (PTS-03)".
- **GAM-12** *Notifications* (OQ-355): "None in NTF-01, and no PTS-14 pop-up: the sheet already shows the result."
- **PTS-05**: "Pet battle rows name the opponent (GAM-12 *History*)."
- **PTS-13** *What costs cookies*: "*Pet battles* (GAM-12, D236): while battles are on, "Battle another member's pet at an arena: both stake the same, 1 to N cookies, and the winner takes both stakes; a draw returns them", with the daily stake cap. Read from the public battle settings (GAM-08)."
- **PTS-13**: "No new endpoint and no schema change." and "the page makes no write."
- **PTS-14**: "Pet battle payouts and refunds are not (GAM-12, OQ-355)."
- Ticket: "Show the **Pet battles** settings section in production: remove the development-only condition SIM-263 adds."

## Acceptance criteria → verification
`pnpm test` for unit tests, `pnpm test:db` for DB tests.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | My Portal → Cookies shows "Pet battle stake · vs Lan", "Pet battle won · vs Lan" and "Pet battle returned · vs Lan". | `history-format.test.ts` *battle labels*; `history.db.test.ts` *battle rows name the opponent*; demo `/dev/pet-battle?state=history`. |
| 2 | An Admin sees the same rows in a member's history; no screen offers to reverse them. | Same DB test through `listMemberHistory`; `HistoryList.test.tsx` *no Reverse on battle rows*; existing `reversals.db.test.ts` and `points.db.test.ts` *battle sources (db)*. |
| 3 | While battles are on, the Cookie rules page lists them with the highest stake and daily cap; while off, it does not. | `cookie-rules-rows.test.ts` *pet battle row*; `CookieRulesView.test.tsx`; demo `?state=rules`. |
| 4 | The **Pet battles** section on Configurations → Gaming shows in production. | `GamingSettingsPage.test.tsx` *admin sees the section in every mode*; `grep -rn "SIM-267" src` finds nothing. |
| 5 | A battle causes no notification and no PTS-14 pop-up. | `celebration.test.ts` *battle rows never celebrate*; `play.db.test.ts` *a finished match writes no notification*. |
| 6 | The opponent's name is read within the token's org only (R6). | `history.db.test.ts` *a match id of another org gives no name*. Read the join: both tables are bound to `l.org_id`. |

## Ming verification after merge
These need the release and signed-in members.
1. **Before the release**, check whether any org already has battles on. The settings API is live and accepts an Admin's `PUT`, so this is possible; agents cannot see production data. Read-only query on the simap database: `select org_id, enabled, max_stake, daily_stake_cap, updated_at from pet_battle_settings where enabled;`. Expected: no row. The audit action `pet_battle.settings_update` shows who saved.
2. **After the release**, open Configurations → Gaming: the **Pet battles** section is there, and the switch is off in every org you did not mean to turn on. If the query found an org, turn it off here.
3. Turn battles on in one test org, place an arena and play one match with two members. Both histories read "… · vs <name>", the Admin's view of each member shows the same without **Reverse**, no bell notification and no cookie pop-up appear, and Cookie rules lists the battle row. Turn battles off: the row is gone.

## Files to create / modify
No file is on a High path (`src/server/points/history.ts` is not under `auth*`, `identity/` or `http/`). Because it is under `src/server/`, the security review trigger applies.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/points/history.ts` | Add `HISTORY_BATTLE_COLUMNS` and `HISTORY_BATTLE_JOIN` to `memberPage` (`:107-111`), for own and Admin reads | AC 1, 2, 6 | No |
| `src/lib/points/history.ts` | `battle?: { opponent: { id, displayName } }` on `PointsHistoryItem`; the two row columns; map them in `toHistoryItem` (`:73-104`), as `gift` | AC 1, 2 | No |
| `src/ui/points/history-format.ts` | `entryLabel` (`:58-85`): the three battle sources read "<source label> · vs <name>"; no name falls back to the source label | AC 1, 2 | No |
| `src/ui/copy/points.ts` | `history.versus(label, name)`; the source labels (`:167-169`) stay | D36 | No |
| `src/ui/points/cookie-rules-rows.ts` | `BattleRule = { maxStake, dailyStakeCap }`; pure `battleRule(view)`; fifth argument of `buildCookieRules`; row `battle` in `costs` after the SiLoteri row | AC 3 | No |
| `src/ui/points/CookieRulesPage.tsx` | Add the battle settings read to the `Promise.all` (`:35-40`), with `createPetBattleApi` | AC 3 | No |
| `src/ui/copy/cookie-rules.ts` | `costs.battle` texts | AC 3, D36 | No |
| `src/ui/gaming/GamingSettingsPage.tsx` | Delete the comment and `showPetBattles` (`:41-42`); render `<PetBattleSettings />` always (`:46`) | AC 4 | No |
| `src/app/dev/pet-battle/page.tsx`, `PetBattleDemo.tsx` (from SIM-265) | States `history` (`HistoryList`, member variant) and `rules` (`CookieRulesView`) | UI PR screenshots | No |
| Test files under **Tests to write** | Extend | R5 | No |
| `work/tickets/SIM-267/screenshots/*` | History, Cookie rules (also at 390 px), Gaming section (`/dev/gaming`) | UI PR rule in `CLAUDE.md` | No |

Not touched: `db/**`, `src/app/api/**`, `src/server/pet-battle/**` (test file only), `src/lib/points/{celebration,sources}.ts`, `ReverseRowPanel.tsx`, `MemberPointsDialog.tsx`, `HistoryList.tsx`, `CookieRulesView.tsx`, `src/server/points/reversals.ts`.

## Data model / migration
None. `pet_battles` and `members` come from earlier migrations.

## API contract
No new endpoint. Two existing responses gain an optional field.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/me/history` | unchanged | battle items gain `battle.opponent {id, displayName}` | unchanged | the caller's own |
| GET | `/api/admin/points/members/[id]/history` | unchanged | same | unchanged | Admin |

The Cookie rules page reads the existing `GET /api/pet-battles/settings` (any member).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/points/history-format.test.ts` › *battle labels*: the three sources with a name (also a Vietnamese one); null name and no `battle` fall back; `canReverse` false for all three | AC 1, 2 |
| `src/lib/points/history.test.ts` › *battle: present only when the row has an opponent id* | AC 1 |
| `src/server/points/history.db.test.ts` › *battle rows name the opponent*: a real match through SIM-264's service and fixtures; challenger and opponent each see the other; `listOwnHistory` and `listMemberHistory`; an opponent with `left_org_at` set is still named; a check-in row on the same page does not break the uuid cast | AC 1, 2 |
| … › *a match id of another org, or of a match the member did not fight, gives no `battle` key* (hand-inserted ledger rows) | AC 6 |
| `src/ui/points/HistoryList.test.tsx` › *with `onReverse`, battle stake, payout and refund rows have the label and no Reverse button* | AC 2 |
| `src/ui/points/cookie-rules-rows.test.ts` › *pet battle row*: on → text, range 1 to max, daily cap; max 1 reads "1 cookie"; `null` → no row; points off → no page; `battleRule` is null when `enabled` or `pointsOn` is false | AC 3 |
| `src/ui/points/CookieRulesView.test.tsx` › *battle row renders its amount and both lines* | AC 3 |
| `src/ui/gaming/GamingSettingsPage.test.tsx` › replace `:38-48` with *admin sees the Pet battles section in development, production and test*; add `test` to the modes of `:49-58` (manager and user still request nothing) | AC 4 |
| `src/lib/points/celebration.test.ts` › *battle rows never celebrate*: `isCelebratedCredit` false for payout and refund; a page of battle rows only gives `move`; a battle payout next to a grant is not in `total` | AC 5 |
| `src/server/pet-battle/play.db.test.ts` (from SIM-264) › *a finished match writes no notification*: win and draw, count of `notifications` for the org stays 0 | AC 5 |

## Approach
**1. History labels.** Follow the gift join (`history.ts:59-68`). The ledger `ref` of a battle row is the match id (SIM-264).

```
left join pet_battles pb on pb.org_id = l.org_id
  and pb.id = case when l.source in ('battle_stake','battle_payout','battle_refund') then l.ref::uuid end
  and l.member_id in (pb.challenger_id, pb.opponent_id)
left join members bm on bm.org_id = l.org_id
  and bm.id = case when l.member_id = pb.challenger_id then pb.opponent_id else pb.challenger_id end
```

- `orgQuery` binds `l.org_id = $1`, and both joins repeat `org_id = l.org_id`, so no name crosses orgs (R6).
- The `uuid` cast stays inside the source `CASE`: check-in `ref` values are dates.
- The join does not filter on member status. A removed member keeps their row (`manage.ts:620` only sets `left_org_at`, and `pet_battles` has a foreign key to `members`), so they are still named.
- `readHistoryEntry` and `listGrantedBy` are unchanged: neither can return a battle row in practice (no reversal; grants and missions only).
- The Admin dialog needs no change: it draws the same `HistoryList` and `entryLabel`.

**2. Cookie rules.** `battleRule(view)` returns a rule only when `view.pointsOn && view.settings.enabled`.
- Label: "Battle another member's pet at an arena".
- Details: "Both stake the same, 1 to N cookies, and the winner takes both stakes; a draw returns them." and "You can stake up to M cookies a day (UTC+7)."
- Amount column: the existing `range` kind, 1 to N.
- A failed read leaves the row out and the page still renders, as the SiLoteri row does.

**3. Gaming section.** Remove the two lines. `GamingAdmin` mounts only for Admins (`:26-37`), and the server already guards `PUT` with the `admin` tier.

**4. No reversal: already guaranteed, three layers.**

| Layer | Code | Existing proof |
|---|---|---|
| Screen | `canReverse` → `isNotReversible` (`history-format.ts:88-90`, `sources.ts:55-70`); `HistoryList.tsx:120` is the only Reverse button | `sources.test.ts:108`. The screen itself has no battle test yet; this ticket adds it. |
| Service | `reversals.ts:61` answers 422 `not_reversible` | `reversals.db.test.ts:215` rows |
| Database | `points_ledger_before_insert()` in `20261223120000_pet_battles.sql:298-301` | `points.db.test.ts:507-529` |

**5. No pop-up and no notification: already guaranteed by omission.**
- Pop-up: `CELEBRATED_SOURCES` is an explicit list without the battle sources (`celebration.ts:10-20`). No current test names them; this ticket adds one.
- Notification: the only `insert into notifications` in app code is `notifications/write.ts:47`, and `points/ledger.ts` does not call it. SIM-264's plan adds no call. No test proves it yet; this ticket adds the DB test. The implementer also checks `grep -rn "notifications" src/server/pet-battle` is empty outside that test.

**Rules:** R1 (UI reads through `/api/*`), R6 as above, R7 (no new code path returns 401/403), D36, R4, R5.

**Order of work:** lib and server history → label → Cookie rules → Gaming switch → demo and screenshots.

## Specialist input used
None (size S, gate none).

## Assumptions
1. **SIM-264, SIM-265, SIM-265.1 and SIM-266 are not built.** Before coding, compare: ledger `ref` = match id, the fixtures in `src/test/db/pet-battle.ts`, `play.db.test.ts`, and the `/dev/pet-battle` demo.
2. **Board:** SIM-267 also depends on SIM-265.1 (the ticket lists SIM-263 to SIM-266).
3. **The settings `GET` settles overdue battles** once SIM-264 is merged. Opening Cookie rules can therefore trigger that server upkeep. The page itself sends no write.
4. **Production may already have an org with battles on** (see Ming verification 1). If so, battles go live there as soon as SIM-264 and SIM-265 are released, before this ticket's labels and rules. The arena is already in the editor since SIM-260 and SIM-263.
5. Turning the section on is the go-live switch, so this PR merges only after the other four.

**Hotspots:** `src/app/dev/pet-battle/*` (SIM-265, 265.1, 266) and `play.db.test.ts` (SIM-264). `history.ts`, `history-format.ts` and the Cookie rules files are touched by no other open plan.

**Questions for Ming** (not blocking; the default applies if there is no answer)

| # | Question | Default |
|---|---|---|
| 1 | Should Cookie rules list battles when they are on but no arena is placed yet? | Yes: the spec says "while battles are on" |
| 2 | Should SIM-264, 265, 265.1, 266 and 267 go to production in one release? | Yes, so an org that is already on never sees half a feature |
| 3 | If the pre-release query finds an org with battles on that you did not intend, what then? | Release as planned and turn it off on the Gaming page right after |

## Blocking questions
None.

## Split proposal
None. About 100 non-test lines plus the demo states.
