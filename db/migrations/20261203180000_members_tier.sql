-- SIM-093.6 (D127): role snapshot used only to choose notification recipients (NTF-01 work waiting, D126); never read
-- for authorization (R6). Stamped from the member's own token on GET /api/me, refreshed from Identity org_roles on
-- member sync. Nullable, no default, no backfill (null = not a recipient). Expand-only: the previous image never reads it.
alter table members add column tier text null;
alter table members add constraint members_tier_check check (tier in ('user', 'manager', 'admin'));
