-- SIM-179 (NTF-02, D176): announcements schema. Expand-only: two new tables, one index and an append-only guard on the
-- new table only, so the previous image keeps working: it never reads them.
-- Rollback: forward-only (R2). To withdraw the feature a later migration drops both triggers, the function and both
-- tables. A future org purge must drop or disable the guard.

set local lock_timeout = '5s';

-- Announcements: one row per publish, never edited or deleted (D38); withdrawing sets withdrawn_by and withdrawn_at once.
--    Actor columns are Identity sub claims without a foreign key (like music_tracks.uploaded_by). NFC is an app validator
--    rule (like music_tracks.title); the checks below are a floor. The service sets published_at under the org lock.
create table announcements (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  request_id uuid not null,
  title text not null,
  version_label text null,
  body text not null,
  published_by uuid not null,
  published_at timestamptz not null default now(),
  withdrawn_by uuid null,
  withdrawn_at timestamptz null,
  constraint announcements_pkey primary key (id),
  constraint announcements_org_id_key unique (org_id, id),
  constraint announcements_org_request_key unique (org_id, request_id),
  constraint announcements_title_check check (btrim(title) = title and char_length(title) between 1 and 80),
  constraint announcements_version_label_check
    check (version_label is null or (btrim(version_label) = version_label and char_length(version_label) between 1 and 20)),
  constraint announcements_body_check check (btrim(body) = body and char_length(body) between 1 and 2000),
  constraint announcements_withdrawn_check check ((withdrawn_by is null) = (withdrawn_at is null))
);

create index announcements_org_published_idx on announcements (org_id, published_at desc, id desc);

-- Append-only guard: delete and truncate always raise; the only update allowed sets the withdrawn pair once.
create function announcements_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE'
    and old.withdrawn_at is null
    and new.withdrawn_at is not null
    and (new.id, new.org_id, new.request_id, new.title, new.version_label, new.body, new.published_by, new.published_at)
      is not distinct from
      (old.id, old.org_id, old.request_id, old.title, old.version_label, old.body, old.published_by, old.published_at)
  then
    return new;
  end if;
  raise exception 'announcements are append-only'
    using errcode = '55000', constraint = 'announcements_append_only';
end
$$;

create trigger announcements_append_only_trg before update or delete on announcements
  for each row execute function announcements_guard();

create trigger announcements_no_truncate_trg before truncate on announcements
  for each statement execute function announcements_guard();

-- Dismissals: one row per (org, announcement, account). Keyed by sub, not member, so the D86 grant (no member row) can
--    close it. A new announcement has no rows, which is the reset. Never read for authorization.
create table announcement_dismissals (
  org_id uuid not null,
  announcement_id uuid not null,
  sub uuid not null,
  dismissed_at timestamptz not null default now(),
  constraint announcement_dismissals_pkey primary key (org_id, announcement_id, sub),
  constraint announcement_dismissals_announcement_fkey foreign key (org_id, announcement_id)
    references announcements (org_id, id)
);
