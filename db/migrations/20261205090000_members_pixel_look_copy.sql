-- GAME-020 (VIS-06 look storage, D143, R2): copy every remaining index look (members.pixel_look) into
-- members.pixel_look_v2 as references to the org's seeded rows (the mapping GAME-018 reads: indexLookKeys/v1Refs).
-- Non-destructive: pixel_look and members_pixel_look_check stay, so the previous image (it reads and writes
-- pixel_look) keeps working; GAME-020.1 removes them in a later release. Only rows with pixel_look_v2 null are written
-- (a stored v2 wins, as in GAME-018). Not a user edit: updated_at and the audit log are not touched.
-- members_pixel_look_copy records every row that had an index look (restore path; GAME-020.1's catch-up uses it to
-- tell an older image's later write from a member's reset). Any row left unconverted aborts the file, so nothing is
-- written and the previous image keeps running.
-- Rollback: the previous image works as is. To undo the copy: update members m set pixel_look_v2 =
-- c.pixel_look_v2_before from members_pixel_look_copy c where m.org_id = c.org_id and m.id = c.member_id;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- No app write can race the copy; reads go on. Plain MVCC reads of the option tables (no FOR UPDATE), so no lock
-- order conflict with the look save (catalog row, then member row).
lock table members in share row exclusive mode;

create table members_pixel_look_copy (
  org_id uuid not null,
  member_id uuid not null,
  pixel_look jsonb not null,
  pixel_look_v2_before jsonb null,
  pixel_look_v2_after jsonb null,
  copied_at timestamptz not null default now(),
  constraint members_pixel_look_copy_pkey primary key (org_id, member_id)
);

insert into members_pixel_look_copy (org_id, member_id, pixel_look, pixel_look_v2_before)
select org_id, id, pixel_look, pixel_look_v2 from members where pixel_look is not null
on conflict (org_id, member_id) do nothing;

update members m
   set pixel_look_v2 = jsonb_build_object(
         'skin', sk.id::text, 'hair', hc.id::text, 'style', hs.id::text,
         'shirt', sh.id::text, 'pants', pa.id::text)
  from character_colours sk, character_colours hc, character_colours sh, character_colours pa,
       character_hair_styles hs
 where m.pixel_look is not null and m.pixel_look_v2 is null
   and sk.org_id = m.org_id and sk.kind = 'skin'  and sk.builtin_key = 'skin.'  || (m.pixel_look ->> 'skin')
   and hc.org_id = m.org_id and hc.kind = 'hair'  and hc.builtin_key = 'hair.'  || (m.pixel_look ->> 'hair')
   and sh.org_id = m.org_id and sh.kind = 'shirt' and sh.builtin_key = 'shirt.' || (m.pixel_look ->> 'shirt')
   and pa.org_id = m.org_id and pa.kind = 'pants' and pa.builtin_key = 'pants.0'
   and hs.org_id = m.org_id and hs.style_key = (m.pixel_look ->> 'style')::smallint;

update members_pixel_look_copy c set pixel_look_v2_after = m.pixel_look_v2
  from members m
 where m.org_id = c.org_id and m.id = c.member_id and c.pixel_look_v2_after is null;

do $$
declare
  left_over bigint;
begin
  select count(*) into left_over from members where pixel_look is not null and pixel_look_v2 is null;
  if left_over > 0 then
    raise exception 'GAME-020: % index looks have no seeded rows to map to; nothing was copied', left_over;
  end if;
end $$;
