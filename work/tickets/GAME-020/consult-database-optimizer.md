# Consult — database-optimizer (GAME-020)

GAME-020 consult (db / deploy ordering). Read-only. I read the ticket, the GAME-013 and GAME-017 migrations, the migrations README, the GAME-018 plan, and the current readers and writers of `pixel_look`.

## Findings

1. **Dropping `pixel_look` breaks the GAME-018 image, not only the pre-track image.**
   - The GAME-018 code still selects and writes `pixel_look` in all of these places:
     - `/home/user/simap/src/server/layout/layout.ts:89,244,251`
     - `/home/user/simap/src/server/members/look.ts:57,86,93,147` (the v2 save, `getOwnLook`, `resetOwnLook`)
     - `/home/user/simap/src/server/members/pixel-look.ts:23,48` (the legacy route)
     - `/home/user/simap/src/server/chat/sql.ts:8`, `chat.ts:52,67`, `mentionable.ts:14,34,48`
     - `/home/user/simap/src/ui/checkin/useMyCharacter.ts`, via `/api/me/pixel-look`
   - GAME-018 Assumption 8 deliberately left chat, presence, check-in, welcome card, `useMyCharacter` and whos-here on `pixel_look` as a follow-up. GAME-020 therefore has to move those readers to v2 itself. That is more than "S", because they need the option rows resolved (`characterOfStored`) instead of the index look.
   - The migrator runs before the new image starts, so the previous image runs against the already-dropped column. Every map, chat and portal query then fails with SQLSTATE 42703 until the new image is up. A rollback to the GAME-018 image would stay broken.
   - README rule: "every prefix of the sequence must work with the previous app image". A single PR that carries both the code change and the drop therefore violates R2.

2. **The production image today is not GAME-018.** Prod runs the pre-track image, which also uses `pixel_look`. GAME-013, GAME-017, GAME-018 and GAME-020 all reach `main` when the track merges. The migrator applies every pending file in one run, so GAME-020's drop would run in the same deploy as GAME-013's expand. That breaks AC1 ("only after GAME-018 is deployed").

3. **Migration filename order does not enforce release order.** A later timestamp only sorts after 20261204200000. The migrator applies whatever is unapplied, so a gap between releases comes only from how the track is released.

4. **No SQL guard can prove GAME-018 is live.**
   - There is no `pixel_look` write timestamp. `members.updated_at` changes on any update.
   - The audit meta `look:<ids>` appears only after someone saves a v2 look, so its absence proves nothing.
   - A guard such as "refuse if recent legacy writes exist" cannot tell a GAME-018 image from a pre-track one. The legacy route writes the same `fields:["pixelLook"]` audit. A GAME-018 image also still writes `pixel_look` through that route.
   - So the guarantee has to come from the release process. SQL can only give a cheap sanity net (see Recommendations 2 and 3).

5. **Mapping is total for a seeded org.**
   - `indexLookKeys` (`/home/user/simap/src/lib/character-options/seed.ts:64-72`) maps `skin.N`, `hair.N`, `shirt.N` and `pants.0` to `builtin_key`, and `style` to `style_key` 1-3.
   - The `members_pixel_look_check` in `20261126140000_members_pixel_look.sql` bounds the ranges (skin 0-3, hair 0-5, style 1-3, shirt 0-6), and every one of those rows is seeded.
   - Colours and styles are only hidden, never deleted. I found no `delete from character_colours` or `character_hair_styles` in `src/server/character-options`.
   - Unmappable rows should therefore be impossible, because the `members` insert trigger and the backfill seed every org. A guard is still worth having.
   - `builtin_key` is unique per `(org_id, builtin_key)`. The style key is unique per `(org_id, style_key)`.

6. **GAME-018 gives `pixel_look_v2` precedence on read.** A member with both columns set keeps v2. A stale old-image write after a v2 save is shadowed. The copy must therefore only touch rows where `pixel_look_v2 is null`, never overwrite v2.

7. **The `members` table has no update triggers.** My grep of the migrations found none. Only the insert triggers (seed, wardrobe) exist, and they are not fired by an UPDATE. Please re-confirm this at implement time.

## Recommendations

1. **Split the ticket into two releases, with one expand/contract boundary inside GAME-020.** This is a plan decision for Ming (gate: plan-approval).
   - **GAME-020a (release N+1, after the GAME-018 release is live in prod).** Code only stops using `pixel_look`:
     - Remove the legacy `/api/me/pixel-look` route and its client.
     - `useMyCharacter` moves to `/api/me/look`.
     - Chat, mentionable and layout readers resolve v2 (layout drops `o.pixel_look`).
     - Seed-dev and the db tests are updated.
     - It includes a non-destructive, idempotent copy migration (shape below) and drops nothing.
     - The GAME-018 image still works against this schema.
   - **GAME-020b (release N+2, after 020a is live and has served traffic).** Contract migration:
     - A final catch-up copy, to pick up rows written by the old image while it was still running.
     - Then `alter table members drop constraint members_pixel_look_check, drop column pixel_look;`.
     - Code in this release already ignores the column.
   - If Ming prefers one PR, state the exception explicitly. It means a short window of 500s on map and chat between the migrate container and the new image, and no safe rollback. I do not recommend it under R2.

