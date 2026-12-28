## Attempt 1 — 2026-12-28
Verdict: PASS

No `plan.md` (Gate none); reviewed against `ticket.md`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2756 files, no violations
- `pnpm test`, as two parallel shards (`vitest run --shard=1/2` and `2/2`) — both exit 0: 11782 passed, 7 skipped, 0 failed (6129 + 5653 passed)
- `contact-sheet.test.ts` and `routes-guarded.test.ts` — pass in the full run and when run again by name (with `MembersView.test.tsx`: 3 files, 49 tests passed). The earlier failures did not reproduce.
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no server or DB change)

### Acceptance criteria
- [x] Admin, cookies on: clicking a name, or Enter on it, opens that member's balance and history — evidence: `src/ui/members/MembersPage.tsx:113` sets the same `points` dialog state as the Cookies button (line 112), and `MemberPointsDialog` gets mode `admin`. Enter comes from the native `<button type="button">` (`src/ui/members/MembersView.tsx:259-268`). Result shown in `screenshots/member-cookies.png`. By code reading and screenshot; the reviewer did not repeat the browser check.
- [x] Managers, Users, and everyone while cookies are off see plain text — evidence: `MembersPage.tsx:46` (`adminPoints` = session, Admin tier and points gate on), otherwise `onNameClick` is undefined and the `<span>` renders (`MembersView.tsx:269-273`). The test covers the view with and without the prop; the tier condition is by code reading.
- [x] The row's Cookies button is unchanged — evidence: not in the diff; the SIM-277 test counts 4 "View cookies for" labels on 2 rows.
- [x] Keyboard-operable, labelled, long names truncated — evidence: native button; `aria-label` "View cookies for <name>" contains the visible name; `min-h-control` = 44px (`src/styles/tokens.css:117`); global `button:focus-visible` ring (`src/app/globals.css:359`). `min-w-0 truncate` and the `title` are kept inside the `max-w-64` cell. Truncation by code reading: no screenshot has a long name.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. The bulk grant condition is only renamed (`bulkAllowed` to `adminPoints`), same expression. Spec PTS-05 and the changelog match the behaviour. All changed files are in the ticket's scope.

### Blockers from review agents
None.

### Nits (do not block)
- On each Admin row two buttons now have the same accessible name and action (name and Cookies). Harmless, but one more tab stop per row.
- `docs/spec-v1.md:3075-3076`: uneven line wrap in the amended PTS-05 item.
- The Admin-only wiring in `MembersPage.tsx` has no automated test; `MembersPage` had none before this ticket either.

### Follow-ups (out of scope)
- `work/backlog.md` has no SIM-277 row on this branch; the board changes only on `main`.
