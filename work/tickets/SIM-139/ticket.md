# SIM-139: Configurations → Theme page to set the org season

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | S |
| Areas | ui, ux |
| Gate | plan-approval |
| Depends on | SIM-136, SIM-137, SIM-138 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/316 |

## Goal
Give org Admins a page to turn a seasonal colour theme on or off for the whole org.

## Scope reference
`docs/spec-v1.md` §6 SHL-04 (Org setting), SHL-05 (Theme sub-entry); D146, D147 (answers OQ-101).

## Scope
- Admin page Configurations → Theme (clean UI kit, D52): season dropdown ("None" plus every season in the list), a
  light and dark preview of the chosen season's colours, Save.
- Save calls `PUT /api/org/settings`; on success the Admin's app applies the new season at once (SIM-137 controller
  and cache).

## Out of scope
- Storage/API (SIM-136), CSS/framework (SIM-137), nav (SIM-138); decorations; end date.

## Acceptance criteria
- [ ] The page shows the org's current season (or None) for an Admin; a Manager or User opening the URL sees the
  project's not-allowed handling, and the API still enforces it.
- [ ] Choosing a season shows a light and dark preview of its colours before saving.
- [ ] Save persists the choice, shows success, and the Admin's app switches to the new season (or off) at once; a
  failed save shows an error and keeps the previous value.
- [ ] Copy in `src/ui/copy/` (season names from the registry); UI test for load, preview and save.

## Technical notes
- Files: new page under `src/app/(app)/` at the path SIM-138 links to, `src/ui/theme/*` (or similar), `src/ui/copy/`.
- Depends on SIM-136 (API), SIM-137 (palette and controller) and SIM-138 (nav entry).

## Test plan
- Unit: page component render (current value, preview, save success/failure) with a mocked fetch.
- Manual: as Admin set Christmas then None in `pnpm dev`; check a second tab and a Manager account.

## Notes / answers from Ming
Gate `plan-approval`: P1 (policy `high-paths+P1`).

Plan approved (2026-12-06, batch 2026-12-06-2): Ming, in the `/run-batch` call ("Duyệt plan rồi mở PR") and the follow-up answer "Already approved, go on" (approve plans without a separate round; stop only if a plan is BLOCKED).

## Handoff
- 2026-12-06 — claude (/run-batch 2026-12-06-2) — PLANNING → BACKLOG (plan READY, approved). Consults saved; plan.md committed; predicted tier medium. Next: built on the session branch after the landing PR (tickets + plans) is merged; PRs one at a time in order SIM-136, SIM-137, SIM-138, SIM-139. Claim cleared while waiting.

### 2026-12-07 — claude — DONE
- Agent calls: 2 (implementer×1 96k, reviewer×1 64k; default models)
- Done: attempt 1 PASS; PR https://github.com/mmlabs-online/simap/pull/316 (real tier medium). `THEME_PAGE_READY` flipped; `/configurations/theme` added.
- In progress / next: Ming reviews and merges #316; then the batch is complete (`/run-batch --resume` closes it).
- Gotchas: no browser/second account here, so the manual `pnpm dev` and Manager checks are left for Ming; 2 pre-existing `scripts/ci-workflows.test.ts` failures on main.
