Status: READY

# Plan: GAME-020, contract migration: drop the index look (slice 1: copy and stop using `pixel_look`)

**High paths touched:** `db/migrations/<ts>_members_pixel_look_copy.sql` (new; matches `db/migrations/**` and
`**/*.sql`) and `db/migrations/README.md` (matches `db/migrations/**`). Nothing else: no file under `src/server/http/**`,
`src/server/identity/**`, `**/auth*`, `**/config.*`, `src/proxy.*`, `.env.example`, `Dockerfile`, `deploy/**` or
`.github/workflows/**` changes. `scripts/schema-check.mjs` is not a High path. Gate: plan-approval (ticket). The security
review trigger fires (`src/server/`, `db/`, `**/*.sql`).

**This plan needs one approval from Ming for the defaults in `## Open questions for Ming (defaults)`.** Those defaults
change the ticket's scope: GAME-020 gets bigger and the column drop moves to a new ticket (Q1, Q2). Everything
below assumes the defaults. With any listed alternative, the code plan stays the same and only the release and PR
handling change (see each question).

## Scope summary
- Spec VIS-06 Look storage (D137), `docs/spec-v1.md:1372-1377`: "`members.pixel_look` (index form) and its check stay
  untouched, so the previous image keeps reading and writing it (R2 expand). Reads use `pixel_look_v2` when set, else
  map the index form to the seeded rows. A later contract migration copies remaining index looks into `pixel_look_v2`
  and drops `pixel_look` once no running image writes it."
- D137 (`work/decisions.md:144`): "`pixel_look` is dropped by a later contract migration."
- R2 (CLAUDE.md) and `db/migrations/README.md:11-13`: "Expand then contract: every prefix of the sequence must work with
  the previous app image, so a rollback to an older image stays safe. Add columns/tables first, remove them in a later
  release. Rollback = previous image, fix forward, or restore the pre-release backup."
- Ticket scope: "Contract migration: convert remaining index looks, drop `pixel_look` and its check; code stops reading
  it." Ticket AC: "Runs only after GAME-018 is deployed to production (Ming confirms)", "No look is lost", "`pnpm
  schema:check` passes". Out of scope: "Any new feature."
- GAME-018 plan, Assumption 8 (`work/tickets/GAME-018/plan.md:353-355`): "Chat avatar fallback, Online cards, welcome
  card, check-in `LookPreview`, `useMyCharacter` and `whos-here` keep reading `pixel_look` → follow-up ticket." The
  column cannot be dropped while these readers exist (consult Finding 1), so this ticket takes over that follow-up,
  and only for what the drop needs: the readers move to the resolver that already exists. No new look feature is added.

**Why the drop cannot ship in this PR (R2):** the image running before the drop must not use `pixel_look`.
- Production today runs the pre-track image, and GAME-018 still selects and writes `pixel_look` in
  `src/server/members/look.ts:57,86,147`, `src/server/members/pixel-look.ts:23,48`, `src/server/layout/layout.ts:89`,
  `src/server/chat/sql.ts:8` and `src/server/chat/mentionable.ts:34`. Both images use the column.
- The migrator runs before the new image starts, so a drop in this PR would make the previous image fail with 42703
  on maps, chat and the portal, and a rollback would not work.
- The drop therefore needs two releases. This plan is slice 1 and drops nothing. Slice 2 (the drop) is specified in
  `## Split proposal` so the same approval covers its design.

## Acceptance criteria → verification
These are the ticket ACs for slice 1, as reworded by the defaults of Q1 and Q2. The orchestrator copies the reworded
ACs into ticket.md after approval.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Runs only after GAME-018 is deployed to production (Ming confirms). Slice 1 drops nothing, so the release that deploys GAME-018 can also carry it. The destructive step is GAME-020.1, which is gated on Ming's confirmation. | (a) The new migration has no `drop`, `delete`, `truncate`, `alter table members … drop` or `set pixel_look`. The reviewer reads the file and runs `rg -n -i "drop\|delete\|truncate\|set pixel_look " db/migrations/<ts>_members_pixel_look_copy.sql`, which must return nothing. (b) R2 prefix check: `pnpm schema:check` stage 13 (index-form write, read and `members_pixel_look_check`) and stage 21 ("members_pixel_look_check unchanged") still pass **after** the new migration. These are the statements the previous image runs. (c) The `## Handoff` of ticket.md names the follow-up GAME-020.1 and its Needs Ming gate (orchestrator step, Q2). |
| 2 | No look is lost. | `src/server/members/look-copy.db.test.ts` (every case in `## Tests to write`: v1-only converted to the same ids as `v1Refs`, v2 kept when both columns are set, null rows untouched, two orgs and no cross-org ids, deactivated member converted, re-run changes nothing, an unconvertible row aborts the file and rolls everything back, `updated_at` and audit untouched). `pnpm schema:check` new stage 3 and section 23 cover the production path, where looks stored before GAME-013 are converted in the same migrate run that seeds the catalogs. Product code reads only `pixel_look_v2`: `rg -n "pixel_look([^_]\|$)" src --glob '!**/*.test.ts' --glob '!**/*.test.tsx'` returns nothing. |
| 3 | `pnpm schema:check` passes. | The implementer runs `docker compose -f compose.dev.yml up -d && pnpm schema:check` and pastes the summary into impl-log. The reviewer re-runs it if a local DB is available. CI `pnpm test:db` is green. |

