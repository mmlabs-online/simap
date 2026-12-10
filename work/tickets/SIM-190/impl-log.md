# Implementation log — SIM-190

## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| `src/ui/copy/cookies.ts` (new) | One plural/number helper (`cookieNumber`, `cookieWord`, `cookies`, `signedCookies`) for every template (PTS-11). |
| `src/ui/copy/points.ts`, `kudos.ts`, `ranking.ts`, `missions.ts`, `notifications.ts`, `portal.ts`, `characters.ts`, `api.ts`, `configurations.ts`, `shell.ts` | Cookie wording per the plan; currency templates take numbers; keys unchanged except new `tab.browserNote` and `history.cookieFrom`. |
| `src/ui/points/history-format.ts` | `formatPoints` delegates to `cookieNumber`; new `entryLabel`; `kudos` dropped from `GRANTER_SOURCES`. |
| `src/ui/points/HistoryList.tsx`, `PointsCard.tsx`, `PointsTabView.tsx`, `RankingView.tsx`, `CrossOrgTotalView.tsx`, `ReverseRowPanel.tsx` | Member variant with 1x/2x icons, browser note, `entryLabel`, number signatures. |
| `src/ui/points/grant-form.ts`, `points-errors.ts` | Pass numbers to the new signatures. |
| `src/ui/kudos/ThanksDialog.tsx` | Summary as spans with the 1x icon before the `earns` span; same text content. |
| `src/ui/missions/missions-state.ts`, `mission-form.ts`, `missions-errors.ts`, `MissionClaimsPanel.tsx`, `MissionFormDialog.tsx` | Number signatures. |
| `src/ui/missions/MissionCard.tsx`, `MyClaimsView.tsx` | Cookie icon instead of the star (card) and beside the reward (claims). |
| `src/ui/portal/PixelLookPicker.tsx`, `WardrobeUnlockDialog.tsx`, `wardrobe-shop-state.ts` | Number signatures; 2x icon on the price chip, 1x on balance, price and balance-after lines. |
| `src/ui/characters/characters-state.ts`, `CharactersPage.tsx` | Number signatures (no icon, Admin). |
| `src/ui/TabBar.tsx`, `src/ui/portal/portal-state.ts`, `src/ui/portal/PortalTabs.tsx` | `iconNode` on `TabBarItem`; the Cookies tab shows the cookie sprite; `PORTAL_TAB_ICONS` excludes `points`. |
| Tests (see below) | Literal-string updates and new tests. |
| `work/tickets/SIM-190/impl-log.md` | This log. |

### Tests added / changed
- New: `src/ui/copy/cookies.test.ts` (1, 0, 2, -1, -3, 1,250, signed forms), `src/ui/copy/cookie-copy.test.ts` (templates at 1, 0, 2).
- `src/ui/copy/copy.test.ts` › no person-facing points, thanks or kudos words in copy (every string plus function outputs with sample args; allowlist "Thanks — report sent.").
- `src/ui/points/history-format.test.ts` (entryLabel, amountSpoken, granterText), `HistoryList.test.tsx` (member variant icons, reverse label, kudos row), `PointsTabView.test.tsx` (member card: two 32 px icons, browser note), `MemberPointsDialog.test.tsx` (no icon, no note), `RankingView.test.tsx`, `CrossOrgTotalView.test.tsx`, `GrantPointsDialog.test.tsx`, `PointsSettingsView.test.tsx`, `grant-form.test.ts`, `points-errors.test.ts`.
- `src/ui/kudos/*` (ThanksDialog summary text and icon, ThanksButton, SentKudosList, kudos-errors, thanks-form), `members/MembersView`, `checkin/RoomChat`, `checkin/WhosHere`, `seats/SeatDetailPanel` (new labels).
- `src/ui/missions/*` (MissionCard icon, MyClaimsView icon, ManageView keeps star, state/errors/form/dialog/view literals), `notifications/notifications-state.test.ts`.
- `src/ui/portal/*` (PortalTabs cookie tab, PixelLookPicker price chip, WardrobeUnlockDialog, wardrobe-shop-state), `characters/*`, `configurations/ConfigurationsView.test.tsx`, `AppShellView.test.tsx`.

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0, no errors.
- check:layers: `check-layers: 2082 files, no violations`.
- format:check: exit 0 (after `pnpm format`).
- test: `Test Files 815 passed | 1 skipped (816)`, `Tests 8320 passed | 7 skipped (8327)`.
- build: `pnpm build` exit 0.

### Out-of-plan files
None. `git diff --name-only` lists only `src/ui/**` and `work/tickets/SIM-190/**`.

### Follow-ups (noticed, not done)
- The manual `pnpm dev` walk at 390 px (My Portal > Cookies, Send a cookie dialog, ranking, shop with a 10,000 price, Configurations > Cookies, Admin member view; plan assumption 12: width of the "Send a cookie" text button in list rows) was not run in this environment. Ming or the reviewer should check it.
- `yourRank` line on the ranking puts the icon before the whole line ("Your rank: 12 · 40 cookies"), since the text is one copy string.
- `amountText` in `history-format.ts` is now unused outside its test; kept as the plan says.

### Scope self-check
- Could the diff be smaller? No: signature changes are forced by the plural rule and caught by `tsc`.
- Diff size: about +600 / -360 lines over about 75 files.
