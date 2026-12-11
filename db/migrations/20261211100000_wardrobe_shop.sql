-- SIM-175 (PTS-09, D160): wardrobe shop price and unlocks. Expand-only: one nullable column with a CHECK on
-- wardrobe_items, one new table and one index. The previous image ignores both: its wardrobe inserts and selects name
-- explicit columns, so price stays null (= free) and the table is never read.
-- Unlocks are kept forever: no cascade on any foreign key; items are never deleted (D136) and the ledger is
-- append-only. A future org purge must delete wardrobe_unlocks before points_ledger, members and wardrobe_items.
-- Rollback: forward-only; to undo, a later migration drops wardrobe_unlocks and then the column (nothing else
-- references them).
set local lock_timeout = '5s';

alter table wardrobe_items add column price integer null;
alter table wardrobe_items add constraint wardrobe_items_price_check
  check (price is null or price between 1 and 10000);

create table wardrobe_unlocks (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  item_id uuid not null,
  ledger_id uuid not null,
  unlocked_at timestamptz not null default now(),
  constraint wardrobe_unlocks_pkey primary key (id),
  constraint wardrobe_unlocks_org_id_key unique (org_id, id),
  constraint wardrobe_unlocks_org_member_item_key unique (org_id, member_id, item_id),
  constraint wardrobe_unlocks_org_ledger_key unique (org_id, ledger_id),
  constraint wardrobe_unlocks_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint wardrobe_unlocks_item_fkey foreign key (org_id, item_id) references wardrobe_items (org_id, id),
  constraint wardrobe_unlocks_ledger_fkey foreign key (org_id, ledger_id) references points_ledger (org_id, id)
);

create index wardrobe_unlocks_org_item_idx on wardrobe_unlocks (org_id, item_id);
