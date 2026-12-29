## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2990 files
- `pnpm typecheck && pnpm check:layers`: exit 0; `2834 files, no violations`
- `pnpm test`: exit 0; 1108 files passed, 1 skipped; 12068 tests passed, 7 skipped
- `pnpm build`: exit 0, `/api/tug/settings` listed; `pnpm check:dev-bundle`: exit 0
- `pnpm test:db` (local throwaway, port 5433): exit 0; 113 files, 1969 tests passed

All counts match impl-log.md.

### Acceptance criteria
- [x] 10 machines per room, the 11th refused with 422 — evidence: `src/lib/validate/layout.ts:185`, in the check shared by the
  route parse, the save under the room lock (`src/server/layout/save.ts:175`), the editor and the AI draft
  (`ai-draft.ts:106`). `save.ts:228` is the only production writer of `layout_fixtures`; an applied AI draft goes through
  the same PUT. Tests: `layout.test.ts`, `place-tool.test.ts`, layout `route.test.ts`, `layout.db.test.ts`.
  A room already over 10: all machines are read (`resolve-layout.test.ts`), deleting works, and it saves at 10 (DB test).
- [x] Admin changes, any member reads, one audit row with old and new — evidence: `tug/settings/route.test.ts` (User GET 200,
  Manager and User PUT 403 before any service call); `settings.db.test.ts` › save and audit, two saves in parallel (one
  audit row for two concurrent "on" saves), org scope.
- [x] Rooms with counts, or none placed — evidence: `settings.db.test.ts` › machines; `TugSection.test.tsx` › rooms;
  screenshots `on`, `no-machine`, `closed`.
- [x] Points off and event ranking — evidence: `TugSection.test.tsx`; screenshots `points-off`, `event`.
- [x] Fee and rewards shown, not editable — evidence: `copy/tug.ts` uses `TUG_FEE`, `TugSection.tsx` maps `TUG_OPPONENTS`; no
  amount is retyped in product code. The test finds one input, the switch.
- [x] Hidden until SIM-296; keyboard; 390 px — evidence: `GamingSettingsPage.tsx:50` and its test, plus the browser check below.
- [x] Switching on refused with 409 `not_allowed`, off always works — evidence: `settings.db.test.ts` › not available (default
  flag, points on and off; a stored "on" can be turned off); `route.test.ts` › the route never passes `available`.

### Extra check: the real containers in a browser
The demo's save does nothing and no committed test runs the container, so the reviewer bundled the real `TugSettings`,
`XidachSettings` and `GamingSettingsPage` with a fake `apiFetch` (scratch files only, Chromium, 390 px).
- Tug-of-war: Tab, Space, Tab, then Enter or Space on Save sends exactly one `PUT {"enabled":false}`, also with a second Enter
  while saving. "Tug-of-war settings saved." appears. A 409 shows its message and keeps the draft. No reload, no page
  error, `scrollWidth` 390.
- Xì dách: the same results in all three cases. `xidach-state.test.ts` and `xidach-api.test.ts` are unchanged and pass; the
  diff of both modules is types and the extracted path and reader only.
- The real Gaming page as Admin requests only `/api/lottery/settings` and `/api/pet-battles/settings` and shows no
  tug-of-war text.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. No High path changed. Every changed file is in the plan.

### Blockers from review agents
None: `security-review.md` has no 🔴 or 🟡 finding.

### Ming verification after merge
- In a room's layout, ten tug-of-war machines can be placed; the eleventh is refused with "A room can have at most 10 tug-of-war machines."
- Configurations → Gaming shows no Tug-of-war section yet (expected until SIM-296).

### Nits (do not block)
- `src/ui/copy/api.ts` and `roomlayout.ts` type "10" instead of using `TUG_MACHINES_PER_ROOM`; a changed limit would leave the text wrong.
- At 390 px a room's count can break inside the brackets: "C401 (1 / machine)".
- `machines-room-1280.png` is the art page, so it shows several machines but not a room saved through the editor. The PR body should say so.

### Follow-ups (out of scope)
- SIM-296: keyboard saving is covered by this one-off check, not by a committed test. Repeat it on the real page when the section is shown.
- SIM-293 and SIM-296: see the plan's Assumptions.
