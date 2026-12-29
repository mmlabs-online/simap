## Attempt 1 — 2026-12-29
Verdict: PASS

Reviewed commit 5a973176 against its merge base c60b9aeb (`origin/main` has since gained SIM-290).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2946 files
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 2793 files, no violations
- `pnpm test`: exit 0, 1097 files passed, 1 skipped; 11981 tests passed, 7 skipped
- `pnpm build`: exit 0; `pnpm check:dev-bundle`: no dev-token strings
- `pnpm test:db` (full, local Postgres): exit 0, 108 files, 1863 tests passed
- Extra: trial merge with `origin/main`: the only conflict is `work/backlog.md`. The layout, layout-ai, validate, copy,
  gaming, map-items and xidach route tests pass on the merged source (132 files, 1483 tests). Typecheck, build and
  test:db were not run on the merged source.

All figures match impl-log.md.

### Acceptance criteria
- [x] Off by default, Admin only, one audit row per change, any member reads. Evidence: `settings.db.test.ts` › defaults,
  save and audit, two saves in parallel, org scope; `xidach/settings/route.test.ts` › User GET 200, Manager and User PUT
  403 before any service call. Saving the same value, or "off" with no row, writes neither a row nor an audit row.
- [x] Second table refused with 422 `xidach_table_limit`; rooms may each have one. Evidence: `src/lib/validate/layout.ts:180`,
  inside the check shared by the route, the save under the room lock, the editor and the AI compiler; `layout.test.ts`,
  layout `route.test.ts`, `layout.db.test.ts` (refusal changes nothing; a room holding two saves with one removed),
  `place-tool.test.ts`.
- [x] Names the rooms or says none; disabled while points are off; says so during the event ranking. Evidence:
  `XidachSection.test.tsx`, `settings.db.test.ts` › tables, event; the twelve screenshots.
- [x] Hidden until SIM-286 to SIM-288 are on `main`. Evidence: `XIDACH_AVAILABLE = false` (`src/lib/xidach/settings.ts:3`);
  `GamingSettingsPage.tsx:47`; `GamingSettingsPage.test.tsx`; `settings.db.test.ts` › not available.
- [x] Keyboard, screen reader, 390 px. Evidence: `XidachSection.test.tsx` › labels; own Playwright run on `/dev/gaming` at
  1280 and 390 px: Tab goes link (if any), switch, Save; Space toggles; Enter on Save submits (not exercised by the
  implementer); a disabled switch and Save are skipped; `scrollWidth` equals the viewport; the form is named "Xì dách".

### Points judged on request
- **Nothing in production code can switch the game on.** The only write to `xidach_settings` in `src` outside tests is
  `saveXidachSettings`; its only caller is the PUT route, which passes four arguments (pinned by a test), so `available`
  is the constant. No migration, seed script or environment variable sets the row. Off → on is refused before any write.
  Limit of this guarantee: `readXidachEnabled` returns the stored value and does not look at the constant, so a row set
  to on by hand in the database would count as on.
- **Points off:** off → on gives 409 `points_off`, on → off is allowed; `not_allowed` comes first.
- **Org scope and disabled rooms:** every query goes through `orgQuery`; the room join is on `org_id` too. Users never
  receive disabled rooms (`visibleRoomSql`); Managers and Admins get them flagged.
- **AI generator:** it never offers the table (`brief.ts`), and its rule code maps to `limit`.
- **Screenshots:** all twelve opened, at both widths. No clipping or overflow; text and states match the plan.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. The one out-of-plan file, `src/ui/copy/no-literals.test.ts`, is justified: the copy rule refuses
diacritics, D255 keeps the game's name, and the exemption is limited to whole strings per file.

### Blockers from review agents
None at the time of this review; `security-review.md` does not exist yet (area `security` triggers it).

### Nits (do not block)
- `src/server/layout/resize.ts:94`: changing the size through the AI step of a room that already holds two tables
  answers 409 `layout_out_of_bounds`, which does not name the real cause. Read from the code, not run. Pet arenas behave
  the same, and only a room given two tables before this ticket is affected.

### Follow-ups (out of scope)
- SIM-288: set `XIDACH_AVAILABLE` to true, pass `false` explicitly in the "not available" DB test, and expect the section
  in `GamingSettingsPage.test.tsx`.
- For the PR: say that the screenshots come from the dev pages, and carry the plan's two "Ming verification after merge"
  items (the second table is refused in the editor; Gaming shows no Xì dách section yet).
