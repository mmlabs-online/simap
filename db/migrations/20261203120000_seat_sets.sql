-- SIM-104 (LAY-07 phase 2, D107): seat sets. Expand-only: a new table, a new nullable column, triggers, a backfill.
-- The migrator runs the file in one transaction.
set local lock_timeout = '5s';

create table seat_sets (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  name text not null,
  mode text not null,
  desk_key text null,
  chair_key text null,
  hidden boolean not null default false,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seat_sets_pkey primary key (id),
  constraint seat_sets_org_id_key unique (org_id, id),
  constraint seat_sets_name_check check (btrim(name) <> '' and char_length(name) <= 60),
  constraint seat_sets_mode_check check (mode in ('desk_chair', 'desk', 'chair')),
  constraint seat_sets_keys_check check (
    (desk_key is not null) = (mode <> 'chair') and (chair_key is not null) = (mode <> 'desk')
  ),
  constraint seat_sets_default_not_hidden_check check (not (is_default and hidden)),
  constraint seat_sets_desk_fkey foreign key (org_id, desk_key)
    references map_items (org_id, builtin_key) on delete restrict,
  constraint seat_sets_chair_fkey foreign key (org_id, chair_key)
    references map_items (org_id, builtin_key) on delete restrict
);

create unique index seat_sets_org_name_key on seat_sets (org_id, device_type_key(name));
create unique index seat_sets_org_default_key on seat_sets (org_id) where is_default;

alter table seats add column seat_set_id uuid null;
alter table seats add constraint seats_seat_set_fkey
  foreign key (org_id, seat_set_id) references seat_sets (org_id, id) on delete restrict;
create index seats_org_seat_set_idx on seats (org_id, seat_set_id);

-- One code path for the backfill and for new orgs. Idempotent.
create function seat_sets_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform map_items_seed(p_org);
  insert into seat_sets (org_id, name, mode, desk_key, chair_key, is_default)
    values (p_org, 'Standard', 'desk_chair', 'desk.single', 'chair.office', true)
    on conflict do nothing;
end
$$;

-- New orgs: every path that creates a member (first visit, invitations, sync, seeder, previous image).
create function members_seed_seat_sets() returns trigger language plpgsql as $$
begin
  perform seat_sets_seed(new.org_id);
  return null;
end
$$;

create trigger members_seed_seat_sets_trg after insert on members
  for each row execute function members_seed_seat_sets();

-- New seats without a set get the org's default (lookup only; an explicit set is never overwritten).
create function seats_default_seat_set() returns trigger language plpgsql as $$
begin
  select s.id into new.seat_set_id from seat_sets s where s.org_id = new.org_id and s.is_default;
  return new;
end
$$;

create trigger seats_default_seat_set_trg before insert on seats
  for each row when (new.seat_set_id is null) execute function seats_default_seat_set();

-- Backfill after the triggers exist, so inserts from the previous image during the rollout are covered.
select seat_sets_seed(o.org_id)
  from (select org_id from map_item_catalogs
        union select org_id from members
        union select org_id from seats) o;

update seats s set seat_set_id = d.id
  from seat_sets d
 where d.org_id = s.org_id and d.is_default and s.seat_set_id is null;
