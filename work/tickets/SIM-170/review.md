Verdict: REWORK
## Attempt 1 — slice A — 2026-12-09

Scope of this review: slice A only (plan "Split proposal" → Slice A: Approach 1–5, 7, the member part of 8, and 11;
Open and My claims tabs, Manage hidden by `MANAGE_TAB_READY = false`). Slice B (manage, create, edit, close: AC 2
except the waiting line) and slice C (bulk decide: AC 3, decide codes of AC 4) are not built and are not judged here.
Reviewed at HEAD 7cc10ca3 on `ticket/SIM-170`, diff `origin/main...HEAD`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "check-layers: 1956 files, no violations".
- `pnpm test` — exit 0, "Test Files 766 passed | 1 skipped (767)", "Tests 7796 passed | 7 skipped (7803)". Matches impl-log.
- `pnpm build` — exit 0; route list includes `ƒ /missions` and the eight `/api/missions*` routes.
- `pnpm test:db` — not applicable (no server or SQL change).

### Acceptance criteria (slice A part)
- [ ] AC 1 — member opens the link, Done, sees Pending; withdraw. Evidence: `MissionCard.test.tsx` › "link: anchor with target=_blank, rel, host…", › "not claimed: Done button and the hint…", › "pending: Pending chip with icon and a Withdraw button", › "decided claim: status only, no Done again"; `missions-state.test.ts` › claimControl cases incl. the UTC+7 today edge; `missions-api.test.ts` › "close: POST without body; claim: POST, 201 { claim }; withdraw: DELETE /claims/mine"; `MyClaimsView.test.tsx` › "withdrawn claim shows Withdrawn, no Withdraw button". Happy path met. Manual `pnpm dev` walk-through (Approach 12) not run (impl-log follow-up). Refusal path partly fails, see Issue 1.
- [ ] AC 4 (member codes and nav) — nav: `nav.test.ts` › "missions nav entry (PTS-06)" (3 cases), `AppShellView.test.tsx` › "pointsOn: a /missions link…"; `AppShell.tsx:32` reads `usePointsGate().on`, which is false for `unknown` (`points-gate-state.ts:11`), so the entry is hidden while unknown or off. Met. Refusal codes: mapped and tested in `missions-errors.test.ts`, but the mapped text is not shown for `mission_closed` on a closed mission and `not_found` in the Open tab — FAILED, see Issue 1.
- [x] AC 5 (these views) — headings h1 (`MissionsView.tsx`) / sr-only h2 per panel / h3 per card; status chips are icon + text (`statusLabel`, `Pill`), reasons and "Your mission" are text; tabs use `TabBar`; Show more has `aria-expanded`; link accessible name includes "(opens in a new tab)"; 390 px: cards one column, `flex-wrap` rows, `min-w-0`, `break-words` / `break-all` on title and host. Evidence: `MissionsView.test.tsx`, `MissionCard.test.tsx`, code read. No visual run (no screenshots in the plan for slice A).
- [x] AC 2 (waiting line on Open only) — `MissionsView.test.tsx` › "manager with waiting 3: the line and the Manage tab count…", › "waiting 0 or null -> no line"; `missions-api.test.ts` reads `waiting` number and null.
- [x] SIM-169 security follow-up (links) — `MissionCard.tsx:88-104`: the link renders only as `<a href target="_blank" rel="noopener noreferrer">`, visible "Open link" + "on <host>", sr-only new-tab note; `linkHost()` (`missions-state.ts:122-130`) accepts only `https:` with a hostname, otherwise no anchor and no text. Tested: `MissionCard.test.tsx` › "a link that is not https is never rendered, not even as text", `missions-state.test.ts` › "linkHost…".
- Contract: `missions-api.ts` readers match the merged SIM-169 code (`src/lib/points/missions.ts`; `listMissions` returns `{ items, nextCursor, waiting }`, claim and withdraw return `{ claim: MyClaim }` from `readClaim`, `src/server/points/missions.ts:400-421`).

### Issues
#### Issue 1 — 🔴 blocker — correctness / AC 4 (refusal message lost)
- **Where**: `src/ui/missions/OpenMissionsTab.tsx:52-56` (with `:87-97`).
- **Expected**: a refused Done or Withdraw always shows its mapped text (plan Approach 8: "On reload actions it refreshes and shows the text"; AC 4 "Every refusal code shows a clear message").
- **Actual**: for a `reload` action the text is stored in `errors[item.id]` and the list is refreshed. The open list contains only `status = 'open'` missions (`src/server/points/missions-sql.ts:115`), so after a `mission_closed` caused by a closed mission, or a `not_found`, the card is no longer in `list.items`, the `MissionCard` unmounts and the text ("This mission is closed, full or past its due date. The list was refreshed." / "This mission is no longer available.") is never shown. `live` was cleared to "" at `:42`, so screen readers get nothing either, and focus falls to the body because the clicked button is removed.
- **Fix instruction**: in `act`, for `action.kind === "reload"` also put `action.text` in a tab-level message that survives the refresh: a visible `role="alert"` line rendered above the list in `OpenMissionsTab` (cleared on the next action), not only the per-card `errors` map. Keep the per-card text for cards that stay (full, past due, `already_claimed`). Add a test that proves it, e.g. extract the outcome logic to a pure helper in `missions-state.ts` / `missions-errors.ts` (given the action and whether the id is still in the refreshed items → where the text goes) or a markup test of the tab-level line. Copy stays in `copy/missions.ts`.

