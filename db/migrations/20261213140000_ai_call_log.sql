-- SIM-205 (LAY-08, D201): `ai_call_log` counts the AI provider probes of an org (model listing, test connection, size
-- check) for the per-org limits (10/min models+test, 30/hour size). One row per accepted call; no actor, no key, no prompt.
-- Expand-only: one new table; no existing table, column or constraint changes. The previous image ignores it.
-- No seed, backfill or trigger. Rows older than 1 day are deleted by the insert path itself (same org, same transaction).
-- No FK on org_id (like `ai_layout_runs`).
set local lock_timeout = '5s';

create table ai_call_log (
  org_id uuid not null,
  id uuid not null default gen_random_uuid(),
  op text not null,
  created_at timestamptz not null default now(),
  constraint ai_call_log_pkey primary key (org_id, id),
  constraint ai_call_log_op_check check (op in ('models', 'test', 'size'))
);

create index ai_call_log_org_op_created_idx on ai_call_log (org_id, op, created_at);