Plus the standing Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- **Before the release (optional, recommended):** take the pre-release DB backup (README rollback path). If Ming
  wants, restore it into a local database, run `pnpm migrate`, and check that the log shows
  `members_pixel_look_copy` and that `select count(*) from members where pixel_look is not null and pixel_look_v2 is
  null` returns 0. This is the ticket's "Manual: migrate a copy of production-like data". It is Ming-only because
  agents never touch the shared Postgres or production data (loop.config Guardrails).
- **After the release that carries GAME-018 and GAME-020 is live:** open a room map, the room chat (members with no
  photo), the @ list, Who's here, and the check-in welcome card in a real org. Members who had a stored look before
  the release look as they did on the map before. Then record in GAME-020.1's ticket "release live in prod: date,
  image tag" and tick its Needs Ming item. That confirmation is AC1 for the drop.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/<ts>_members_pixel_look_copy.sql` (new) | Copy migration (see `## Data model / migration`). `<ts>` must sort after `20261204200000` and after every migration on `origin/main` when the PR is opened. Check with `git ls-tree --name-only origin/main db/migrations/`. | AC 2 (set-based, org-scoped, idempotent copy, record table, abort assert) | **yes** |
| `db/migrations/README.md` | Add a bullet "Pixel look copy (GAME-020, `<ts>_members_pixel_look_copy.sql`, VIS-06, D137)". It says: the copy fills `pixel_look_v2` where it is null and leaves `pixel_look` and its check untouched; `members_pixel_look_copy` records each copied row; the app no longer reads or writes `pixel_look`; GAME-020.1 drops it; rollback note. Also edit line 142-143 ("`pixel_look` and its check are untouched") to add "until GAME-020.1". | README rule for every schema change; consult Rec 6 | **yes** |
| `scripts/schema-check.mjs` | New stage 3 in section 1 (data before `20261204180000`, lines 123-160). Fix the `laterOnly`/`later` checks that it moves. New section `// 23 pixel look copy (GAME-020)` after section 22. Stages 13 (`:1158-1196`) and 21 (`:2018-2036`) stay unchanged in this slice. | AC 2, AC 3 | no |
| `src/server/members/look-copy.db.test.ts` (new) | Runs the migration file's SQL on arranged rows inside a rolled-back transaction | AC 2 | no |
| `src/server/members/look.ts` | `withLookLock` (`:49-68`) selects `id, status, pixel_look_v2` and calls `wornRefs(me.pixel_look_v2, null, opts)`. `getOwnLook` (`:83-95`) selects only `pixel_look_v2` and returns the parsed v2 or null, with no v1 mapping and no options read. `resetOwnLook` (`:147-148`) does `set pixel_look_v2 = null, updated_at = now() … and pixel_look_v2 is not null`. Remove the `parsePixelLook` and `v1Refs` imports. | code stops reading and writing the column | no |
| `src/server/members/pixel-look.ts` | **Delete** (legacy index-form service) | the only remaining writer of `pixel_look` | no |
| `src/app/api/me/pixel-look/route.ts` | **Delete** (legacy route). Old cached clients get 404 (Q4). `src/app/api/routes-guarded.test.ts` discovers routes from the file system, so it needs no edit. | same | no |
| `src/lib/validate/pixel-look.ts` | **Delete** (used only by the legacy route). `src/lib/sprites/pixel-look.ts` stays: the sign-in scenes and `resolveLook` use it. | dead code after the route is removed | no |
| `src/server/layout/layout.ts` | `SeatRow` (`:46`) drops `pixel_look`. The select (`:89`) drops `o.pixel_look`. `seatViewOf` (`:239-245`) no longer gets `occupantLook`. `characterOfStored({ v2: s.pixel_look_v2, v1: null, seed: s.occupant_id }, lookOpts)` (`:250-253`). | reader off the column | no |
| `src/lib/sprites/seat-view.ts` | Drop the `occupantLook` input and set `look: null` always. The wire field `SeatView.look` stays, because older answers and `characterOfView` still use it. Remove the `parsePixelLook` import. | same | no |
| `src/server/chat/sql.ts` | `MESSAGE_COLUMNS` (`:8`): `a.pixel_look` → `a.pixel_look_v2` | reader off the column | no |
| `src/server/chat/chat.ts` | `MessageRow.pixel_look` → `pixel_look_v2`. `toDto(r, opts)` sets `author.character = characterOfStored({ v2: r.pixel_look_v2, v1: null, seed: r.author_id }, opts)`. `readLookOptions(c, scope)` runs once per call: in `postMessage` (`:184-187`) and `deleteMessage` (`:337-375`) inside their transaction, and in `listMessages` (`:239-264`) only when the page has at least one message. Remove the `parsePixelLook` import. | chat avatars from the shared resolver (GAME-018 Assumption 8) | no |
| `src/server/chat/mentionable.ts` | Select `m.pixel_look_v2` (`:34`). After the query, if there are rows, read `readLookOptions(db, scope)` once and set `character` per row. Remove `parsePixelLook`. | same (@ list) | no |
| `src/lib/chat/types.ts` | `ChatMessageDto.author.pixelLook` (`:11`) and `MentionableMember.pixelLook` (`:44`) become `character: CharacterLook` (always set by the server; derived when no look is stored) | wire contract | no |
| `src/lib/character-look/resolve.ts` | Add `characterOfWire(v: unknown, seed: string): CharacterLook` = `parseCharacterLook(v) ?? characterOfView({ look: null }, seed)` | one tolerant client fallback for chat, @ list and Who's here | no |
| `src/lib/presence/whos-here.ts` | `WhosHereRow.look: PixelLook` → `character: CharacterLook` = `characterOfView(view, m.memberId)` when `view?.avatarSeed === m.memberId`, else `characterOfView({ look: null }, m.memberId)` (`:42-55`) | Who's here from the layout's resolved character | no |
| `src/ui/portal/pixel-look-preview.ts` | `headOpsOf` (`:119-123`) resolves `{ ...look, top: null, pants: null }`. Only head slots are kept, and the atlas has no `avatar.pants*` frames, so without this a v2 look with pants would give `missing` and draw no head. | chat/@/Who's here heads stay visible for resolved characters | no |
| `src/ui/checkin/PixelHead.tsx` | Prop `look: PixelLook` → `character: CharacterLook`. Use `headOpsOf`. | readers on `CharacterLook` | no |
| `src/ui/checkin/ChatAvatar.tsx` | Prop `look` → `character: CharacterLook` and pass it through | same | no |
| `src/ui/checkin/RoomChat.tsx` | `:108`, `:116`: `character={characterOfWire(author.character, author.memberId)}`. Drop `derivedChoice`. | same | no |
| `src/ui/checkin/MentionList.tsx` | `:57`: `character={characterOfWire(m.character, m.id)}`. Drop `derivedChoice`. | same | no |
| `src/ui/checkin/WhosHere.tsx` | `:64`: `<PixelHead atlas={atlas} character={row.character} />` | same | no |
| `src/ui/portal/LookPreview.tsx` | Prop `look: PixelLook` → `character: CharacterLook`. Box = `posePreview(atlas.manifest, character, viewPose(view))?.box ?? null` (pants fallback, as the picker does). | welcome card and request-seat card draw the v2 look | no |
| `src/ui/checkin/useMyCharacter.ts` | `MyCharacter = { name, character: CharacterLook \| null }`. After `/api/me`, `Promise.all([lookApi.get(), lookApi.loadOptions(), lookApi.loadItems()])`. When both lists load, `characterOfStored({ v2: own.ok ? own.value : null, v1: null, seed: memberId }, lookOptionsOf(options, items))`; otherwise `characterOfView({ look: null }, memberId)`. Update the doc comment. No API change. | the welcome card stops using `/api/me/pixel-look` | no |
| `src/ui/checkin/CheckinPage.tsx` | `:323-326`: `me.character ? <LookPreview character={me.character} …/>` | wiring | no |
| `src/ui/checkin/RequestSeatCardContainer.tsx` | `:43-46`: same | wiring | no |
| `src/ui/portal/pixel-look-api.ts` | Remove `getIndexLook` (`:59-64`) and the `parsePixelLook`/`PixelLook` import | legacy route is gone | no |
| Tests (delete) | `src/server/members/pixel-look.db.test.ts`, `src/app/api/me/pixel-look/route.test.ts`, `src/lib/validate/pixel-look.test.ts` | their code is deleted | no |
| Tests (modify) | `src/server/members/look.db.test.ts`, `src/server/layout/layout.db.test.ts`, `src/server/chat/chat.db.test.ts`, `src/server/chat/mentionable.db.test.ts`, `src/lib/sprites/seat-view.test.ts`, `src/lib/presence/whos-here.test.ts`, `src/lib/character-look/resolve.test.ts`, `src/ui/portal/pixel-look-preview.test.ts`, `src/ui/portal/pixel-look-api.test.ts`, `src/ui/checkin/ChatAvatar.test.tsx`, `src/ui/checkin/MentionList.test.tsx`, `src/ui/checkin/RoomChat.test.tsx`, `src/ui/checkin/chat-api.test.ts`. Fixture renames `pixelLook: …` → `character: …` in `src/app/api/chat/mentionable/route.test.ts`, `src/app/api/rooms/[id]/chat/route.test.ts`, `src/app/api/rooms/[id]/chat/[messageId]/route.test.ts`, `src/lib/chat/{author-photos,bubbles,days,delete,mention-picker,mentions,merge,runs}.test.ts` | see `## Tests to write` | no |

