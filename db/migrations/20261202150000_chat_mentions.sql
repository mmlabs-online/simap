-- SIM-101 (PRE-08, D106): chat mentions. Expand-only; the previous image ignores the table.
alter table chat_message add constraint chat_message_org_id_key unique (org_id, id);

create table chat_message_mention (
  org_id uuid not null,
  message_id bigint not null,
  member_id uuid not null,
  start_cp integer not null,
  end_cp integer not null,
  constraint chat_message_mention_pkey primary key (org_id, message_id, start_cp),
  constraint chat_message_mention_message_fkey foreign key (org_id, message_id)
    references chat_message (org_id, id) on delete cascade,
  constraint chat_message_mention_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_message_mention_range_check check (start_cp >= 0 and end_cp >= start_cp + 2 and end_cp <= 500)
);
