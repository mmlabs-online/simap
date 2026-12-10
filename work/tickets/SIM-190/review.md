## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm typecheck`: exit 0 ("Types generated successfully", tsc clean).
- `pnpm check:layers`: exit 0, "check-layers: 2082 files, no violations".
- `pnpm format:check`: exit 0, "All matched files use the correct format." (2190 files).
- `pnpm test`: exit 0, "Test Files 815 passed | 1 skipped (816)", "Tests 8320 passed | 7 skipped (8327)". This matches impl-log.
- `pnpm build`: exit 0, route table printed.

### Acceptance criteria
- [x] No person-facing "point(s)" for the currency remains in `src/ui/copy/`, and the tests cover singular and plural including 0 and negatives. Evidence:
  - `grep -rniE "\bpoints?\b|thank|\bkudos\b" src/ui/copy --include='*.ts' --exclude='*.test.ts'` finds only object keys (`shell.ts:73`, `configurations.ts:12`, `portal.ts:13,16`, `points.ts:16,44,45,121`, `ranking.ts:15`), a doc comment (`kudos.ts:3`) and the allowlisted `report.ts:87` "Thanks — report sent.".
  - `src/ui/copy/copy.test.ts:60` › "no person-facing points, thanks or kudos words in copy" passes.
  - Guard coverage: the glob `["./*.ts", "!./*.test.ts"]` sees all 43 non-test copy modules (the directory is flat; 48 files minus 5 tests). I ran a scratch probe (outside the repo) with the same glob and the same sample args. It found 515 copy functions. Only 3 give no output with the sample args: `requestsCopy.decision.rivalsLine`, `roomlayoutCopy.editor.warnings.unreachable` and `roomlayoutCopy.editor.warnings.hiddenSets`. None of these is currency copy, and the grep above covers them anyway.
  - Plural tests: `src/ui/copy/cookies.test.ts` covers 1, 0, 2, −1, −3, 1,250, −1,250 and the signed forms. `src/ui/copy/cookie-copy.test.ts` covers the templates, including `missionsCopy.card.reward(-3)` at line 75. Both pass.
- [x] The kudos action reads "Send a cookie", the tab reads "Cookies", and notifications say cookies. Evidence:
  - Copy: `kudos.ts:5,7`, `portal.ts:13`, `notifications.ts:76-85`.
  - Kudos tests: `ThanksButton.test.tsx:10-18` (">Send a cookie</button>", aria-label "Send a cookie to Lan") and `ThanksDialog.test.tsx:36`.
  - Tab test: `PortalTabs.test.tsx:33-34` (">Cookies<").
  - Notification tests: `notifications-state.test.ts:291,296,336-339` ("20 cookies were taken back.", "Lan sent you a cookie: +5 cookies.") and `cookie-copy.test.ts:18-32` (singular "1 cookie was taken back.").
- [x] The cookie card shows the browser-cookie note, and the icon sits next to amounts on member screens only. Evidence:
  - Member-only gating:
    - `PointsCard.tsx:29,36,45` gates the 2x icons and `browserNote` on `variant="member"`.
    - `HistoryList.tsx:106` gates the 1x icon the same way.
    - The `member` variant is passed only at `PointsTabView.tsx:43,51`. `MemberPointsDialog` uses the default `admin` variant.
  - Icons on member screens:
    - `RankingView.tsx:108,120`
    - `ThanksDialog.tsx:74`
    - `PortalTabs.tsx:22`
    - `PixelLookPicker.tsx:167,281`
    - `WardrobeUnlockDialog`
    - `MissionCard.tsx:61`
    - `MyClaimsView`
    - `CrossOrgTotalView`
  - `CookieIcon` is used in no other file. `grep -rln CookieIcon src/ui src/app` lists only the files above.
  - Tests:
    - `PointsTabView.test.tsx:45` (note plus two 2x icons)
    - `MemberPointsDialog.test.tsx:88` (no icon, no note)
    - `HistoryList.test.tsx:117-125`
    - `PortalTabs.test.tsx:44` (no star)
    - `ManageView.test.tsx:35`, `GrantPointsDialog.test.tsx:38` and `AppShellView.test.tsx:653` (no `cookie.png`)
  - The icon is decorative: `CookieIcon.tsx` sets `alt=""` and `aria-hidden`, and it is never inside an aria-label.
- [x] No code identifier, route, error code or DB name changes. Evidence:
  - `git diff --name-only origin/main...HEAD` shows only `src/ui/**` and `work/tickets/SIM-190/**`.
  - Unchanged: the `api.ts` error keys (only messages changed), the `pointsCopy`/`kudosCopy`/`rankingCopy.points` names, the `sources.*` keys, `PortalTab` `"points"` (`?tab=points`) and the `points-off` action kinds.

### SIM-192 keys (hotspot check)
- `rules.pointsLabel` is kept (`points.ts:24`; the value is now "Cookies").
- `rules.checkinEarly.label/hint` are unchanged (`points.ts:25-28`, not in the diff).
- `sources.checkin` and `sources.checkin_early` are kept (`points.ts:116-117`).
- `history.otherSource` is kept (`points.ts:97`).
- The `sourceLabel(source: PointsSource): string` signature is unchanged (`history-format.ts:32`). The new `entryLabel` (`history-format.ts:47`) is additive.

### Scope (R4)
Every changed non-test file is in the plan's Files list (`TabBar.tsx`, the copy modules, the points/kudos/missions/portal/characters components and state files). No out-of-plan files and no High path.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: check:layers is green. `cookies.ts` imports nothing, and `history-format.ts` imports `../copy/cookies` (ui to ui).
- D36: every new word is in `src/ui/copy/`, including `tab.browserNote` and `history.cookieFrom`. Components add only the icon node.
- R5: the new helper and the guard have tests, and the icon placement has view tests.
- R2, R3, R6 and R7: not touched.

### Blockers from review agents
None.

### Nits (do not block)
- Two code comments still say "points":
  - `src/ui/missions/missions-state.ts:143` (`/** "+150 points" … */`)
  - `src/ui/members/MembersView.tsx:59` (`e.g. "Granted 20 points to Lan."`)
  Both are comments only, not copy.
- `amountText` in `history-format.ts` is now used only by its test (impl-log notes this; the plan keeps it).
- The `yourRank` line puts the icon before the whole "Your rank: 12 · 40 cookies" string (`RankingView.tsx:120`), not right next to the amount.

### Ming verification after merge
- At 1x and 2x on a real phone at 390 px, check how the cookie sprite sits beside the amounts. Check:
  - the wording in the Send a cookie dialog;
  - the shop, including a 10,000 price;
  - the width of the "Send a cookie" text button in list rows (plan assumption 12).
- The implementer did not do the `pnpm dev` walk (impl-log Follow-ups), so this check covers it.

### Follow-ups (out of scope)
- Remove `amountText` once SIM-192 no longer needs it.