2. **Release gating (how to guarantee AC1).**
   - The track merge to `main` must not carry GAME-020 (or 020b) together with GAME-013/017/018.
   - Simplest: do not merge the GAME-020 PR into `feature/change-game-ui`. Keep it as a draft, or retarget it to `main` after the track has been released. That changes the ticket line "PR into `feature/change-game-ui`", so flag it to Ming.
   - Cutting a release at the SHA before GAME-020 is fragile if other GAME tickets land after it.
   - Record Ming's confirmation, "GAME-018 live in prod, date, image tag", in the ticket Handoff before `/run` builds 020b. That confirmation is AC1.
   - Name the migration timestamp later than every file on the track (after `20261204200000`) and later than any `main` migration at merge time. This only keeps the sort order sane.

3. **Safety net in the migration (not proof).**
   - Do the copy, then assert inside a `do $$ ... end $$;` block (the README forbids a bare `end;`) that no row has `pixel_look is not null and pixel_look_v2 is null`. If any remain, `raise exception`.
   - A failed migration leaves the old image running (the migrator transaction rolls back), so aborting is safe.
   - Optional sanity check: abort if any org has members but no `character_option_catalogs` row.

4. **Conversion SQL shape** (set-based, one statement, no function):
   ```sql
   update members m
      set pixel_look_v2 = jsonb_build_object(
            'skin',  sk.id::text, 'hair', hc.id::text, 'style', hs.id::text,
            'shirt', sh.id::text, 'pants', pa.id::text)
     from character_colours sk, character_colours hc, character_colours sh,
          character_colours pa, character_hair_styles hs
    where m.pixel_look is not null and m.pixel_look_v2 is null
      and sk.org_id = m.org_id and sk.builtin_key = 'skin.'  || (m.pixel_look->>'skin')
      and hc.org_id = m.org_id and hc.builtin_key = 'hair.'  || (m.pixel_look->>'hair')
      and sh.org_id = m.org_id and sh.builtin_key = 'shirt.' || (m.pixel_look->>'shirt')
      and pa.org_id = m.org_id and pa.builtin_key = 'pants.0'
      and hs.org_id = m.org_id and hs.style_key = (m.pixel_look->>'style')::smallint;
   ```
   - It is idempotent through `pixel_look_v2 is null`.
   - Every join carries `org_id` (R6).
   - Do not touch `updated_at`, so ETags and sync stay unchanged. The row is not a user edit.
   - There is no audit row, since this is a data migration. Say so in the migration comment.
   - Ids are written as canonical lowercase uuid text, which is what `parseStoredLookV2` and `validatePixelLookV2` expect. Key order does not matter in jsonb.
   - Do not call `character_options_seed` here. It is seed-once and would not repair anything.
   - **No look is lost (AC2).**
     - Before the update, `create table members_pixel_look_backup as select org_id, id, pixel_look, pixel_look_v2, now() as saved_at from members where pixel_look is not null;`.
     - Keep it until a later cleanup migration, because a column drop cannot be undone and the README's rollback path is a pre-release backup.
     - The table needs `org_id not null`, a pk and a `unique (org_id, id)` consistent with the R6 rules. `pnpm schema:check` walks the catalogue. Add the table to the expected-table stages or make it a short-lived table. Alternative: skip the backup table and rely on the "abort if any row unconverted" assert plus the pre-release DB backup. Ming chooses.
   - Row-count assert: the converted rows equal the pre-count of rows with `pixel_look` and no v2. A row that is already v2 and also has `pixel_look` is not lost, since v2 is kept.

5. **Locks and timeouts (the 020b drop).**
   - Start the file with `set local lock_timeout = '5s';`, as GAME-013 and GAME-017 do. Add `set local statement_timeout = '60s';` (the table is small).
   - `drop column` and `drop constraint` are metadata-only, but they take ACCESS EXCLUSIVE. While queued they block every `members` read, so the short lock_timeout matters. On failure the deploy simply retries.
   - Take `lock table members in share row exclusive mode;` first, so the copy cannot race app writes. This is a table-level lock, so there is no row-lock order problem.
   - The app's save takes the `character_option_catalogs` row `for update` first and then the member row. The migration only reads the catalog with plain MVCC selects. That avoids a deadlock with the app save. Do not `for update` the catalog rows in the migration. The upgrade to ACCESS EXCLUSIVE in the same transaction is fine.
   - No other object depends on `pixel_look`. The migrations grep showed only `20261126140000` and `20261204180000`. Drop the constraint explicitly by name anyway.
   - Dropped column data stays in the heap until rewrite, but that is not a restore path.

