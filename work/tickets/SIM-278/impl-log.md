# Implementation log — SIM-278

## Files
- `db/migrations/20261228110000_members_earners_hidden.sql` (new, the SQL of the plan), `db/migrations/README.md`, `scripts/schema-check.mjs` (column check).
- `src/server/points/ranking.ts`: `EARNERS_FILTER` on the two Top Hoa Hậu queries only.
- `src/server/points/earners-hidden.ts` (new): set or clear the mark, one audit row `points.earners_hidden` per change.
- `src/server/points/history.ts`: `readMemberPoints` returns `earnersHidden` (Admin route only).
- `src/app/api/admin/points/members/[id]/earners-hidden/route.ts` (new, `PUT`, tier admin), `src/lib/validate/points.ts`.
- `src/ui/points/{MemberPointsDialog.tsx,points-member-api.ts}`, `src/ui/copy/points.ts`: the Admin switch.
- Tests: `ranking.db.test.ts`, `admin-points-routes.test.ts`, `points-member-api.test.ts`, `MemberPointsDialog.test.tsx`.
- `docs/spec-v1.md` (§4 Member, PTS-05, PTS-08), `work/decisions.md` (D253).

## Deviations
None.

## Checks (throwaway Postgres 16)
- `format:check`, `typecheck`, `check:layers`, `build`, `schema:check`, `migrate:smoke`: pass. `pnpm test:db`: 1833 passed.
- `pnpm test`: 11783 passed, 7 skipped, 1 failed (`no-literals.test.ts`: the board title was written in `copy/points.ts`).
  Fixed by taking the title from `copy/ranking.ts`; `src/ui/{copy,points,members}` were run again: 408 passed.
- Screenshot: `leave-out-switch.png` (temporary demo page, not committed; demo data).

## After review
Reviewer and security review: PASS. The reviewer's full unit run after the copy fix: 11784 passed, 7 skipped. SYS-03 in the spec now lists the Top Hoa Hậu mark. Nits left open: no audit label for `points.earners_hidden` (like the other `points.*` actions), no test of the `saveHidden` container function.