Not touched: `src/server/character-options/character-options.db.test.ts:163-174`, which still writes `pixel_look`
(the column exists until GAME-020.1); `db/seed-dev.js` and `db/seeder.js`, which write no looks; and the pure index
helpers `v1Refs`, `indexLookKeys`, `previewOps` and `headOps`. Those helpers still have tests, `characterOfStored`
keeps its `v1` parameter (all callers pass `null`), and `v1Refs` is the oracle of the copy test. Removing them is a
follow-up after GAME-020.1.

Size estimate: product code about 250 lines changed, plus about 330 lines deleted (legacy route, service and
validator), plus about 450 lines of tests and schema-check. That is above the ~400-line guide, but it is one coherent
expand step and cannot be split further without an extra production release. See `## Split proposal`.

## Data model / migration
**New migration `db/migrations/<ts>_members_pixel_look_copy.sql`.** It is non-destructive and runs in one transaction
(migrator).

```sql
-- GAME-020 (VIS-06 look storage, D137, R2): copy every remaining index look (members.pixel_look) into
-- members.pixel_look_v2 as references to the org's seeded rows (the mapping GAME-018 reads: indexLookKeys/v1Refs).
-- Non-destructive: pixel_look and members_pixel_look_check stay, so the previous image (it reads and writes
-- pixel_look) keeps working; GAME-020.1 drops them in a later release. Only rows with pixel_look_v2 null are written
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
```