6. **What the previous image (GAME-018) needs from the DB after each step.**
   - After 020a's copy-only migration: nothing breaks. The column still exists.
     - GAME-018 prefers v2, so copied rows still resolve.
     - If it writes `pixel_look` again, new v1 writes are shadowed by the copied v2 until the member saves (GAME-018 Assumption 3). The 020b catch-up copy cannot fix that, because it only fills nulls. Accept it, or have the copy skip only members that have v2 while leaving old-image rollbacks documented.
   - After 020b: the GAME-018 image cannot run, as in Finding 1. Rollback means fix forward or restore the pre-release backup. Write that as the migration's rollback comment.
   - README: add a "Pixel look contract (GAME-020)" bullet. It should say that `pixel_look`, its check and the v1 route are gone, and that `pixel_look_v2` is canonical.

7. **Code and test list for 020a.**
   - The code list is in the Findings. Also:
     - `src/lib/character-options/seed.ts` `indexLookKeys` and `v1Refs`/`wornRefs` v1 branches become unused. The tests pin them, so decide whether to remove them in 020a or 020b.
     - `scripts/schema-check.mjs`:
       - stages near lines 1160-1194 (stage 13) update and test `pixel_look` and `members_pixel_look_check`.
       - stage 21 near lines 2019-2034 tests v2 plus the "members_pixel_look_check unchanged" assertion.
       - Replace them with a stage that asserts the column and the check are absent. That assertion applies in 020b only, because the column still exists in 020a.
     - db tests that write `pixel_look`: `look.db.test.ts`, `pixel-look.db.test.ts`, `layout.db.test.ts`, `chat.db.test.ts:322`, `mentionable.db.test.ts`, `character-options.db.test.ts`.
     - UI fixtures in chat, check-in and mention tests that carry `pixelLook`.
     - `pnpm seed:dev`: write v2 refs, not index looks.
   - Add a db test for the copy: a v1-only row, a v2-only row, both set (v2 kept), a null row, two orgs (no cross-org ids), and re-running the SQL a second time (no change).
   - Unit test: mapping `indexLookKeys` to the seeded ids, over the full index range.
   - Manual: run the migration on a production-like copy, per the ticket test plan.
   - Add `pnpm schema:check` coverage that every converted look equals what `v1Refs` returned.

## Risks

- **High.** The drop runs before the GAME-018 image is live, or in the same deploy as GAME-013, so prod errors with 42703 and the rollback is broken. Mitigation: Recommendations 1 and 2 plus Ming's explicit confirmation.
- **High.** GAME-020 is "High path / db" and touches the shared Postgres. Take a pre-release backup (the README's restore path) before 020b.
- **Medium.** Readers GAME-018 intentionally left on `pixel_look` (chat, mentionable, `useMyCharacter`, whos-here, welcome, check-in `LookPreview`) are more code than "S" implies. If one is missed, `pnpm typecheck` will not catch the SQL, only a db test or the 42703 at runtime. Grep `pixel_look` and `pixelLook` across `src/` and `scripts/` for zero hits before 020b.
- **Medium.** The 020a window has both columns, so a legacy-route client from before 020a can still write `pixel_look`, and the stale v2 shadows it. After 020a the route is gone, and 404s from old cached clients are acceptable.
- **Low.** The mapping is exact only while the seeded builtin rows exist. They are never deleted today. If a later ticket allows deletion, the abort assert catches it.

## Open questions for Ming

1. Accept the split into two releases (020a code plus non-destructive copy, 020b drop), with 020b not on the track merge? If not, state that you accept a window of 500s.
2. Keep a `members_pixel_look_backup` table until a later cleanup, or rely on the abort assert plus the pre-release DB backup?
3. How is the production release sequenced? When does `feature/change-game-ui` merge to `main`, and does GAME-020 wait on a separate PR retargeted to `main`? The ticket says PR into the track branch.
4. May `GAME-020` also convert the chat, mentionable, `useMyCharacter` and whos-here avatars, which GAME-018 left on `pixel_look`? Without that the ticket cannot drop the column.
5. For a member with both columns set and v2 shadowing a newer old-image write, is it acceptable that v2 wins (GAME-018 Assumption 3)?

Key files:
- /home/user/simap/work/tickets/GAME-020/ticket.md
- /home/user/simap/db/migrations/README.md
- /home/user/simap/db/migrations/20261126140000_members_pixel_look.sql
- /home/user/simap/db/migrations/20261204180000_character_options.sql
- /home/user/simap/db/migrations/20261204200000_wardrobe_items.sql
- /home/user/simap/scripts/schema-check.mjs
- /home/user/simap/src/server/members/look.ts
- /home/user/simap/src/server/members/pixel-look.ts
- /home/user/simap/src/server/layout/layout.ts
- /home/user/simap/src/server/chat/chat.ts
- /home/user/simap/src/server/chat/mentionable.ts
- /home/user/simap/src/server/chat/sql.ts
- /home/user/simap/src/ui/checkin/useMyCharacter.ts
- /home/user/simap/src/lib/character-options/seed.ts
- /home/user/simap/work/tickets/GAME-018/plan.md