### Rules (CLAUDE.md)
- R1: no violations (`pnpm check:layers` green; page imports `@/ui` only; `src/ui/missions/**` imports `@/lib/*` and `src/ui/**`).
- D36: all new user-facing text in `src/ui/copy/missions.ts` and `shell.ts` (`nav.missions`); `pointsCopy.tab.notEvaluated` and `apiErrorMessage` reused.
- R3, R6, R7: not touched (UI only; no server change).
- R4: two out-of-plan files (`MissionListFrame.tsx`, `fixtures.ts`) are justified in impl-log; accepted. No High path changed.
- R5: checks green; new logic has tests, except the gap in Issue 1.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `OpenMissionsTab.tsx:65` adds a second `role="status"` region next to `MissionListFrame`'s "Showing n missions" status; one polite region per surface would be cleaner.
- `MissionCard.tsx:76-83`: the Show more button could carry `aria-controls` pointing at the description paragraph.
- `MissionsLoaded` (`MissionsPage.tsx:36`) calls `GET /api/missions` while the gate is still `unknown` or `off`; harmless (a `points_off` answer only calls `markOff`), but it is one extra call when points are off.

### Follow-ups (out of scope)
- If slice A ships as its own PR before slice B, a Manager sees "N claims are waiting for your decision" with no Manage tab to act on it; either keep slices in one merge (as the plan says) or hide the line while `MANAGE_TAB_READY` is false.
- Run the `pnpm dev` walk-through (Approach 12) and a 390 px look once slices B and C land.

Verdict: PASS
## Attempt 2 — slice A — 2026-12-09

Scope: slice A only, as in attempt 1. Slices B and C are not built and are not judged. Reviewed at HEAD 71978c74,
rework diff `4f0cd40b..HEAD` (src: `MissionCard.tsx`, `MissionNotice.tsx` (new), `MissionNotice.test.tsx` (new),
`MyClaimsView.tsx`, `OpenMissionsTab.tsx`, `missions-errors.ts`, `missions-errors.test.ts`).

### Checks (run by reviewer)
- `pnpm format:check`, `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "check-layers: 1958 files, no violations".
- `pnpm test` — exit 0, "Test Files 767 passed | 1 skipped (768)", "Tests 7800 passed | 7 skipped (7807)" (+4 tests vs attempt 1).
- `pnpm build` — exit 0, "Compiled successfully"; `ƒ /missions` and the eight `/api/missions*` routes listed.
- `pnpm test:db` — not applicable (no server or SQL change).

### Attempt 1 Issue 1 (refusal message lost) — fixed
- `missions-errors.ts:49-60` `refusalPlacement()`: a `reload` text goes to the tab-level notice, an `inline` text to its
  card. Tested: `missions-errors.test.ts` › "a reload text goes to the tab-level notice only…" (`mission_closed`,
  `not_found`, `claim_not_pending`), › "an inline text stays on its card".
- `MissionNotice.tsx`: visible `<p role="alert" tabIndex={-1}>`, focused in an effect when the text appears or changes,
  nothing when null. Tested: `MissionNotice.test.tsx` › "renders a focusable role=alert line, nothing when null".
- Open tab: `OpenMissionsTab.tsx` keeps `notice` in tab state, rendered above `MissionListFrame`, so it survives the
  refresh even when the card leaves `list.items`; `setNotice(null)` at the start of each action (cleared on next action).
- My claims: same pattern (`MyClaimsTab` state + `setNotice(null)` per withdraw; `MyClaimsView` renders the notice above
  the frame). Tested: `MissionNotice.test.tsx` › "My claims shows the notice above the list even when the list is empty".
- Copy unchanged and still from `copy/missions.ts` / `apiErrorMessage` (D36).

### Nits from attempt 1
- One polite region on the Open tab: the separate sr-only `role="status"` is gone; the success text (`live`) is now
  the frame's `liveText`, falling back to "Showing n missions". Done.
- `aria-controls` on Show more pointing at the description (`useId`). Done.
- Extra `GET /api/missions` while the gate is unknown/off: not done, recorded in impl-log as a follow-up. Accepted.

### Acceptance criteria (slice A part)
- [x] AC 1 — happy path as in attempt 1; refusal path now shows its text (above).
- [x] AC 4 (member codes and nav) — nav as in attempt 1; every member refusal code now shows its mapped text, inline or
  in the notice.
- [x] AC 5 (these views) — as in attempt 1, plus the alert line and `aria-controls`.
- [x] AC 2 (waiting line on Open only) — unchanged.
- [x] SIM-169 links follow-up — unchanged.

### Scope and rules
- R4: the one new file `MissionNotice.tsx` (+ its test) is named in impl-log Rework 1 and is the fix the review asked
  for; no other new files, no High path. R1: green. R3/R6/R7: not touched. R5: checks green, new logic tested.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- Clearing the notice on the next action and keeping it after the refresh are hook-state behaviour shown only by code
  read (no hook test); the pure placement and the markup are tested.
- A reload refusal on a card that stays in the list (full, past due, `already_claimed`) now shows only in the top
  notice, not on the card; acceptable since the notice takes focus, but the card no longer says which mission.

### Follow-ups (out of scope)
- From attempt 1: hide the waiting line while `MANAGE_TAB_READY` is false if slice A ships alone; `pnpm dev`
  walk-through and 390 px look after slices B and C; skip the open-list fetch while the gate is unknown/off.
