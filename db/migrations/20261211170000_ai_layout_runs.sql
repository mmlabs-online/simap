-- SIM-119.4 (LAY-08, D113-D116, D38): `ai_layout_runs` keeps one row per AI layout attempt that reached the model,
-- with its prompt and outcome (D115); `ai_layout_leases` is the D114 server check, one live lease per room.
-- Expand-only: two new tables; no existing table, column or constraint changes. The previous image ignores both.
-- No seed, backfill or trigger. Prompts are kept indefinitely like audit (D38); growth is bounded by Admin clicks and
-- a future purge needs a new migration. `room_id` and `actor_sub` have no FK (like `audit_log.entity_id`): runs outlive
-- a deleted room and a super-admin has no member row (D86). A stale lease of a deleted room expires by itself.
set local lock_timeout = '5s';

create table ai_layout_runs (
  org_id uuid not null,
  id uuid not null default gen_random_uuid(),
  room_id uuid not null,
  actor_sub uuid not null,
  step text not null,
  prompt text not null,
  provider text not null,
  model text not null,
  outcome text not null,
  reason text null,
  summary text null,
  created_at timestamptz not null default now(),
  constraint ai_layout_runs_pkey primary key (org_id, id),
  constraint ai_layout_runs_step_check check (step in ('size', 'layout')),
  constraint ai_layout_runs_prompt_check check (char_length(prompt) between 1 and 2000),
  constraint ai_layout_runs_provider_check check (provider in ('anthropic', 'gemini')),
  constraint ai_layout_runs_model_check check (model = btrim(model) and char_length(model) between 1 and 100),
  constraint ai_layout_runs_outcome_check check (outcome in ('ok', 'prompt_invalid', 'provider_error', 'bad_output')),
  constraint ai_layout_runs_reason_check check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 200)),
  constraint ai_layout_runs_summary_check check (summary is null or char_length(summary) between 1 and 200),
  constraint ai_layout_runs_refusal_check check (outcome = 'ok' or reason is not null),
  constraint ai_layout_runs_prompt_invalid_check check (outcome <> 'prompt_invalid' or step = 'size'),
  constraint ai_layout_runs_layout_summary_check check (step <> 'layout' or outcome <> 'ok' or summary is not null)
);

create index ai_layout_runs_org_room_created_idx on ai_layout_runs (org_id, room_id, created_at desc, id desc);

create table ai_layout_leases (
  org_id uuid not null,
  room_id uuid not null,
  lease_id uuid not null,
  actor_sub uuid not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint ai_layout_leases_pkey primary key (org_id, room_id),
  constraint ai_layout_leases_expiry_check check (expires_at > started_at)
);
