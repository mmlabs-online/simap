-- SIM-081 (PRE-08, D92): room chat. Expand-only. Ids are bigint identity (not uuid) because the spec needs ids ordered
-- by creation for the after/before cursors; the server serialises writes per room so ids commit in order.
-- Room FKs cascade (deleting a room deletes its messages and read states, ROO-01); the author/member FKs have no
-- cascade (members are never deleted). Never read by exports, search or the dashboard (D78/D92).
create sequence chat_message_del_seq as bigint;   -- deletion order, read by the poll (SIM-081.2)

create table chat_message (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  room_id uuid not null,
  author_id uuid not null,
  body text not null,                 -- '' once deleted
  created_at timestamptz not null default now(),
  deleted_at timestamptz null,
  deleted_by text null,               -- actor sub (super-admin has no member row), like audit_log.actor_sub
  del_seq bigint null,                -- nextval('chat_message_del_seq') at delete time
  constraint chat_message_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade,
  constraint chat_message_author_fkey foreign key (org_id, author_id) references members (org_id, id),
  constraint chat_message_body_check check (
    (deleted_at is null and char_length(body) between 1 and 500) or (deleted_at is not null and body = '')),
  constraint chat_message_deleted_check check (
    (deleted_at is null) = (deleted_by is null) and (deleted_at is null) = (del_seq is null))
);
create index chat_message_room_idx on chat_message (org_id, room_id, id);
create index chat_message_author_time_idx on chat_message (org_id, author_id, created_at);
create index chat_message_room_del_idx on chat_message (org_id, room_id, del_seq) where del_seq is not null;

create table chat_read (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  room_id uuid not null,
  last_read_id bigint not null,       -- plain value, not a FK (messages expire)
  updated_at timestamptz not null default now(),
  constraint chat_read_org_member_room_key unique (org_id, member_id, room_id),
  constraint chat_read_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_read_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade,
  constraint chat_read_last_read_check check (last_read_id > 0)
);
create index chat_read_room_idx on chat_read (org_id, room_id);
