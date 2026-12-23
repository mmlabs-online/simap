# Consult: database-optimizer (condensed by the orchestrator, not verbatim)
- Migration after `20261223130000`: `alter table points_settings add column event_ranking_on boolean not null default false;` No backfill, check or index. README entry; extend the defaults check in `scripts/schema-check.mjs`.
- Previous image keeps the value: it inserts `(org_id)` on conflict do nothing, then updates only its own columns.
- `eventRankingOn` optional in the settings PUT; an absent key keeps the stored value; the existing diff audits it.
- Event earners: `EARNERS_SQL` with an open end: `l.source <> 'purchase'`, `l.earn_month >= '2026-12-01'`, `coalesce(o.created_at, l.created_at) >= start`. Keep `least(sum(...), 2147483647)::int`, `MEMBER_FILTER`, `SELECT`.
- Event richest: same shape with `EARNING_SOURCES` minus `reversal` in both arms (with `reversal` in the first arm, every reversal would count). Build the list from the constant, like `SPEND_SQL`.
- No new index: `points_ledger_org_month_member_idx` serves the range on `earn_month`; `o` uses `points_ledger_org_id_key`.
- Tests: 2026-12-23T16:59:59.999Z out, 17:00:00Z in; a later reversal of a pre-start row changes nothing.
- Risks: a rollback shows the normal boards; new client to old server with the key gets 400; `created_at` is write time, not work date; boards are empty before the start.
