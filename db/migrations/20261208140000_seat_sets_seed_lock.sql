-- SIM-150 (LAY-07 phase 2, D107, SIM-121 security review): fix. Concurrent seeds of one org (catalog present, no default yet) could fail with 23505 on seat_sets_org_name_key; the seed now serializes per org.
-- Expand-only: same signature, no table change.
set local lock_timeout = '5s';

create or replace function seat_sets_seed(p_org uuid) returns void language plpgsql as $$
begin
  -- Per-org, transaction-scoped: concurrent seeds of one org run one after the other; other orgs never wait.
  perform pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text));
  perform map_items_seed(p_org);
  insert into seat_sets (org_id, name, mode, desk_key, chair_key, is_default)
    select p_org, 'Standard', 'desk_chair', 'desk.single', 'chair.office', true
     where not exists (select 1 from seat_sets where org_id = p_org and is_default)
    on conflict (org_id) where is_default do nothing;
end
$$;
