-- SIM-020.1: set by the Admin removal step (/removal) and cleared by /removed and by reactivation.
-- 'Removal pending' = removal_requested_at is not null and left_org_at is null. Expand-only.
alter table members add column removal_requested_at timestamptz null;
