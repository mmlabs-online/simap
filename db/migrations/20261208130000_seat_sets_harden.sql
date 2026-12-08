-- SIM-121 (LAY-07 phase 2, D107, SIM-104 security review finding 2): the default seat set cannot be deleted or
-- un-defaulted, and the seed never re-creates it. Expand-only: one new function and trigger, a replaced function body
-- with the same signature, no table, column or constraint change.
set local lock_timeout = '5s';

-- Pre-check: fail the deploy before any change if an org has members or seat sets but no default set.
do $$
begin
  if exists (
    select 1 from (select org_id from seat_sets union select org_id from members) o
     where not exists (select 1 from seat_sets d where d.org_id = o.org_id and d.is_default)
  ) then
    raise exception 'SIM-121: an org has members or seat sets but no default seat set; fix the data first'
      using errcode = '55000';
  end if;
end $$;

-- The default set is never deleted, never loses its flag and never moves to another org.
create function seat_sets_guard_default() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.is_default then
      raise exception 'the default seat set cannot be deleted'
        using errcode = '55000', constraint = 'seat_sets_default_kept';
    end if;
    return old;
  end if;
  if old.is_default and (not new.is_default or new.org_id is distinct from old.org_id) then
    raise exception 'the default seat set cannot lose its default flag'
      using errcode = '55000', constraint = 'seat_sets_default_kept';
  end if;
  return new;
end
$$;

create trigger seat_sets_guard_default_trg before delete or update of is_default, org_id on seat_sets
  for each row execute function seat_sets_guard_default();

-- Seed Standard only when the org has no default. The conflict target is the partial default index only, so a clash on
-- seat_sets_org_name_key (a non-default "Standard") raises instead of being swallowed.
create or replace function seat_sets_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform map_items_seed(p_org);
  insert into seat_sets (org_id, name, mode, desk_key, chair_key, is_default)
    select p_org, 'Standard', 'desk_chair', 'desk.single', 'chair.office', true
     where not exists (select 1 from seat_sets where org_id = p_org and is_default)
    on conflict (org_id) where is_default do nothing;
end
$$;