Notes:
- **Set-based and org-scoped (R6).** Every join carries `org_id`. The keys are unique per org:
  `character_colours_org_builtin_key` (`20261204180000_character_options.sql:37-38`) and
  `character_hair_styles_org_style_key` (`:51`). So each member matches at most one row per key, and only from its
  own org.
- **Total for seeded orgs.**
  - `members_pixel_look_check` (`20261126140000_members_pixel_look.sql:8-15`) bounds skin 0-3, hair 0-5, style 1-3
    and shirt 0-6, and every one of those keys is seeded (`src/lib/character-options/seed.test.ts` › "indexLookKeys
    maps all index looks to distinct seeded keys").
  - The GAME-013 backfill seeds every org found in the org tables, and seeded rows are hidden, never deleted (consult
    Finding 5). The `do` block is the safety net.
  - A hidden seeded row still maps, so the look stays "worn" (VIS-06 Hidden).
- **Same result as GAME-018's read.** The ids equal `v1Refs(look, opts)` (`src/lib/character-look/refs.ts:33`), which
  is what GAME-018 draws for an index look (`characterOfStored`, `resolve.ts:113-117`). So no map changes. The value
  is canonical lowercase uuid text with required keys only, which is what `parseStoredLookV2` accepts. Key order does
  not matter in jsonb.
- **Idempotent.** The copy rows use `on conflict do nothing`, the conversion runs only where `pixel_look_v2 is null`,
  and `_after` is filled only where null. A second run writes nothing (tested).
- **No `updated_at` or audit change.** This is a data migration, not a user edit, so ETags and sync are unchanged.
- **Locks.** The table lock waits at most 5 s (`lock_timeout`); if it times out, the file fails, rolls back, and the
  deploy retries. `members` has no update triggers (only after-insert seed triggers:
  `20261124160000:57`, `20261125200000:125`, `20261203120000:56`, `20261204180000:113`, `20261204200000:71`); the
  implementer re-confirms this with a grep.
- **`members_pixel_look_copy`.**
  - It meets the R6 catalogue rules checked by schema-check section 2 (`org_id not null`, pk starts with `org_id`, no
    FK, no other unique key).
  - It has no FK on purpose: it is a frozen record, members are never deleted, and an FK would only add KEY SHARE
    locks.
  - The app never reads it.
  - GAME-020.1 keeps it; a later cleanup migration drops it once Ming no longer needs the restore path (Q3).
- **Previous image after this file (R2).**
  - Pre-track image: it ignores `pixel_look_v2` and the new table, and `pixel_look` and its check are unchanged, so it
    works.
  - GAME-018 image: it prefers `pixel_look_v2`, and the copied refs draw the same look, so it works.
  - A rollback is safe. Writes the old image makes after the copy are handled by GAME-020.1 (Q5).
- **Downgrade:** forward-only. Undo the copy with the statement in the file header. A later migration can drop the
  table.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET / PUT / DELETE | `/api/me/pixel-look` | (removed) | 404 (no route) | 404 | n/a |
| GET | `/api/me/look` | — | `{ look: PixelLookV2 \| null }`. A stored v2 is returned; anything else returns null (derived). An index look is no longer mapped. | unchanged | User+ |
| DELETE | `/api/me/look` | — | `{ look: null }`. Clears `pixel_look_v2` only. | unchanged | User+ |
| GET / POST / DELETE | `/api/rooms/[id]/chat…` (unchanged routes) | unchanged | `author.pixelLook` replaced by `author.character: CharacterLook` (server-resolved, derived when no look is stored) | unchanged | unchanged |
| GET | `/api/chat/mentionable` | unchanged | `members[].pixelLook` replaced by `members[].character: CharacterLook` | unchanged | unchanged |
| GET | `/api/rooms/[id]/layout` (unchanged route) | unchanged | `seatViews[].look` is always null. `character` (GAME-018) is the only look of an occupied seat. | unchanged | unchanged |

No auth or route-wrapper change. R7 is unaffected: no new 401/403 path, and no refusal comes after a side effect.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/members/look-copy.db.test.ts` › harness. Each test opens `begin`, runs `drop table members_pixel_look_copy`, neutralises other orgs' rows (`update members set pixel_look = null where org_id <> all($1)`, so leftovers of earlier db test files cannot trip the assert), arranges rows, runs the migration file text read from `db/migrations/<ts>_members_pixel_look_copy.sql`, asserts, then `rollback`. Files run sequentially (`vitest.db.config.ts` `fileParallelism: false`). | runs the real file |
| `… › v1-only rows get the ids v1Refs gives (7 members cover every skin, hair, style and shirt value), pants = pants.0` | AC 2, mapping equals GAME-018's read |
| `… › a row with both columns keeps its pixel_look_v2; pixel_look untouched on every row` | v2 wins, non-destructive |
| `… › a row with no look stays null/null and has no copy row` | no invented looks |
| `… › hidden seeded colour still maps (the member keeps wearing it)` | VIS-06 Hidden |
| `… › two orgs: every id in a member's v2 is a row of the member's org` | R6 |
| `… › deactivated member is converted too` | no look lost |
| `… › copy table: one row per member with pixel_look; before/after set as expected; after = members.pixel_look_v2` | record and restore path |
| `… › updated_at unchanged and no audit_log row written` | not a user edit |
| `… › running the conversion a second time changes no member row` (run the file a second time after dropping the copy table again; compare `select id, pixel_look_v2 from members` before and after) | idempotent |
| `… › an unconvertible row (delete the org's skin.2 row first) → error raised (P0001, message names GAME-020) and, after rollback to a savepoint, no member row changed` | abort assert |
| `scripts/schema-check.mjs` › `1 stage 3: looks stored before character options exist` (arrange before `20261204180000`: org C1 with members {3,5,3,6}, null, deactivated {0,0,1,0}; org C2 {1,2,2,3}) and `1 later run applies character_options, wardrobe_items, members_pixel_look_copy` | production path: GAME-013 backfill, GAME-017 and the copy in one migrate run |
| `scripts/schema-check.mjs` › `23 copied looks equal the org's seeded rows per key`, `23 null look stays null`, `23 pixel_look values unchanged and members_pixel_look_check present`, `23 updated_at unchanged`, `23 copy table rows = members with a look, after = v2`, `23 members_pixel_look_copy has org_id not null and pk (org_id, member_id)` | AC 2, AC 3 |
| `src/server/members/look.db.test.ts` › replace `hidden worn through a v1 index look → accepted` (`:133`) with `an index look alone no longer counts as worn: hidden ref → 422 not_allowed` | worn comes from v2 only |
| `… › reset clears pixel_look_v2, leaves pixel_look, one audit; reset again writes none` (replaces `:207-212`) | reset writes no `pixel_look` |
| `… › getOwnLook: v2 → refs; only an index look → null; none → null` (replaces `:271`) | GET reads v2 only |
| `src/server/layout/layout.db.test.ts` › `stored pixel look` (`:203-222`) becomes `seat views carry look null; the dressed occupant's character comes from pixel_look_v2` | layout off the column |
| `… › v1 occupant character…` (`:275-…`) becomes `a copied look (v2 = v1Refs of the index look) draws today's character (+ pants.0)` and `a row with only pixel_look draws the derived character` | same look after the copy; column ignored |
| `src/server/chat/chat.db.test.ts` (`:322`) › `author.character is resolved from pixel_look_v2; derived when none is stored` | chat off the column |
| `src/server/chat/mentionable.db.test.ts` › `character resolved from pixel_look_v2; no pixelLook key` | @ list off the column |
| `src/lib/sprites/seat-view.test.ts` › `look is always null` (replaces `:39-43`; drops `occupantLook` from `base`) | seat view |
| `src/lib/presence/whos-here.test.ts` › `row.character = the seat view's character for its occupant; derived otherwise` | Who's here |
| `src/lib/character-look/resolve.test.ts` › `characterOfWire: valid character kept; bad or missing → seed fallback` | client fallback |
| `src/ui/portal/pixel-look-preview.test.ts` › `headOpsOf draws the head when the atlas has no pants frame and when the top item has no frame` | heads stay visible |
| `src/ui/portal/pixel-look-api.test.ts` › remove the `getIndexLook` test (`:96-106`) | legacy route gone |
| `src/ui/checkin/ChatAvatar.test.tsx`, `MentionList.test.tsx`, `RoomChat.test.tsx`, `chat-api.test.ts` › fixtures use `character`; `RoomChat` › `a message without character draws the seed fallback` | UI readers |
| Route and lib/chat fixture renames (listed in Files) | typecheck |

## Approach
1. **Migration and README** as specified. Pick `<ts>` after the latest file on both `origin/feature/change-game-ui` and
   `origin/main`. Re-confirm that `members` has no update triggers:
   `rg -n -i "on members" db/migrations | rg -i update` must return nothing.
2. **schema-check.**
   - In section 1, add stage 3 after stage 2 (`:123-153`): copy files `< "20261204180000"` into `stageDir`, run them,
     collect `stage3Lines`, insert the C1/C2 members with `pixel_look` (raw SQL, as stage 2 does), and capture their
     `updated_at`.
   - Then `laterOnly = await run()`, with `later = [...stage2Lines, ...stage3Lines, ...laterOnly]`.
   - Change `"1 later run applies map_items_new_builtin"` (`:157-160`) to search `[...stage3Lines, ...laterOnly]`,
     because stage 3 now applies it.
   - Add the stage 3 check line.
   - Add section 23 after section 22 using `rows()` and `check()`.
3. **Copy db test** (`look-copy.db.test.ts`) using `testPool`, `assertTestDb` and `newOrg` from
   `src/test/db/fixtures`, with one client per test and `begin … rollback`. For the expected ids, use
   `v1Refs(look, await readLookOptions(client, scope))`.
4. **Server.** Edit `look.ts`. Delete the legacy service, route and validator. Edit `layout.ts` and `seat-view.ts`.
   For chat (`sql.ts`, `chat.ts`, `mentionable.ts`, `types.ts`), read the options once per request through
   `readLookOptions` (server → server import, R1). Every server file keeps `import "server-only"`.
5. **Lib.** Add `characterOfWire` and change `whos-here.ts` and `headOpsOf`.
6. **UI.** `PixelHead`, `ChatAvatar`, `RoomChat`, `MentionList`, `WhosHere`, `LookPreview`, `useMyCharacter`,
   `CheckinPage`, `RequestSeatCardContainer` and `pixel-look-api`. Imports only `@/lib/**` and `../` (R1). No copy
   change (D36).
7. **Tests** as listed. Update the fixtures mechanically.
8. **Final greps** (record in impl-log):
   - `rg -n "pixel_look([^_]|$)" src --glob '!**/*.test.*'` returns nothing.
   - `rg -n "pixel-look\"|/api/me/pixel-look|getIndexLook" src` returns nothing.
   - `rg -n "pixelLook" src --glob '!**/*.test.*'` returns only the audit meta `fields: ["pixelLook"]` in `look.ts`.
     That is the audit field name and stays.
9. **Checks:** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, and locally
   `pnpm schema:check` and `pnpm test:db` with `compose.dev.yml`.

Rules:
- R1: lib stays pure; chat and layout reach the option reader only inside `src/server/**`; the UI uses lib.
- R2: the migration is expand-only and every prefix works with the pre-track and GAME-018 images (see
  `## Data model / migration`); the drop is deferred to GAME-020.1.
- R3: no config.
- R4: only what the drop needs. No new look feature, and index helpers are not removed.
- R5: tests as listed.
- R6: every join and every option read carries `org_id`.
- R7: unchanged.

## Specialist input used
Source: `consult-database-optimizer.md`.
- Finding 1 and Rec 1 (split into a code-plus-copy step and a later drop): **adopted**. Slice 1 is this plan;
  GAME-020.1 is the drop.
- Rec 2 (hold GAME-020 out of the track merge, using a draft PR or a retarget to `main`): **not the default**.
  - The copy and the code change are expand-only, so they are safe with the pre-track image as the previous image.
  - Only the drop must wait. GAME-020.1's Needs Ming gate enforces that, so D136 stays unchanged for GAME-020.
  - The consult's three-release sequence is offered as alternative B in Q1.
- Rec 2 (record Ming's confirmation "GAME-018 live in prod, date, image tag" before the drop): **adopted** as
  GAME-020.1's Needs Ming item.
- Rec 3 (abort assert in a `do $$ … end $$;` block): **adopted**.
- Rec 3 (optional "org with members but no catalog" check): **dropped**. The main assert already catches it, because
  such rows cannot convert.
- Rec 4 (set-based conversion SQL, `pixel_look_v2 is null` only, no `updated_at`, no audit, no seed call):
  **adopted**, with an explicit `kind` on each colour join.
- Rec 4 (backup table vs assert only): **record table adopted as the default (Q3)**.
  - It is named `members_pixel_look_copy` and stores before and after values.
  - It is the restore path, and it lets GAME-020.1 tell an older image's later write from a member's reset. A reset
    on the new image leaves `pixel_look` set, so a plain null-fill catch-up would bring reset looks back.
- Rec 4 (row-count assert): replaced by the stronger "no row left with `pixel_look` and no v2" assert plus the db test.
- Rec 5 (`lock_timeout`, `statement_timeout`, share row exclusive table lock, plain catalog reads): **adopted**, here
  for the copy and in GAME-020.1 for the drop.
- Rec 6 (README bullet; GAME-018 still works after the copy; rollback note): **adopted**.
- Rec 7 (readers to v2, legacy route removed, `useMyCharacter` via `/api/me/look`, db tests, `v1Refs` as oracle):
  **adopted**.
  - "seed-dev writes v2 refs" is not needed: the seed writes no looks.
  - The `indexLookKeys`/`v1Refs` removal is deferred until after GAME-020.1, because the copy test uses them.
- Rec 7 (`schema:check` coverage that converted looks equal `v1Refs`): **adopted** in the db test. The `.mjs` script
  cannot import the TS lib, so section 23 checks the seeded row per key directly.
- Open questions 1-5: they map to Q1-Q5 below.

## Open questions for Ming (defaults)
Each question has a default, and the plan is written for the defaults. Approving the plan approves all five.

1. **Release sequencing (AC1).**
   - **Default A, two releases.**
     - GAME-020 (this slice: copy plus code, no drop) merges into `feature/change-game-ui` as usual and ships when
       the track merges to `main`, together with GAME-013, 017 and 018.
     - The drop is GAME-020.1, which reaches production in a later release, only after Ming records "release with
       GAME-018 and GAME-020 live in prod, date, image tag".
     - Every migration prefix works with the previous image (pre-track or GAME-018). Rollback stays safe until
       GAME-020.1.
   - **B, three releases (consult).** The track merges without GAME-020. The GAME-020 PR stays draft and is
     retargeted to `main` after the track release is live. GAME-020.1 follows one release later. The code plan is
     the same; it costs one more production release.
   - **C, one PR with the drop.** Not recommended. It is an explicit R2 exception: 500s on maps, chat and the portal
     between the migrate container and the new image, and no rollback.
2. **Scope change.**
   - **Default:**
     - GAME-020 grows from S to about M. It moves chat, the @ list, Who's here, the welcome and request-seat cards
       and the layout off `pixel_look`, and removes the legacy `/api/me/pixel-look` route. This is the follow-up
       GAME-018 Assumption 8 left open, and it is limited to what the drop needs.
     - Its ACs are reworded as in the AC table.
     - A new ticket **GAME-020.1 "Drop members.pixel_look"** takes the drop:
       - P3, Areas db, Gate plan-approval, Depends on GAME-020.
       - Needs Ming: confirm the release with GAME-018 and GAME-020 is live, with date and image tag.
       - Its PR targets the branch of the next release after that, default `main`; this is a ticket-level override
         of the track's PR base.
       - Content: `## Split proposal`.
   - **Alternative:** a `SIM-` ticket on `main` for the drop.
3. **AC2 safety net.**
   - **Default:**
     - Keep `members_pixel_look_copy`, which records before and after per copied row, plus the abort assert.
     - The table stays through GAME-020.1 and is dropped by a later cleanup migration when Ming says.
     - Take the pre-release DB backup before both releases.
   - **Alternative:** assert only plus the pre-release backup, with no table. Then GAME-020.1 cannot catch up safely
     (it would bring back reset looks), so it would drop without a catch-up, and old-image writes after the copy
     would be lost.
4. **Legacy route removal.**
   - **Default:** `/api/me/pixel-look` is removed in this slice. Browser tabs still running the pre-track bundle get
     404 on a look save and show the derived look in chat, the welcome card and the map look fallback until they
     reload. Accepted for the release window.
   - **Alternative:** keep the route until GAME-020.1. It would then have to stop writing `pixel_look`, which leaves
     little reason to keep it.
5. **Old-image writes after the copy** (the seconds between the migrate container and the new image, or a rollback
   to the pre-track image).
   - **Default:**
     - The new image shows the copied look or the derived look until GAME-020.1.
     - GAME-020.1's catch-up then applies an index look written after the copy whenever the member has not saved a
       v2 look since. That is GAME-018 Assumption 3's "v2 wins", relaxed by the copy record.
     - A reset on the new image is never undone.
   - **Alternative:** keep strict "v2 wins" and fill nulls only in GAME-020.1.

## Assumptions
1. Production has never run the GAME-018 image (ticket context). With default A, the previous image of the copy is the
   pre-track image. The copy is safe with either image.
2. `pixel_look_v2` values are always API-validated. A malformed stored v2 cannot arise, because only `saveOwnLook`
   writes it. The copy skips rows that already have v2. If a malformed v2 ever existed, GAME-018 would have drawn the
   index look and slice 1 draws the derived one. This is accepted as unreachable.
3. A reset on the new image clears only `pixel_look_v2`. If the app is rolled back to an older image, that image shows
   the member's old index look again, which is acceptable for a rollback. GAME-020.1 does not bring the look back,
   because the row's `pixel_look` equals the copy record.
4. The chat list reads the options only when the page has messages, so empty polls cost nothing extra. Post, delete
   and the @ list read them once per request (three small org-scoped selects, as the layout does).
5. Wire changes (`author.character`, `members[].character`, `seatViews[].look` null) ship with the matching client in
   the same image. Older bundles fall back to derived looks until reload (Q4).
6. **Hotspots:**
   - No other GAME ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (GAME-021 to 023 are `BACKLOG`).
   - On `main`, SIM-093.6 (`PLANNING`, db) may add a migration. Pick `<ts>` after it if it has landed, and re-check
     at PR time.
   - SIM-108 and SIM-109 (`PLANNING`, on `main`) touch layout and seat rendering, so expect conflicts in
     `src/server/layout/layout.ts`, `src/lib/sprites/*` and the chat files when the track merges. That is Ming's
     merge, not this PR's.
   - GAME-022 (track, db) will add a later migration. No conflict.
7. The schema-check stage 3 boundary is `20261204180000` because that is the production path under default A: looks
   that exist before character options are converted in the same run that seeds the catalogs. Under alternative B the
   same stage is still a valid, stricter path.

## Blocking questions
None. The defaults in `## Open questions for Ming (defaults)` make the plan implementable; Ming approves them with the
plan (gate plan-approval).

## Split proposal
The ticket is split into two slices. Each needs its own production release (R2). **This plan covers slice 1 only.**

**Slice 1: GAME-020 (this plan).** Copy migration, code stops reading and writing `pixel_look`, legacy route removed.
It is non-destructive and ships with the track release (default A).

**Slice 2: GAME-020.1 "Drop members.pixel_look"** (new ticket, Q2). It is designed here so this approval covers the
approach; its own plan restates it and goes through its own plan-approval gate.
- **Gate:** Needs Ming confirms "release with GAME-018 and GAME-020 live in prod: date, image tag". The PR base is the
  next release branch (default `main`). Take the pre-release backup first.
- **Migration** `<ts2>_members_drop_pixel_look.sql`. It starts with `set local lock_timeout = '5s'; set local
  statement_timeout = '60s'; lock table members in share row exclusive mode;`. Then:
  1. Catch-up, the same conversion as slice 1 but with this `where` clause: `m.pixel_look is not null and (c.member_id
     is null or m.pixel_look is distinct from c.pixel_look) and (m.pixel_look_v2 is null or m.pixel_look_v2 =
     c.pixel_look_v2_after)`, with `members_pixel_look_copy c` left-joined on `(org_id, member_id)`. This applies only
     index looks an older image wrote after the copy, never one the member reset or replaced with a v2 save. The copy
     record is upserted for the converted rows.
  2. The same abort assert, limited to rows the catch-up was meant to convert.
  3. `alter table members drop constraint members_pixel_look_check, drop column pixel_look;`
  4. A rollback comment: the previous image (GAME-020) never touches the column, so it works; anything older needs
     the pre-release backup.
- **schema-check:**
  - Section 13 (`:1158-1196`) becomes "13 pixel_look column and members_pixel_look_check are absent (GAME-020.1)".
  - Section 21's "members_pixel_look_check unchanged" part (`:2026-2035`) is removed.
  - Section 23 runs against the pre-drop stage, and a new check proves the catch-up rule: a later write converted, a
    reset not resurrected, a v2 save kept.
  - `character-options.db.test.ts:163-174`, the arrange steps of `look.db.test.ts` and `layout.db.test.ts`, and
    `look-copy.db.test.ts` that write `pixel_look` are adapted or moved to the pre-drop stage.
- **Code:** none expected. A grep proves zero `pixel_look` references outside tests and migrations. The README bullet
  is extended. A cleanup ticket later removes `v1Refs`, `indexLookKeys` and the `v1` parameter, and drops
  `members_pixel_look_copy` (Q3).
