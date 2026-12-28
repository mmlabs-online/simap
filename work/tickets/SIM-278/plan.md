# Plan — SIM-278: leave a member out of Top Hoa Hậu

Risk: **High** (SQL migration). Gate: Ming approves this plan.

## Decisions (defaults)
- DM-1 The mark covers both Top Hoa Hậu boards, weekly and event.
- DM-2 It stays until an Admin clears it (no end date).
- DM-3 The member is not notified and sees "Not ranked yet". Admins see the mark in the member's cookies dialog.
- DM-4 Cookies already received stay in the balance, so the member can still be on Top đại gia. To take cookies away, an
  Admin reverses the rows (PTS-03).
- DM-5 A switch in the app, not a list of emails in code: no personal data in the repository, no release for the next case.

## Files to create / modify
| File | Change | High path? |
|---|---|---|
| `db/migrations/<next>_members_earners_hidden.sql` | **New**, SQL below | **High** |
| `db/migrations/README.md`, `scripts/schema-check.mjs` | Entry with rollback note; column check | **High** / no |
| `src/server/points/ranking.ts` | `and not m.earners_hidden` in `EARNERS_SQL` and `EVENT_EARNERS_SQL` only | no |
| `src/server/points/earners-hidden.ts` | **New**: org-scoped update of one member plus the audit row, in one transaction | no |
| `src/server/points/history.ts` | `readMemberPoints` (Admin only) also returns `earnersHidden` | no |
| `src/app/api/admin/points/members/[id]/earners-hidden/route.ts` | **New** `PUT { hidden: boolean }`, tier admin | no |
| `src/lib/validate/points.ts` | Body validator | no |
| `src/ui/points/{MemberPointsDialog.tsx,points-member-api.ts}`, `src/ui/copy/points.ts` | Admin switch "Leave out of Top Hoa Hậu" with a hint | no |
| `docs/spec-v1.md`, `work/decisions.md` | PTS-05, PTS-08, §4 Member, SYS-03 audit action, decision row | no |

## Migration
```sql
set local lock_timeout = '5s';

alter table members add column earners_hidden boolean not null default false;
```
Expand-only: a constant default, no table rewrite and no backfill. The previous image ignores the column, so it would list
the member again after a rollback. Forward-only; a later migration may drop the column.

## API
`PUT /api/admin/points/members/{id}/earners-hidden` returns 200 `{ earnersHidden }`; 400 `invalid_request`; 404
`not_found` (unknown id or another org's member); 409 `points_off`. 401 and 403 come from the auth wrapper only (R7).

## Tests
- DB: both boards with a marked member (no rank gap, own row not ranked), clear again, the other three boards and the
  balance unchanged, other org 404, audit row, repeated value writes none, points off.
- Route: tier, validation. UI: the switch for Admins only, saving, an error. Schema check: column, default, not null.

## Rollout
Back up production, release, then an Admin turns the switch on for the two accounts. Nothing in the migration or the pull
request names them.

## Blocking questions
None; approval only.
