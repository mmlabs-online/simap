# simap — Spec v1

**Status:** v0.8 (2026-11-20), no open questions. Platform, auth, org and data questions answered by Ming (D1–D51 in
`work/decisions.md`); remaining items in [Open questions](#11-open-questions).
**Owner:** Ming. **Scope source:** this file is the first scope source in `.claude/loop.config.md`; `work/decisions.md`
records later decisions. If a ticket and this spec disagree, the spec wins and the conflict is flagged.

References used to write this spec (not shipped, not authoritative over this file):
- seatMGT code, branch `ming_dev`: `features.md` (confirmed feature backlog, 8 locked invariants), `tracking.md`
  (implementation status), `prisma/schema.prisma`, `src/lib/actions/*`, `src/app/(app)/*`, `src/components/*`, `e2e/*`.
- tudocuatui (sibling mmlabs project): Identity token verification (`server/identity.js`, `server/README.md`),
  browser auth (`src/features/auth/`), deploy (`deployment-repo/apps/tudocuatui/compose.yml`), `db/migrations/`
  and its migrator. simap copies its stack choices (D2).
- org-admin-api `docs/consumers.md` (the Identity contract): token claims, Organizations (`org_mode = required`,
  USR-06a), invitations (USR-06b), entitlements. calechip is the first org-mode consumer.
- ricotdin AUT-05: how an mmlabs app takes its admin role from Identity instead of managing it in-app.
- A seatMGT draft PRD (generic hot-desk booking) on another branch. It was written without looking at the code and is
  **not** authoritative. Its ideas are listed only as later candidates in section 10.

---

## 1. Purpose

simap is a seat (network port) and device tracking app in the mmlabs ecosystem, run as a multi-organization service:
each organization (a company or office using simap) has its own data, its own admins and its own users, and mmlabs'
Super Admin manages the organizations (D5). It replaces seatMGT, which is being retired (Ming, 2026-11-20); it starts
with an empty database, and no seatMGT data is moved (D6). Inside one organization, simap records the rooms, the seats
in each room (one seat per network
port, coded `<room>-NN`), who sits at each seat, and which devices sit where: one primary device owned by the
occupant, plus any number of borrowed (secondary) devices. Users ask for a seat and a Manager approves the request.
Admins draw each room's layout on a drag-and-drop canvas. A dashboard shows capacity and use. v1 is a rebuild of
seatMGT's confirmed features on the mmlabs platform: Next.js, mmlabs Identity sign-in, the shared mmlabs Postgres and
tudocuatui-style deploy. It is not a new product.

## 2. Users and roles

Everyone signs in with an **mmlabs Identity** account. simap has no local accounts, no passwords and no self-signup
(Ming, 2026-11-20): it only hosts the Identity sign-up screens (D53), and an account still needs an org role from
Identity (invitation, join link or code, or verified email domain; D220) before it sees any org data.

**Organizations (D5).** simap is an Identity app with `org_mode = required` (org-admin-api USR-06a), like calechip:
- An *organization* (org) is the tenant. Every simap row except global config belongs to exactly one org, and every
  read and write is scoped by the `org` claim of the caller's token. Data of one org is never visible to another.
- mmlabs **Super Admin** (Identity staff, in the mmlabs admin portal) creates orgs and appoints each org's admin. simap
  has no Super Admin screen of its own. A Super Admin can also open and manage any org inside simap (D75, D86), see
  *Roles*.
- An org's **admin** manages that org inside simap. Admins are appointed in the admin portal, never inside simap (as
  ricotdin's admin role, D5).
- Managers and users join an org by **invitation** (D11): an org admin or manager invites an email from simap
  (Identity invitations, `simap:org:invite`; an inviter cannot grant more than they hold), and Super Admin can also
  add people in the admin portal. The role is chosen when inviting; changing the role of someone already in the org
  is done in the admin portal (Identity v1 has no app-side member management).
- Joining without one-by-one invites (D220, Ming 2026-12-17: "làm theo cả 3 hướng"): a **bulk email invite** from
  simap, one Identity invitation per address (AUT-07, now); an org **join link or join code** created by an Admin
  (AUT-08); and **auto-join by verified email domain** (AUT-09). All three grant at most `simap:user`. AUT-08 and
  AUT-09 need a new org-admin-api feature (`docs/requests/org-admin-api-org-join.md`); simap builds them only after
  Identity ships it. The role is always granted by Identity, never by simap (D14, AUT-04, R6).
- Only Super Admin creates orgs (D10); simap has no "create organization" screen.

**Roles.** Roles come from the token's `org_roles` claim (the roles held in that org only), mapped through simap's role
catalog. Per the contract, org data is never authorized from `roles`, except the D86 grant below, and a token with `org` but
no `org_roles` is refused. Role keys registered in org-admin-api (D14):
- `simap:member`: app-scope default role on join; grants no org access.
- `simap:admin` (org owner role), `simap:manager`, `simap:user`: org scope. Admin and manager hold `simap:org:invite`.
- Super-admin grant (D75, D86): a verified token with `org`, `org_access == "super_admin"` exactly, the app-scope role
  `simap:super-admin` (configurable: `SIMAP_SUPER_ADMIN_ROLE`; unset = feature off) in `roles`, empty `org_roles` and a
  lifetime of at most 3600 s gets full Admin in the token's `org` only, never in another org. Any other combination
  grants nothing (403 `forbidden`). Such an account has no member row (it is not listed, cannot be assigned seats and is
  not counted), and every non-GET request it makes writes an audit row `access.super_admin` (actor `sub`, meta
  `{method, route}`). A deactivated member row still blocks it.


| seatMGT role | Identity org role (proposed) | Granted by | Can do (from seatMGT `features.md` + code) |
|---|---|---|---|
| Admin | `simap:admin` | Super Admin, admin portal | Everything a Manager can do, plus create/edit/delete rooms and seats and edit layouts. Manages any device in the org. |
| Manager | `simap:manager` | Invitation (admin) or admin portal | Approves or rejects seat requests. Assigns and removes occupants directly. Manages members, groups/projects and seat tags. Sees the Approvals page. Places, moves and returns any device of the org (D19). |
| User | `simap:user` | Invitation (admin, manager; single or bulk, AUT-07), join link or code (AUT-08), verified email domain (AUT-09), or admin portal | Views all rooms, seats and members of the org (members list: OQ-58). Sees only the devices they hold (owner = their member), never the org's device list (D69, DEV-12). Requests an empty seat. Places, edits, transfers and returns own devices (D63). Uses My Portal (POR, D70). |

- Every tier has My Portal (POR) for its own seats, devices and profile; Manager and Admin also keep the full Devices
  page (D70).

- Roles are per org; there are no per-room roles (seatMGT decision, kept).
- A token without `org`, or with no simap role in `org_roles`, cannot read or write org data (403). Such a token is
  only used to list or pick the user's orgs (AUT-06).
- Several roles in one org: the highest tier wins, Admin > Manager > User (D15).
- **Role changes (D7).** A role change or removal is made in Identity. It reaches simap when the browser gets a new
  token. simap makes that fast instead of waiting for the token to expire: the client re-mints the token
  (`/auth/token`) after a 403 from simap and retries once, on org switch and on every sign-in, and the shell offers
  "refresh permissions". Identity can also revoke the session (logout or token deletion), after which `/auth/token`
  fails and the user is signed out. A demoted user who keeps an old token keeps old rights until it is re-minted or
  expires (up to 12 h); Ming accepted this, with re-mint/revocation as the remedy.

**Member = org account (D12).** Every person in simap is an mmlabs Identity account (the shared user service); simap
keeps **no** person records without an account. A *Member* is simap's profile of one account in one org, keyed by
(`org`, `sub`): email from the token, plus simap fields (display name, employee code, group). simap never stores
passwords or Identity data beyond these, except one role snapshot per member (`tier`), used only to choose who
receives Manager+ notifications (NTF-01) and never to authorize (D127). How simap learns about accounts (D16): a member appears on the account's first visit (now), and simap syncs the
org's member list from an app-facing Identity endpoint once org-admin-api ships it (requested). Display name (D17): the
member fills it on first visit (default: email local part), Managers can edit it; an Identity display name becomes the
default once the members endpoint or a token claim provides it.

## 3. Platform (decided by Ming, 2026-11-20)

- **App:** one Next.js app (App Router) that serves both the UI and the API. One app, one deploy. Node 22, pnpm,
  TypeScript (CLAUDE.md).
- **Auth (D4):** mmlabs Identity (org-admin-api, `https://api.mmlabs.online`), **token in the browser** (the
  tudocuatui pattern, OQ-6 option A):
  - The browser signs in through `/api/v1/auth/login`, lists accounts (`/auth/accounts`), joins
    (`/auth/apps/simap/join`), lists its orgs (`/auth/orgs`), and gets an access token from `/auth/token` with
    `audience: "simap"` and the chosen `org_id`. The token lives in memory only (never in a cookie or `localStorage`;
    it can be ~5 KB) and is renewed before `exp`.
  - Every simap API call is a Next.js **route handler** under `/api/*`, called with `Authorization: Bearer <token>`.
    The handler verifies the token (port of tudocuatui `server/identity.js` + `jwks.js`) and reads `sub`, `email`,
    `org`, `org_roles`.
  - Consequence: pages that show org data render on the client and fetch from `/api/*`. Server Components and server
    actions do not see the token, so they never read or change org data.
- **Database (D3):** the shared self-hosted mmlabs PostgreSQL, with its own database and role `simap`.
- **Deploy (D8):** as tudocuatui. A Docker image runs on the home server behind a Cloudflare Tunnel at
  `simap.mmlabs.online`. A one-shot `migrate` container runs before the app container is replaced; the app never
  migrates. Ming registers the Identity app and the hostname later (`work/ming-todo.md`).

**Tooling (D2): the same as tudocuatui, no extra layers.**
- Data access: `pg` (node-postgres) with hand-written SQL. No ORM, no query builder.
- Migrations: tudocuatui's migrator and rules, copied: plain SQL files `db/migrations/YYYYMMDDHHMMSS_name.sql`,
  forward-only, checksums recorded, one transaction per file, advisory lock, expand-then-contract so the previous image
  still works (D3). No down files.
- Tokens: `jose`. Styling: Tailwind CSS v4. Formatter: oxfmt. Tests: Vitest.
- Tests in the first phase: **light unit tests only** (pure logic: invariant checks, code generation, validation, token
  verification, role mapping). No e2e runner and no DB integration suite yet.
- Still for the scaffold ticket to settle within these lines: Next.js layout and R1 layering, validation approach,
  icons/fonts, ID format, health endpoint names. seatMGT's dnd-kit for the layout editor is a reference.

## 4. Domain model (conceptual)

This lists entities, not tables. The DB ticket chooses the schema. Every entity carries `org_id` (the Identity org
UUID from the token's `org` claim); "unique" below means unique **within the org**, and references never cross orgs
(composite keys or checks with `org_id`). simap does not copy org names or memberships from Identity beyond what it
needs to show.

| Entity | Key fields | Notes |
|---|---|---|
| Room | org, code (unique, e.g. `C302`), name, description, floor, disabled at (optional), disabled by (optional), music lounge (yes/no, default no; PRE-15), lobby (yes/no, default no; PRE-16) | Layout fixtures belong to the room (LAY-03); a placed fixture keeps its library `sprite_key`, which also names its map item (LAY-07). Disabled = `disabled at` set (ROO-03, D96); a disabled room has no occupied seat and plays no music. Music lounge (D173) is added by an expand migration with phase C. Lobby (D216) is added by an expand migration; a lobby has no seats (OQ-280) and may also be a music lounge; an org may have many. |
| Seat | org, code (unique, `<room code>-NN`), sequence no. (unique within the room), room, occupant (member, optional), group tag, project tag, layout geometry (x, y, rotation, width, height) | Status is **not stored** (invariant 6). |
| Member | org, Identity `sub` (unique in the org, required), email (from the token), display name, employee code (unique, optional), group (optional), profile photo (optional; stored file reference, POR-05), pixel character look (optional; preset part per layer: skin, hair colour, hair style, shirt colour, POR-06; with VIS-06, in `pixel_look_v2`: references to the org's CharacterOption rows for skin, hair colour, hair style, shirt colour, pants and shoes colour, and optional WardrobeItem references for top or outfit, headwear and face), role snapshot `tier` (optional: user / manager / admin), left out of Top Hoa Hậu `earners_hidden` (yes/no, default no; D253) | Profile of one org account (D12). `tier` is stamped from the member's own token on `GET /api/me` (never from the D86 grant) and refreshed from Identity `org_roles` on member sync; it lags like token roles (D7), is not sent to clients and never authorizes (D127); besides notification recipients it is read only to leave Admins out of the cookie boards (PTS-08, D187, D226). No photo = fallback (OQ-57); no stored look = look derived from the member id as before (D71; with configurable options: OQ-96). The reference form is stored in `pixel_look_v2`; the index column `pixel_look` is converted and dropped by a contract migration after VIS-06 (R2, D143). |
| Device | org, name, type, inventory number (unique), MAC (unique, optional), serial number (unique, optional), manufacturer, brand, owner (member, optional; empty = org inventory, D63), expiry date and note of the current holding, seat (optional; empty = not placed), role at the seat (primary / secondary) | Owner changes only through assign, transfer and return (DEV-07 to DEV-09). |
| DeviceHandoff | org, device, kind (transfer / return / extension), from member, to member (transfer), requested by, note, new expiry (extension), status (pending / confirmed / declined / cancelled), decided by, decided at | At most one pending per device (DEV-08 to DEV-10). Device history (DEV-11) is read from these rows and the audit log. |
| SeatRequest | org, seat, subject member (who will sit there), created by, status (pending / approved / rejected / cancelled), note, decided by, decided at | |
| DeviceType | org, name (unique, case- and space-insensitive), desk slot, optional image | Org catalog (D61); devices match it by name, no reference. |
| MapItem | org, library key (unique; a base key of the sprite library, e.g. `door`, `table.meeting`, `plant.small`, `floor.wood`, `desk.single`, `chair.office`), name (unique, case- and space-insensitive), palette group, order, size (width × height in tiles), shown in palette (yes/no), art per direction: library sprite, another bundled package sprite, or a custom image | Per-org catalog of the existing library items (LAY-07, D64, D66). One row per library item, seeded per org; phase 1 has no Admin-created item kinds. Placed fixtures keep `sprite_key`; the catalog row is found by (org, library key). LAY-07 phase 3 (D151): Admin-created rows with a server key `custom.<n>`, plus kind (furniture / wall / floor), blocks (yes/no) and directional (yes/no), fixed after creation; never deleted. Sit spots (PRE-09: `chair.public`, `sofa`) come from the library, not from a column; `chair.public` is a new library key seeded as a fixture row, not a new item kind. `jukebox` (PRE-14, D173) is seeded the same way; at most one placed per room. `kiosk.lottery` (GAM-04, D210) is seeded the same way; at most one placed **per org** (OQ-270). `arena.pet` (GAM-08, D236) is seeded the same way; at most one placed per room (OQ-347). `table.xidach` (GAM-13, D255) is seeded the same way; at most one placed per room. `table.xidach.large` (7 × 5 with chairs, D269) follows it, seeded the same way; one xì dách table per room counting both keys, and the only item larger than 4 × 4. `machine.tug` (GAM-18, D256) is seeded the same way; several may be placed per room (OQ-385). The decor keys `rug`, `picture.wall`, `plant.cactus`, `plant.tall` and `counter.coffee` (SIM-178) are seeded the same way. `scene.tet` (PRE-17) is seeded the same way; its standing spots come from the library, and several scenes may be placed per room (OQ-392, D274). |
| SeatSet | org, name (unique, case- and space-insensitive), mode (desk + chair / desk only / chair only), desk item (`desk` group, 2 × 1), chair item (`chair` group), art per direction for its desk and chair, hidden (yes/no), default (yes/no) | LAY-07 phase 2 (D107). Several per org; the seeded "Standard" set (`desk.single` + `chair.office`) is the default and cannot be hidden. Every seat stores its set. Never deleted. |
| CharacterOption | org, kind (skin / hair colour / shirt colour / pants and shoes colour / hair style), name (unique within its kind, case- and space-insensitive), colour (colour kinds) or built-in style key (hair style), built-in key (seeded rows only), order, hidden (yes/no) | VIS-06 (D136). Seeded per org from today's ramps and the built-in hair styles; existing looks map to these rows. Admins add colours; hair styles are built-in only. Never deleted; a hidden option stays on members who wear it. |
| WardrobeItem | org, slot (top / outfit / headwear / face / pet (VIS-08, D208; never recolourable); hand later, with status hand props, D156), name (unique within the slot, case- and space-insensitive), art (bundled sprite key or uploaded sheet file reference), hair mode (headwear: full / trim / hidden), recolourable (yes/no), order, hidden (yes/no), licence confirmed by and at (uploads) | VIS-06, VIS-07 (D137). Bundled starter items seeded per org; Admin uploads belong to their org and are worn only there. Free to wear, unless the points shop (PTS-09, D160) gives the item a price (optional, whole points ≥ 1; empty = free); a priced item is worn only after a WardrobeUnlock. Never deleted. |
| OrgAiSetting | org (one per org), provider (`anthropic` / `gemini`), model, key ciphertext, key IV, key version, key last 4, updated by, updated at | BYOK AI setting for LAY-08 (D111, D117). The key is encrypted with the current keyring key (`org_id` as AAD), never returned (only last 4) and never logged. No row, or a key that cannot be decrypted = feature off for the org. |
| OrgSeason (SHL-04, SHL-06, SHL-07) | org (one per org), season key (optional; empty = off; `christmas`, `tet`), effects (set of effect keys switched on, e.g. snowfall, season cursor; SHL-06), maintenance on/off (SHL-08), updated by, updated at | Seasonal colour theme and effect switches of the org (SHL-04, D146; SHL-06, Ming 2026-12-07); table `org_settings`. No end date (OQ-103). The season key and effect keys are plain text checked against the season list in code at the API, not a DB enum, so adding a season needs no migration (effects shape: OQ-127). No row, empty key or a key no longer in the list = no season and no effects; an effect counts only if the current season defines it. The season and effects are not used for authorization; the maintenance switch is (SHL-08). |
| AiLayoutRun | org, room, actor (Identity `sub`), prompt (≤ 2,000 chars), provider, model, step (`size` / `layout`), outcome (`ok` / `prompt_invalid` / `provider_error` / `bad_output`), reason, summary, image sha256 / width / height (optional, LAY-08 phase 2), created at | One row per AI generation attempt (LAY-08, D115); keeps the prompt outside the audit `meta`, which SYS-03 keeps small. One audit row (`ai_layout.generated` / `ai_layout.refused`) points to it by id. Kept indefinitely like audit (D38). The image columns are set when the run sent the room's plan image; the image bytes are never kept in the run (OQ-238). LAY-08 phase 3 (D203): a suggest run for a new room is a `size` run recorded against a server-reserved room id before that room exists (`room` has no foreign key); if the room is never created the run stays like a run of a deleted room (OQ-241). No new columns. |
| Room plan image (LAY-08 phase 2, D121) | org, room (one per room), media type (`image/png` / `image/jpeg`), width, height, size in bytes, sha256, bytes, opacity (0–100, step 10, default 40), version, uploaded by (Identity `sub`), uploaded at | Admin-only reference image: background in the layout editor and optional AI input (OQ-228 to OQ-239). Bytes in Postgres, not Drive (D192 precedent, OQ-229); metadata stripped before storage; at most 2 MB and 2,048 px per side. FK (org, room) → room on delete cascade, so a room delete removes it in the same transaction. Never shown to Managers or Users, never in exports or logs. Expand-only migration. LAY-08 phase 3 (D203): may also be written in the room's create transaction (version 1); never stored before the room exists (OQ-240). |
| AiLayoutLease | org, room, lease id, actor (Identity `sub`), started at, expires at | D114 server check (D191): at most one AI run per room at a time. Ephemeral, one row per room; it expires on its own, and release deletes only the matching lease id. |
| Group | org, name (unique), colour | Label only. |
| Project | org, code (unique), name | Label only. |
| AuditLog | org, actor (Identity `sub`), action, entity, entity id, meta, time | One row per change (SYS-03). |
| Presence (PRE, D76) | org, member, room (D216), seat (optional since D216; empty = lobby check-in, PRE-16), work date (UTC+7 day, D35/D79), checked-in at, source (`self` / `provider`), checked-out at (optional), checked-out by (`self` / `provider` / `day_end` / `system`, optional), status (optional; one of four keys, PRE-10, D156; cleared when the presence ends) | One row per member per work date (unique (org, member, work date)); a second check-in that day reopens it (D81). Active = checked in today and not checked out; at most one active per member (PRE-03). A row of an earlier work date counts as ended (PRE-05). Display only, never an attendance record (D78), except that the first check-in of a work date before the org's cutoff earns points (PTS-04, D164); the points ledger keeps only the work date, never the check-in time, and does not reference the row, so retention (OQ-70) does not touch points. D216 (PRE-16): the check-in's room is read from `room`, never through the seat. Expand migration (R2): add `room`, backfill it from each row's seat's room, then make `seat` optional; a non-lobby check-in still has a seat in `room` (server check). Contract steps (e.g. a constraint tying seat and room) come in a later migration once the previous image is gone. |
| Chat message (PRE-08, D92) | org, room, author (member), body (plain text, 1–500 code points, NFC; empty for an image message, which has no caption in v1, D192; cleared on delete), has image (boolean, D192), request id (image posts only, unique per org and author, D168 precedent; the exact column is a plan choice of SIM-202), created at, deleted at (optional), deleted by (optional) | One channel per room. Id ordered by creation (cursors `after` / `before`). Kept 7 days: reads skip older rows, each POST deletes the room's expired rows (bounded). Deleted with its room. Never in exports, search, DSH or audit (only deletions are audited). The body check is relaxed so a row with an image may have an empty body (expand-only migration, R2, D192). |
| Chat image (PRE-08 *Images*, D192) | org, message, mime (`image/png` or `image/jpeg`), width, height, size in bytes, sha256, bytes (`bytea`), created at | At most one per message (primary key (org, message)); foreign key (org, message) to Chat message, on delete cascade; index (org, created at). The bytes live in Postgres (OQ-221; departs from D61 Drive storage for chat images only). Deleted in the same transaction as its message's unsend, expiry, room disable or room delete: no files, no orphans. The org-wide sum of live sizes enforces the 250 MB cap (OQ-224). Bytes never appear in logs, audit, exports, search, notifications or push. |
| Chat read state (PRE-08, D92) | org, member, room, last read message id, updated at | Unique (org, member, room). The last read id is a plain value, not a foreign key (messages expire). Deleted with its room. Drives the unread count. |
| ChatMuteVote (PRE-08 *Vote to mute*, D275) | org, room, target (member), started by (member), created at, ends at (60 seconds later), outcome (empty, `muted`, `lapsed` = ran out or was declined, D277, or `cancelled`) | At most one without an outcome per (org, room, target). Deleted with its room; kept 7 days, swept when a later vote starts. |
| ChatMuteAgreement (D275) | org, vote, target, member, created at | Unique (org, vote, member); never the target. The starter is the first. Deleted with its vote. Member ids never reach members; the audit log keeps them. |
| ChatMuteDecline (D277) | org, vote, target, member, created at | Unique (org, vote, member); never the target. One side per member and vote: agreement or decline (server check). Deleted with its vote. Member ids never reach members; the audit log keeps them when declines ended the vote. |
| ChatMute (D275) | org, member, room of the vote, vote, started at, ends at (15 minutes later) | At most one per (org, member). Room and vote are plain values, so deleting them does not lift the mute. Ended rows are swept after a day, when a later vote starts. An Admin's early end deletes the row. |
| Room position (PRE-09; not stored) | org, room, member, tile (x, y), sit spot (optional), work date, updated at | Server memory only (no table, no audit, never in exports or logs); at most one per member; cleared on check-out, check-in, move seat, move room (PRE-16), end of presence, a return to the own seat, or a layout change that invalidates it; a reload or a closed or hidden page never clears it (OQ-120, D170). Sit spot occupancy (one sitter per spot) is derived from it, and so is a scene's standing spot (one member per spot, PRE-17). Who may sit on a xì dách chair is read from the round (its banker or a XidachHand seat; GAM-16, D269), never stored with the position. |
| MusicTrack (PRE-13, D173) | org, title (1–100 code points, NFC), artist (optional, ≤ 100), format (`mp3` / `mp4`), duration (ms, read by the server from the file), size (bytes), file reference (Drive, server-chosen name), ETag, licence confirmed by and at, uploaded by, uploaded at, hidden (yes/no), deleted at and by (optional; D177, OQ-182) | Org music library: Admin uploads (MP3 or MP4, limits OQ-152, OQ-153: 2 GB per org) and lounge member uploads (MP3 only, PRE-15, D177, OQ-179). Hidden: the row and Drive file are kept and still count toward the limit. Deleted (D177, Ming 2026-12-09; amends OQ-154): by default a tombstone, the Drive file is removed, the size no longer counts, every list, read and audio GET treats it as not found (404) and the delete is never undone (OQ-182). Hiding or deleting drops the track's playlist entries and pending queue items. Uploads, renames, hides, shows and deletes are audited. Never in exports or search. |
| JukeboxPlaylistEntry (PRE-14, D173) | org, room, position, track | One ordered playlist per room, at most 100 entries, a track at most once (unique (org, room, track) and (org, room, position)). References include `org_id`; deleted with the room, or when the track is hidden or deleted. Edits are audited. |
| Music playback (PRE-13 to PRE-15; not stored) | org, room, source (`jukebox` / `lounge`), current track, started at (server time), paused offset (optional); for a lounge: queue items (item id, member, track, added at; with PTS-12 also the cookies paid for the queue price and its ledger row) | Server memory only (no table, no audit, never in exports or logs), like Room position. Cleared on restart, when the room is disabled or deleted, the jukebox is removed or the lounge mark is cleared; a lounge queue of an earlier UTC+7 work date counts as empty. The lounge queue stays in memory (OQ-160, Ming: loss on restart accepted). |
| Notification (NTF-01, D118) | org, member (recipient), kind, entity ref (entity type + id), payload summary, read at (optional), created at | One row per event per recipient. The entity ref is a plain value, not a foreign key (the entity may be gone). Kept 30 days: reads skip older rows, each write deletes the recipient's expired rows (bounded), no cron. Drives the bell's unread count. The entity ref may be a room (chat mention, D132; the message id is in the payload). |
| Announcement (NTF-02) | org, title (1–80 code points), version label (optional, 1–20), body (plain text, 1–2,000 code points, NFC), request id (UUID, unique in the org), published by (Identity `sub`), published at, withdrawn by (optional), withdrawn at (optional) | Org-wide Admin banner. Current = the org's latest by published at, if not withdrawn; at most one shows. Never edited or deleted; kept indefinitely for the Admin history (D38). Publish and withdraw are audited. Written and published by an Admin of the org for that org only (OQ-177, Ming 2026-12-09). |
| AnnouncementDismissal (NTF-02) | org, announcement, account (Identity `sub`), dismissed at | Unique (org, announcement, `sub`). Keyed by `sub`, not member, so the D86 grant (no member row) can close it. A new announcement has no rows, which is the "reset". Not audited (like chat posts). Never read for authorization. |
| PointsSettings (PTS-02, D162) | org (one per org), enabled (default off), per auto rule (first check-in `checkin` (D180, OQ-190), early check-in, device return on time, profile complete): on/off and points, early check-in cutoff (UTC+7 time of day), kudos points, kudos weekly budget, kudos pair limit, Manager per-grant cap, Manager weekly budget (per UTC+7 ISO week; column `manager_monthly_budget` kept, D209), Admin per-grant cap, music upload price, music queue price, music skip price (PTS-12; whole numbers 0–1000, 0 = free; defaults 1, 1, 2), event ranking on (default off, D241), updated by, updated at | No row = feature off. Not used for authorization. The music price columns come with an expand migration (R2, OQ-199). |
| PointsLedger (PTS-01, D160, D161) | org, member, amount (whole number, never 0; shown to people as cookies, D179), source (`checkin` (D180) / `checkin_early` / `device_return_on_time` / `profile_complete` / `mission` / `kudos` / `grant` / `reversal` / `purchase`; music spends and refunds per PTS-12, proposed `music_upload` / `music_queue` / `music_skip` / `music_refund`, OQ-199; SiLoteri per GAM-03 (D210): `lottery_ticket` (−price, ref = ticket id), `lottery_prize` (+, ref = draw id; D219, OQ-297 default: one row per member per draw = their jackpot share + the draw's 2-digit prize × their exactly-2 tickets, so the ref stays the draw id and never collides; refs are never suffixed, the history reads ref as a uuid); there is no lottery refund source (OQ-263, OQ-274)); cookie gifts per PTS-16 (D233): `gift_sent` (−amount, sender) and `gift_received` (+amount, recipient), both ref = the request id; pet battles per GAM-09 and GAM-10 (D236): `battle_stake` (−stake, each fighter), `battle_payout` (+2 × stake, winner) and `battle_refund` (+stake, each fighter after a draw or void match), all ref = match id; xì dách per GAM-17 (D255): `xidach_hold` (−the bank, or −2 × the bet) and `xidach_return` (+what is left after the result; no row when nothing is left), ref = round id for the banker and hand id for a player; tug-of-war per GAM-22 (D256): `tug_play` (−50) and `tug_reward` (+the reward), both ref = play id; event hold (D242): `event_hold` (−balance) and `event_return` (+the same amount), both ref = hold id, ref (plain value, not a foreign key: work date, handoff id or `profile` for auto rules; the browser request id (UUID) for human-started writes, D168; PTS-12 refs per OQ-199), reason (shown to the member), actor (Identity `sub`, or `system` for auto rules), reverses (ledger id, `reversal` only), earn month (first day of the UTC+7 month the row counts in; a reversal copies it from the row it reverses, OQ-149), created at | Append-only: never updated or deleted; no balance column anywhere. Unique (org, member, source, ref) for every source (D168), so each event pays once and a re-sent request writes nothing new. Spend balance, earned totals and ranking are sums over this table inside one org. Kept indefinitely like audit (D38). |
| Mission (PTS-06, D163, D165) | org, title, description, external link (optional, `https` only), reward points, max claimants (optional), due date (optional), status (open / closed), created by (member), created at, closed at | Created by a Manager+ within the Admin's limits. Never deleted; closed instead. |
| MissionClaim (PTS-06) | org, mission, member, status (pending / approved / rejected / withdrawn), note, decided by, decided at, created at | Unique (org, mission, member) (OQ-150). An approval writes one `mission` ledger row with ref = claim id. |
| Kudos (PTS-07, D166) | org, from member, to member, reason (1–200 code points, NFC), points, week (UTC+7 ISO week), created at | from ≠ to (DB check). Writes one `kudos` ledger row for the recipient (ref = kudos id). Budget and pair limits are counted from these rows. |
| CookieGift (PTS-16, D233) | org, from member, to member, amount (whole number > 0), message (optional, 1–200 code points, NFC), request id, created at | from ≠ to (DB check); unique (org, request id). Writes one `gift_sent` ledger row for the sender and one `gift_received` row for the recipient in the same transaction; the sender's balance is checked under a per-member lock. |
| WardrobeUnlock (PTS-09) | org, member, wardrobe item, ledger row (the `purchase` row), unlocked at | Unique (org, member, item). Kept forever, also when the item is hidden or its price changes. |
| LotterySettings (GAM-01, D210) | org (one per org), enabled (default off), draw interval (D222: hours + minutes stored as whole minutes, 1–1,440, default 240 = 4 hours; was hours 1, 2, 3, 4, 6, 8, 12 or 24, kept during the expand phase, OQ-322), schedule anchor (D222: the instant draw times are counted from, set on enable and on an interval change, OQ-321), ticket price (default 10), starting jackpot (default 1000), 2-digit prize (D219; default 100, range OQ-296; 0 = no 2-digit prize), show winner names (default on, OQ-265), carried jackpot (cookies rolled over into the next draw; at most 99,999,999, GAM-02), updated by, updated at | SiLoteri settings and running jackpot of the org; the first section of Configurations → Gaming. No row = off. Expand-only migration (R2). Ranges OQ-277. Not used for authorization. |
| LotteryDraw (GAM-02, D210) | org, draw no. (1, 2, … per org), opened at, sales close at (draw at − 10 s when the interval at opening is under 10 minutes, else − 1 minute; D222), draw at (schedule anchor + a whole number of intervals, D222, OQ-321; was an aligned slot, OQ-267), price (copied from the settings when the draw opens, OQ-268), match rule (`exact` for draws opened before the D219 deploy, `any_order` for draws opened after it; set when the draw opens and never changed, OQ-298), 2-digit prize (copied from the settings when the draw opens; 0 on `exact` draws), seed added (the starting jackpot when this draw follows a win or the first enable; else 0), carry in, commitment (SHA-256 hash, OQ-262), drawn number and salt (secret until draw at), status (open / settled), jackpot (≤ 99,999,999, GAM-02), winning ticket count, prize per winning ticket, remainder carried, 2-digit ticket count and 2-digit total paid (D219; 0 on `exact` draws), settled at | Unique (org, draw no.). The drawn number is stored as today (0–999); under `any_order` it is read as three digits drawn one by one (GAM-02). The drawn number and salt never leave the server before `draw at` (no API, log or audit returns them). Kept indefinitely (results history). |
| LotteryTicket (GAM-03, D210, D219) | org, draw, member, number (0–999, shown as three digits; stored and shown as entered, also on `any_order` draws, D228), digit set (D219: the three digits sorted, e.g. 581 → "158"; set only on `any_order` draws, null on `exact` draws), price paid, purchase request id (D168), status (active / won / won_2 / lost; `won_2` = exactly 2 digits matched, D219), digits matched (0–3, set at settlement), created at | On `exact` draws: unique (org, draw, member, number). On `any_order` draws (D219): unique (org, draw, member, digit set), so 581 and 158 are one ticket and a member holds a digit set at most once per draw. A member holds at most 500 tickets per `exact` draw (OQ-257) and, by default, at most 80 per `any_order` draw (only 220 digit sets exist, OQ-302); no limit on the draw total. Expand migration (R2): new nullable columns and a unique index on the digit set (nulls never collide). Each ticket has one `lottery_ticket` ledger row (ref = ticket id). Visible only to its member; no screen lists other members' tickets. |
| PetBattleSettings (GAM-08, D236) | org (one per org), enabled (default off), highest stake (default 20), daily stake cap per member (default 50), updated by, updated at | Second section of Configurations → Gaming. No row = off. Ranges OQ-344. Expand-only migration (R2). Not used for authorization. |
| PetBattle (GAM-09, GAM-10, D236) | org, room (plain value, so a deleted room keeps the record), challenger, opponent (empty until accepted), each fighter's pet (wardrobe item, fixed at the start), stake, request ids (D168), status (open / cancelled / expired / running / finished), outcome (win / forfeit / draw / void), winner, opened at, started at, ended at | One row per challenge and the match it becomes. At most one open or running per (org, room) and per member. Challenger ≠ opponent (DB check). A running match owns two `battle_stake` rows; a finished one also owns one `battle_payout` or two `battle_refund` rows, and its rows sum to 0. Kept indefinitely. |
| PetBattleRound (GAM-10, D236) | org, match, round no. (1–10), deadline, each fighter's move (attack / guard / special; empty = not chosen), damage to each, resolved at | Unique (org, match, round no.). A move leaves the server only to its owner until the round is resolved. |
| XidachSettings (GAM-13, D255) | org (one per org), enabled (default off), updated by, updated at | Third section of Configurations → Gaming. No row = off. No bet limits (D254). Expand-only migration (R2). Not used for authorization. |
| XidachRound (GAM-15, D254, D255) | org, room (plain value, so a deleted room keeps the record), banker (member), lowest and highest bet, bank, status (betting / players drawing / banker drawing / finished / cancelled), deck order (set at the deal), banker's cards, whether the banker has ended, deadline of the current step, request id (D168), opened at, dealt at, ended at | At most one unfinished per (org, room). A member is in at most one unfinished round per org, as banker or player. Bank ≥ 2 × highest bet and ≥ 2 × the sum of the bets. The deck never leaves the server. The ledger rows of a finished or cancelled round sum to 0. Kept indefinitely. |
| XidachHand (GAM-15, D254, D255) | org, round, member, seat (1–6, in the order of the bets; it also names the chair on the map, GAM-13 *Chairs*), bet, cards, whether the player has ended, result (win / lose / tie), amount won or lost, request id (D168) | Unique (org, round, seat) and (org, round, member); the member is not the round's banker. Cards leave the server only to their owner until the reveal (GAM-17). |
| TugSettings (GAM-18, D256) | org (one per org), enabled (default off), updated by, updated at | Fourth section of Configurations → Gaming. No row = off. Fee and rewards are constants in code (OQ-387). Expand-only migration (R2). Not used for authorization. |
| TugPlay (GAM-20, D256; details OQ-377 to OQ-384) | org, room and machine tile (plain values, so a removed machine keeps the record), member, opponent (1–5), week (UTC+7 Monday, from the start), fee and reward amounts used, random start value, request id (D168), status (running / won / lost / unfinished), reward paid (yes/no), input list, started at, ended at | One row per paid play. A running row past its result deadline counts as unfinished: no reward, no refund; the member's next start marks it so. At most one paid win per (org, member, week, opponent), kept by the DB. This week's ladder is read from these rows, not stored. Owns one `tug_play` row and at most one `tug_reward` row. |

## 5. Locked invariants (seatMGT, kept unchanged)

The server enforces all of these (SYS-02). Where Postgres can express an invariant as a constraint, the DB enforces it
too.

1. A seat has at most one occupant.
2. One person may occupy several seats.
3. A seat has at most one primary device, and it must be owned by the seat's current occupant.
4. A seat may hold any number of secondary ("borrowed") devices, owned by anyone.
5. A device may be unassigned, in inventory. A device with no owner (org inventory, D63) is never at a seat.
6. Seat status (empty / occupied) is *derived* from the occupant and never stored.
7. Seat codes are generated from room code + port sequence (e.g. `C302-01`) and never typed in by hand.
8. When an occupant leaves a seat, the primary device on that seat becomes secondary.

## 6. v1 scope: seatMGT parity

v1 covers every ✅ feature in seatMGT `features.md`, with the same IDs, plus the features seatMGT built that
`tracking.md` lists as "not previously tracked" (LAY-03, LAY-05, SYS-03, SYS-04, SHL-01, SHL-02). Features that
depend on a 🟡 open decision link to their open question. "Manager+" means Manager or Admin.

### AUT — Authentication and account

**AUT-01 Sign in / sign out**
- [ ] The sign-in page signs in against Identity (email + password at Identity). simap never sees or stores a password.
- [ ] An Identity account that has not joined app `simap` gets the join step (`/auth/apps/simap/join`) when the app's
  join policy allows it. The join runs only after the user clicks (tudocuatui D8 pattern). Joining the app alone gives
  no org access (AUT-06).
- [ ] Wrong credentials show a clear message. No message reveals whether the email exists.
- [ ] Sign-out calls Identity `/auth/logout` and drops the access token. The next request to a protected page or API
  is refused.
- [ ] simap hosts sign-up, forgot-password, verify-email and reset-password pages that call Identity (D53). The
  sign-in page links to them and lists accounts already signed in on this browser as "Continue as <email>"
  (`/auth/accounts`) (D33).

**AUT-02 Session**
- [ ] A signed-in user stays signed in across page loads and tabs until the Identity session ends. The access token is
  renewed before it expires.
- [ ] Every `/api/*` route handler gets the caller's verified identity: `sub`, email, `org`, simap tier (from
  `org_roles`, or Admin via the D86 grant), linked member. Org data is read and written only with that `org`.
- [ ] Token rules, following org-admin-api `consumers.md` as tudocuatui applies them: ES256 only; keys from the JWKS
  URL, cached; a header carrying `jku`/`x5u`/`jwk`/`x5c` is refused; exact `iss`; `aud` = `simap`; `typ` = `at+jwt`;
  `exp`/`iat`/`sub`/`jti` required; small clock leeway; `email_verified` true; `sub` is a UUID. Any failure is 401.
  `org` present without `org_roles` is 401. A valid token without `org` or without a simap org role gets 403 on org
  routes, unless the D86 super-admin condition holds (see *Roles*). If the JWKS is unavailable the answer is 503, so the client keeps the session instead of signing out.
- [ ] The token is kept in browser memory and sent as a bearer header (D4). It is never put in a cookie, in
  `localStorage` or in a URL, and never logged. Several tabs stay in step (tudocuatui refresh lock + channel).
- [ ] After a 403 from simap the client re-mints the token once and retries; a second 403 shows "no permission" (D7).
  While the org is in maintenance (SHL-08) a Manager or User gets 403 `org_maintenance` and the maintenance screen
  instead of "no permission".

**AUT-03 Account management**
- [ ] Accounts are created, edited and removed in mmlabs Identity, not in simap (Ming, 2026-11-20: "no local
  passwords"). simap only hosts the Identity sign-up and password screens (D53).
- [ ] Orgs and org admins are managed by mmlabs Super Admin in the admin portal (D5). simap has no screen for creating
  orgs or appointing admins.
- [ ] Admins and managers invite people by email with a role (D11): simap implements the invitation form and the
  `/accept-invitation` page from the contract (fragment token cleared, `Referrer-Policy: no-referrer`, sign-in with
  exactly the invited address). An inviter never offers a role above their own. Many addresses at once: AUT-07.

**AUT-04 Role assignment**
- [ ] Each account maps to exactly one simap tier per org: the highest simap role in `org_roles` (OQ-4), or Admin via the D86 super-admin grant.
- [ ] Roles are granted in Identity. simap shows them read-only ("managed in mmlabs"). A change takes effect when the
  token is re-minted (D7).

**AUT-05 Role tiers**
- [ ] Three tiers, User < Manager < Admin. Each tier can do only what section 2 lists.
- [ ] No Viewer tier in v1 (D25).

**AUT-06 Pick and switch org** (new; D5)
- [ ] After sign-in the client lists the account's orgs for simap (`GET /auth/orgs`). With one org it enters it
  directly; with several it shows a picker (D13); with none it shows "You are not in any organization yet" and how to get
  access. The chosen org is remembered on the device (an id, not a token).
- [ ] The shell shows the current org's name and lets a user with several orgs switch; switching re-mints the token
  with the new `org_id` and reloads all data. Nothing from the previous org stays on screen.
- [ ] `403 org_access_denied` from Identity (org suspended or access removed) drops the remembered org and goes back to
  the picker.
- [ ] (With AUT-08) The "not in any organization yet" screen and the picker offer "Have a join code?", which opens
  `/join`. (With AUT-09) an org the account may join by its verified domain shows in the picker per OQ-316.

Joining without one-by-one invites (D220, Ming 2026-12-17: "làm sao để có link mời mà khi user tạo acc từ link đó
hoặc nhập mã mời thì sẽ auto có quyền user ở ORG được mời", then "làm theo cả 3 hướng"). AUT-07 is simap-only and
can be built now. AUT-08 and AUT-09 wait for org-admin-api (`docs/requests/org-admin-api-org-join.md`, not sent
yet): simap never grants or stores a role, and Identity emails invitation tokens without returning them, so a link
cannot be built on invitations. Common rules for all three:
- The role is at most `simap:user` (OQ-305 for AUT-07; fixed for AUT-08 and AUT-09). Roles still come only from
  `org_roles` (R6, AUT-04); a member row is still created on the first visit (D16).
- Risk accepted with the feature: anyone who joins as a User sees every room, seat and member of the org (section 2,
  OQ-58). A leaked link or code is therefore a data exposure; expiry, use limits, domain limits, revoke and the
  joined list (AUT-08) are the controls, plus removal (MEM-01).
- Every create, revoke and domain change made from simap is audited (SYS-03), and how each member joined is shown
  when Identity reports it (OQ-320).

**AUT-07 Bulk email invite** (new; D220; simap only, now)
- [ ] On the Members page the Invite dialog has a "Many addresses" mode for the same callers as the single form
  (Admin and Manager, OQ-306). The inviter pastes a list; addresses are split on commas, semicolons, spaces and new
  lines, `Name <a@b.c>` keeps only the address, case-folded and de-duplicated. At most 200 addresses per batch
  (OQ-307); more is refused in the dialog before anything is sent.
- [ ] Role: `simap:user` only (OQ-305); Managers and Admins are still invited one by one with the single form. The UI
  never offers, and `POST /api/invitations` keeps refusing (422 `role_not_allowed`), a role above the inviter's own.
- [ ] Before sending, a preview lists each row as *Will invite*, *Invalid address*, *Duplicate*, *Already a member*
  (an existing member row with that email, active or deactivated) or *Already invited* (a pending simap invitation);
  the last two are skipped (OQ-308). The inviter confirms with "Send N invitations".
- [ ] The browser sends one Identity invitation per row with the existing cookie-mode call
  (`POST /auth/orgs/{org_id}/invitations`, `identityClient.invite`), one at a time with at least 500 ms between calls
  (OQ-307). After each 201 it records the row with `POST /api/invitations` (as the single form), which writes the
  pending invitation and one `invitation.create` audit row with meta `{role, batch}` (OQ-309). simap sends no email;
  Identity does.
- [ ] A 429 pauses the whole batch for `Retry-After` (shown as "Waiting for Identity…"), then retries that row, up to 3
  times, then marks it *Rate limited*. A refusal that affects every row (`session_invalid`, `org_invite_unavailable`,
  `org_access_denied`, `origin_not_allowed`) stops the batch and marks the rest *Not sent*. Any other refusal marks
  only that row *Refused* with a plain-English reason and continues.
- [ ] A result list shows one line per address: *Sent* (with expiry), *Sent, not recorded* (Identity accepted, the
  simap record failed; it shows in Identity's invitations read, D16), *Skipped* (with why), *Refused*, *Rate limited*
  or *Not sent*. "Retry failed" re-sends only *Rate limited* and *Not sent* rows; "Copy failed addresses" copies them.
- [ ] Closing or reloading the tab stops the batch; rows already sent stay sent and listed as pending invitations
  (MEM-01). There is no server-side queue and no stored batch beyond the audit `batch` id.
- [ ] Addresses are never logged (R3) and are stored only as the existing pending invitation rows.

**AUT-08 Org join link and join code** (new; D220; waits for org-admin-api part A)
- [ ] Only an Admin creates, lists and revokes join links, on Members → **Join links** (OQ-310). The calls go from
  the browser to Identity with the Admin's own sign-in (cookie mode, as invitations), so a D86 super-admin grant
  account, which holds no org role in Identity, cannot use it; simap hides the page for it.
- [ ] Each join link has a shareable link and a short code (OQ-311), the role `simap:user` (fixed, not editable), an optional label, an expiry (default 7 days, at most 90; no link without expiry), a maximum number of
  uses (default 50, 1 to 1,000) and optional allowed email domains (OQ-312). At most 20 active join links per org.
- [ ] The list shows label, link and code (copy buttons, OQ-313), created by, expires, uses / maximum and status
  (active, expired, used up, revoked). Revoke is immediate and asks for confirmation; people who already joined stay
  (removing them is MEM-01).
- [ ] Each join link opens a list of who joined through it (email, joined at), read from Identity, so a leaked link is
  spotted and the strangers removed. The Members page shows how each member joined (OQ-320).
- [ ] The link is `<simap origin>/join#<token>`. `/join` clears the fragment at once and is served with
  `Referrer-Policy: no-referrer` (as `/accept-invitation`, AUT-03). Without a link, `/join` shows a code field
  (`XXXXX-XXXXX`, case-insensitive, dash optional).
- [ ] `/join` shows the org name from Identity's preview before anything else and nothing about the org's data. Not
  signed in: it offers sign-in or sign-up (D53) and keeps the token or code across them the same way as the
  invitation token. Signed in: "Join <org> as <email>" joins only on that click (D8 pattern), including the app join
  of AUT-01 if needed; then the token is re-minted for that org and the member is created on the first visit (D16).
- [ ] An account that already has a simap role in that org sees "You are already in <org>" and enters it; its role
  never changes. An unknown, expired, revoked or used-up link or code shows one message, "This link or code is not
  valid. Ask your admin for a new one." A domain mismatch says which domains the link accepts (OQ-315).
- [ ] Brute force: codes carry about 50 bits and Identity rate-limits preview and redeem (OQ-315); simap shows
  `Retry-After` and adds no client-side retry loop.
- [ ] Whether a join waits for Admin approval: OQ-314 (default: no).

**AUT-09 Auto-join by verified email domain** (new; D220; waits for org-admin-api part C)
- [ ] An Admin lists the org's email domains on Members → **Join links** → *Email domains* (OQ-319): add a domain,
  see the DNS TXT record Identity asks for, "Verify", remove (cookie-mode Identity calls; not for a D86 grant
  account, as AUT-08). Identity verifies by DNS only, refuses public webmail
  domains, matches the exact domain (no subdomains) and lets one org per domain own it for simap (OQ-318). At most 10
  domains per org.
- [ ] An account whose verified email is in a verified domain gets `simap:user` in that org from Identity: a new account
  when it signs up and joins simap; an existing account at its next simap sign-in (OQ-316). It then enters the org as
  in AUT-06 and its member row is created on the first visit (D16).
- [ ] An account removed from the org (MEM-01, USR-30) is not re-added by its domain; only an invitation or a join
  link brings it back (OQ-317). A member deactivated in simap stays deactivated (D34).
- [ ] An account that already has a simap role in that org is never changed. Removing or failing re-verification of a
  domain stops future joins; people who joined stay.

### ROO — Room

**ROO-01 Manage rooms** (Admin)
- [ ] An Admin creates a room with code, name, description and floor. A duplicate code is rejected with a clear
  message.
- [ ] An Admin edits a room's code, name, description and floor. The code stays unique within the org. Changing the
  code regenerates every seat code of the room (`C302-01` → `C303-01`) in one transaction, with an audit row (D29).
- [ ] Deleting a room first shows its impact: the number of occupied seats and placed devices.
- [ ] If the room is empty, delete works directly. If not, the Admin must confirm a forced delete. A forced delete
  turns primary devices in the room into secondary, returns them to inventory, deletes the room's seats and drops
  their pending requests. This is seatMGT `deleteRoom(force)` behaviour.
- [ ] Deleting a room deletes its chat messages, their chat images (by cascade, PRE-08 *Images*, D192), its read
  states and its room plan image (by cascade, LAY-08 phase 2) in the same transaction (PRE-08). Nothing is left to remove after the commit.
- [ ] A disabled room (ROO-03) can be edited and deleted like any other room.
- [ ] (PRE-16, D216) The room edit dialog has a **Lobby** switch (Admin only, as the music lounge mark, PRE-15). Marking
  a room that has seats is refused (OQ-280); unmarking ends its lobby check-ins (OQ-287). Deleting a lobby first ends
  its active check-ins, checked out by `system` (D82), in the same transaction.
- [ ] (LAY-08 phase 3, D203) An Admin can also create a room from a floor plan: the AI prefills code, name and
  grid size, and the Admin confirms the same ROO-01 fields, validated by the same validators, before anything is
  created.

**ROO-03 Temporarily disable a room** (Admin; D96, 2026-12-01)

*Problem.* A room goes out of use for a while (renovation, move, a team leaving). Today an Admin can only delete it,
which loses its seats, codes and layout, or leave it visible, so Users keep seeing seats, requesting them and checking
in there. Disabling hides the room from Users and frees its seats while keeping the room, its seats and its layout
for later. There is no reason field and no planned end date: disabled is just disabled.

*Disable*
- [ ] Only an Admin (including the D86 super-admin grant) disables or re-enables a room. A Manager cannot
  (422 `not_allowed`).
- [ ] Before disabling, the Admin sees the impact, as for delete (ROO-01): occupied seats, members affected, devices
  placed in the room, pending seat requests and members checked in there now.
- [ ] On confirm, in one transaction (SYS-02), with the room row locked so no assign, approval, placement, check-in or
  chat post slips in:
  - every occupied seat of the room is released: occupant cleared, primary device demoted (invariant 8, DEV-06);
  - every device placed at a seat of the room goes back to its owner's inventory (as D34); owners and pending
    handoffs are unchanged;
  - every pending seat request for a seat of the room is rejected with the note "Room disabled", decided by the
    Admin, so it shows in the requester's My seat list and My Portal badge (D74);
  - every active check-in in the room ends, checked out by `system` (D82, PRE-05); for a lobby (PRE-16, D216) these
    are the seatless check-ins, found by the presence `room`;
  - the room's chat messages, their chat images (by cascade, PRE-08 *Images*, D192) and chat read states are deleted
    (PRE-08);
  - the room is marked disabled (time, Admin `sub`);
  - after the commit, the room's music stops (D173, OQ-158): its jukebox playback state is cleared (the stored
    playlist is kept, PRE-14) and, for a music lounge, the in-memory queue is emptied (PRE-15); a `music` signal is
    sent. Re-enabling does not restart playback.
- [ ] Disabling an already disabled room returns 200 and writes nothing (idempotent; `apiFetch` may re-send, R7).
- [ ] Audit (SYS-03): one `room.disable` row whose meta lists the released (seat code, member) pairs and the counts of
  devices returned, requests rejected, check-ins ended and chat messages deleted, plus the rows the reused release,
  device, request and check-out paths already write. Enough to put people back by hand after re-enable.
- [ ] Affected members are notified (NTF-01, D125, amends the earlier "no notification"): each released occupant
  gets "seat released" and each requester whose pending request is rejected gets "request rejected".

*While disabled*
- [ ] **Users** never see the room: it is absent from the check-in view's room switcher, browse view and welcome card
  (D99, D108) (PRE-01, PRE-02), search results (DSH-02), the Dashboard (DSH-01) and every picker (Users have no Rooms
  page, D108). Room, seat, layout, presence, chat and room-event APIs answer 404 for a User, as for an id from another
  org (SYS-01).
- [ ] **Manager and Admin** still see it on the Rooms page and room detail, marked "Disabled" (text and icon, never
  colour alone), read-only for occupancy. It is not offered in the check-in view.
- [ ] Nothing new can land in the room, for any tier: assign (SEA-03), request (REG-01), approve (REG-02), device
  placement (DEV-03 to DEV-05), check-in (PRE-03) and chat post (PRE-08) are refused with 422 `room_disabled`,
  checked inside the write transaction. A disabled room never has an occupant (server check; a DB constraint where
  feasible is a plan choice).
- [ ] The Admin can still edit the room's fields and code (ROO-01), its seats and "cannot seat" flags (SEA-01) and
  its layout (LAY-01 to LAY-05), and can delete it.
- [ ] Dashboard: a disabled room is not counted at all, for every tier: its seats are left out of the seat, occupied
  and occupancy totals and it has no room card. CSV export leaves its seats out too. A disabled lobby is left out of
  the "In lobbies now" count (DSH-01, PRE-16).

*Re-enable*
- [ ] An Admin re-enables the room; it shows again to every tier at the next load. Its seats come back **empty**:
  released occupants, devices, rejected requests and deleted chat are not restored. Re-enabling an enabled room
  returns 200 and writes nothing. Audited as `room.enable`.
- [ ] There is no automatic re-enable and no background job.

*Retention.* A disabled room is kept indefinitely with its seats, codes, sequence counter (ROO-02), layout and
fixtures, until an Admin deletes it. Audit rows follow D38.

**ROO-02 Automatic port codes**
- [ ] A new seat's code is `<room code>-<NN>`. NN is the highest existing sequence number in the room plus 1, padded
  to 2 digits. Numbers are never reused: the room keeps a counter of the highest number ever issued (D30).
- [ ] No API or form lets anyone type in a seat code.

**ROO-04 Bulk import of rooms and seats from CSV** (Admin; D119, Ming 2026-12-03; P2)
- [ ] Only an Admin (including the D86 super-admin grant) imports; a Manager or User cannot (422 `not_allowed`) and
  sees no import entry.
- [ ] Input is a CSV file only: no `.xlsx` and no new dependency. One row = one room: code, name, floor and number of
  seats.
- [ ] Each row creates one room and that number of seats. Seat codes come from the room counter (ROO-02, D30); seats
  get default geometry (placed later in the layout editor, LAY-02).
- [ ] Create-only: a row whose room code already exists in the org (or repeats another row's code) is a row error.
  Import never edits or deletes an existing room.
- [ ] Every row is checked with the same validators as the single room and seat forms (ROO-01, SEA-01; `src/lib/validate/`).
- [ ] **Dry run** first: lists every invalid row (row number, field, reason) and writes nothing.
- [ ] **Confirm** applies every row in one transaction, or nothing if any row fails at write time (SYS-02). Re-checks
  run inside the transaction; domain refusals are 409/422, never 401/403 (R7).
- [ ] Every created room and seat is audited (SYS-03) and org-scoped (R6).

**Rooms page and room detail per tier** (D108, Ming 2026-12-03)
- [ ] The Rooms pages (`/rooms`, `/rooms/<code>`, `/rooms/<code>/edit`) are for Manager and Admin only. Users have no
  Rooms nav entry and see rooms only on the check-in view (PRE-01, SHL-01). A User who opens `/rooms` is redirected
  client-side to `/checkin`; `/rooms/<code>` and `/rooms/<code>/edit` redirect to `/checkin?room=<code>`, keeping
  `seat=<code>` when present (the D74 `/requests` pattern), so old links keep working. UX only: the room, seat and
  layout APIs stay open to Users as today.
- [ ] **Manager**: the room list and the room detail with its seat list, where a seat's detail (SEA-05, `?seat=<code>`)
  offers assign / remove occupant (SEA-03), group/project tags (SEA-04) and "cannot seat" (SEA-01). No create, edit,
  disable or delete room and no layout editor entry are shown (Admin-only: ROO-01, ROO-03, LAY).
- [ ] **Admin**: everything the Manager has, plus create, edit, disable / re-enable and delete rooms (ROO-01, ROO-03),
  add and delete seats (SEA-01) and the layout editor (`/rooms/<code>/edit`, LAY).
- [ ] The room detail has no Map tab (and so no Seats | Map tabs) for any tier: the read-only room map lives only on
  the check-in view (PRE-01, LAY "Room view"); the Admin edits the map in the layout editor.

### SEA — Seat

**SEA-01 Manage seats** (Admin)
- [ ] An Admin adds seats to a room and deletes them through the API and a plain seat list on the room page (D47);
  the map editor (LAY-02) places existing seats and can also add new ones. Each seat belongs to exactly one room.
- [ ] Deleting a seat that has an occupant or any device is refused with a clear message (seatMGT guard).
- [ ] Deleting a seat that has pending seat requests drops them: each request is rejected with reason `seat_deleted`
  and its requester is notified (NTF-01), in the same transaction. The audit shows each rejected request.
- [ ] An Admin or Manager marks a seat "cannot seat" with a reason (broken, storage…). Such a seat cannot be
  assigned or requested and shows grey with the reason; its status is still derived (D26).

**SEA-02 Derived seat status**
- [ ] Every view shows a seat as empty or occupied, computed from its occupant. No status column exists.

**SEA-03 Assign / remove occupant** (Manager+)
- [ ] A Manager+ sets a seat's occupant to any member, or clears it.
- [ ] Clearing the occupant turns the seat's primary device into secondary (invariant 8).
- [ ] Assigning a different member to an occupied seat asks for confirmation ("X sits here. Replace with Y?");
  on confirm it replaces the occupant and demotes the primary (D18).
- [ ] Only members known to simap can be assigned (D16).
- [ ] Assigning the current occupant again changes nothing.

**SEA-04 / GRP-02 Tag seat with group / project** (Manager+)
- [ ] A Manager+ sets or clears a seat's group and its project. Tags never affect permissions. seatMGT only displayed
  tags and had no way to set them.
- [ ] On assign, a seat with no group takes the occupant's group; a Manager+ can change it afterwards (D32).

**SEA-05 Seat detail**
- [ ] Any user opens a seat's detail: code, room, status, occupant, primary device, secondary devices with their
  owners, group/project tags. For a User, device details at the seat follow DEV-12: only the devices they hold are
  shown in full; what the panel shows about other devices is OQ-55.
- [ ] The detail is addressable by URL (seatMGT `?seat=<code>` drawer) and always shows current data.
- [ ] Actions in the panel show only to roles allowed to use them.
- [ ] Where it opens, per tier (D108): every tier opens the full seat detail by clicking (or keyboard-activating) a
  seat on the check-in view's map (PRE-01); Manager and Admin also open it from the room detail's seat list
  (`/rooms/<code>?seat=<code>`). The check-in panel never says "open in room page".
- [ ] Check-in panel actions, in place: on an empty seat, "Request this seat" (REG-01); on a seat where the caller has
  a pending request, "Cancel request" (D24). For Manager and Admin the check-in panel adds a "Manage seat" link to
  `/rooms/<room code>?seat=<seat code>`; assign / remove occupant (SEA-03), tags (SEA-04) and "cannot seat" (SEA-01)
  are not on the check-in panel and stay on the room detail.

### DEV — Device

Device lifecycle (D63, Ming 2026-11-25; replaces seatMGT's fixed owner). Two places a device can be when it is not
at a seat: the **org inventory** (no owner; Admins hold it) and a **member's inventory** (owned by that member, not
placed). "Return to inventory" from a seat (DEV-05, REG-03) moves a device into its owner's inventory; only DEV-09
gives it back to the org inventory.

Device visibility (D69, Ming 2026-11-26): Admins and Managers see every device of the org; a User sees only the
devices they hold (owner = their member). "Devices page" below means the Manager+ page; a User works with their own
devices in My Portal (POR-03).

**DEV-01 Manage devices**
- [ ] A device type is picked from the org's device type catalog or typed freely (D37, D61). Each org starts with PC,
  Laptop, Monitor, IP phone and Other.
- [ ] An Admin manages the catalog: add, rename, change the desk slot, delete (name unique in the org, case- and
  space-insensitive, at most 60 characters, at most 100 types; an optional square PNG image, 24 × 24 to 100 × 100 px, at most 100 KB (D68), SIM-036.5, or a
  device sprite picked from the bundled package, D66; image first, then the picked sprite, then the slot's built-in
  sprite). A device's
  type matches a catalog type by name; renaming or deleting a type never changes devices, which then draw as the
  placeholder until their type matches again.
- [ ] A device has name, type, inventory number (unique), and optional MAC (unique if set; format checked), serial
  number (unique if set, trimmed, at most 100 characters), manufacturer and brand (free text, at most 100 characters
  each). Owner is optional: empty means the device is in the org inventory.
- [ ] Only an Admin creates devices (OQ-41); a new device has no owner and is in the org inventory. An Admin edits any
  device's fields; the owner edits their own device's fields. Editing never changes the owner: only DEV-07 to DEV-09
  do.
- [ ] Only an Admin deletes a device, and only while it is in the org inventory with no pending handoff. Deleting a
  device that is placed at a seat is blocked: a warning says it must go back to inventory first and offers "Move to
  inventory" (D31).

**DEV-02 Placement and custody status**
- [ ] Every device list and device detail shows where the device is ("at seat X", "in <member>'s inventory" or "in org
  inventory") and any pending transfer or return. The Devices page (Manager+, D69) filters by all / placed / not
  placed / org inventory / overdue.

**DEV-03 Role at seat**
- [ ] A device in the org inventory (no owner) is never placed at a seat; the app and the DB refuse it.
- [ ] Placing a device as primary is refused unless the seat has an occupant, that occupant owns the device, and the
  seat has no primary yet (invariant 3). The check runs in the app and again in the DB.
- [ ] A Manager+ placing an owned device as secondary has no ownership check beyond the device having an owner (D19).
  A User may place a device only on a seat they occupy (D72); an empty seat or another member's seat is refused 422
  `seat_not_yours`, before any write.

**DEV-04 Lend a device to another seat**
- [ ] Lending to a seat someone else occupies, or to an empty seat, is Manager+ only (D19, D72): a Manager+ places any
  owned device of the org as secondary on any seat. A borrowed device is never primary.
- [ ] A User places their own device only on a seat they occupy (D72). Devices a User lent before D72 stay where they are.

**DEV-05 Move device**
- [ ] A device moves seat to seat (it takes the chosen role; the DEV-03 rules apply) or back to its owner's inventory.
- [ ] The owner moves their own devices, seat to seat only onto a seat they occupy (D72); back to inventory is always
  allowed. A Manager+ moves any owned device of the org to any seat (D19).

**DEV-06 Auto-demote when the occupant leaves**
- [ ] Every path that removes or replaces an occupant turns the seat's primary device into secondary, in the same
  transaction. Those paths are unassign, reassign, approving a request, a forced room delete and disabling a room
  (ROO-03, D96).

**DEV-07 Assign from the org inventory**
- [ ] An Admin or Manager assigns a device in the org inventory to an active member, with an optional note (at most
  500 characters) and an optional expiry date (empty = no expiry; a calendar date, not in the past). The device then
  belongs to that member and is in their inventory, not placed; the member places it themselves. No confirmation by
  the member is needed. An owned device cannot be assigned (it must be transferred or returned first).
- [ ] The member gets an NTF-01 in-app notification for the assign, unless they assigned it to themselves (D129,
  answers OQ-95).
- [ ] An Admin or Manager edits the current assignment's note and expiry date (this is also how an extension is
  granted, DEV-10).

**DEV-08 Transfer to another member**
- [ ] Any owner (every role) starts a transfer of their own device to another active member of the org, with an
  optional note. A Manager+ may start one for any owned device. A device has at most one pending handoff (transfer,
  return or extension).
- [ ] Until the recipient confirms, nothing changes: the device stays with the sender and keeps its seat. The sender
  (or a Manager+) can cancel; the recipient can decline.
- [ ] When the recipient confirms receipt, in one transaction the device leaves its seat (if placed) and lands in the
  recipient's inventory, not placed; the recipient places it themselves. The expiry date carries over (OQ-43).
- [ ] The recipient sees pending transfers to them (badge in the nav, OQ-59; list in My Portal → My devices for
  every tier, POR-03, and on the Devices page for Manager+). A pending transfer shows the recipient the device's name,
  type and inventory number, the sender and the note, so they can confirm or decline before they hold it (D69).

**DEV-09 Return to the org inventory**
- [ ] The owner (or a Manager+) starts a return of an owned device to the org inventory, with an optional note.
- [ ] Until an Admin confirms the device was received, nothing changes; the owner (or a Manager+) can cancel.
- [ ] When an Admin confirms, in one transaction the device leaves its seat (if placed), loses its owner and is in the
  org inventory. Admins see pending returns (badge in the nav, list on the Devices page).
- [ ] An Admin can also take a device back directly, without a request (e.g. the owner was deactivated or removed,
  OQ-44); the history records it as an Admin return.

**DEV-10 Overdue and reminder**
- [ ] A device whose expiry date has passed (UTC+7 calendar day, D35) shows **Overdue** wherever it is listed.
  Overdue is computed when read, never stored.
- [ ] Its owner sees an in-app reminder (nav badge, OQ-59, and a banner in My Portal → My devices, POR-03; Manager+
  also on the Devices page) to ask for an extension or return it; no email in v1. The owner can request an extension (new date, optional note); an Admin or Manager
  approves (sets the new expiry) or rejects it (OQ-42).

**DEV-11 Device detail and history**
- [ ] A Manager+ can open the detail page of any device of the org; a User only of a device they hold (D69): all
  fields, where it is, the current holder (since, note, expiry, overdue), any pending handoff, and its history. For a
  device a User does not hold, the detail and history API answer 404, as for an id from another org (SYS-01).
- [ ] The history lists, newest first, every create, assign, transfer (started, cancelled, declined, confirmed),
  return (started, cancelled, confirmed, Admin return), extension and expiry change: who did it, from and to member,
  when, note, expiry date, and who confirmed. History is kept when members are deactivated or removed.

**DEV-12 Device visibility by tier and "my devices"** (D69, Ming 2026-11-26)
- [ ] The server enforces visibility; the UI only hides what the API already withholds. For a User: the device list
  (`GET /api/devices`) returns only devices they hold; device detail and history (`/api/devices/[id]`,
  `/api/devices/[id]/history`) answer 404 for any device they do not hold; device results in search (DSH-02) contain
  only devices they hold. Other device data a User reaches through seats, members or the room map is limited as
  SEA-05, MEM-02 and LAY-06 say.
- [ ] A "my devices" endpoint returns the devices held by the caller's member, for every tier: name, type, inventory
  number, placement (seat code and role, or "in my inventory"), expiry date and overdue flag, and any pending handoff.
  It is bounded (paged) and scoped by the token's `org` (R6).
- [ ] Admins and Managers keep the full org list and detail (DEV-01 to DEV-11) and also get their own list from the
  same "my devices" endpoint.
- [ ] Unit tests cover the visibility rule per tier (list, detail, history, search).

**DEV-13 Bulk import of devices from CSV** (Admin; D128, Ming 2026-12-03; P1)

*Problem.* An Admin moving an org onto simap (or receiving a batch of new hardware) has to create devices one by one
(DEV-01) and then assign each (DEV-07). DEV-13 does both from one CSV file, modelled on ROO-04.

*Access and input*
- [ ] Only an Admin (including the D86 super-admin grant) imports; a Manager or User gets 422 `not_allowed` and sees no
  import entry on the Devices page.
- [ ] A template is downloadable: CSV, UTF-8 with BOM and CRLF line endings (as the DSH-02 export, D27), a header row
  and one example row. Columns, in order: `name`, `type`, `inventory_no`, `mac`, `serial`, `manufacturer`, `brand`,
  `owner_email`, `expiry_date`, `note`.
- [ ] Input is a CSV file only: no `.xlsx` and no new dependency (D119, D120). At most 1,000 data rows and 1 MB per
  file; a larger file is refused as a whole (422) before any row is checked.
- [ ] CSV parsing uses one shared helper in `src/lib/` (pure code, R1), shared with ROO-04 (SIM-094); whichever ticket
  lands first writes it.

*Rows*
- [ ] Create-only: one row = one new device. Import never edits or deletes an existing device. Every value is checked
  with the same validators as DEV-01 and DEV-07 (`src/lib/validate/`).
- [ ] **Row errors** (the row cannot be imported): `name`, `type` or `inventory_no` missing or invalid; `inventory_no`
  already used by a device of the org, or repeated in another row of the file.
- [ ] **Lenient optional values** (Ming: "nhận hết mọi giá trị nếu không hợp thì để null"): an optional value
  (`mac`, `serial`, `manufacturer`, `brand`, `expiry_date`, `note`) that fails its validator is stored as null and the
  row gets a warning, not an error. A `mac` or `serial` that duplicates an existing device of the org or another row
  of the file counts as invalid: null and a warning (D129, answers OQ-94). `expiry_date` and `note` on a row that ends with no owner
  are stored as null with a warning (they belong to a holding, DEV-07).
- [ ] A `type` not in the org's device type catalog is accepted as free text (D61) with a warning. Import never adds
  catalog types.

*Owner* (Ming: "nếu không match email thì để vào inventory")
- [ ] An `owner_email` that matches an active member of the org (case-insensitive, trimmed) assigns the device to that
  member exactly as DEV-07: in their inventory, not placed, no confirmation, with the row's expiry date and note.
- [ ] An empty `owner_email`, or one that matches no active member (unknown, never visited simap, deactivated), puts the
  device in the org inventory. A non-empty unmatched email gets a warning, not an error.

*Dry run and confirm*
- [ ] **Dry run** first: lists every row error and warning (row number, column, reason) and writes nothing.
- [ ] **Confirm** applies every row in one transaction, or nothing if any row fails at write time (SYS-02). Re-checks
  (uniqueness, member status) run inside the transaction; domain refusals are 409/422, never 401/403 (R7). Every
  query is org-scoped (R6).
- [ ] Audit (SYS-03): one `device.create` row per device and, for an assigned device, one `device.assign` row, so the
  DEV-11 history reads as if the device had been created and assigned by hand.
- [ ] Notifications (NTF-01): each member who receives devices from an import gets one in-app notification for that
  import ("N devices assigned to you"), linking to My Portal → My devices (POR-03), written in the same transaction.
  The importing Admin gets none for devices assigned to themselves.

**DEV-14 Bulk actions on the Devices list** (Admin; D130, Ming 2026-12-03; P2)

*Problem.* An Admin handling many devices (a new hire's kit, a leaver's devices, a clean-up of the inventory) has to
open each device and act one by one. DEV-14 runs one action on many selected devices at once.

Holders run their own bulk return / transfer / placement from My Portal (POR-03, D145).

- [ ] Only an Admin (including the D86 super-admin grant) selects devices on the Devices page and runs a bulk action;
  a Manager or User gets 422 `not_allowed` and sees no selection checkboxes or bulk action bar.
- [ ] The Admin selects devices by row checkbox or "select all" of the current filtered list; at most 1,000 devices
  per action (as DEV-13).
- [ ] Bulk actions, each with the same rules as its single-device action: **Assign** the selected org-inventory
  devices to one active member with one optional note and expiry date (DEV-07); **Take back** the selected owned
  devices to the org inventory (DEV-09 Admin return); **Delete** the selected devices (DEV-01, D31); **Export selected**
  as CSV with the DSH-02 device export columns and format (D27).
- [ ] Skip invalid devices (Ming: "bỏ qua device lỗi"): a selected device the action cannot apply to (for example an
  owned device for Assign, a placed device or one with a pending handoff for Delete, an unknown id) is skipped with a
  reason; the action applies to every other device. The response lists done and skipped devices (id, reason).
- [ ] Each device is written as its own single-device action would write it (seat release, audit row per device,
  SYS-03); every query is org-scoped (R6); domain refusals are 409/422, never 401/403 (R7).
- [ ] A member who receives devices from one bulk Assign gets one NTF-01 notification for it ("N devices assigned to
  you"), as DEV-13; none when the Admin assigns to themselves.

### MEM — Member

**MEM-01 Manage members** (Manager+)
- [ ] A Manager+ edits a member's simap fields (display name, employee code (unique in the org if set), group).
- [ ] simap never deletes an Identity account; only the admin portal does (D34).
- [ ] A Manager+ can **deactivate** a member in simap: the member keeps their history, cannot request seats or own new
  devices, is hidden from pickers, and simap refuses their calls to org data (app-local deny list, `consumers.md`
  item 11). Reactivation undoes it (D34).
- [ ] Only an Admin deactivates or reactivates a member whose tier is Admin; a Manager is refused with 409/422
  `not_allowed` before any write (R7) and the UI hides the action for them (D122, answers M-23).
- [ ] An Admin can **remove a member from the org** (their org roles in Identity). This needs an Identity endpoint
  that does not exist yet (requested with the members endpoint, D16, D34); until then removal is done in the admin
  portal and simap offers deactivation.
- [ ] Deactivating or removing a member who still occupies seats or owns placed devices warns with the counts and
  offers to release the seats and return the devices to inventory in the same step (D34).
- [ ] Points of a deactivated member (PTS): the ledger and unlocks are kept; while deactivated the member earns and
  spends nothing and is left out of the ranking; reactivation resumes (OQ-141).
- [ ] An Admin selects members on the Members page (row checkboxes or Select all) to give them cookies in one bulk
  grant (PTS-15, D217); Managers and Users see no selection.
- [ ] Every member is an org account (D12). Managers edit simap fields (display name, employee code, group); the
  account itself is managed in Identity.
- [ ] A member is created on the account's first visit to the org and asked for a display name (D16, D17).
- [ ] The Members page also lists the org's pending invitations sent from simap (read-only; no seat can be assigned to
  them) (D16), bulk ones (AUT-07) included.
- [ ] (With AUT-08 / AUT-09, D220) Admins see a **Join links** tab (links, codes, email domains, who joined through
  each) and, when Identity reports it, how each member joined: invitation, join link, email domain or admin portal
  (OQ-320).
- [ ] Once Identity offers the app-facing members endpoint, simap syncs the org's members from it so Managers can
  assign people who have not visited yet (D16, later ticket).

**MEM-02 Member overview**
- [ ] The member page or card lists every seat the member occupies and every device they own, with counts. It is
  searchable. For a User the API omits the devices (and device counts) of other members (D69); whether Users see the
  members list at all is OQ-58.

### GRP — Group / Project

**GRP-01 Manage groups / projects** (Manager+)
- [ ] A Manager+ creates, edits and deletes groups (name unique, colour) and projects (code unique, name). Both are
  labels only. seatMGT never built this.
- [ ] Deleting a group or project that is in use warns with the number of seats tagged; on confirm it clears the tag
  on its seats (and on members, for groups) (D34).

**GRP-02** is covered by SEA-04.

### LAY — Layout designer (Admin)

**Visual style of rooms (D41, D43, D46, D48).** The room view and the editor are **pixel-art, top-down, on a 32 px tile
grid**, drawn from a sprite atlas (desks, chairs, devices, walls, floors, fixtures). Everything else in the app keeps
the clean UI kit, with small pixel accents (logo, icons, empty states). The map zooms from 1.0× to 4.0× in 0.1 steps,
capped by the canvas budget, nearest-neighbour (`image-rendering: pixelated`); at a non-integer zoom some source pixels
draw one screen pixel wider than others (D88). Each map surface sets its opening zoom: the check-in view opens each
map at its "fit to screen" zoom, which may go below 1.0× on that view only (PRE-01, D91), and the editor keeps D88.
`/rooms/<code>` has no map (D108; it used to open at 2.0×). No game engine or new library: DOM or plain canvas (stack unchanged). The art comes
from an atlas plus a manifest, so the art can be replaced without code changes (asset rules D45). Art style "modern
office" (D46) in UI shell A: clean UI around the map. Quality bar: name tags as dark pills with crisp (non-pixel)
text, soft shadows under furniture, pastel floors per zone, walls with a top face (3/4 view), rich decor (D46).
One map per room in v1; a whole-floor map is v2 (D49).
The pixel style is limited to end-user surfaces (sign-in, room browser and map, my seat, requests); management screens
use the clean UI kit (D52). Art rules: `docs/art/style-guide.md`.

**Art per item (D64, D66, Ming 2026-11-25).** No single art pack is picked for simap. Each map item (LAY-07) and each
device type (DEV-01) gets its art from a sprite of the **bundled package** (the licence-checked pack whose packed atlas
is committed to the repo, D66) or from a **custom image** the Admin uploads (stored in Google Drive as for device
types, D61). Fallback order for each direction of an item: custom image → chosen package sprite → the library's
built-in frame → the square placeholder. The overlay sprites (seat state, avatars, device placeholder) stay built-in
and are not chosen per item. Every bundled third-party package is credited on the in-app Credits page (D45).

**LAY-01 Tile-grid layout that saves** (supersedes D20's free-form editor)
- [ ] A room has a size in tiles (width × height). An Admin opens the room's editor, places items on whole tiles and
  saves. Positions survive reloads and sessions.
- [ ] Items: seat desks (a desk sprite may cover several tiles), fixtures, and walls/floor, all from the org's map item
  catalog (LAY-07). Rotation in 4 directions only, for directional items; a non-directional item saves rotation 0.
  An item's footprint is its catalog size (width × height at rotation 0; 90° and 270° swap width and height); no
  per-placement resize.
- [ ] Items cannot overlap where the library says they block (e.g. two desks on one tile), and no fixture is placed
  on a desk tile (D61, D62). The validator, layout read and editor take footprints from the org's catalog, not from
  the sprite registry alone.
- [ ] (PRE-09) Walking uses the same block rules: a tile is walkable when it is inside the room and no placed item
  blocks it. A sittable item (LAY-07 *Sittable items*) blocks walking through it, but its sit spots are walk
  destinations; the same holds for a scene item and its standing spots (PRE-17). Seat desks, seat chairs and desk-only standing spots are never free tiles.

**LAY-02 Desk = seat**
- [ ] Each desk on the grid is one seat record. Placing a desk creates a seat and its code (ROO-02). Removing a desk
  deletes the seat, with the SEA-01 guard.
- [ ] (D107, LAY-07 phase 2) A seat is one placed **seat set** (desk and chair, desk only, or chair only), not only
  one `desk.single`. Everything above applies to every set; a chair-only seat is placed and removed by its chair.
- [ ] (PRE-16, D216) A lobby has no seats: the editor hides the seat sets from the palette for a lobby room, and the
  server refuses any seat in a lobby (layout save, SEA-01, ROO-04 import, LAY-08 output; OQ-280).

**LAY-03 Layout fixtures**
- [ ] An Admin adds, moves, rotates and deletes fixtures from the editor's "Add items" palette. The palette is the
  org's map item catalog (LAY-07): only items marked "shown in palette", under the Admin's group names, in the
  Admin's order, with the Admin's item names, sizes and art. Fixtures are saved with the room, still as `sprite_key`
  (no change to saved layouts).
- [ ] Each org starts with a catalog seeded with one row per base key of today's palette (cabinet, circulation, door,
  label, lamp, marker, partition, plant, prop, rack, shelf, sofa, table, wall, whiteboard, window groups, plus
  `desk.single`), every `floor.*` key and `chair.office`; with PRE-09 also `chair.public` (LAY-07 *Sittable items*;
  existing orgs get the row by an expand-only seed migration, R2); each row has the library's group, a readable name from the key
  (e.g. "wall t s", "window double"), the library footprint as its size and no custom art. Existing layouts keep
  drawing exactly as before.

**LAY-05 Editor controls**
- [ ] Sprite palette, click/drag to place, rotate (R), delete, multi-select and move a group by whole tiles, zoom
  1.0×–4.0× in 0.1 steps with a `- x1.0 +` stepper and Ctrl/Cmd + wheel (D88), and pan, undo of the last steps before save. All of this is saved in one layout save. Desktop only.

**LAY-06 Seats and people drawn on the map** (D41, D44)
- [ ] Each seat shows its state with a sprite overlay, not colour alone: empty, occupied (a pixel avatar sits there),
  mine (highlight), cannot-seat (blocked sign), pending request (marker).
- [ ] Every device placed at a seat is drawn on its desk, one sprite per device, at its catalog type's slot and
  image (built-in sprite when the type has no image); a device whose type is not in the catalog draws as the square
  placeholder (D37, D61, D62). Whether Users still see the sprites of devices they do not hold (sprite only, no
  details) is OQ-55; the layout API never gives a User more about such a device than that answer allows (D69).
- [ ] Every placed fixture, desk, chair and floor tile is drawn with its map item's current art for the placed
  direction, using the fallback order of "Art per item": a custom image is drawn 1:1 in room pixels with
  nearest-neighbour zoom and is never rotated; a package or built-in sprite smaller than the item's size is drawn at
  its own size, bottom-left aligned in the footprint. A custom image that cannot be loaded falls back the same way.
  Art changes show at the next layout load (LAY-07, D64, D66).
- [ ] Occupants are 32 px layered avatars (body/hair/shirt): the member's chosen pixel character when set (POR-06),
  else colours derived from the member id, stable per person (D51, amended by D71). The map never shows the profile photo
  (D44 kept for the map; where the photo shows: OQ-57). Name tags appear only on hover or keyboard focus, at every
  zoom (D50).
- [ ] (VIS-01 to VIS-03, D134–D136) Occupants become layered characters (shadow, body, pants and shoes, top or outfit,
  head, face, hair, headwear) with `stand`, `walk`, `sit` (all 4 directions, so side-facing chairs draw the right
  pose), `type` and `blink` frames, coloured by three-tone ramps and dressed per POR-06 / VIS-06. Photos stay off the
  map (D44).
- [ ] In the presence view (PRE-06, D76), an occupied seat also shows **present** (the occupant's character seated,
  typing idle, monitor on; with VIS: `type` frames and a glowing monitor, VIS-02, VIS-05) or **away** (empty chair, no
  always-visible name tag; the name shows on hover or focus with a ring and the word "Away", D149). Present/away is never
  shown by colour alone. There, the name tag of a present member is always visible above the character's head and stays
  readable when seats are adjacent (D80, D148, D149 amend D50 for that view only).
- [ ] (D107) Each seat draws the desk and chair of its seat set; a desk-only seat draws no chair and a chair-only seat
  draws no desk. A chair-only seat draws no device sprites and shows one small "devices here" marker when it has
  devices (not colour alone).

**LAY-07 Map item catalog (Admin)** (D64; Ming 2026-11-25: "admin có thêm nơi setup và lựa chọn các item được add
vào sơ đồ phòng kèm ảnh cho item đó"; "idea là để admin có quyền điều chỉnh list items này và cách nó hiển thị (ảnh)
trên layout")
**Phase 1 (D66): the Admin manages the existing library items.** Creating new item kinds, several desk looks per
org and a per-desk look choice are a later phase. Phase 2 "Seat sets" (D107) is below; it gives several desk looks.
Creating new item kinds is Phase 3 below (D151).
- [ ] An Admin has a "Map items" management page (clean UI kit, D52), beside Device types, that controls the editor's
  "Add items" palette (LAY-03) and how each item looks on the map. Any member can read the catalog (the map needs
  it); only an Admin changes it.
- [ ] Each item shows its library key (read only), name (unique in the org, case- and space-insensitive, at most 60
  characters), group (at most 40 characters; the palette groups by it), order (within its group; groups are ordered
  too), **size in tiles, always visible as `w × h`**, shown in palette (yes/no) and its art per direction (n/e/s/w
  for directional items, one image otherwise), previewed at 1× and 2×.
- [ ] The Admin can rename, regroup and reorder items and groups, hide or show an item, change its size, set its art,
  and reset an item to the library defaults. Items are never deleted. Hiding only removes an item from the palette:
  placed fixtures of a hidden item keep drawing and can still be moved, rotated and deleted, and a save that keeps
  them is accepted; a save that places a hidden item anew is refused (422).
- [ ] **Size.** Default is the library footprint (e.g. plant 1 × 1, meeting table 3 × 2, door 1 × 2). The Admin can
  set 1–4 × 1–4 tiles (e.g. door 2 × 2). Size is stored for rotation 0 (direction `n`, or the only frame); at 90° and
  270° width and height swap. A size change is refused with 409 `item_in_use` while any room has the item placed (the
  message says how many rooms and that the fixtures must be removed first), so a saved layout never starts to
  overlap. A size change removes the item's custom images, because they no longer fit (the page warns first, OQ-52).
  Fixed sizes: `desk.single` (seat footprint and device slots, D61/D62), `chair.office` and `floor.*` (1 × 1) cannot
  be resized.
- [ ] **Art per direction.** For each direction the Admin picks a sprite from the bundled package browser (its frame
  must fit the item's size for that direction), or uploads a custom image, or leaves the library sprite. A missing
  direction falls back as in "Art per item"; one image is never rotated to fill another direction.
- [ ] **Custom image rules** (walls, windows and floors included): PNG only (no APNG: an `acTL` chunk is refused),
  width = 32 × the item's width in tiles for that direction, height = 32 × its height, or up to 32 px taller for an
  upward overhang (floors: exactly 32 × 32, no overhang); transparent background allowed; at most 64 KB. Stored in
  Google Drive and served behind the bearer exactly like device type images (SIM-036.5: header checked on the server
  before any DB or Drive call, server-chosen file name, org-scoped, ETag, `private, no-cache`). Removing an image
  falls back to the next art source.
- [ ] **Desk and chair.** The `desk.single` row can be renamed and given art per direction; its size and device slots
  do not change, and the look applies to every desk in the org. `chair.office` is not placeable (never in the
  palette): it only sets the art of the chair drawn at each seat.
- [ ] **Sittable items** (PRE-09; owner, 2026-12-07). A library item may declare **sit spots** (tile and facing per
  rotation); this is a library property, not an Admin setting. Two items have them:
  - `chair.public`, a new standalone public chair: a placeable fixture (shown in palette, group "seating"), 1 × 1,
    directional, fixed size (like `chair.office`), one sit spot on its own tile facing its direction. Its art falls
    back to the `chair.office` sprite until it has its own (OQ-124). It is never a seat, never owned, assigned,
    requested or reserved, and is never offered as a seat-set chair (LAY-07 phase 2 lists only group `chair`).
  - `sofa` (all variants): directional with three facings (SIM-252, Ming 2026-12-17). South (rotation 0) is the
    horizontal art. East and west (rotation 90 and 270) use the vertical art `sofa.e` / `sofa.w`, and the footprint
    turns to 1 × 2 (a resized W × H sofa becomes H × W). North is never offered: there is no back-facing art. One sit
    spot per tile of its seating row or column, on the side it faces. A resized sofa gets one per tile of that edge.
    Back-row tiles stay blocking (OQ-123). The sofa keeps one catalog row; its direction is the placement's rotation.
  Later items with sit spots: the Tết bamboo bench (*Scene items*) and the xì dách table, whose chairs are only for the
  people in the round (GAM-16, D269).
  Placement and overlap rules are those of any fixture (LAY-01). Removing or moving a sittable item clears its sitters
  (PRE-09).
- [ ] **Jukebox** (PRE-14, D173). `jukebox` is a new library key seeded as a fixture row per org (like
  `chair.public`, not an Admin-created kind): shown in palette, group "music", 1 × 1, blocking, not directional, not
  sittable, resizable. At most one per room: a layout save that places a second is refused (422 `jukebox_limit`).
  Removing it from a room's layout stops that room's jukebox playback; its playlist is kept with the room.
- [ ] **SiLoteri kiosk** (GAM-04, D210; Ming 2026-12-16: "1 máy chung cho cả org"). `kiosk.lottery` is a new library
  key seeded as a fixture row per org (like `jukebox`, not an Admin-created kind): shown in palette, group "games",
  **2 × 1 footprint like the whiteboard** (D214; art 64 × 48, may overhang up to 32 px upward), blocking, not directional, not sittable, fixed size (not
  resizable, so the code-drawn LED stays legible). At most **one per org**, not per room: a layout save that would
  leave two placed kiosks anywhere in the org is refused (422 `kiosk_limit`), checked in the save transaction and
  backed by a DB uniqueness rule (OQ-270). To move it to another room the Admin removes it from the first room
  first. The LAY-08 AI generator never places it. Removing it, disabling or deleting its room stops buying
  (GAM-03) but not the draws (GAM-02).
- [ ] **Pet arena** (GAM-08, D236). `arena.pet` is a new library key seeded as a fixture row per org by an expand-only
  migration (R2, like `jukebox`, not an Admin-created kind): shown in palette, group "games", 3 × 2, blocking, not
  directional, not sittable, fixed size. At most **one per room**: a layout save that places a second is refused (422
  `arena_limit`, OQ-347). The LAY-08 AI generator never places it. Removing it, disabling or deleting its room stops new
  battles, but a running match finishes (GAM-08).
- [ ] **Xì dách table** (GAM-13, D255, D269). `table.xidach.large` is seeded like `arena.pet`: group "games", **7 × 5** (a 5 × 3
  table top with 7 chairs), not directional, fixed size, never placed by the LAY-08 AI generator. The table top and chairs
  block; the rest of the 7 × 5 is walkable floor kept free of other items. Its chairs are sit spots only for the people in
  the round (GAM-16). At most **one per room**, counting the old table (422 `xidach_table_limit`). Only this built-in item may be
  larger than 4 × 4 tiles; every other item, Admin-made ones included, keeps that limit. It takes no custom art, because
  its parts are drawn both behind and in front of people. The old 3 × 2 `table.xidach`
  leaves the palette and stays playable, without chairs, where it is already placed (OQ-394, default). Removing
  either, disabling or deleting its room: GAM-13 *Stopping*.
- [ ] **Tug-of-war machine** (GAM-18, D256). `machine.tug` is seeded like `arena.pet`: group "games", 2 × 1, blocking, not
  directional, not sittable, fixed size, never placed by the LAY-08 AI generator. The only game fixture a room may have
  **several** of, by default at most 10 (422 `tug_machine_limit`, OQ-385). Removing or moving it, disabling or deleting its
  room: GAM-18 *Stopping*.
- [ ] **Decor items** (SIM-178): library keys `rug` (group "rug", 2 × 1, not blocking, drawn on the floor layer under
  furniture and avatars, walkable), `picture.wall` (group "picture", wall-mounted like `clock.wall`, 1 × 1, not
  blocking, n/e/s/w), `plant.cactus` and `plant.tall` (group "plant", 1 × 1, blocking), `counter.coffee` (group
  "counter", 1 × 1, blocking, no behaviour); seeded per org like `jukebox`.
- [ ] **Christmas decor** (SIM-250; Ming, 2026-12-17): library keys `decor.xmas.tree` (group "decor", 2 × 2
  footprint drawn 2 × 4 tiles tall, blocking, fixed size), `decor.xmas.snowman`, `decor.xmas.santa` and
  `decor.xmas.snowqueen` (group "decor", 1 × 1, blocking, resizable like `plant.tall`); no behaviour; seeded per org
  like the other decor. They stay on the map until an Admin removes them (no season auto-show or hide), and the
  LAY-08 AI generator never places them. The Snow Queen is an original character.
- [ ] **Tết decor** (SHL-07, D229, 2026-12-18; list OQ-335, sizes OQ-336): library keys
  `decor.tet.mai` (a potted yellow apricot tree; group "decor", 2 × 2 footprint drawn 2 × 4 tiles tall like
  `decor.xmas.tree`, blocking, fixed size), `decor.tet.dao` (a potted pink peach tree, same size and rules as the mai;
  D238), `decor.tet.quat` (a kumquat tree), `decor.tet.goat` (an original 2027 Year of the Goat mascot),
  `decor.tet.mam` (a five-fruit tray with a bánh chưng) and `decor.tet.phao` (a decorative firecracker string) (group
  "decor", 1 × 1, blocking, resizable like `plant.tall`; D238), `decor.tet.banhchung`
  (a stack of bánh chưng on a red tray) (group "decor", 1 × 1, blocking, resizable like `plant.tall`),
  `decor.tet.lantern` (a pair of red lanterns) and `decor.tet.caudoi` (a pair of red couplet scrolls with abstract gold
  strokes) (group "decor", wall-mounted like `picture.wall`, 1 × 1, not blocking, n/e/s/w); and two Tết floors,
  `floor.tet.red` and `floor.tet.blossom` (group "floor", 1 × 1, not blocking; OQ-342). No behaviour; seeded per org like the other decor by an expand-only migration (R2, High
  path). Like the Christmas decor they stay on the map until an Admin removes them (no season auto-show or hide,
  OQ-337), and the LAY-08 AI generator never places them.
- [ ] **Scene items: Tết corner** (PRE-17; Ming, 2026-12-29: "Làm góc Tết trước"; details OQ-391, OQ-392, D262).
  `scene.tet` is a new library key seeded as a fixture row per org by an expand-only migration (R2, High path; like
  `decor.tet.mai`): default name "Tết corner", shown in palette, group "decor", 3 × 2, blocking, not directional (it
  always faces the viewer), not sittable, fixed size. The tall backdrop stands on the back row and overhangs upward; the
  front row is open floor with three **standing spots**, one per tile, facing the viewer (a library property like sit
  spots, not an Admin setting). A room or lobby may hold **several scenes**, of different kinds or the same kind, with no maximum of their own (D274): only the normal layout rules apply (overlap, bounds, 2,000 fixtures). PRE-17 *Several scenes in one room* says how they work together. Independent of the season switch, and never placed by the LAY-08 AI
  generator. Custom art follows the LAY-07 image rules and never changes the spots. Removing or moving it: PRE-17
  *Leaving*.
- [ ] **Scene items: Tết bamboo bench** (PRE-17; Ming, 2026-12-29: "thêm loại này" with a picture, then "Thêm cảnh chõng
  tre"; D264). `scene.tet.bench` is a second scene: default name "Tết bamboo bench", seeded and ruled like `scene.tet`
  (group "decor", 3 × 2, blocking, not directional, fixed size, the same AI exclusion),
  except that it is sittable: three **sit spots** on its front row, one per tile, facing the viewer, by the *Sittable
  items* rules. Art: a yellow wall with a round mirror, red couplet scrolls on the left, a large mai tree with red paper
  lanterns on the right, a bamboo bench with a woven mat, bánh chưng and a tray at its two ends, white pebbles below.
  Original art; Ming's picture is only the idea and the scrolls carry abstract strokes, not readable text. The three
  sitters stay clearly visible.
- [ ] Every catalog change is audited (SYS-03) and is refused for any org but the token's (R6). Item art changes show
  in open maps at the next layout load.

**LAY-07 Phase 2: Seat sets** (D107; Ming 2026-12-02: "a feature to customize the seat set. Put it in Map items. It
has its own config, e.g. choose which item is the desk and which item is the chair, and allow desk only (no chair) or
chair only (no desk)"; defaults of OQ-79 to OQ-88 accepted: "đồng ý tất cả"). Priority P2, after the current board.
- [ ] **Where.** Seat sets are managed in a "Seat sets" section of the Admin "Map items" page (LAY-07). Any member
  reads them (the map needs them); only an Admin changes them. Every change is audited (SYS-03) and org-scoped (R6).
- [ ] **Several sets per org.** An expand-only migration seeds one "Standard" set per org (`desk.single` +
  `chair.office`, desk + chair) and points every existing seat at it; no map changes (OQ-87). Standard is the default
  and cannot be hidden. Sets are never deleted, only hidden: hiding removes a set from the editor palette, placed
  seats of a hidden set keep drawing and working, and a save that places a hidden set anew is refused (422).
- [ ] **A set** has a name (unique in the org, case- and space-insensitive, at most 60 characters), a mode — **desk
  and chair**, **desk only** or **chair only** — a desk item (catalog item of library group `desk` with the 2 × 1
  footprint; required unless chair only) and a chair item (catalog item of group `chair`, 1 × 1; required unless
  desk only) (OQ-81, OQ-82). Other desk sizes (e.g. `desk.pair` as two seats) are a later phase.
- [ ] **Per-set art.** A set may carry its own art per direction for its desk and its chair, with the LAY-07 custom
  image rules; fallback: set art → the item's art (then the "Art per item" order). This gives several looks per org
  without new item kinds (D66 (1) stays).
- [ ] **Chair position** is not configurable: one tile on the near side, centred, facing the desk, as today (OQ-86).
- [ ] **Desk-only seat.** The tile where the chair would be stays reserved (bounds and overlap checked as chair tiles
  are today) as the seat's standing spot. The seat box is the desk; devices draw on the desk as today (OQ-84).
- [ ] **Chair-only seat.** The seat's anchor and footprint is the 1 × 1 chair tile, rotation = the way the chair faces;
  the seat box is the chair tile. Devices can still be placed at it (DEV data, seat panel, CSV unchanged); the map
  draws no device sprites there and shows one "devices here" marker (OQ-83, OQ-85).
- [ ] **Editor.** Each visible set is one palette entry in the editor's seat group; placing it creates a seat (code,
  ROO-02) that stores its set. Validation (bounds, overlap, no fixture on a desk) uses the set's footprints.
- [ ] **Changing a set.** Changing a set's mode or its desk item is refused with 409 `item_in_use` while any seat uses
  it (the message says how many rooms); rename, art, swapping the chair item and hide/show are allowed (OQ-88).
- [ ] **Switching a placed seat's set** (later ticket, P3): in the editor the Admin picks another set for a placed seat;
  the seat record (code, occupant, devices) is kept when the new footprint fits without overlap, else the save is
  refused (422). Until then the Admin removes and re-places the seat (SEA-01 guard).
- [ ] Constraints: one placed set = one seat record (seat codes, SEA-01 guard, assignment, requests, presence and
  devices per seat; status not stored, invariant 6); auth refusals only from the auth wrapper, domain refusals 409/422
  (R7); schema changes expand-only (R2).

**LAY-07 Phase 3: New item kinds** (D151) (Ming 2026-12-06: "Admin tự tạo item mới ngay trên trang
Map items"; the Admin creates new map item kinds on the Map items page. Approved by Ming on 2026-12-06
("đồng ý", D151) with OQ-109 to OQ-117 at their defaults; numbered Phase 3 because Phase 2 is Seat sets. Amends D66 (1) "no Admin-created item kinds".)
- [ ] **Where.** A "New item" button on the Admin "Map items" page (Configurations → Map items, D147), clean UI kit
  (D52). Only an Admin creates; any member reads the new items through the existing catalog read (hidden items as D67).
  Every create is audited (SYS-03) and org-scoped (R6). Auth refusals only from the auth wrapper; domain refusals
  409/422 (R7).
- [ ] **Fields.** Name (the LAY-07 rules: unique in the org with library items, case- and space-insensitive, at most 60
  characters), group (an existing group or a new group name, at most 40 characters; the item goes last in its group),
  size `w × h` (1–4 × 1–4 tiles; floor items fixed at 1 × 1), **kind** (OQ-110): *furniture* (drawn on the furniture
  layer), *wall* (drawn on the wall layer, like walls and windows) or *floor* (a floor tile, drawn under everything),
  **blocks** (yes/no; default yes; a floor item never blocks; a non-blocking item, e.g. a rug, can be stood on and
  overlapped as library non-blocking items are today), **directional** (yes/no; default no) and shown in palette
  (default yes).
- [ ] **Key.** The server gives each new item a key `custom.<n>` (`n` a per-org number, never reused), shown read only
  where library items show their library key. Placed fixtures reference it exactly as they reference a library item
  (D67), so saved layouts, the validator, `resolveLayout` and the editor treat it like any catalog row.
- [ ] **Art at creation** (OQ-111). For each needed direction (n/e/s/w for a directional item, one image otherwise)
  the Admin picks a bundled package sprite (its frame must fit the item's size for that direction, LAY-07) or uploads a
  PNG under the LAY-07 custom image rules (32 px per tile, up to 32 px upward overhang, floors exactly 32 × 32, no
  APNG, at most 64 KB, Drive storage and serving as SIM-036.5). An item cannot be saved without art for every needed
  direction, since it has no library frame to fall back to. A preview at 1× and 2× shows before save, from the local
  file.
- [ ] **After creation** a new item is managed like a library item (rename, regroup, reorder, hide/show, resize with
  the 409 `item_in_use` rule and OQ-52, change art), except: there is no "reset to library defaults", and its art can
  be replaced but not removed (a direction always keeps one art source). Kind, blocks and directional are fixed after
  creation (a change would break placed layouts); to change them the Admin creates another item. Items are never
  deleted, only hidden (OQ-113).
- [ ] **Duplicate** (OQ-114). Every row (library or new) has "Duplicate": it opens the New item form pre-filled with
  the row's group, size, kind, blocks, directional and art (package sprites and custom images copied as new files), and
  a name "<name> copy". This is the quick way to get a second look of an existing item (e.g. another plant).
- [ ] **Not seats.** A new item has no device slots and is never a desk or chair: seat sets keep taking their desk and
  chair from the library `desk` and `chair` groups (LAY-07 phase 2), whatever group name the Admin types (OQ-112).
- [ ] **Map and editor.** A new item shown in palette appears in the editor's "Add items" palette under its group
  (LAY-03); placement, rotation (directional items only, else rotation 0), bounds, overlap and "no fixture on a desk
  tile" follow its catalog size, kind and blocks. The map draws it by the LAY-06 rules; art that cannot be loaded
  draws the square placeholder.
- [ ] **AI layout** (OQ-116). LAY-08 offers new items shown in palette to the model by name, group, size and kind,
  like library items.
- [ ] **Limit** (OQ-115). At most 200 Admin-created items per org (hidden ones count); one more is refused with 409
  `item_limit`.
- [ ] Constraints: expand-only migration (R2): library rows keep their behaviour from the sprite library, new rows
  store kind, blocks and directional; no saved layout changes. Custom image uploads follow the LAY-07 rules (licence
  confirmation: OQ-117).

**LAY-08 AI layout generation (Admin)** (D110–D117; user 2026-11-30 / 2026-12-01; D112 approved by Ming, D190)
**Phase 1: text prompt only.** Image input is phase 2 (below); a new room from a floor plan is phase 3 (below,
D203). Bring-your-own-key per org (D111): no working AI
setting → the feature is off for that org. Per-org limits on AI calls (D201, amends D114's "no usage quota"): model listing + test 10/min, size check 30/hour, generate at most 2 at once and 50/day; over the limit 429 `ai_rate_limited` with `Retry-After`. One generation per room at a time (D114).
- [ ] Settings → AI (Admin, clean UI kit, D52): provider (Claude / Gemini), model (listed from the provider with the
  org's key, filtered to models with JSON-schema output; fallback curated list), API key (write-only; shows `…last4`),
  "Test connection", remove key. The key is stored encrypted (AES-256-GCM, `org_id` as AAD), never returned and never
  logged (D111). Every set/change/remove is audited without the key value.
- [ ] Key encryption uses a keyring (`SIMAP_AI_KEYRING`, ids + keys; first = current); each row stores its key version;
  `pnpm ai-keys:rotate` re-encrypts every row with the current key (D117). A stored key that cannot be decrypted shows
  "API key needs re-entry" on Settings → AI and the feature is off for that org until the Admin enters the key again;
  never a 500.
- [ ] In the room editor, "Generate with AI" shows only when the org has a working AI setting and no seat in the room
  has an occupant (server: 409 `room_occupied`, D113). Only one generation runs per room at a time (UI lock + server
  check, D114).
- [ ] Step 0 (in the same call as step 1): the model classifies the prompt (a room-layout description the catalog can
  satisfy?). Invalid → 422 `ai_prompt_invalid` with a short reason; recorded as a refused run; nothing else happens
  (D115).
- [ ] Step 1: for a valid prompt (≤ 2,000 chars) the model suggests a room size; the dialog shows `w × h` tiles and a
  short reason. The Admin keeps or edits the size (within grid limits); confirming saves it to the room at once
  (`grid_w`, `grid_h`), audited as a room change. A size smaller than the room's saved layout bounds is refused (409
  `layout_out_of_bounds`, with the minimum size) (D116).
- [ ] Step 2: the model returns a semantic plan (walls, doors, windows, floor zones, desk groups, furniture, decor,
  summary) using only catalog items shown in the palette (LAY-07), with the minimum desk count from D113. A pure
  compiler (`src/lib/layout-ai/`) turns the plan into a `RoomLayout`; `checkLayoutRules` validates it; errors go back
  to the model up to 2 times; items that still fail are dropped with a warning.
- [ ] **Seat sets (LAY-07 phase 2, D107).** Desks in the plan come only from the org's visible seat sets; each desk
  group names a set (default "Standard") and the compiler uses that set's footprints. A reused seat (below) keeps its
  current set; switching a placed seat's set follows the LAY-07 phase 2 rule and is not done by the generator.
- [ ] **Seat reuse (D113, D30).** New desks take the room's existing seats in sequence order; extra desks create seats;
  surplus seats are deleted only if they hold no device and no pending request (SEA-01), otherwise the draft must have
  at least that many desks. Existing fixtures are replaced in the draft.
- [ ] The result loads as an unsaved draft (D110). "Another option" generates a new plan with the previous summaries
  sent as "already tried"; the dialog keeps the last few options in memory to switch back. Save uses the normal path
  (LAY-01/02).
- [ ] Provider errors map to 422/502 domain codes (`ai_key_invalid`, `ai_quota`, `ai_unavailable`, `ai_bad_output`),
  never 401/403 (R7). Keys never reach logs or the client; prompts are stored only in AI layout runs (§4).
- [ ] Every attempt is recorded as an AI layout run with its prompt and outcome, and one audit row
  (`ai_layout.generated` / `ai_layout.refused`) points to it (D115). Admins see runs from the audit-log screen. No UI
  warning that prompts are kept indefinitely (user, 2026-12-01).
- [ ] Providers are called over REST with `fetch` (no SDK, no new dependency); outbound hosts `api.anthropic.com` and
  `generativelanguage.googleapis.com` (D112, approved by Ming 2026-12-11, D190).

**LAY-08 Phase 2: image input (floor plan or sketch)** (D20, D121; scoped 2026-12-13 for SIM-119.6; OQ-228 to
OQ-239 answered at their defaults by Ming 2026-12-13, D200)
- [ ] **One image per room.** An Admin (D86 grant included) attaches one reference image to a room: a floor plan, a
  photo of a hand sketch or a screenshot. It serves both uses of D121: a reference background in the layout editor and
  an optional input to AI steps 0–2. The upload is reached from the layout editor's "Floor plan" control and from the
  "Generate with AI" dialog; both use the same endpoint and replace the room's current image. Upload, replace and
  remove work whether or not the room is occupied (only generation needs an empty room, D113) and need no working AI
  setting (the background is useful without AI). Only an Admin uploads, reads, replaces or removes it; org-scoped (R6).
- [ ] **Formats and limits** (OQ-228). Static PNG or JPEG only (no WebP, GIF, HEIC, SVG, PDF or animation; APNG
  refused). Before upload the browser downscales the image so its long edge is at most 2,048 px and re-encodes it (PNG
  stays PNG if it fits, otherwise JPEG). The server checks, before any DB write: at most 2 MB, each side 1–2,048 px,
  and the declared type's header parses (422 `image_too_large` / `image_invalid`), reusing the chat-image and photo
  parsers in `src/lib/validate/` and their metadata strip (EXIF, GPS and comments removed before storage). No server
  image library (no `sharp`, D192 precedent). The control's helper text says a PDF plan must be exported to PNG or JPEG
  first.
- [ ] **Storage** (OQ-229, OQ-230). The bytes live in Postgres in an org-scoped `room_plan_image` table (§4), one row
  per room, as chat images do (D192), not in Drive (D61): no Drive dependency, the row goes with its room by cascade in
  the delete transaction, nothing is orphaned. Replace updates the row and bumps its version in one transaction; remove
  deletes it. No per-org size cap: one image per room bounds it.
- [ ] **API.** `PUT /api/rooms/[id]/plan-image` (raw body, `image/png` or `image/jpeg`; replaces), `GET` (the bytes;
  ETag from the sha256, `If-None-Match` answers 304, `Cache-Control: private, no-cache`; the browser shows it from a
  blob: URL through the existing image URL cache), `PATCH` (`{ opacity }`) and `DELETE`. Never a public link, never a
  token in a URL. A non-Admin gets 403 from the auth wrapper before any side effect (R7); another org's room, or a room
  without an image, is 404 (SYS-01, R6). The editor's room read gains `planImage: { width, height, opacity, version }
  | null` for Admins only.
- [ ] **Background in the editor** (OQ-231, OQ-232). Shown only in the Admin layout editor (`/rooms/<code>/edit`,
  desktop only, §8); never on the check-in map, room view, exports or any member screen. It is drawn fitted to the
  room's grid area (`grid_w × 32` by `grid_h × 32` room px, "contain": aspect kept, centred), above the floor layer and
  below walls, fixtures, desks and grid lines, at the room's opacity (0–100 % in steps of 10, default 40 %). It follows
  zoom and pan; a grid size change refits it. A toolbar toggle shows or hides it (per browser, not stored; default
  shown). The opacity slider saves to the room (shared by the org's Admins, last write wins, not audited). The image
  takes no pointer input and is not part of the layout: `RoomLayout`, `checkLayoutRules`, undo, save and the layout
  version ignore it. If it cannot be loaded the editor works without it and shows "Floor plan could not be loaded".
- [ ] **AI input: request** (OQ-233, OQ-234). When the room has an image the dialog shows a small preview and "Use the
  floor plan image" (checked by default). With it checked, the size and generate requests carry the image version, not
  the bytes; the server loads the room's image itself (same org, R6) and answers 409 `plan_image_changed` when the
  image is gone or has another version (the dialog reloads the room). A prompt is still required (1–2,000 chars); when
  the box is empty and an image is attached it is prefilled with "Lay out this room following the floor plan image.",
  which the Admin may edit. The image travels inline with the text in every model call of the run (the step 0–1 call,
  the step 2 call and each repair round), since calls are stateless.
- [ ] **AI input: steps.** Step 0: the classifier also judges the image (a floor plan, room sketch or room photo a
  layout can follow?); if not, the run is refused as today (422 `ai_prompt_invalid` with a short reason). Where the
  prompt and the image disagree, the prompt wins; the image gives shape and positions. Step 1: the server adds the
  image's pixel size; the model suggests `w × h` close to the image's aspect ratio, using drawn desks, doors or labelled
  dimensions as scale hints (no metres-per-tile setting, OQ-235); grid limits and the Admin's edit apply as today
  (D116). Step 2: the brief says the image is fitted "contain" and centred on the confirmed grid, so walls, doors,
  windows, zones and desk groups go at matching tile positions. The compiler, rules check, repair rounds, seat sets and
  seat reuse are unchanged; the image adds no item kinds and never bypasses the palette catalog. Text inside the image
  is data, never instructions (the system prompt says so); output is still schema-checked and compiled, so injected
  text can at worst yield a poor layout.
- [ ] **Providers** (OQ-236). Through the existing REST adapters (D112: no SDK, no new host, no new env): a Claude
  Messages image content block (base64 source with media type) and a Gemini `inlineData` part. The provider port's JSON
  request gains an optional image (media type + bytes). The model picker is unchanged. When the provider refuses the
  image (for example a text-only model), the run answers 422 `ai_image_unsupported` (a new AI failure code, reason
  `image_unsupported` from the fixed allowlist, recorded as `provider_error`) and the dialog suggests another model or
  unchecking the image. Image bytes never reach logs (fixed codes only, §8).
- [ ] **Privacy** (OQ-237). The image goes only to the org's own provider with the org's own key (D111) and only when
  "Use the floor plan image" is checked; a line under the checkbox says "The image is sent to <Claude / Gemini> with
  your prompt." Metadata is stripped before storage. No D45 licence confirmation: the image is the org's own reference
  and is never shown to members.
- [ ] **Retention and records** (OQ-238). The image lives until an Admin replaces or removes it or the room is
  deleted. An AI layout run never keeps the bytes; it records whether an image was sent and its sha256, width and
  height (§4), and the audit-log screen shows "with floor plan image" for such runs. Set/replace and remove are audited
  (`room.plan_image_set` / `room.plan_image_remove`, meta: width, height, size; no bytes); opacity changes are not.
- [ ] **Out of this phase** (OQ-239): moving, scaling or rotating the image independently of the grid; more than one
  image per room; PDF or multi-page input; showing the plan to Managers or Users; tracing tools.
- [ ] Constraints: expand-only migration (R2): a new table and nullable columns on `ai_layout_runs`; the previous
  image ignores both. Auth refusals only from the auth wrapper; domain refusals 409/422 (R7). Without an image,
  phase 1 behaviour is unchanged.

**LAY-08 Phase 3: new room from floor plan** (approved D203, Ming 2026-12-14; Ming's idea 2026-12-14: from the Rooms page
an Admin uploads a floor plan, the AI suggests the room name and grid size, then the room is created and its layout
generated in one flow. Ming chose this over "finish phase 2 only" and over "one floor plan → many rooms", which stays
out of scope. OQ-240 to OQ-250 answered at their defaults (D203). Builds on phase 2 and depends on SIM-119.6d (image in
steps 0–2, server) and SIM-119.6e (image option in the Generate dialog); it reuses them and does not duplicate them.)

*Problem.* Today a new room from a plan takes four separate trips: create the room (ROO-01), open the editor, attach
the plan (phase 2), then run Generate (steps 0–2). The Admin types a code and name the plan often already shows, and
the size step runs only after the room exists. Phase 3 joins these trips into one dialog without adding a second AI
pipeline. *Success:* most rooms started this way end with a saved layout (a `room.layout_save` within the same day of
the `room.create` with `source: "floor_plan"`, from the audit log), and most suggestions are kept (the `kept` flags
below). No target number yet.

*Flow* (one dialog on `/rooms`, then the existing editor)
1. **Image and prompt.** The Admin picks a static PNG or JPEG (file picker or drop). The browser downscales and
   re-encodes it exactly as the phase 2 upload control does (long edge ≤ 2,048 px). The prompt box is prefilled with
   "Lay out this room following the floor plan image." (editable, 1–2,000 chars, OQ-234). The phase 2 privacy line
   shows ("The image is sent to <Claude / Gemini> with your prompt."). "Analyse" sends the suggest request.
2. **Suggest (steps 0–1 for a room that does not exist yet).** The server runs the phase 2 step 0–1 call with the
   image (SIM-119.6d) on a reserved room id, and the model also suggests a room code and name. The dialog shows code,
   name, floor, description and size `w × h` with the model's short reason. Every field is editable. Nothing is
   created yet.
3. **Confirm.** "Create room and generate" creates the room, its grid size and its plan image in one transaction.
   Then the browser opens the new room's editor (`/rooms/<code>/edit`), and the Generate dialog (SIM-119.6e) continues
   from step 2 with the suggest run. No second size call is made. The result loads as an unsaved draft (D110). The
   Admin saves it by the normal path (LAY-01/02) or asks for "Another option".

*Requirements*
- [ ] **Who and where** (OQ-248). A "New room from floor plan" button beside "New room" on `/rooms`, for Admins only
  (D86 grant included). It shows only when the org has a working AI setting, and only on desktop, because the flow ends
  in the editor, which is desktop only (§8). The server answers 409 `ai_not_configured` when the setting is missing.
  A Manager or User never sees the button; the endpoints give them 403 from the auth wrapper before any side effect (R7).
  The normal "New room" form (ROO-01) and the phase 2 upload are unchanged.
- [ ] **No temporary upload** (OQ-240). Before the room exists the image is never stored. The browser keeps the
  downscaled bytes in memory and sends them twice: with the suggest request and with the create request. The server
  applies the phase 2 checks and metadata strip each time (≤ 2 MB, 1–2,048 px per side, header parses; 422
  `image_too_large` / `image_invalid`), with the same parsers in `src/lib/validate/`. The wire format (JSON with base64
  or raw body plus fields) is a plan choice, with no new dependency.
- [ ] **Suggest endpoint** (`POST /api/rooms/plan-suggest`, OQ-241). The body holds the prompt and the image. The
  server reserves a new room id (UUID) and runs the phase 2 step 0–1 code path with the image (SIM-119.6d), using the
  empty-room context (no seats, no layout; D113 holds trivially). The output schema of this variant adds `code` and
  `name`. Step 0 refusals work as today (422 `ai_prompt_invalid` with a short reason; 422 `ai_image_unsupported`).
  The result is one AI layout run of step `size` recorded against the reserved room id, with the image sha256, width
  and height (§4), plus the usual `ai_layout.generated` / `ai_layout.refused` audit row. `ai_layout_runs.room_id` has
  no foreign key, so the run is valid before the room exists. If the room is never created, the run stays like a run
  of a deleted room. The response returns the reserved room id, the run id, the size, `reason` and `sizeReason`, and the cleaned code
  and name suggestions. No migration.
- [ ] **Suggestions are only prefill** (OQ-243). The server cleans the model's code and name with the ROO-01
  validators (`src/lib/validate/room.ts`). Code: trimmed and uppercased, 1–32 chars of `A–Z 0–9 . _ -`. Name: NFC,
  trimmed, 1–120 chars. A suggestion that fails the check is returned empty, and the Admin types the value. A code
  already used in the org is returned with `codeTaken: true`. The dialog shows "Already used" (text, not colour
  alone) and keeps "Create" disabled until the code changes. Names are not unique (ROO-01). The size is clamped to
  the grid limits (1–64 per side) and to the AI minimum grid (3 × 4). The Admin can edit within those limits. Nothing
  is created without the Admin's explicit confirm.
- [ ] **Floor, building, description** (OQ-244). Floor and description are optional ROO-01 fields, shown empty. The
  AI does not suggest them. There is no building field: a room has `floor` text only (§9).
- [ ] **Create endpoint** (`POST /api/rooms/from-plan`, OQ-242, OQ-246). The body holds the reserved room id, the run
  id, code, name, description, floor, `w`, `h` and the image bytes. In one transaction (SYS-02) the server:
  - checks that the run is an `ok` size run of this org and this actor (Identity `sub`) for that room id, created in
    the last 60 minutes, and that no room has that id yet. If the run is missing, refused, too old or for someone
    else, it answers 422 `ai_run_invalid`;
  - re-checks and strips the image and requires its sha256 to equal the run's. Otherwise it answers 409
    `plan_image_changed`, and the dialog goes back to step 1;
  - validates the fields with `validateRoomCreate` (400 `invalid_request`, as `POST /api/rooms`). A duplicate code answers
    409 `room_code_taken`, checked inside the transaction as ROO-01 does;
  - inserts the room with the reserved id, its fields and `grid_w` / `grid_h`, then stores the plan image (phase 2
    `room_plan_image` row, version 1, default opacity 40 %), reusing the ROO-01 create and phase 2 store code.
  If any step fails, nothing is written. A repeat of the same request after success (double click, re-send) returns
  200 with the created room and writes nothing more. Rate limits: none beyond D201 (OQ-245).
- [ ] **Generate** (reuse, OQ-247). The editor opens the SIM-119.6e Generate dialog with the run id handed over by the browser
  (a plan choice: router state or a one-shot query parameter; the run id is not a secret). The dialog calls the
  existing `POST /api/rooms/[id]/layout/ai/generate` with that run id and the image version (SIM-119.6d), with "Use the
  floor plan image" checked. Everything after that is phase 1 and phase 2: the room lease (D114), seat sets, the
  compiler, rules checks, repair rounds, "Another option", draft and save. Seat reuse has nothing to reuse. The new
  room's desks create seats with codes from the room counter when the Admin saves (ROO-02, LAY-02).
- [ ] **Failure and cancel** (OQ-242).
  - Cancel, close or any failure at steps 1–2 creates nothing. Only the recorded run (and its audit row) remains.
  - A failed create (validation, taken code, changed image, server error) writes nothing. The dialog keeps the
    Admin's input. The image is never stored before the room exists, so nothing is left behind.
  - Once the room exists, it is kept whatever happens next: a generate failure (422/502 AI codes, 429), closing the
    dialog, leaving the editor without saving. Nothing deletes it automatically. It is a normal empty room with its
    plan image and grid size. The editor says "Room created. The layout was not generated." with "Try again", which
    reuses the run id while it is still accepted, and otherwise the normal phase 2 Generate dialog. The Admin may
    delete the room as usual (ROO-01). The existing unsaved-draft warning applies when leaving the editor.
- [ ] **Rate limits** (D201, OQ-245). No new limit. The suggest call counts as a **size check** (30 per hour per org),
  and its lease counts toward **at most 2 at once**, as size leases do (D202). Generate counts toward **50 per day**
  and 2 at once, as today. Room creation is not an AI call and has no limit. Over a limit the server answers 429
  `ai_rate_limited` with `Retry-After`. At steps 1–2 nothing has been created; at step 3 the room exists and the
  failure rule above applies.
- [ ] **Run records and audit** (OQ-249). There are no new audit actions.
  - The suggest attempt writes one AI layout run of step `size` and one `ai_layout.generated` /
    `ai_layout.refused` row. Like every run's row (§4) it points to the run by id; its meta adds `newRoom: true`, the
    reserved `roomId` and, on an `ok` run, `suggest` (the cleaned code and name and the fitted size; D204).
  - The create writes `room.create`, whose meta adds `source: "floor_plan"`, `runId`, the grid `w × h` and
    `kept: { code, name, size }` (true when the Admin kept the suggestion). It also writes the phase 2
    `room.plan_image_set` row (width, height, size; no bytes). There is no separate grid-change row: the size is part
    of the create.
  - Generate and save write their existing rows (`ai_layout.generated` / `ai_layout.refused`, `room.layout_save`).
  - The audit-log screen labels such `room.create` rows "New room from floor plan". The phase 2 "with floor plan
    image" mark shows on the runs.
- [ ] **Privacy and storage.** Same as phase 2 (OQ-237, OQ-238): the image goes only to the org's own provider with
  the org's key. It is stored only once the room is created, in `room_plan_image`. It is never in runs, logs, exports
  or member screens. Image bytes and the prompt never reach logs.
- [ ] **Out of this phase** (OQ-250): one floor plan → several rooms (Ming, 2026-12-14); PDF or multi-page input;
  cropping, rotating or marking the image before analysis; AI suggestions for floor or description; saving the
  generated layout automatically; plans in CSV import (ROO-04); Manager access; mobile.
- [ ] Constraints: no migration and no new env variable or outbound host. Auth refusals come only from the auth
  wrapper, before any side effect; domain refusals use 409/422 (R7). All writes are org-scoped (R6). The server
  enforces the ROO-01 rules and the phase 1/2 rules unchanged.

**Room view (all roles)** (amended by D108)
- [ ] The read-only room map lives on the check-in view (`/checkin?room=<code>`, PRE-01) for every tier: the saved
  pixel layout with LAY-06 and PRE-06 overlays, zoom and pan (works at 390 px); it opens the seat detail (SEA-05) on
  click or keyboard focus. `/rooms/<code>` no longer has a read-only Map tab; the Admin edits the map in the layout
  editor (`/rooms/<code>/edit`).
- [ ] A lightbulb button at the map's bottom-right turns the lights off (D211): the map is covered by an animated fake
  package-install terminal that loops, and the button (`aria-pressed`) or the backtick key outside text fields brings
  the map back. Local to the tab: no request, no stored state, a reload shows the map. With `prefers-reduced-motion`
  the terminal text is shown at once.

### REG — Seat requests

**REG-01 Request a seat** (any signed-in user with a linked member)
- [ ] From the detail of an empty seat, a user requests it, and a pending request is created. A User does this on the
  check-in view: they open any open room in the room switcher (or the browse view, PRE-02), click the seat and use
  "Request this seat" in the seat panel (SEA-05, D108); they can cancel their own pending request for that seat there
  too (D24).
- [ ] A second identical pending request (same seat and member) creates nothing new.
- [ ] A request for an occupied seat is refused.
- [ ] A User may request a seat in any room of the org (D21), for themselves only (D23).

**REG-02 Approve, reject or assign directly** (Manager+)
- [ ] The Approvals page lists requests and filters them by status.
- [ ] Approving seats the subject (demoting any primary, DEV-06), marks the request approved, and rejects every other
  pending request for that seat, all in one transaction.
- [ ] Rejecting marks the request rejected. Approving or rejecting a request that is not pending changes nothing.
- [ ] Manager+ assign directly without a request (SEA-03). Only Users go through the approval flow.
- [ ] The requester can cancel their own pending request (D24).
- [ ] The user's own requests and their status are listed in My Portal → My seat (POR-02); there is no separate
  "My requests" nav entry or page (D74). Requests decided since the user last opened the My seat tab count in the My
  Portal nav badge (SHL-01, OQ-59). No email (D24).

**REG-03 Release own seat / device** (in v1, D22)
- [ ] A user releases a seat they occupy without approval; the occupant is cleared and DEV-06 runs.
- [ ] A user returns their own device from a seat to inventory.

### POR — My Portal (every tier)

D70 (Ming 2026-11-26). One page, "My Portal", for every tier, with three horizontal tabs: **My seat**, **My devices**,
**Profile**. It shows only the caller's own data and reuses the existing APIs and components (seat detail, map view,
requests, device actions, display name). Clean UI kit (D52); copy in `src/ui/copy/<feature>.ts` (D36).

**POR-01 Page and tabs**
- [ ] My Portal is in the nav for every tier (SHL-01). The three tabs are horizontal, keyboard-operable and
  addressable by URL (e.g. `?tab=seat|devices|profile`). Order: Profile, My seat, My devices; the default tab (bare
  `/portal`) is Profile (Ming, 2026-12-10; was My seat). Seat notifications link to `?tab=seat`. The header avatar and
  role badge link to My Portal → Profile. Works at 390 px.
- [ ] The My Portal nav badge counts, for the caller only: transfers waiting for their confirmation, their overdue
  devices, and their seat requests decided (approved or rejected) since they last opened the My seat tab (OQ-59, D74).
- [ ] The old `/requests` URL redirects client-side to `/portal?tab=seat`, so old links keep working (D74).
- [ ] While points are on for the org (PTS-02), My Portal gets a fourth tab **Cookies** (`?tab=points`; the label was
  "Points" until D179, the URL keeps its code name) last, with the cookie card and history of PTS-05. While points are off the tab, its URL (falls back to Profile) and every
  points control are absent.
- [ ] Every tab reads only the caller's own member (token `sub` + `org`, R6); there is no way to open another
  member's portal.
- [ ] A member with no linked member record, or a deactivated member, gets the same refusal as other org pages.

**POR-02 My seat**
- [ ] Lists every seat the member occupies (one person may have several, invariant 2): seat code, room, group/project
  tags, and "View on map", which opens the check-in view at that room with that seat selected
  (`/checkin?room=<room code>&seat=<seat code>`, SEA-05 URL; D108, for every tier, since `/rooms/<code>` has no map).
- [ ] Lists the member's seat requests with status (REG-02): pending ones can be cancelled (D24). This is the only
  place a member sees their own requests (D74).
- [ ] Opening the My seat tab (`?tab=seat`; landing on bare My Portal opens Profile) marks the member's
  request decisions as seen, using the existing mark-seen API; this clears the decision part of the My Portal badge
  (D74). The other tabs do not mark decisions seen.
- [ ] "Release seat" releases an occupied seat without approval after a confirmation (REG-03; DEV-06 runs).
- [ ] With no seat and no request, an empty state "Request a seat" opens the check-in view in browse mode (PRE-02,
  REG-01; D108, was: link to Rooms).

**POR-03 My devices**
- [ ] Lists the devices the member holds, from the "my devices" endpoint (DEV-12): name, type, inventory number,
  placement (seat code and role, or "in my inventory"), expiry date and **Overdue** (DEV-10).
- [ ] Per device, the owner actions that already exist: move / place at a seat or back to my inventory (DEV-03 to
  DEV-05), transfer to a member (DEV-08), return to the org inventory (DEV-09), request an extension (DEV-10), and
  cancel a pending handoff they started. Each action shows only when the rules allow it (e.g. none while a handoff is
  pending, except cancel).
- [ ] Bulk on the member's own devices (D145): select several held devices, then Return to the org inventory, Transfer to one member (one optional note) or Place / move / back to my inventory at one seat the member occupies; each device follows its single action's rules; invalid ones are skipped with a reason (DEV-14 pattern).
- [ ] A "Waiting for my confirmation" list shows transfers to the member (device name, type, inventory number,
  sender, note) with Confirm and Decline (DEV-08).
- [ ] The overdue banner of DEV-10 shows here.
- [ ] Manager and Admin see their own devices here; the full org list stays on the Devices page (D70).

**POR-04 Profile: display name, email, role**
- [ ] The member edits their own display name (existing own-display-name API, D17; same validation).
- [ ] Email and simap role are shown read-only with "managed in mmlabs" (AUT-04).
- [ ] The profile photo (POR-05) and pixel character (POR-06) are edited here once those tickets ship.

**POR-05 Profile photo** (D71)
- [ ] The member uploads a real image as their profile photo, replaces it or removes it. Who else may remove it:
  OQ-61.
- [ ] Format and size limits: OQ-56 (precedent: device type images, D68, and SIM-036.5 storage: header checked on
  the server before any DB or Drive call, server-chosen file name, org-scoped, served behind the bearer with ETag and
  `private, no-cache`).
- [ ] Where the photo shows (shell avatar, member list, seat panel, ...) and the fallback without a photo: OQ-57. The
  photo is never drawn on the room map (LAY-06).
- [ ] Every change is audited (SYS-03) without the image bytes.

**POR-06 Pixel character** (D71; amended by D136, VIS-06)
- [ ] The member customises the 32 px layered avatar used on the room map (LAY-06) from preset choices per layer:
  skin, hair colour, hair style, shirt colour (the existing avatar ramps and frames; more parts only with new art). No
  free colour input and no upload.
- [ ] (D136, VIS-06) Once VIS-06 ships, the choices are the options the org's Admin set up: skin, hair colour, hair
  style, shirt colour, pants and shoes colour, and optional top or outfit, headwear and face items. Users and Managers
  only pick from those; they never add colours, styles or items (an Admin picks for themselves the same way).
- [ ] A live preview shows the character front and back at 1× and 2× before saving; with the VIS art, it shows
  `s`, `e` and `n` (`w` mirrored) in `stand`, `walk`, `sit` and `type`. "Reset" goes back to the look derived from
  the member id (OQ-96).
- [ ] The choice is stored on the member (Member entity). A member without a stored look keeps the derived look, so
  existing members change nothing until they choose. The server accepts only preset values (422 otherwise); with
  VIS-06, only the org's visible options and items, or a hidden one the member already wears (422 otherwise).
- [ ] (VIS-08, D208) The picker has a **Pet** section ("No pet" or one pet; priced pets use the PTS-09 Unlock) and
  the preview shows the equipped pet beside the character. Pets are never recoloured or named by the member.
- [ ] Open maps show the new look at the next layout load. Every change is audited (SYS-03).

### DSH — Dashboard

**DSH-01 Overview numbers**
- [ ] The dashboard shows rooms, seats, occupied seats, occupancy rate, and devices placed vs. in inventory
  (counts only; whether Users still get the org device counts is OQ-60).
  Everything is computed from the database when the page loads, with no cached counters (seatMGT's
  `layoutMeta.seatCount` is not carried over).
- [ ] It breaks occupancy down per room, with room cards and an occupancy ring as in seatMGT.
- [ ] Disabled rooms (ROO-03, D96) are not counted: left out of the totals, the room cards and the CSV export.
- [ ] (PRE-16, D216) Lobbies have no seats and are left out of seat capacity and occupancy (no occupancy ring). The
  Dashboard shows an **"In lobbies now"** count: members with an active lobby check-in across the org's open lobbies,
  computed at page load, with no names, no history and not in the CSV export (OQ-288). It is a live head count like
  the Online tab count (PRE-06), never an attendance report (D78).
- [ ] The Dashboard never shows points, balances, kudos or rankings, and no CSV export carries them (D160, PTS-10).

**DSH-02 Search and filter** (all roles)
- [ ] Search runs on the server across seats (code, occupant), devices (name, inventory no., MAC, owner) and members
  (name, employee code). Results are always current. For a User, device results contain only devices they hold
  (D69, DEV-12).
- [ ] Search ignores case and Vietnamese diacritics: "nguyen" finds "Nguyễn".
- [ ] Result lists have bounded page sizes.
- [ ] Manager+ export CSV (opens in Excel, UTF-8 with BOM for Vietnamese) of seats with occupants, devices and
  members of the org (D27).
- [ ] If feasible in v1, any user exports a room's layout as an image (PNG) from the room map, which lives on the
  check-in view (D27; Should; D108).
- [ ] For a User, a seat result links to the check-in view (`/checkin?room=<room code>&seat=<seat code>`), never to
  `/rooms` (D108).
- [ ] CSV is the only export format; there is no `.xlsx` export (D120).

**DSH-03 Seat-usage history** (Manager+; D123, Ming 2026-12-03; P2)
- [ ] Manager and Admin see a seat-usage history on the Dashboard. Users never see it: the UI does not show it and the
  API refuses them (auth wrapper, SYS-01).
- [ ] A line chart per day of assigned seats and total seats, org-wide and per room, with ranges of 30, 90 and 365
  days (UTC+7 days, D35).
- [ ] The history is rebuilt from the audit log (SYS-03; D38 keeps audit rows forever) from the seat actions
  `seat.create`, `seat.delete`, `seat.assign`, `seat.unassign`, `seat.release` and `seat.replace`. No cron, no
  background job, and no snapshot table is required. From now on every path that creates, deletes, fills or empties a
  seat writes per-seat `seat.*` rows (layout save and AI generation, forced room delete, member deactivation with
  release, ROO-04 import, room disable), so the history is exact from then on; before that it stays approximate
  (D124).
- [ ] Seats of a disabled room (ROO-03) do not count in the history on the days the room is disabled, as in DSH-01
  (D124).
- [ ] It never reads presence (D78).
- [ ] History starts at the org's first audit row; days before it show no data.
- [ ] Org-scoped (R6); read-only, writes nothing.

### SYS — System

**SYS-01 Role checks on server and UI**
- [ ] Every mutation and every protected read checks the caller's tier on the server. A forbidden call is refused
  with 403 or the app's single error shape, and changes nothing.
- [ ] The UI hides or disables actions the role cannot use. Nav entries such as Approvals are hidden below Manager.
- [ ] Unit tests cover the role mapping and the role gate helper (light tests, D2).
- [ ] Every query of org data is filtered by the caller's `org`; an id from another org answers 404, as if it did not
  exist. A unit test covers the org-scoping helper.
- [ ] Points data (ledger, settings, missions, kudos, unlocks) is org data like any other (D161, PTS-01): no server
  endpoint reads or sums it across orgs, including for the account's own cross-org total (PTS-08).

**SYS-02 Business-rule checks**
- [ ] All inputs are validated at the server boundary. Every invariant in section 5 is checked inside the same
  transaction as the write.
- [ ] Errors are shown to the user in plain English (copy files, D36). The error shape carries a code and never a stack trace.

**SYS-03 Audit log**
- [ ] Every change writes an audit row in the same transaction: actor `sub`, action, entity, id, small meta. The row
  holds no secrets and no tokens. Exception: posting a room chat message, with or without an image, is not audited;
  only chat deletions are (PRE-08, D92; an unsend row notes whether the message had an image, never the bytes, the
  hash or the image's size, D192). Starting a mute vote, a mute and its early end by an Admin are
  audited; a single agreement is not, and the mute's row lists who agreed (D275). A vote ended by declines is audited with its
  decliners; a single decline is not (D277). The audit screen shows the names of the
  people in these rows with the first 8 characters of their member id, because members choose their display name. Points (PTS-01, OQ-147): auto-rule credits, kudos and purchases are recorded only in the append-only
  points ledger (which carries the actor); manual grants, reversals, the Top Hoa Hậu mark (D253), mission and claim decisions, points settings and
  item prices write audit rows.
- [ ] Audit rows are kept indefinitely in v1 (D38).
- [ ] (D220, OQ-309, OQ-320) Joining: each invitation of a bulk batch (AUT-07) is one `invitation.create` row with
  meta `{role, batch}` (no addresses in meta). Join link create and revoke (`join_link.create`, `join_link.revoke`,
  meta `{linkId, role, expiresAt, maxUses, domains}`, never the token or code) and email domain add, verify and remove
  (`email_domain.add` / `.verify` / `.remove`, meta `{domain}`) are recorded by simap after the Identity call succeeds,
  as invitations are. The join itself happens in Identity, which audits it; simap's `member.create` on first visit adds
  meta `joinedVia` when Identity's members read reports it.
- [ ] Admins of the org see an audit-log screen: newest first, filter by actor, entity type and date range,
  paginated (D28).
- [ ] (LAY-08 phase 3, D203) A room created from a floor plan adds no new audit actions. `room.create` meta
  gains `source: "floor_plan"`, `runId`, the grid size and the `kept` flags, and the screen labels the row "New room
  from floor plan". The suggest run's `ai_layout.*` row carries `newRoom: true`, the reserved `roomId` and, on an
  `ok` run, `suggest`; like every run's row it points to the run by id (OQ-249, D204).

**SYS-04 Health**
- [ ] A liveness endpoint (no DB) and a readiness endpoint (DB `select 1`) exist, as in tudocuatui. The compose
  healthcheck uses readiness.

**SYS-05 Report a problem** (D89, D90; Ming 2026-11-30)
- [ ] Any signed-in member (every tier) can send a problem report from the "Report a problem" entry of the floating
  help button (a round "?" button at the bottom right of every signed-in page, above the mobile bottom bar; it also
  holds the Credits link and the release version, which left the header; Ming 2026-12-01), and from a
  "Report this problem" button on error screens, which prefills the error code (simap has no request id).
- [ ] The report form has a short summary, details, a type (something is broken / looks wrong / other), up to 5 images
  chosen from the device (PNG, JPEG, WebP or GIF, at most 5 MB each), and "Include technical details" (on by default,
  shown before sending): page path, app version, browser, viewport, time, tier, and the error code when known.
  It never sends tokens, page content or seat, device or member data. Field limits follow the org-admin-api contract.
- [ ] simap stores nothing and has no report route: the browser sends the report straight to org-admin-api
  (`POST /api/v1/auth/bug-reports`, then one `POST …/attachments` per image) with the Identity session cookie and
  `X-MM-App`, as the other Identity calls do (D90, `docs/requests/org-admin-api-bug-reports.md`). org-admin-api takes
  the reporter from the session and the app from the header, and applies the rate limit.
- [ ] On success the reporter sees the reference returned by org-admin-api; on failure (including a rejected image) the
  form keeps the text and images so they can be sent again. There is no report history or status in simap.
- [ ] The sign-in screens get a report entry only when org-admin-api accepts reports without a session (on hold,
  SIM-079.2, M-102).

### SHL — Shell

**SHL-01 App shell with role-aware nav**
- [ ] Nav rail on desktop and bottom bar on mobile, org name and switcher (AUT-06), avatar and role badge, "refresh
  permissions", sign-out. The room switcher lives only on the check-in room view (PRE-01), not in the shell (Ming,
  2026-11-27).
- [ ] While points are on for the org (PTS-02), the header shows the member's own cookie balance in the current org
  (cookie icon + number, PTS-05) just left of the theme toggle, linking to My Portal → Cookies (D188 reverts the
  D185 choice of OQ-208 alternative (b); the Cookie rules page is reached from the shortcut cards, PTS-13); hidden
  while points are off or the balance cannot be read. It refreshes on each page navigation (BUG-024) and when a new notification arrives (BUG-026); when the re-read balance has risen, the
  shell runs the PTS-14 cookie celebration check.
- [ ] Pages: Dashboard, Rooms and Room detail (Manager+, D108), Room editor (Admin), Members (Users: OQ-58), Devices
  (Manager+, D69), Approvals (Manager+), My Portal (every tier, D70). There is no "My requests" entry for any tier; own requests live
  in My Portal → My seat (D74). The home page stays the Dashboard unless OQ-54 changes it. The My Portal badge
  (incoming transfers, overdue devices, unseen request decisions): OQ-59, POR-01.
- [ ] A User's home is the check-in room view instead of the Dashboard (PRE-01; D76 amends the OQ-54 answer);
  Manager and Admin keep the Dashboard as home and get an extra nav entry, "Check in", for the same view.
- [ ] A User's nav has no Dashboard and no Members entry (D97). Hiding is UX only: the pages and their API stay open
  to Users (DSH-01, MEM-02 unchanged).
- [ ] Role split (D108, Ming 2026-12-03): a User's nav is **Home** (check-in view), **Search** and **My Portal**; it has
  no Rooms entry. The check-in view is the only place a User sees room maps (PRE-01). A User opening `/rooms`,
  `/rooms/<code>` or `/rooms/<code>/edit` is redirected client-side to the check-in view (ROO "Rooms page and room
  detail per tier"); this is UX only, the room, seat and layout APIs stay open to Users. Manager and Admin keep the Rooms entry
  (Manager: list and room detail; Admin: also room and layout management). No in-app link sends a User to `/rooms`.
- [ ] The org announcement (NTF-02) opens as a modal "What's new" popup on page load of any signed-in page, for every
  tier, until the member closes it.
- [ ] The cookie celebration (PTS-14) is the only other pop-up that opens by itself. It may open after a page
  navigation or a new notification in an already open tab, but only when no dialog is open and no field has focus; when both are due on one
  page load, What's new opens first and the celebration after it is closed.

**SHL-02 Light/dark theme**
- [ ] The user switches between light and dark, and the choice is kept on the device.

**SHL-03 Collapsible nav sidebar (D95)**
- [ ] On desktop (800 px and up) a toggle at the bottom of the sidebar (D97) switches it between expanded and a narrow icons-only rail. The
  rail keeps each entry's icon, count badge and active indicator; the label shows as a tooltip on hover and keyboard
  focus and stays the accessible name. Without a stored choice the rail applies below 1280 px and the expanded sidebar
  from 1280 px; once the member toggles, the choice is kept on the device (browser storage) and wins at every width.
  The rail shows the short logo (`simap-icon.svg`) in place of the full logo, and its tooltips show above the page
  content (D97). The mobile bottom bar is unchanged.

**SHL-04 Seasonal colour themes (Admin; D146, Ming 2026-12-06; P1)**

A season (Christmas first, later Tet, Halloween and others) changes a few brand and accent colours for a whole org for
a while. It is a framework with a list of seasons, not a Christmas one-off (Ming, 2026-12-06).
- [ ] **Season list in code.** simap keeps a list of seasons in code. Each season has a stable key (e.g.
  `christmas`), an English display name and a light and a dark palette. Christmas was the first season; Tết (key
  `tet`) is the second (SHL-07, D229).
  To add a season you add a list entry and its palette file, with no schema change and no migration. Only one season
  can be on for an org at a time.
- [ ] **Org setting (Admin).** An org Admin (including the D86 super-admin grant, Admin in the token's `org` only)
  turns a season on (picks one from the list) or off for their org (Ming, 2026-12-06). The setting is org data: it is
  stored per org in the DB with `org_id`, read and written only for the verified token's `org`, and changed only by
  roles from `org_roles` or D86 (R6). Managers and Users cannot change it (403 from the auth wrapper, R7). An unknown
  season key is refused with 422 at the API. A stored key that is no longer in the list counts as off. Every change
  writes one audit row (SYS-03) with the old and new key. The control is Configurations → Theme (SHL-05, OQ-101):
  a season dropdown ("None" plus every season in the list), a light and dark preview of the season colours, Save.
  The season stays on until an Admin turns it off; there is no automatic end date (OQ-103).
- [ ] **Applies to every member, no opt-out.** When a season is on, every member of the org sees it on every
  signed-in page, in light and in dark. Members cannot turn it off for themselves (Ming, 2026-12-06). Switching org
  (AUT-06) shows the season of the new org, or none.
- [ ] **A separate axis from light/dark (SHL-02).** The season never changes the member's light/dark choice. In each
  mode it overrides only these brand and accent colour tokens (OQ-102): `--color-workspace-primary`,
  `--color-workspace-hover`, `--color-workspace-action`, `--color-workspace-action-hover`, `--color-pixel-primary`,
  `--color-pixel-hover` and `--color-focus`; the token test fails if a season sets any other token, and a season's
  light and dark palettes set the same tokens. It never overrides text,
  surface, border or status tokens (success, warning, danger, info), so status keeps its meaning and is still never
  shown by colour alone (§8). Turning the season off shows the normal light or dark theme again with no code change or
  deploy.
- [ ] **Contrast.** Every season palette, in light and in dark, meets the same WCAG contrast rules as the base tokens
  (text 4.5:1, non-text 3:1; WCAG 1.4.11). The same automated token test checks it, so a palette that fails cannot
  ship.
- [ ] **No flash.** A member with a season on does not see the base colours first and then the season colours on
  page load. The season must already be applied at first paint, the same way the light/dark choice is (SHL-02). The
  token lives only in browser memory (D4), so the server does not know the org when it sends the page; how the first
  paint knows the season is a plan decision (for example, the last known season of the active org is kept on the
  device and checked against the org setting after sign-in).
- [ ] **Sign-in and pre-org screens (OQ-104).** The sign-in, sign-up and password-reset screens and the org picker
  show the season of the org last used on this device, when that org has a season on (kept on the device from the
  last signed-in visit). A device with no known org, or whose last org has no season, shows the base theme. Ming
  accepts that a shared device may show the previous user's org season before sign-in.
- [ ] **Change reaches members (OQ-105).** After an Admin changes the setting, the Admin sees the change at once, and
  other tabs of the same browser follow at once. Other members' open tabs pick it up the next time they read
  `GET /api/me` (page load, token or permission refresh) or when the tab becomes visible again (checked at most about
  every 5 minutes). No realtime push.
- [ ] **Out of scope (Ming, 2026-12-06; he tickets them later):** decorations of any kind: banners, seasonal sprite
  items (e.g. Santa hats on characters), seasonal map tiles, seasonal copy or logos. The Christmas decor items on the
  map (tree, snowman, Santa, Snow Queen) are now LAY-07 *Christmas decor* (SIM-250, Ming, 2026-12-17). Falling snow and the season cursor are now SHL-06 (Ming, 2026-12-07). A per-member opt-out is not built
  (decided above). See §10.

**SHL-05 Configurations menu (Admin; D147, Ming 2026-12-06; P1)**
- [ ] The nav has one Admin-only entry **Configurations** (in place of the separate Device types, Map items and
  Characters entries) with four sub-entries, in this order: **Device types**, **Map items**, **Characters** and
  **Theme** (SHL-04 season, SHL-06 effect switches). The existing pages keep their URLs; Theme is a new Admin page. Managers and Users do not see the
  entry (hiding is UX only; the APIs enforce permissions, SYS-01).
- [ ] In the expanded sidebar Configurations is a group that opens and closes and shows its sub-entries indented; it
  opens by itself and shows the active indicator when the current page is one of them. On the icons-only rail
  (SHL-03) the Configurations icon opens a small menu beside it with the four sub-entries; on the mobile bottom bar
  it opens a Configurations page that lists the four sub-pages as cards (OQ-107).
- [ ] Later Admin-only org settings pages (for example Settings → AI, LAY-08) are added as Configurations
  sub-entries, not as separate nav entries (OQ-108). Points settings (PTS-02) are the fifth sub-entry, **Cookies**
  (labelled "Points" until D179; label per OQ-186, URL unchanged), after Theme. The org announcement page (NTF-02) is
  the sixth, **Announcements**, after it (OQ-175).
- [ ] (GAM-01, D210; Ming 2026-12-16: "Thêm 1 submenu nằm trong configuration tên là Gaming") Game settings are one
  Admin sub-entry **Gaming** (`/configurations/gaming`), placed right after **Cookies** because every game is paid in
  cookies. Future games add sections to that page, not new sub-entries. The shipped order is then Device types, Map
  items, Characters, Theme, Music, Cookies, Gaming, Announcements, AI.
- [ ] (SHL-08, D243) **Maintenance** (`/configurations/maintenance`) is the last sub-entry, after AI.

**SHL-06 Seasonal effects (Admin; Ming 2026-12-07; P1)**

A season (SHL-04) may also define effects. Christmas defines two: falling snow and a season cursor (a red arrow with a gold bow, D154). Effects are
decoration only: they never change colours, data, permissions or what a control does.
- [ ] **Effects in the season list.** Each season entry in the code list (SHL-04) declares which effects it defines,
  from a fixed set of effect kinds: **Snowfall** and **Season cursor** (the cursor art and its hotspot come with the
  season). Christmas defines both. A season may define none. Giving an existing effect kind to another season is a
  list change with no migration; a new effect kind is new code (OQ-127). (SHL-07, D229: the season
  entry also gives each of its effects the look and the Admin switch label and hint, so the Snowfall kind can carry
  another season's falling art under another name, e.g. Tết "Falling blossoms"; the stored effect key stays
  `snowfall`, so no data change and no migration.)
- [ ] **Org setting (Admin).** On Configurations → Theme (SHL-05) the Admin sees, under the season dropdown, one switch
  per effect the chosen season defines: **Snowfall** and **Season cursor** for Christmas (Ming, 2026-12-07). "None" or
  a season without effects shows no switches. The switches are saved with the season by the same Save; their state when
  the Admin picks a season: OQ-128. The effects are stored per org with the season (§4 OrgSeason, table
  `org_settings`), read and written only for the verified token's `org`, and changed only by an Admin from `org_roles`
  or the D86 grant (R6); Managers and Users get 403 from the auth wrapper (R7). An unknown effect, or one the chosen
  season does not define, is refused with 422 at the API. A Save that changes the season or any effect writes one audit
  row (SYS-03) with the old and new season key and effect list.
- [ ] **Effective rule.** An effect shows only when the org's season is in the list, that season defines the effect and
  its switch is on. Season "None", no row, or a key no longer in the list hides both effects, whatever is stored.
  `GET /api/me` returns the effective effects next to the season.
- [ ] **No member opt-out (Ming, 2026-12-07).** Same as the colours: every member of the org sees the org's effects.
  The only exceptions are built in: reduced motion hides the snow, touch devices keep their normal behaviour, and
  forced colours (OQ-134).
- [ ] **Where and when.** Effects show on every signed-in page and on the sign-in, sign-up, password-reset and
  org-picker screens, following the SHL-04 OQ-104 rule (the effects of the org last used on the device, kept on the
  device with its season). Switching org (AUT-06) shows the new org's effects, or none. A change reaches members as in
  SHL-04 (OQ-105): the Admin and other tabs of the same browser at once; other members on their next `GET /api/me` or
  when the tab becomes visible again. No realtime push. Effects are not required at first paint (unlike the colours)
  but must not shift the layout when they start.
- [ ] **Snowfall.** Snowflakes in the season's look (OQ-130; Christmas: a teal six-armed snowflake, D154) fall over the whole viewport, including over the room map on the
  check-in view, room detail and layout editor. The snow layer never takes clicks, taps, hover, focus, drag, wheel or
  text selection (pointer-events none), is hidden from assistive technology, is never focusable and never changes
  layout or scrolling. It draws above page content and the map (OQ-129) and below dialogs, menus, popovers, tooltips and
  toasts. Flakes are small and partly transparent, so text, name tags (PRE-06), chat bubbles (PRE-08), seat-state
  overlays and focus rings stay readable. Snow is not printed.
- [ ] **Snow stays light.** The flake count scales with the viewport area and has a hard cap (OQ-131); one canvas for
  the whole viewport, no DOM node per flake. When the tab is hidden it draws no frames and holds no timers, and it
  resumes when the tab is visible again. With the switch off, or no season, there is no snow layer at all. With snow on,
  a busy room still meets the VIS-05 performance bar (8 walkers plus ambient animation stay smooth) on desktop and at
  390 px.
- [ ] **Reduced motion (Ming, 2026-12-07).** With `prefers-reduced-motion: reduce` no snow is drawn at all (no static
  flakes). Changing the OS setting while the page is open applies without a reload.
- [ ] **Season cursor (Ming, 2026-12-07; hand too: D154).** On a device with a fine pointer that can hover, the season's
  cursor (for Christmas a red arrow with a gold rim and a gold bow, D154) replaces the default arrow and the hand on
  links and buttons. Every other cursor stays the browser's normal one: the I-beam in text fields (OQ-133), grab and
  grabbing on the map, not-allowed (also on disabled buttons), resize, move, wait or progress, crosshair, and any other
  cursor a page sets on purpose. Touch and coarse-pointer devices are unaffected. The art is original pixel art made
  for simap (no third-party art, no AI generator, D138): a 32 × 32 image with a transparent background and a 64 × 64
  variant for high-density screens where the browser supports it, with an outline that reads on light and dark pages.
  The click lands on the hotspot pixel the art points with (OQ-132). If the image cannot load, or the browser does not
  support custom cursors, the normal arrow or hand shows.
- [ ] **Accessibility.** Effects are decorative: no text, no announcements, never the only carrier of any meaning
  (§8). Focus rings and the focus colour (`--color-focus`) are unchanged. Forced colours: OQ-134. WCAG 2.2.2
  (pause, stop, hide) check: OQ-135.
- [ ] **Out of scope:** banners, Santa hats and other seasonal sprite items, seasonal map tiles, seasonal copy and
  logos (§10); the Christmas decor items on the map are LAY-07 *Christmas decor* (SIM-250); other effect kinds (e.g. fireworks for Tet) are later list entries
  and code.

**SHL-07 Tết season (Admin; Ming's idea 2026-12-18: "bắt đầu plan làm theme mới cho Tết Holiday"; approved the same
day with every default of OQ-328 to OQ-342, D229)**

*Problem.* Christmas is the only season in the list. Vietnamese offices decorate for Tết (Lunar New Year) for about
two weeks around Mùng 1, much more than for Christmas, and today an org can only turn Christmas off. Tết 2027
(Đinh Mùi) Mùng 1 is Saturday 6 February 2027 (date to confirm, OQ-341); Admins usually decorate from the last week of
tháng Chạp (late January), so the Tết season and its decor need to be on `main` by about 22 January 2027 (OQ-340).
*Shape.* Tết is the second entry on the SHL-04 / SHL-06 framework, plus Tết decor items in the map catalog (LAY-07
*Tết decor*). Nothing new in the season framework's data: the season key and the effect keys are plain text checked in
code (§4 OrgSeason), so the season and both effects need **no migration**. Only the decor items need the usual
expand-only seed migration (like SIM-250).
- [ ] **Season entry.** Key `tet`, display name "Tết (Lunar New Year)" (OQ-328; UI copy is English, D36, the name
  keeps its diacritics). The Admin picks it in the Configurations → Theme dropdown like Christmas; one season per org
  at a time, so turning Tết on replaces Christmas. Manual on and off only, no dates and no automatic switch from
  Christmas to Tết (D146, OQ-103; confirm for Tết: OQ-329).
- [ ] **Palette (SHL-04 rules unchanged).** Lucky red for the workspace (brand) tokens and apricot-blossom gold for the
  pixel (accent) tokens, in light and in dark (OQ-330); only the 7 SHL-04 tokens, same WCAG token test (text 4.5:1,
  non-text 3:1), so gold is a deep amber in light mode where it carries white text. The red is visibly warmer than the
  Christmas crimson so the two seasons can be told apart in the Theme preview.
- [ ] **Effects.** Tết defines the two existing effect kinds, so the Theme page shows two switches under it, both on
  when the Admin picks Tết (OQ-128 rule):
  - **Falling blossoms** (effect kind `snowfall`, OQ-331): yellow apricot (mai) and pink peach (đào) blossoms and
    single petals fall instead of snowflakes, with a slow sway (and a slow turn, OQ-332). Every SHL-06 Snowfall rule
    holds unchanged: one canvas, the density and cap of OQ-131 (or fewer, larger pieces: OQ-332), 30 fps, nothing on a
    hidden tab, never takes input, above the map and below dialogs (OQ-129), no layer with reduced motion or forced
    colours (OQ-134), no member opt-out (D153). The Theme page labels the switch "Falling blossoms" with its own hint.
  - **Season cursor** (OQ-333, D232): two Tết cursors. The arrow is a string of red firecrackers hanging from a red
    hexagonal tag, the tag's top-left corner being the tip (hotspot 2 2); the hand (links, buttons with
    `cursor-pointer`) is a gold firework burst with its hotspot at the burst's centre. Both replace the default arrow
    and the hand exactly as the Christmas cursor does (D154), 32 × 32 and 64 × 64, original pixel art made for simap
    (D138). Each season's cursor applies only while that season is on (the Christmas arrow never shows with Tết, and
    the reverse).
- [ ] **Decor.** Tết decor items for the room map are LAY-07 *Tết decor*: catalog items the Admin places
  and removes by hand, independent of the season switch (as for Christmas, OQ-337).
- [ ] **Art.** All Tết art is original and drawn by code in simap (D138), in the style-guide palette (§3, "seasonal:
  Tết" rows), with a review sheet Ming checks before merge (OQ-339). The cursor, decor and floors are pixel art (a
  `pnpm sprites:tet` script like `sprites:xmas`); the falling blossoms are code-drawn vector images (SVG, like the
  Christmas snowflake of D154) from `scripts/seasons/tet-blossoms.mjs`, so they stay clean when they turn (D231). No
  third-party art, no AI image generator, no readable Hán or Nôm characters (couplets and "Phúc" shapes are abstract
  gold strokes, so nothing can be miswritten).
- [ ] **Lucky money (lì xì).** No new cookie mechanic in this scope (OQ-338). An Admin who wants to give lì xì uses the
  existing PTS-15 bulk grant (reason e.g. "Lì xì Tết"); it reads "The system gave you N cookies" (D217).
- [ ] **Out of scope:** fireworks or a Giao thừa countdown effect (a new effect kind, OQ-334), sounds,
  automatic dates, a lì xì or red-envelope mechanic in PTS or GAM, Tết hand props on characters (the áo dài set
  is VIS-06 *Tết clothing*, D251), Tết banners, copy or logos, a Year of the Goat mascot other than the map decor
  `decor.tet.goat` (D238). See §10.

**SHL-08 Maintenance mode (Admin; D243, Ming 2026-12-23; P2)**
- [ ] **Switch.** Each org has one maintenance switch, off by default (no row = off). Only an Admin (including the D86
  grant) turns it on or off, on Configurations → **Maintenance**, with a confirmation before turning it on. It stays on
  until an Admin turns it off. Each change writes one audit row `org_settings.maintenance_set` with meta `{from, to}`;
  setting the value it already has writes none.
- [ ] **Refusal.** While it is on, every org API call by a Manager or User gets 403 `org_maintenance` from the auth
  wrapper, before any side effect (R7). The tier comes from the verified token only (R6, D127). Admins and other orgs
  are not affected. `member_deactivated` wins over `org_maintenance`, which wins over a route's own `forbidden`.
  If the switch cannot be read the answer is 503.
- [ ] **Member screen.** A refused member sees a maintenance screen with "Try again", "Switch organization" (when they
  have several) and "Sign out". An open page moves to it at its next API call. A refusal for another org's token (D161)
  does not move the current org.
- [ ] **Admin notice.** While it is on, Admins see a notice in the shell that links to the Maintenance page.
- [ ] **Not changed.** Members still sign in at mmlabs Identity. Time-based data (lottery, battles, streaks) follows its
  normal rules and settles on the next request that reads it. Notifications and Web Push are still sent. Live event
  streams that are already open end with their token (60 minutes at most) and carry no org data.
- [ ] **Out of scope:** a schedule, a custom message, an allow list, one switch for all orgs.

**Visual style:** follow seatMGT's look: its UI kit (Card, Button, Chip, Avatar, RoleBadge, FilledInput,
EntityFormDialog), seat tiles, room cards, fonts and icons. UI copy is English by default (D36).

### NTF — Notifications

**NTF-01 In-app notification centre** (every tier; D118, Ming 2026-12-03; P2)

*Problem.* A member learns that their request was decided, their seat changed or a device needs them only by opening
the right page. Managers learn that work is waiting only from badges. The notification centre tells each member, in
the app, about the events that concern them.

*Shell*
- [ ] A bell in the shell (SHL-01) shows the member's unread count. Opening it shows a list of their notifications,
  newest first, each with a short text and its time; the member marks them read.
- [ ] New notifications reach an open tab over the D93 signal mechanism (Postgres LISTEN/NOTIFY + SSE); while the
  stream is down the app falls back to polling.

*Events* (one notification per recipient, written in the same transaction as the domain change, SYS-02)
- [ ] **Seat request decided:** the requester's seat request is approved or rejected (REG-02), or dropped because the seat was deleted (SEA-01).
- [ ] **Seat changed by someone else:** a member's seat is assigned to them, moved, or released by another member
  (SEA-03, REG-02). A member's own action (e.g. releasing their own seat, REG-03) creates no notification for them.
  This includes releases and rejected requests caused by disabling a room (ROO-03), a forced room delete (ROO-01), the delete of a single seat with a pending request (SEA-01) and
  the release when a member is deactivated (MEM-01) (D125).
- [ ] **Devices:** a transfer to me is waiting (DEV-08); my return was confirmed by an Admin (DEV-09); my extension
  request was decided (DEV-10); devices were assigned to me by a CSV import (DEV-13, D128: one notification per
  member per import, "N devices assigned to you", linking to My devices); a device was assigned to me from the org
  inventory by someone else (DEV-07, D129).
- [ ] **Work waiting for Manager+:** a new seat request (REG-01), a device return (DEV-09) or an extension request
  (DEV-10) is waiting for a decision. Every Manager and Admin of the org is notified, including for a return, which
  only an Admin can confirm (D126). Recipients are the org's active members whose role snapshot is Manager or Admin
  (§4, D127), except the actor and members who left or whose removal is pending; a promotion counts after the
  member's next sign-in or member sync. A re-sent duplicate seat request notifies nobody; cancelling or deciding the
  work does not remove these rows.
- [ ] **Chat mention (D132, SIM-130):** a member mentioned in room chat (PRE-08) gets one notification per message,
  written in the same transaction as the message, for every mentioned member except the author, whether or not Web
  Push is on. It reads "<Sender> mentioned you in <room code>: "<excerpt>"" and links to that room's Chat tab on the
  check-in view. The entity ref is the room (the message id is in the payload). Unsending the message deletes the
  recipients' unread notifications for it (read ones stay); reading the room's chat past the message marks it read.
  The notification stays for 30 days even though the message is kept 7 days: an old item still opens the room.
  An image message has no caption and no mentions in v1 (PRE-08 *Images*, D192), so it never triggers this
  notification; a mention in the text sent right after the image is an ordinary text message. Wherever an image
  message is excerpted the excerpt is "[Image]" (OQ-225); a payload never holds the image bytes or its hash.
- [ ] **Points (PTS, OQ-142):** while points are on, a member is notified when a Manager+ grants or reverses their
  points (PTS-03), when their mission claim is approved or rejected (PTS-06) and when they receive kudos (PTS-07);
  each links to My Portal → Cookies. Auto-rule credits (PTS-04), new missions and new claims notify nobody. The text
  says cookies, not points (D179, PTS-11), e.g. "Lan sent you a cookie: +5 cookies."; a grant (single or bulk,
  PTS-03, PTS-15) never names the granter and reads "The system gave you 10 cookies: "<reason>"" (D217; replaces
  "You received 10 cookies."; a stored payload without the reason reads "The system gave you 10 cookies.");
  the text is rendered from the notification kind and payload, so earlier notifications show the new wording with no
  data change.
- [ ] **SiLoteri result (GAM-06, D210):** when a draw settles, each member who held a ticket in it gets one
  notification for that draw (recipients per OQ-271), written in the settlement transaction: "SiLoteri draw #12: 4 7 2.
  You won 1,234 cookies!" or "SiLoteri draw #12: 4 7 2. No win this time." With the 2-digit prize (D219) the one
  notification adds it: "SiLoteri draw #12: 4 7 2. 2 digits on 3 tickets: +300 cookies." (and "Jackpot +1,234, 2
  digits on 3 tickets +300" when both); the payload holds the jackpot share, the 2-digit ticket count and amount. It links to My Portal → Cookies (SiLoteri
  section). It never names other winners or players. A draw that settles after SiLoteri or points were switched off
  notifies the same way (OQ-263: the open draw still settles and pays).

*Rules*
- [ ] Every row is org-scoped (R6); a member reads and marks only their own notifications; another member's id answers
  404 (SYS-01). Mark-read is idempotent (`apiFetch` may re-send, R7).
- [ ] Notifications are kept 30 days: reads skip older rows and each write deletes the recipient's expired rows
  (bounded), as room chat retention does (PRE-08). No cron, no background job.
- [ ] No email, no push (Web Push stays limited to chat mentions, D105), no notification preferences and no digests.

**NTF-02 Announcement popup ("What's new")** (org Admin sends to their own org, every tier sees; Ming 2026-12-09;
priority OQ-176)

*Problem.* Members have no way to learn what changed in simap, or anything else that concerns everybody, except by
stumbling on it. NTF-01 only carries events about one member's own work. Ming's idea (2026-12-09): an admin sends a
banner to all users; it shows once, when the user comes into the app after it was sent; once the user closes it, it
never shows again; a new announcement resets that, and a user who missed earlier ones sees only the latest. Ming's
framing (2026-12-09): "đây là dạng thông báo như kiểu mỗi phần update verison thông tin update được hiện lên khi mở
app vậy á" — it is a "What's new" / release-notes message: after each version update, the update information shows
when the user opens the app.

*Sender (OQ-177, answered).* Each org's Admin writes and publishes the announcement for their own org (Ming,
2026-12-09: "chọn (a) Admin mỗi org tự đăng cho org mình."). It stays inside R6 and D86: there is no platform-wide
sender and nothing is written into another org; a write from mmlabs into every org stays in §10.

*Not the seasonal "banners".* The banners listed as out of scope in SHL-04, SHL-06 and §10 are seasonal decorations
(art). NTF-02 is a text message and is unrelated to them.

*Audience and scope (R6)*
- [ ] "All users" means every member of the Admin's org, every tier (User, Manager, Admin), and the D86 super-admin
  grant while it is used in that org. An announcement never reaches another org. Each org has its own announcements;
  switching org (AUT-06) shows the new org's current announcement, or none. A write from mmlabs into every org is not
  built (OQ-177, §10).
- [ ] An org has at most one **current** announcement: the one published last, unless it was withdrawn. Publishing a
  new one replaces the previous one for everybody. Withdrawing the current one leaves the org with none; an older
  announcement never comes back.
- [ ] There is no backlog: a member who never saw or never closed earlier announcements sees only the current one
  (Ming, 2026-12-09). A member who joins after it was published also sees it on their first visit (OQ-172). A
  deactivated member cannot use the app (`member_deactivated`) and sees nothing; after reactivation they see the
  current one if they have not closed it.

*Admin: publish and withdraw*
- [ ] Only an Admin publishes or withdraws, including the D86 super-admin grant (Admin in the token's `org` only)
  (OQ-167). Managers and Users get 403 from the auth wrapper before any side effect (R7). The Admin works on
  Configurations → **Announcements** (SHL-05, OQ-175): a form with a live preview of the popup, "Publish", and the
  current announcement with "Withdraw".
- [ ] Fields (OQ-170): a **title** (required, 1–80 code points, e.g. "simap 1.4 is here"), an optional **version
  label** (1–20 code points, e.g. "v1.4", shown as a chip next to the title), and a **body** (required, 1–2,000 code
  points). All plain text (no Markdown, no HTML), trimmed, stored as NFC. In the body, line breaks are kept, a line
  starting with "- " shows as a list item, and `https://` URLs show as links that open in a new tab with no referrer.
  A missing or too-long field is refused with 422 before any write.
- [ ] Publishing asks for a confirmation ("Every member of <org> will see this in a pop-up, including members who closed an
  earlier one.") and carries a browser-generated request id (UUID), stored unique per org, so an `apiFetch`
  re-send or a double click publishes once and returns the first result (as D168). Publish and withdraw each write one
  audit row (SYS-03): `announcement.publish` and `announcement.withdraw`, meta `{id}` (the text lives in the
  announcement row, not in the audit meta).
- [ ] There is no edit and no automatic end date (OQ-169). To correct a text the Admin publishes a new one (which shows
  again to everyone) or withdraws it. Withdraw is idempotent: withdrawing an already withdrawn announcement succeeds and
  writes nothing (no second audit row); withdrawing one that a newer announcement replaced is refused with 409
  `not_current`.
- [ ] The page lists past announcements newest first (title, version label, sender, published at, withdrawn at), paginated, with the
  number of accounts that closed each one; no names (OQ-173). Kept indefinitely, like audit (D38).

*Member: see and close*
- [ ] The popup first opens when the member next opens the app (a page load of any signed-in page) after the
  announcement was published, as release notes do after an update (Ming, 2026-12-09). From then on it opens on every
  page load, after reloads, new sign-ins and on other devices, until the member closes it; it is never hidden
  just because it was displayed (OQ-166). Closing is stored on the server per (org, account `sub`, announcement), so it
  holds on every device; it is keyed by `sub`, not by member row, because the D86 grant has no member row.
- [ ] Closing it hides it at once in that tab and in the member's other open tabs of the same browser; other devices
  drop it on their next read (below). Close is idempotent (`apiFetch` may re-send, R7). Closing an announcement that is no longer
  current succeeds and changes nothing visible. An id from another org answers 404 (SYS-01). If the write fails, the
  popup stays closed in that tab and opens again on the next page load.
- [ ] Reset: every publish creates a new announcement with a new id. Closes are keyed by (org, `sub`, announcement id),
  so the new announcement has no closes yet and shows to everyone in the org, including members who closed the
  previous one (Ming, 2026-12-09); no stored flag is cleared or rewritten. The Admin who sent it sees it too and
  closes it like anyone (OQ-172).
- [ ] Reaching open tabs (OQ-168): no realtime push, matching "shows when the user opens the app". A tab that is
  already open picks up a new or withdrawn announcement on its next `GET /api/me` read (page load, token or permission
  refresh) or when it becomes visible again (checked at most about every 5 minutes), the SHL-04 OQ-105 rule; a member is
  not interrupted mid-task. A tab that picks up a new announcement this way does not pop it up; it opens on the next
  page load (and is readable from the help entry). Other tabs of the same browser follow a publish, withdraw or close
  at once; a cross-tab close or a withdraw closes an open popup.
- [ ] One style for every announcement (OQ-171): the neutral `info` status colours plus a sparkle icon and the visible
  label "What's new", so it is never shown by colour alone (§8). No severity levels.
- [ ] Presentation (OQ-170, alternative 1; design A "office notice board", Ming 2026-12-10): a cream popup card. At the
  top a decorative pixel office band (office atlas: window, whiteboard, floor lamp, plant, coffee counter, drawn at 2x,
  hidden from assistive tech; right-hand props anchored right so none sits under the "×"), a close "×" at the top
  right, then a tile strip with a square pixel-green mark, the label "What's new" and the version chip (when set, with
  a notched pixel outline). Below it the title (the last word in the serif accent) and the full body in a scroll region
  (a long release note scrolls inside the card); "- " lines show with square pixel-green markers. The footer holds
  the hint "Read again: Help → What's new" (hidden in the help-button dialog, where the reader already is) and a
  pixel-green "Got it" button. Tokens only; the dark theme keeps the contrast pairs. No "Show more".
- [ ] Admin form hints: the publish form shows placeholders (title "simap 1.4 is here", version "v1.4", a body of
  "- " lines) and a helper line under the body ("Start a line with "- " for a list item; https:// links open in a
  new tab.").
- [ ] Reading it again (OQ-174): the floating help button (SYS-05; it already holds Credits and the release version)
  gets a "What's new" entry that opens the org's current announcement in a dialog at any time, also after it was
  closed. Opening it there changes no close state. With no current announcement the entry shows "Nothing new right
  now".

*Shell placement (SHL-01)*
- [ ] The popup is a centred modal `<dialog>` over a dimmed page. It opens on page load of a signed-in page (provider
  mount: page load, sign-in, org switch) only, never over active work in an already open tab. It blocks the page until
  closed, sits in the top layer above menus, toasts and the SHL-06 snow layer, and fits 320 CSS px with the body
  scrolling. It is not shown on the sign-in, sign-up, password-reset or org-picker screens.
- [ ] The PTS-14 cookie celebration never opens over this popup: on a page load where both are due, What's new opens
  first and the celebration waits until it is closed. The "never over active work in an already open tab" rule stays
  as it is for What's new; PTS-14 has its own, narrower open-tab rule (after a navigation, a new notification or the member's own
  check-in, with no dialog open and no field focused).
- [ ] Page-level banners such as the DEV-10 overdue banner (POR-03, Devices) stay inside their page and are
  unchanged; the popup covers the page until closed and the page banner stays inside the page.

*Accessibility*
- [ ] The popup is a modal dialog labelled by its title (a heading). It is not announced as an `alert`. The native
  focus trap applies and focus starts on the "×" (a real button named "Close What's new"). "×", "Got it" and Esc close
  it and store the close; a backdrop click does nothing; focus returns to the previously focused element. No auto-close
  timer. Text meets 4.5:1 contrast in light, dark and every season palette (SHL-04 never overrides status tokens) and
  reflows at 320 CSS px and 200 % zoom.

*Not in NTF-02*
- [ ] No bell item in NTF-01 (OQ-174); the help-button "What's new" entry is the only way to read it again, and only
  the current announcement (no list of earlier ones for members). No email or push. No realtime push to open tabs
  (OQ-168). No targeting by room, group or tier, no scheduling, no per-member read receipts with names, no rich text
  or images.

### PRE — Presence and check-in room view

**Status: approved by Ming, 2026-11-26 (D76–D83).** Shaped in a brainstorm on 2026-11-26 from an approved interactive
mockup. D76 brings it into scope: it changes the §9 non-goal "QR check-in", amends the OQ-54 answer (a User's home)
and, for the presence view only, D24 (the view polls). D79 keeps D35 (UTC+7 for every org); D80 amends D50 for the
presence view only (name tags always visible). D92 (2026-12-01) adds room chat (PRE-08), the first P3 social extra.
D93 (2026-12-01) adds realtime room signals over SSE (PRE-06, PRE-08).
Free movement on the map (PRE-09; owner, 2026-12-07: run /idea with defaults, phases A and B together) amends PRE-06
and PRE-07; its open points are OQ-118 to OQ-126.
D164 (Ming, 2026-12-08) amends D78 for the points feature only: the first check-in of the work day before the org's
cutoff earns points (PTS-04).
D173 (Ming, 2026-12-08 music room brainstorm) adds music: an org music library and synced listening (PRE-13), an
Admin-run jukebox fixture (PRE-14, phase B, built first) and a music lounge with a shared FIFO queue (PRE-15, phase C).
It amends PRE-11 / D157 "no sounds" for music only; its open points are OQ-152 to OQ-165.
D177 (Ming, 2026-12-09) answers OQ-155 with its alternative: members checked in to a
lounge upload MP3 files from the queue panel (no YouTube links); uploader and upload time are shown; Admins can
delete tracks (amends OQ-154 / D174 "hide, never delete"). Ming accepted every default of OQ-178 to OQ-185 and
raised the per-file limit to 15 MB (OQ-152).
D216 (Ming, 2026-12-17 brainstorm: "Ổn, chạy /idea với các phương án gợi ý") adds the **lobby** (PRE-16): an
Admin-marked room with no seats where any member checks in without a seat. It amends PRE-01 to PRE-06 (cross-referenced
there) and the "no hot-desking" wording below; its open points OQ-280 to OQ-290 are all accepted.
Still open: OQ-69 (provider details), OQ-70 (presence retention; linked to D164, see OQ-70).

**Problem.** The room map shows who *owns* each seat, not who is *in the office today*. A member who walks in has no
quick way to say "I'm here", and colleagues cannot see who is around before walking over. PRE adds a light,
game-style presence layer on the existing pixel room map (D41, D46): members check in to the room where they have a
seat, their character walks to their chair, and everyone in the org sees who is here.

**What it is not.** Not booking, hot-desking or reservations (no seat is taken by checking in; seats still come only
from assignment and REG-01; a lobby check-in, PRE-16, takes no seat at all, so it is not hot-desking either). Presence is display-only: never used for attendance, time tracking, reporting or exports (D78). No location proof, no QR code, no
notifications. One exception (D164): while points are on for the org, the first check-in of a work date before the
org's cutoff earns points and counts toward the cookie boards (PTS-04, PTS-08). D180 (Ming, 2026-12-10) adds a
second rule: while that rule is on, the first check-in of a work date earns points whatever the time, and an early one
earns the early points on top (PTS-04; details OQ-190 to OQ-193, answered D181). Both are an honour system (anyone can
check in from anywhere) and add no attendance report, export or view of arrival times for Managers or Admins.

**PRE-01 Home and navigation per role** (amends SHL-01; D76)
- [ ] A User lands on the check-in room view after sign-in and org choice (instead of the Dashboard).
- [ ] Manager and Admin keep the Dashboard as home and get a "Home" nav entry that opens the same view with the
  same behaviour. The check-in view's nav entry is labelled "Home" for every tier, with the same icon (Ming,
  2026-11-30; it was "Check in").
- [ ] The view is a pixel end-user surface (D52): the room map (LAY-06 overlays, zoom, pan, seat detail on click),
  a side panel beside the map (below it at 390 px) with two tabs, "Chat" (default, PRE-08) and "Online"
  (PRE-06) (D92, D94), a room switcher, and a floating "Check in" or "Check out" button. On desktop the view uses the full content width and fits the viewport: the map frame takes the remaining
  height and scrolls inside, the page itself does not scroll (Ming, 2026-11-27).
- [ ] The map opens at a zoom chosen per map so the whole room fits the screen (D91; amends D88 for this view only).
  The "fit zoom" is the largest 0.1 step (rounded down) at which the whole map (layout bounds) fits inside the map
  frame in both width and height, measured when the room's map is first shown and again on every room switch. It
  may go below 1.0× so a big map fits too (lowest step 0.1×); it never goes above the canvas-budget cap or 4.0×. A
  window resize never changes the zoom. On this view the stepper and Ctrl/Cmd + wheel go down to the lower of 1.0×
  and the fit zoom, and up to the D88 cap. Same rule at 390 px (the frame there is the full content width). Below
  1.0× the map stays nearest-neighbour and name tags keep their normal size (they may overlap, D80). No stored value,
  no DB change. The layout editor is unchanged (D88); `/rooms/<code>` has no map (D108).
- [ ] The room shown first: the room of today's active check-in; else the room of the member's most recent check-in
  where they still have a seat; else their first assigned room by room code; for a member with no seat, the org's
  default lobby (first open lobby by room code, PRE-16, D216; was: browse mode), else the request-a-seat card of PRE-02. A `?room=<code>` URL parameter (D108: redirects from `/rooms`, "View on map", search) shows that
  room instead when it is an open room of the org, with `?seat=<code>` opening that seat's detail (SEA-05); an
  unknown or disabled room code falls back to the rule above. For a member who has not checked in today, the
  welcome card rule of PRE-02 applies first (OQ-89).
- [ ] **Room switcher** (D108; was: rooms where the member has a seat; D21 unchanged): lists **every open (not
  disabled, ROO-03) room of the org** by room code, for every tier, not only rooms where the member has a seat. A
  User may browse, request a seat (REG-01) and chat (D100) in any of them. Lobbies are listed among them with a
  "Lobby" label (text, not colour alone; PRE-16).
- [ ] The floating **"Check in"** button shows only in a room where the member has an assigned seat (PRE-03), and in
  every open lobby for every tier (PRE-16, D216); while checked in elsewhere it reads **"Move here"** where PRE-16
  *Move room* allows it. In any other room the view is view, request and chat only: no Check in button. The Check out button and the open tag
  (PRE-06) are unchanged.
- [ ] The view has no seat list or table tab for any tier; the map plus Search (DSH-02) suffice (D108). Clicking a
  seat opens the full seat detail with actions in place (SEA-05): for a User, request an empty seat and cancel their
  own pending request; for Manager and Admin, the same plus a "Manage seat" link to `/rooms/<code>?seat=<code>`.

**PRE-02 Check-in welcome card** (D99 replaces the popup)
- [ ] A member who has not checked in at all today (UTC+7 work date, from any source, PRE-04) sees a welcome card in
  place of the room view on arrival; a member who checked in today, even if checked out since, opens straight to the
  room view (the room of PRE-01) (Ming, 2026-12-02); the room map shows only after check-in, except the browse view
  of a member with no seat (below, D108). The card shows a "Your next quest: show up" tag, the member's pixel
  character (stored look, else the one derived from the member id), "Ready, <display name>?", and a line naming the
  selected room and the member's seat there. Body text stays in the normal (non-pixel) font (D52).
- [ ] One dropdown lists every room where the member has an assigned seat, by room name only; the default is the
  room `firstRoom` picks (most recent check-in first). Changing it switches the room that opens after check-in.
  Rooms without a seat are not listed and there is no "Just look"; a member never checks in to a seat they do not
  occupy (no hot-desking). (PRE-16, D216) The dropdown also lists every open lobby of the org, after the seat rooms,
  labelled "<name> (Lobby)"; choosing one checks in to that lobby with no seat (OQ-284), and the line names the lobby
  instead of a seat.
- [ ] "Check in & enter room" checks in (PRE-03) and opens the room view; the walk-in (PRE-07) plays. The card shows
  once per page load; after a check-out the room view stays.
- [ ] **Request-a-seat card** (D109; replaces the no-seat empty state): a member with no assigned seat at all sees,
  in place of the welcome card and on every arrival (once per page load), a card in the same style: a "Your next
  quest: get a seat" tag, the member's pixel character, "Welcome, <display name>", the line "You don't have a seat
  yet. Pick a room and choose an empty seat.", one dropdown of every open room of the org by room name (default: the
  `?room=` room when given and open, else the first open room by room code), and a "Choose a seat" button. When the
  member has pending seat requests, the card also lists them ("Request for <seat> in <room> is pending"). Nothing can
  be checked in, except a lobby (PRE-16, D216): the dropdown labels lobbies "<name> (Lobby)" and defaults to the
  `?room=` room when given and open, else the org's default lobby (first open lobby by room code), else the first open
  room; with a lobby selected the button is **"Check in to lobby"** (checks in, opens the lobby's room view, walk-in as
  PRE-16), otherwise "Choose a seat".
- [ ] "Choose a seat" opens the check-in room view in **browse mode** (D108; was: the Rooms page) on the chosen room
  (with the `?seat=` seat's detail open when the link named one): the map, the room switcher (every open room,
  PRE-01), seat detail with "Request this seat" (SEA-05, REG-01), and chat (D100); no Check in button. After that the
  browse view stays for the page load. With no open room at all, the card shows "There are no rooms yet." and no
  dropdown or button.
- [ ] The welcome card still shows for a member who has a seat and has not checked in today (D99 unchanged), also
  when they arrive by a `?room=`/`?seat=` link (OQ-89, D109): after "Check in & enter room" the view opens the linked
  room (not necessarily the checked-in room) with the linked seat's detail open; the member can switch back with the
  room switcher. Browse mode is only for a member with no seat.
- [ ] Keyboard-operable and screen-reader labelled (the dropdown has a label); works at 390 px.

**PRE-03 Self check-in and check-out** (any member with a linked, active member record)
- [ ] Check-in names a room. The server checks that the member occupies a seat in that room (422 `no_seat_in_room`
  otherwise), unless the room is a lobby (PRE-16, D216: no seat check, seat left empty), and records presence with
  the room, source `self` and the server time. The client never sends a time. When the
  member has several seats in that room, the check-in uses the lowest seat code (D77).
- [ ] **Move seat** (D77): while checked in, the member moves their presence to another of their own seats in the same
  room (PRE-06 open tag). The server refuses a seat that is not theirs or not in the room of the active check-in
  (422 `seat_not_yours`), or a move with no active check-in (409 `not_checked_in`). Moving to the seat already used
  returns 200 and writes nothing (idempotent). Every move is audited.
- [ ] **Idempotent** (R7: `apiFetch` re-sends once on 401/403): checking in again to the same room while checked in
  there returns the existing record with 200 and writes nothing new.
- [ ] **One active check-in at a time:** checking in to another room while checked in is refused with 409
  `already_checked_in` (naming the current room); the member checks out first, or, when a lobby is on either side,
  uses PRE-16 *Move room* (D216), which keeps the check-in.
- [ ] Check-out ends the active check-in (checked-out at = server time, by `self`). Checking out with no active
  check-in changes nothing and returns 200.
- [ ] Checking in again the same day after checking out (same or another room) reopens that day's row with the new
  room, seat (empty for a lobby, D216), source and time and clears checked-out; the audit log keeps the earlier
  check-in (D81).
- [ ] Every check-in and check-out is audited (SYS-03) and scoped by the token's `org` (R6). Auth refusals come only
  from the auth wrapper, before any write (R7); domain refusals use 409/422.
- [ ] While points are on, the first check-in of the work date (self or provider, PRE-04) runs the PTS-04 first
  check-in rule (D180) and early check-in rule in the same transaction; a reopen (D81) or move never pays again. A
  lobby check-in is a check-in like any other here (PRE-16, D216; Ming 2026-12-17); a move room (PRE-16) never pays.

**PRE-04 Third-party check-in source** (D83)
- [ ] A server-side adapter behind a provider interface (`src/server/**`) **pulls** check-ins from the third-party
  system's REST API; there is no webhook into simap (D83). When and how often it pulls is a plan choice. The first
  version ships only a **mock provider** for dev and tests; a real provider waits for OQ-69a–c.
- [ ] A provider check-in counts exactly like a self check-in, with source `provider`. If the member is already
  checked in, nothing changes (first source wins). A member with no seat is checked in to the org's default lobby
  (first open lobby by room code); with no open lobby the check-in is skipped as before (PRE-16, D216; OQ-281).
- [ ] If the member is already checked in by the provider when they open simap, the welcome card (D99) is skipped and their
  character is shown seated, without the walk-in.
- [ ] Provider credentials and endpoints come from env only (R3), unless Ming decides otherwise for per-org
  credentials (OQ-69c). No provider payload, token or personal data is logged.

**PRE-05 End of presence**
- [ ] Presence ends by "Check out" (the character walks back out the door, PRE-07) or automatically at the end of
  the work day in UTC+7 (Asia/Ho_Chi_Minh) for every org (D35, D79; no per-org time zone).
- [ ] The day boundary needs no background job: a record whose work date is before "today" (UTC+7) counts as ended
  when read. Check-in always writes today's UTC+7 work date.
- [ ] If the member loses the checked-in seat (released, reassigned, or its room disabled, ROO-03) or is deactivated
  while checked in, the check-in ends in the same transaction (checked out by `system`) and is audited (D82). A lobby
  check-in (no seat) ends the same way on deactivation, or when its lobby is disabled, deleted or unmarked (PRE-16,
  D216; OQ-287).

**PRE-06 Presence on the map and the "Online" list** (amends LAY-06; D76, D77, D80, D94)
- [ ] Every member of the org sees presence in every room: who is here, check-in time and source (self /
  third-party). There is no hidden presence.
- [ ] Checked in: the character sits at their chair with a typing idle animation and the monitor on. Assigned but
  away: empty chair and no always-visible name tag (name on hover or focus, D149). Unassigned seats look as today (LAY-06). Desk-only seat (D107): the character
  stands on the reserved standing spot with typing idle and monitor on; away = no character and no always-visible tag; the
  hover/focus tag shows the name with an "away" ring and word. Chair-only seat: the character sits on the chair with no typing idle and no monitor; away =
  empty chair, no always-visible tag; the open tag sits on the chair. With the VIS art (VIS-02): typing idle = the `type`
  frames with blink; at a desk-only seat the character stands with blink (no standing type frames).
- [ ] The "Online" tab lists the members checked in to the shown room as cards: avatar (the profile photo, POR-05, or
  the pixel character head when there is none, D227), display name,
  seat code, check-in time, source only for third-party check-ins, and a present marker that is not colour alone (a dot
  with screen-reader text; the tab label counts present members); the Thanks action sits inside the
  card. Selecting a card focuses their seat on the map (in a lobby, PRE-16: the card shows "Lobby" instead of a seat
  code and focuses the character). It is the second tab of the side panel; its tab label shows
  the number of members present in the shown room (D92, D94, PRE-08).
- [ ] While checked in, each of the member's other seats in the same room shows an **open tag** on the desk; clicking
  it (or activating it by keyboard) moves their presence there (PRE-03 move seat) and the character walks to that
  chair (D77). The open tag stays the only way to move presence: walking or sitting anywhere under PRE-09, including
  the member's own seat, never moves presence.
- [ ] (PRE-09) A present member whose character stands or sits away from their seat still counts as present: the seat
  keeps the monitor on and shows the empty chair; the always-visible name tag follows the character, not the seat
  (OQ-121). The Online list and its count are unchanged.
- [ ] Other members' check-ins, moves and check-outs appear within about a second via a room signal stream (SSE,
  D93), with their walk-in or walk-out; while the stream is up a 3-min safety-net poll runs, while it is down polling
  every 30–60 s (D76) resumes. This amends D24 for the presence view only (D76, D93). The stream closes and polling
  pauses while the tab is hidden.
- [ ] Name tags are **always visible** in the presence view (D80 amends D50 for this view only) and stay readable
  when seats are adjacent (no overlap: offset, stack or truncate, with the full name on hover/focus).

**PRE-07 Walk-in and walk-out**
- [ ] On check-in the member's character appears at the room's door and walks along a path on the tile grid that
  avoids blocking items (LAY-01 block rules) to their chair and sits. Check-out plays the reverse.
- [ ] Esc (with the map or the page focused) skips every running walk to its end state (PRE-09, OQ-119; was: a click
  or any key). Clicks, taps, arrow keys and drag-pan on the map never skip a walk, because they now steer the
  member's own character (PRE-09). With `prefers-reduced-motion`, the character is shown seated (or gone) with no walk.
- [ ] (PRE-09) Walk-in ends on the member's seat spot; walk-out starts from the character's current free position
  (standing tile or the public chair it sits on), not from the seat.
- [ ] A room with no door, or a chair with no path from a door, falls back to a short fade-in (fade-out) at the chair.
  At a desk-only seat the walk ends on its standing spot (D107).
- [ ] Phase 1 walks with the existing avatar frames; multi-direction walking frames for each POR-06 layer are new art
  (D45 asset rules, atlas + manifest, no code change to swap art). The VIS art supplies them: `stand` at the start and
  end, the 4-frame `walk`, and from VIS phase 3 a `sit↔stand` transition (VIS-02).
- [ ] The layout editor (LAY-05) may warn the Admin when a chair cannot be reached from any door, or a room with
  seats has no door (warning only, never blocks a save).

**PRE-08 Room chat** (D92; Ming, 2026-12-01 brainstorm; first P3 social extra)

*Problem.* Members checked in to the same room have no light way to say "lunch?" or "who has the projector key?"
without leaving simap. Room chat gives each room one short-lived channel on the check-in view, readable by the whole
org and writable by every member (D100). Display-only, in the spirit of D78: chat is never in exports,
global search (DSH-02), the Dashboard or the audit log (except deletions). No notifications outside the view (§9), except the Web Push for a chat mention (D105).

*Channel and access*
- [ ] Each room has exactly one chat channel, org-scoped (R6). There are no other channels, threads or direct
  messages. Deleting a room (ROO-01) deletes its messages and read states in the same transaction.
- [ ] Every member of the org (every tier) reads and posts in every open room's channel, checked in or not, with or
  without a seat there (D100; was: active check-in only, 422 `not_checked_in_here`). A caller with no member row is
  refused with 422 `not_allowed`, a domain refusal: never 401/403 (R7). An Admin of another org never sees this org's chat (R6, SYS-01: 404 for another org's room).
  A member muted by vote (D275) cannot post until the mute ends.
- [ ] No edit. A message can be deleted by its author or by an Admin; a Manager cannot delete other members' messages
  (422 `not_allowed`). A deleted message keeps its row and position but its body is cleared; everyone sees
  "Message unsent" with no content (D94). Deleting an already deleted message returns 200 and writes nothing (idempotent).
- [ ] Of messages, only deletions are audited (SYS-03: actor, room, message id; never the body). Posting a message writes
  no audit row (D92 amends SYS-03 "every change" for chat posts only). Mute votes: see *Vote to mute*.
- [ ] A D86 super-admin account (Admin with no member row) reads and deletes as Admin; it cannot post (it has no
  member row; 422 `not_allowed`) and has no read state (unread count 0).

*Message body and rate limit*
- [ ] Plain text, 1–500 characters counted in code points after NFC normalisation and trimming; an empty or too long
  body is refused with 422 (validator in `src/lib/validate/`). Newlines are kept. Emoji are allowed, including
  VS16 and ZWJ sequences (unlike the display-name rule, which rejects format characters). Other control characters
  are refused. No markdown, no link rendering (URLs show as plain text), no files. A message may instead carry one
  pasted or dropped image (see *Images*, Ming 2026-12-11, D192); an image message has an empty body (no caption in
  v1) and is posted through its own endpoint.
- [ ] Rate limit per member: at most 1 message per second and 20 per minute; above that the server refuses with
  429 `too_many_messages` (a domain refusal, not an auth code; nothing is written). How the limit is counted is a
  plan choice; it must hold across requests on the single instance.
- [ ] **Security check (D272).** When the server has a Turnstile site key and secret, every text and image post needs a
  fresh, single-use Cloudflare Turnstile token, obtained by the composer and sent in the `X-Turnstile-Token` header,
  never in a URL. The server checks it with Cloudflare after validating the post and before the transaction, including
  its action (`chat-post`) and hostname. Refusals write nothing: 422 `chat_check_required` (no token), 422
  `chat_check_failed` (invalid, expired, used or made elsewhere), 503 `chat_check_unavailable` (Cloudflare does not
  answer within 5 s, or the configuration is broken). At most 30 checks per member per minute (429
  `too_many_messages`). The text and the image stay in the composer and the next Send uses a new token. A challenge, when
  Cloudflare asks for one, shows under the message field. Without a secret, posts are not checked. This stops scripts
  that call the API directly. It does not stop a script that drives the page or gets a token inside the simap tab, a
  token copied from the page and used elsewhere within 5 minutes, a person or paid service that solves challenges, or a
  member posting by hand. Cloudflare can accept a token twice when the requests are close together, so the server also
  refuses (422 `chat_check_failed`) a token it has already sent for a check, from any member or organization, for
  330 s. That record is in memory: what remains is reuse across a server restart.

*Mentions and push* (D105, D106)
- [ ] Typing @ in the composer suggests the org's active members; a member of any tier may mention any active member.
  Mentions are stored as member ids with the message (at most 5 distinct per message; unknown or deactivated ids are
  refused with 422) and render as a highlighted @display name, the one rendered token in the plain-text body. A
  mention of the viewer is highlighted for them. An unsent message drops its mentions.
- [ ] A mentioned member (not the author) gets a Web Push notification on every browser where they turned push on
  (My Portal → Profile, with a one-time hint in the chat panel): room name, sender, first ~80 characters (an image
  message carries no mentions in v1, so it never pushes; were it excerpted, it reads "[Image]", never the image,
  OQ-225, D192); clicking
  opens that room's Chat tab. No notification when a visible simap tab already shows that room's chat. Subscriptions
  are org-scoped, kept until unsubscribed, expired (404/410) or the member is deactivated. VAPID keys come from env.
  Sending happens after the post commits and never fails the post. No push for any other event (§9).
- [ ] A mentioned member (not the author) also gets an in-app bell notification (NTF-01, D132), independent of Web
  Push: written in the post's transaction, removed (if unread) when the message is unsent, marked read when the
  member's read state passes the message.

*Images* (Ming, 2026-12-11: "ở kênh chat tôi muốn cho phép user gửi ảnh, như paste ảnh vào á chứ k phải upload";
drag and drop added by Ming, 2026-12-11: "cho kéo thả, k có nút upload"; details OQ-216 to OQ-227, all answered
2026-12-11, Ming: "theo architect, giữ mặc định, tạo ticket và mở PR", D192; tickets SIM-202 to SIM-204)

Problem: members share screenshots ("this error?", "the printer says this") by describing them or by leaving simap
for another chat. Ming wants them to paste the image straight into the room chat, or drag an image file onto it.
Ming's constraint: the way in is the clipboard paste or a drag and drop, never an upload button or file picker.

- [ ] **Paste or drop, not upload.** While the composer field has focus, pasting (Ctrl+V, Cmd+V or the browser's
  Paste command) a clipboard item that is an image attaches it to the composer. There is no upload button, file picker
  or camera button (Ming). A paste is an image paste only when the clipboard holds an image file item and no
  `text/plain`; when it also holds text (for example cells copied from a spreadsheet), the text pastes as text as
  today. A paste of several images attaches the first and says "Only one image per message" (OQ-216). Phones get no
  fallback: paste works wherever the browser delivers an image on paste, and the composer shows no image hint on touch
  devices (OQ-217).
- [ ] **Drag and drop** (Ming, 2026-12-11: "cho kéo thả, k có nút upload"; OQ-216). The drop target is the whole chat
  panel of the open room, composer included. While a file is dragged over the panel, it shows a dashed outline over
  the panel with "Drop image to attach"; the hint goes away when the drag leaves the panel or ends. Dropping one image
  file attaches it exactly as a paste does: same preview and replace rule, same browser re-encode, same limits and
  same server checks (below). A drop of a non-image file attaches nothing and shows "Only images can be added to
  chat"; a drop of more than one file (images or not) attaches nothing and shows "Drop one image at a time". A refused
  drop keeps any preview and text already in the composer. A drop outside the chat panel does nothing in simap (the
  browser must not open or navigate to the file while the chat panel is shown). Dropping text or a link is not an image
  drop and behaves as the browser does today.
- [ ] **One image per message; composer text goes separately** (OQ-222, D192). A pasted or dropped image shows as a
  small preview chip above the field with a remove button (labelled "Remove image"); pasting or dropping another image
  replaces it. An image message has no caption and no mentions in v1. Send (or Enter) with a preview posts the image
  as its own message first; if the field also holds text, that text (body rules and mentions as above) is posted as
  a separate, normal text message right after the image post succeeds. Send with text only posts text as today. While
  the image is being prepared or sent, Send shows progress and is disabled. A refused image shows a plain-English
  error, keeps the preview and the text, and sends no text. If the image was posted but the text is then refused,
  the preview clears (the image is in the chat) and the text stays in the field with the text error.
- [ ] **Prepared in the browser** (OQ-218, OQ-219). Before sending, the browser draws the pasted or dropped image onto
  a canvas and re-encodes it, which drops EXIF (including GPS), XMP and other metadata, and scales it so its long edge
  is at most 1,600 px. The result is a static PNG or JPEG of at most 1 MB (the browser lowers JPEG quality or switches
  PNG to JPEG to fit, refusing only when it cannot: "This image is too large to send"). WebP, GIF, animated and
  other formats on the clipboard are re-encoded the same way when the browser can draw them; otherwise "Only PNG or
  JPEG images can be sent".
- [ ] **Server checks** (OQ-218, OQ-219, D192). The server never trusts the browser. The request body is the raw image
  with `Content-Type` `image/png` or `image/jpeg`; the body is capped at 1 MB while it streams (422
  `image_too_large`). In pure code in `src/lib/validate/` (reusing the profile-photo parsers, no server image
  library, no `sharp`), it checks that the header matches the declared type, that the image is static (a PNG with
  `acTL` is refused) and that each side is at most 2,048 px, all before any DB write; a failure is 422
  `image_invalid` (or `image_too_large` for the dimensions). The bytes are stored after the photo parsers' metadata
  strip, so a stored image carries no metadata segments or chunks. Refusals are 422 domain refusals, never 401/403
  (R7).
- [ ] **Post** (OQ-222, D192). `POST /api/rooms/[id]/chat/images?requestId=<uuid>` with the raw image as the body. The
  same access and room rules as a text post apply (member row, open room; 422 `room_disabled` for a disabled room,
  checked in the transaction), the message rate limit and the image limits below. In one transaction with the room
  locked, the server inserts the message (empty body, has image) and its `chat_image` row, deletes the room's expired
  rows (bounded, as a text post) and up to 20 expired image messages of the whole org (OQ-223). A re-send with the
  same request id by the same author returns the stored message and writes nothing (D168 precedent). A re-send needs
  its own new security-check token (D272). The response is
  the message DTO; the room signal is sent as for a text post. The message DTO gains `image: {width, height} | null`
  (null for text and unsent messages). Captions and mentions never travel in the query string.
- [ ] **Storage and serving** (OQ-221, D192). The bytes live in Postgres, in the org-scoped `chat_image` table (§4),
  not in Drive: this departs from D61 for chat images only. Chat images therefore work without Drive; there is no
  `images_unavailable` state. Never a public link, never a token in a URL. `GET /api/rooms/[id]/chat/images/[messageId]`
  behind the bearer returns the bytes with the profile-photo route's headers plus
  `Cache-Control: private, max-age=604800, immutable` and an ETag from the sha256 (`If-None-Match` answers 304).
  Whoever may read the room's chat list may read its images (every member of the org for an open room, D100; a User
  gets 404 for a disabled room, ROO-03); another org's room or message is 404 (SYS-01, R6); an unsent or expired
  message, or a message without an image, is 404. The browser fetches it with the bearer and shows it from a blob:
  URL through the existing image URL cache (the CSP already allows blob:).
- [ ] **Abuse limits** (OQ-224). The message rate limit above still applies. On top of it: at most 10 image messages
  per member per 10 minutes (429 `too_many_images`, nothing written) and at most 250 MB of live chat images per org
  (sum of `chat_image` sizes of messages neither expired nor unsent, checked in the post transaction; 409
  `chat_images_full`, shown as "This organisation's chat image space is full; older images free up within 7 days").
  Not configurable by Admins in v1. Moderation stays as for text: the author or an Admin unsends; a Manager does not
  (OQ-227). No report button, no automated content scanning, no D45 licence confirmation.
- [ ] **Retention and deletion** (OQ-221, OQ-223, D192). An image lives exactly as long as its message: 7 days, then
  reads skip it and its image GET is 404. Unsending deletes the message's `chat_image` row in the unsend transaction;
  everyone sees "Message unsent" and the image GET is 404 at once. Room delete (ROO-01) and room disable (ROO-03)
  delete the messages as today and their images go by cascade in the same transaction. Expired images are deleted by
  the room's bounded sweep on any post there and by the org-wide sweep on each image post; until then an expired image
  is unreadable and not counted in the org cap. Nothing is removed after a commit and nothing can be orphaned.
- [ ] **In the chat list** (OQ-220, OQ-226). No thumbnail: the image shows inside the message, CSS-scaled to fit at
  most 240 × 240 px with its aspect ratio kept. It loads only when scrolled into view; a placeholder of the right size
  (from the DTO's width and height) is shown until then, so the list does not jump. Activating the image (click, tap,
  Enter or Space) opens it full size in a dialog that Escape, the close button or a click outside closes; focus
  returns to the image. No download or copy button; the browser's own context menu on the shown image may save or
  copy it. Its accessible name is "Image from <name> at <time>". An image that fails to load shows "Image
  unavailable".
- [ ] **Where only text fits** (OQ-225, D192): the map bubble shows a pixel picture icon and "Image" (see *Chat
  bubbles*); any notification or push excerpt of an image message is "[Image]"; the tab title and unread counts treat
  it as one message.
- [ ] **Not in v1**: several images per message, a caption on the image message itself (composer text goes as a
  separate message), thumbnails, WebP, animated GIFs or other animation, video, other file types, editing or cropping,
  albums or a gallery of a room's images, a download button (OQ-226), image search, reactions, a phone fallback
  button (OQ-217).
- [ ] Posting an image message writes no audit row and earns no points (as text). It counts as one message for
  unread counts, the message rate limit, the signal stream and the 7-day window. Image messages are never in exports,
  search, DSH or logs; logs never hold the bytes or the hash.

*Vote to mute* (D275; Ming, 2026-12-30: "nếu được 3 người đồng ý user đó sẽ bị mute chat 15phut", "vote chỉ mở 60s",
"không set tối đa")
- [ ] Any member can start a vote to mute the author of a message in a room's chat, never themselves. The starter counts as
  the first of 3. The vote belongs to that room, is open for 60 seconds and shows the person, the count out of 3 and an agree
  button. Each person counts once. One open vote per person and room; starting again there is an agreement.
- [ ] (D277; Ming, 2026-12-30: "thêm 1 nút từ chối mute", "3 từ chối thì hủy vote") A member can decline instead of
  agreeing; the first choice counts and cannot be changed. The card shows both counts. Whichever side reaches 3 first
  decides: 3 declines end the vote at once without a mute, and the room sees why. The person voted on can do neither.
  Declining is refused like agreeing and shares the request limit.
- [ ] The third agreement mutes the person for 15 minutes in the chat of every room. The server refuses their text and image
  posts with 422 `chat_muted`, before the security check, so no token is used. They can read, unsend and use everything else in
  simap; they cannot start or agree to a vote. They see that they are muted and until when. The mute ends by itself.
- [ ] Members of every tier can be muted: another member's role is not known reliably (D127). An Admin can end
  a running mute early, also their own, from the chat of any room; the person can post again at once. There is no pause
  after it.
- [ ] A vote that does not reach 3 agreements ends by itself, or at once at 3 declines. Until 10 minutes after its
  60 seconds, those who agreed to it (the starter included) cannot start another about that person in that room (409
  `mute_vote_recent`); anyone else can, so one failed vote does not protect a flooder. There is no maximum number of votes
  a member can start, and no pause after a mute.
- [ ] Starting and agreeing share a limit of 30 requests a minute per member and org (429 `too_many_mute_requests`, counted
  in memory). It limits requests, not votes: there is still no maximum number of votes a member can start.
- [ ] Members see counts, never who started, agreed or declined. The audit log keeps who started each vote, who agreed to
  each mute and who declined when declines ended a vote.
- [ ] Votes are kept 7 days and deleted when a later vote starts (bounded, no cron). Deleting a room deletes its votes, not a
  running mute. Another org's room, message or vote is 404 (R6).
- Known limit: three people acting together, or one person with three accounts, can mute anyone, and again as
  soon as a mute ends. Three people together, or one person with three accounts, can also cancel every vote about someone
  by declining first. A vote reaches only people who have the room's chat open during its 60 seconds.

*History and retention*
- [ ] Messages are kept for **7 days**. Every read returns only messages with `created_at` within the last 7 days.
  Each successful POST also deletes that room's expired rows in the same transaction, bounded (about 500 rows per
  POST). No cron or background job. Chat retention is separate from presence retention (OQ-70) and from audit rows
  (D38).
- [ ] Opening a room's chat loads the latest 50 messages. Scrolling up loads older ones (`before=<id>`, 50 per page)
  until the 7-day limit. New messages are fetched with `after=<id>`. Message ids are ordered by creation so both
  cursors work.
- [ ] Day separators split the list by UTC+7 work date (D35, D79).
- [ ] A message deleted after a viewer loaded it shows as "Message unsent" for that viewer by their next refresh
  (how the poll reports deletions is a plan choice).

*Read state and unread count*
- [ ] The server keeps one read state per (org, member, room): the id of the last message read. It is not a foreign
  key to the message (messages expire). It is advanced when the Chat tab is visible and new messages arrive,
  throttled to at most one call every few seconds; it never moves backwards.
- [ ] Unread count for a room = messages after the member's last read id, within the 7 days, not their own. It is shown only for the room currently shown (no per-room list, no nav or My Portal badge, D74
  unchanged except the browser tab title and favicon, D104, D131).
- [ ] Browser tab title and favicon (D104, D131; amend the line above and D74 for the tab only): on every page of the
  signed-in app, while the tab total is above 0 the document title starts with it, e.g. "(1) simap" ("(99+)" above
  99), and the favicon shows a red dot (no number); at 0 the prefix and the dot disappear. The total is the sum of
  (a) the unread count of the room last shown on the check-in view in this browser tab, or, before the view was
  opened, the room the view would show first (PRE-01); (b) unread chat messages that mention the viewer in any other
  room they can see (same read state, 7-day window, not their own, not unsent; the shown room's mentions are counted
  once, inside (a)); (c) the viewer's unread bell notifications (NTF-01) except chat-mention notifications, which (a) and (b) already count (D132). No other room, nav item or My Portal gets a
  count. Off the check-in view and while the browser tab is hidden, (a) and (b) refresh every 60 s (the chat list and
  signal stream stay paused while hidden, as below), and (c) is fetched with them while hidden; on the visible
  check-in view (a) follows the chat updates and (c) follows the bell. Browsers that cannot swap the favicon keep the
  title prefix.

*Check-in view: side panel* (amends PRE-01, PRE-06)
- [ ] The side panel has two tabs: **Chat** (default) and **Online** (PRE-06, D94). The Chat tab label shows the
  unread count of the shown room (hidden at 0); the Online tab label shows the number of members present in the
  shown room. Tabs are keyboard-operable and screen-reader labelled; at 390 px the panel sits below the map.
- [ ] On desktop the member drags a handle between the side panel and the map to resize the panel: at least today's
  width (300 px), at most 50% of the viewport width; the map frame takes the rest. The handle is keyboard-operable.
  No handle at 390 px (D133).
- [ ] Messages are grouped by author: consecutive messages from one member, with no other member's message between
  them and within one day, form a group. The group's first message shows the sender's avatar, display name and, under
  the avatar, the UTC+7 time of the group's first message. The avatar is the member's profile photo (D71), or their
  pixel avatar head (POR-06) when they have no photo or it fails to load. The room map stays photo-free (POR-05). Own
  messages are right-aligned with the avatar on the right. A deactivated member keeps their name and avatar on old
  messages. Status is never shown by colour alone (D98). The avatar is dimmed when the sender has no seat in that
  room now (read at each load, so a released seat dims older messages too), with a "No seat in this room" tooltip and
  screen-reader text (D100).
- [ ] Composer: the field and Send sit on one row; Enter sends, Shift+Enter adds a newline. Every member can type in every open room (D100); the
  disabled "Check in to this room to chat" state remains only as a fallback when the server reports `canPost` false.
  An icon-only Unsend action (a recall icon beside the message, labelled "Unsend message from <name> at <time>";
  "Unsend this message?" confirm) appears on hover, keyboard focus or tap of a message the viewer
  may delete: their own, or any message for an Admin (D94; rights as above).
- [ ] Switching room switches the channel (history, unread count and composer state follow the shown room).

*Updates* (signal stream, D93; polling fallback)
- [ ] While the room signal stream is up (PRE-06, D93), a chat post or deletion refetches the chat (`after=<id>`) and
  the unread count within about a second, on both tabs; a 3-min safety-net poll runs. While the stream is down: while
  the Chat tab is open and the browser tab is visible, chat polls every 3–5 s with `after=<id>`; otherwise (Online
  tab open) the unread count refreshes at the presence cadence, 30–60 s (PRE-06). Polling and the stream pause while
  the browser tab is hidden. This amends D24/D76 cadence for chat only.

*Chat bubbles on the map*
- [ ] A new message that arrives **by poll or stream signal** (never on the initial load or when loading older history),
  and the viewer's own message once its post succeeds (D101), shows a bubble above the sender's character for about
  5 s: the first ~40 characters, then "…". The bubble is a thought cloud (scalloped outline, two small circles as
  the tail toward the character, D101). One bubble per person: a newer message replaces it. No bubble if the sender is
  not present on the map (not checked in to this room or checked out).
- [ ] An image message's bubble shows a small pixel picture icon and the word "Image", nothing else (no caption in
  v1; OQ-225, D192). The text message sent right after it replaces the bubble as any newer message does. The image itself never shows on the map: the map stays photo-free (D44, POR-05).
- [ ] Bubbles stay readable at every zoom, including the fit zoom below 1.0× (D91), like name tags (D80). Bubbles are
  decorative copies of chat text: screen readers get the message from the chat list, not from the bubble. With
  `prefers-reduced-motion` bubbles appear and disappear without animation.

**PRE-09 Free movement on the room map** (owner, 2026-12-07: run /idea with defaults, phases A and B together; P3,
GAME track; amends PRE-06, PRE-07, PRE-08 bubbles and SYS-03 for positions)

*Problem.* Once seated, a checked-in character can only sit at its desk or walk out. The map feels like a static
board, and the room has sofas and corners nobody can use. PRE-09 lets the member walk their character around the room
of today's check-in and sit on free chairs, and everyone viewing the room sees it. It is display-only in the spirit of
D78: never booking, never attendance, location proof, reporting or exports, and positions are never stored as history.

*Who can move, where*
- [ ] Only a member with an active check-in (PRE-03, PRE-04, any source) moves, and only their own character, and only
  while the shown room is the room of that check-in. Everyone else (not checked in, browse mode, another room, the D86
  super-admin) sees the characters but cannot move one.
- [ ] Movement is tile-based in 4 directions on the PRE-07 grid and pathfinding (LAY-01 block rules). Destinations: any
  free tile (inside the room, not blocked, not a seat's desk, chair or standing spot), the member's own checked-in
  seat spot, and a free sit spot of a sittable item (LAY-07 *Sittable items*). Other members' seat spots and the
  member's other own seats are never destinations (those use the PRE-06 open tag, PRE-03 move seat). A chair of a xì dách
  table is a destination only for the participant it belongs to (409 `not_your_chair`; GAM-16, D269).
- [ ] Standing characters may overlap on one tile. A sit spot holds one sitter; the server arbitrates (below).
- [ ] Sitting on the member's own seat spot is visual only: it is not a PRE-03 move seat and writes no presence row.
  Back at their seat, the character draws exactly as PRE-06 present (typing idle, monitor on).

*Input* (check-in view only; the layout editor is unchanged)
- [ ] Click or tap a free tile: the character walks there along the shortest path; a new click while walking
  re-routes from the current tile. A tile with no path does nothing visible except a short "can't reach" cue on the
  tile (not colour alone).
- [ ] Click or tap a free sit spot of a sittable item: the character walks there and sits. A taken spot does nothing but
  show the cue.
- [ ] Click or keyboard activation of a seat (desk, chair or standing spot) still opens the seat detail (SEA-05), for
  every seat including the member's own. The member returns to their own seat with "Sit here" in their own
  checked-in seat's detail, or with a "Back to my seat" control beside the map's Capture button that shows while they are away from it
  (OQ-122, D169).
- [ ] Arrow keys move one tile when the map is focused, in the room of the active check-in; holding a key repeats at
  the walk speed (357 ms per tile). Camera panning by keys moves to Shift + arrow keys there and the camera follows the
  character near the frame edge; everywhere else arrow keys pan as today (OQ-118). Stepping onto a free sit spot or the
  own seat spot by arrow key sits; any arrow key from a sitting pose stands up and steps.
- [ ] Drag-pan, wheel and stepper zoom stay. A drag that pans never also moves the character (a move needs a click
  without drag, as for seat detail today).
- [ ] Every control above is keyboard-operable and screen-reader labelled; the map's live region announces "You are
  at <seat or 'room'>" after a move ends, not every step.

*Drawing*
- [ ] Characters (own and others', standing, walking or sitting) are drawn depth-sorted with the furniture by their
  tile row, so a character behind a desk, sofa or wall top is partly hidden by it and one in front covers it (today
  walkers paint on an overlay canvas above everything). Name tags, chat bubbles, seat-state overlays and the VIS-05
  tint stay above. A busy room (VIS-05 performance bar: 8 walkers plus ambient animation) stays smooth.
- [ ] Walks use the PRE-07 speed and VIS-02 frames (`stand`, `walk`, `sit`; `sit↔stand` when VIS phase 3 ships).
  With `prefers-reduced-motion` the character jumps to the destination (own and others'), with no walk frames.
- [ ] A chat bubble (PRE-08) and the always-visible name tag (PRE-06, D80) follow the character's current position. On the two
  lower chairs of a xì dách table the tag sits below the character, so it covers no card; on all seven chairs the tag
  has a fixed place (GAM-16 *Cards and names*).

*Shared positions* (ephemeral, org-scoped)
- [ ] When the member starts a walk, the client sends the destination (tile and, when sitting, the sit spot) to the
  server; it never sends a time or a path. Others' clients walk that character along the same grid path at the same
  speed, so every viewer of the room sees free positions within about a second: the write sends a `positions` room
  signal with no member data (D93, D152) and each viewer re-reads the room's positions. A
  viewer who opens the room reads the current positions once (one read for the room).
- [ ] The server accepts a position only from the member themself, only while they have an active check-in in that
  room, and only for a destination that is valid on the room's saved layout: else 409 `not_checked_in` (no active
  check-in), 422 `not_checked_in_here` (another room), 422 `position_invalid` (blocked, out of bounds, or another
  member's seat). Domain refusals only, never 401/403 after the auth wrapper (R7). Every read and write is scoped by
  the token's `org` (R6); another org's room is 404 (SYS-01).
- [ ] Rate limit per member: at most 5 position writes per second and 60 per 10 s (OQ-125); above that 429
  `too_many_moves` and nothing changes. The client keeps its local walk and re-syncs from the next read.
- [ ] Positions live in server memory only (single instance, §8): no DB table, no migration, no audit row (amends SYS-03
  "every change" for positions, as D92 did for chat posts), never in exports, search, DSH or logs (no member id plus
  position pair in logs). A server restart puts every character back at its seat.
- [ ] A position is cleared (the character draws at its seat spot again, without a walk for others) when the member
  checks out (the walk-out starts from it first), checks in or moves seat (PRE-03), when their check-in ends
  (PRE-05 day end, D82 seat loss or deactivation; a position whose work date is before today counts as cleared when
  read), when they walk back onto their own seat or choose "Back to my seat", and on a server restart. Reloading the
  page, opening the room in a new page load, and hiding or closing the tab never clear it; after a reload the member's
  tab draws the character at the server position and steers on from there (D170). Several tabs of one member: last
  write wins, and a newly opened tab adopts the server position (OQ-126).
- [ ] Saving a room's layout (LAY-01) clears every position in that room that the new layout makes invalid (tile now
  blocked or gone, sit spot removed); those characters return to their seats.

*Sit spot occupancy* (server-arbitrated)
- [ ] A sit spot of a sittable item holds at most one member. The first accepted write that sits there wins; a later
  one gets 409 `spot_taken` and its client walks the character to the nearest free tile next to the spot instead.
- [ ] The spot is freed when the sitter's next position leaves it or when their position is cleared (above). Occupancy
  is in memory with the positions and never stored. A sitter keeps the spot while their position lives, also with no
  open page (D170). Exceptions: a scene spot held over 10 minutes (PRE-17), and a xì dách chair that a later round gives
  to someone else (GAM-16).
- [ ] Sitting on a sittable item never assigns, books or reserves it (§9) and never shows in seat state, DSH or SEA.

**PRE-10 Presence status** (D156, amended by D172; Ming, 2026-12-08, M-108; P3 social extra, SIM-089)

*Problem.* Colleagues cannot tell whether a checked-in member is free to talk before walking over.

- [ ] While checked in (PRE-03), a member picks one status from a fixed list or clears it, from the check-in view:
  **Busy**, **In call**, **Chill**, **Need help** (keys `busy`, `in_call`, `chill`, `need_help`; D172). No free text, no custom statuses, no calendar link. A member
  without an active check-in cannot set one: 409 `not_checked_in` (domain refusal, never 401/403 after the auth
  wrapper, R7); a status value outside the list is 422 (validator in `src/lib/validate/`).
- [ ] The status is stored on the member's presence row (Presence entity, D76): a forward-only expand migration (R2).
  It ends with the presence: cleared on check-out and when the check-in ends (PRE-05: a row of an earlier work date
  counts as ended, so no job is needed); a seat move (PRE-03) keeps it; a new check-in starts with none. The earlier
  keys `meeting`, `lunch`, `focus` stay allowed by the check until a contract migration and read as no status (D172).
- [ ] Every member of the org viewing the room sees the status as a coloured pill (icon + lower-case label: busy red, in call blue, chill green, need help amber) above the character's name tag (PRE-06, readable at every zoom like name tags, D80), replacing the small icon in the tag, and as icon + text beside the name in the Online list (D172). Never shown by colour alone (D98); the icon has screen-reader text.
- [ ] Changes reach other viewers through the presence room signal (D93) and the PRE-06 fallback poll.
- [ ] Org-scoped (R6), display-only (D78): never in exports, search (DSH-02), the Dashboard or reports. Setting or
  clearing a status writes no audit row (amends SYS-03 "every change" for statuses, as D92 did for chat posts).
- [ ] Hand-slot props for statuses (VIS-02 P3, VIS-06) are not part of PRE-10; they stay a later candidate (§10).

**PRE-11 Emote reactions** (D157; Ming, 2026-12-08, M-109; P3 social extra, SIM-090)

- [ ] While checked in to the shown room, a member sends one emote from a fixed palette of five: **wave**, **thumbs
  up**, **heart**, **laugh**, **coffee**. Not checked in there: the palette is hidden and the server refuses
  (409 `not_checked_in` / 422 `not_checked_in_here`, as PRE-09). An unknown emote is 422.
- [ ] The emote shows over the sender's own character for about 5 s for everyone viewing that room, then disappears; a
  newer emote from the same member replaces it. It sits above the name tag and does not hide a chat bubble (PRE-08)
  (layout: plan choice). `wave` also plays the 2-frame `wave` character animation (D135;
  original art, D45): a standing character turns to face the viewer and waves (SIM-090.2); a character seated facing
  the viewer waves from its chair with its own seated frames (SIM-090.3, D193). Characters seated facing away or
  sideways, walking characters and looks without wave art show the emote only. Reduced motion: the emote appears and
  disappears without animation and `wave` shows a static frame.
- [ ] Delivery: a data-free room signal (D93, new kind beside `presence`, `chat`, `positions`) followed by one read of
  the room's live emotes, as PRE-09 positions do. Live emotes are kept in server memory only for their ~5 s: no DB
  table, no migration, no audit row, never in exports, search, the Dashboard or logs.
- [ ] Rate limit per member: at most 1 emote per 2 s and 10 per minute; above that 429 `too_many_emotes` and nothing
  is shown.
- [ ] No emotes aimed at another member, no reactions on chat messages (PRE-08 stays reaction-free), no sounds, no
  history or unread count. Org-scoped (R6); another org's room is 404 (SYS-01). (D173 amends D157's "no sounds" for
  music only, PRE-13 to PRE-15: emotes, chat and every other event stay silent.)

**PRE-12 Find a colleague** (D158; Ming, 2026-12-08, M-110; P3, SIM-091)

- [ ] The check-in view has a search box for members of the org by display name (diacritics-insensitive, like
  DSH-02). Results show name, pixel head and the room and seat code of each of their seats, or "No seat".
- [ ] Choosing a member with a seat switches the map to that room if needed, centres the camera on their seat (eased,
  VIS-05 camera rules; instant with reduced motion) and highlights the seat briefly (not by colour alone). The result
  says "Checked in today" or "Not in today" from PRE-06 presence. A member with several seats lists each; the
  checked-in seat comes first.
- [ ] Seat-based only: it never follows a PRE-09 position ("fly to a colleague by position" stays §10).
- [ ] Uses existing org-scoped reads (members, seats, presence); it shows Users nothing beyond what the member
  directory and PRE-06 already show them (no other members' email, SIM-050). Keyboard-operable, works at 390 px.

**PRE-13 Music: org library and listening** (D173; Ming, 2026-12-08 music room brainstorm; P3 social extra, Ming:
start now, ahead of the rest of the board; shared by phase B, PRE-14, and phase C, PRE-15; amends PRE-11 / D157 "no
sounds" for music only and SYS-03 for playback changes)

*Problem.* The office map is silent. Ming wants rooms with music: first a jukebox that the Admin runs (phase B,
PRE-14), then a lounge where everyone checked in picks the next songs together (phase C, PRE-15). Both play only
tracks in the org library, uploaded by an Admin or, from a lounge, by a checked-in member (D177), and every listener of a room hears the same moment of the same track. Display-only in
the spirit of D78: no listening history, never in exports, search (DSH-02), the Dashboard or reports.

*Org music library (Admin)*
- [ ] An Admin (including the D86 super-admin grant) has a **Music** page under Configurations (D147; clean UI kit,
  D52): upload, list (title, artist, duration, size, uploaded by and when), rename, hide and show again, and delete
  tracks (D177), and the org's used size against its limit. Every track, Admin or member upload, shows its uploader
  and upload time (D177, Ming 2026-12-09; a deactivated uploader is still named, marked deactivated, OQ-184); member
  uploads are marked and can be filtered (OQ-181). Hidden tracks are listed only on this page, under a "Hidden"
  filter; deleted tracks are not listed. Any member reads the library list (the lounge needs it, PRE-15); only an
  Admin changes it (422 `not_allowed`), except a lounge member's own upload and own delete (PRE-15, OQ-181). Every
  upload, rename, hide, show and delete is audited (SYS-03) and org-scoped (R6).
- [ ] **Upload checks** (OQ-152, Ming: MP3 and MP4): MP3 (an ID3v2 tag or an MPEG audio frame header at the start of
  the body) or MP4 (an ISO BMFF `ftyp` box at the start, `.mp4` or `.m4a`, with an AAC audio track; a video track, if
  present, is never shown: only the audio plays), at most 15 MB per file (Ming, 2026-12-09, D177), duration at most 10 minutes (OQ-152). The header and size are checked on the server before any DB or Drive
  call, with the body size capped while it streams. The server reads the duration from the file (MP3: Xing/VBRI header or a
  frame scan; MP4: the `mvhd` box); the client never sends it, and a file whose duration cannot be read is refused. Refusals are 422
  (`audio_invalid`, `audio_too_large`, `audio_too_long`), never 401/403 (R7).
- [ ] **Title and artist.** Title 1–100 code points after NFC and trimming (default: the file name without its
  extension); artist optional, at most 100; validators in `src/lib/validate/`. ID3 tags are never shown (whether the
  server strips them is a plan choice). No cover art.
- [ ] **Licence** (as VIS-07; D45 applies to org uploads): the uploader, Admin or lounge member (D177, OQ-178),
  confirms on every upload they have the right to play the track in the office; without the confirmation the upload
  is refused (422 `licence_not_confirmed`). Who confirmed and when is stored on the track and audited.
- [ ] **Storage and serving** (as device type and map item images, D61, SIM-036.5): Google Drive, server-chosen file
  name, org-scoped, served behind the bearer with ETag and `private, no-cache`; another org's track is 404 (SYS-01).
  The client fetches the file with the bearer and plays it from a local object URL: never a token in a URL, never a
  public Drive link.
- [ ] **Library limit** (OQ-153, Ming; raised from 1 GB, D239): at most 2 GB of audio per org in total, Admin and member uploads and hidden
  tracks included (their files are kept), deleted tracks not; an upload over it is refused with 409 `library_full`.
- [ ] **Hide** (OQ-154, Ming; kept beside delete, D177, OQ-183): an Admin hides a track; its row and Drive file are
  kept. A hidden track leaves every jukebox playlist (PRE-14) and lounge queue (PRE-15) of the org in the same change,
  a source playing it moves on to its next track, and it cannot be added to a playlist or queue (422 `track_hidden`).
  An Admin shows it again; it does not return to the playlists it left. Hiding a hidden track, or showing a shown one,
  returns 200 and changes nothing.
- [ ] **Delete** (D177, Ming 2026-12-09; amends OQ-154 / D174 "never delete"; details OQ-182, defaults accepted by Ming): an
  Admin (including the D86 grant) deletes any track, shown or hidden, after a confirm dialog that says it cannot be
  undone; any other member deletes only their own upload, no check-in needed (another's: 422 `not_allowed`, OQ-181). In one transaction the track is tombstoned
  (`deleted at`, `deleted by`; title, artist, uploader and licence fields kept for the audit trail) and its playlist
  entries are deleted; then its pending queue items leave every lounge queue and a source playing it moves on to its
  next track, with one `music` signal per affected room. After the commit the Drive file is removed; its size no
  longer counts toward the limit. A failed Drive removal does not undo the delete: it is logged by file reference
  only (no title, no member) for a later clean-up. A deleted track is not found (404 `not_found`) for every read,
  the audio GET, a rename, hide, show or add. Deleting a deleted track returns 200 and changes nothing (a re-sent
  delete is harmless, R7); another org's track is 404 (SYS-01). The audit row (action `delete`, the track id as entity
  id, title and size in meta) is kept; audit entity ids are plain values, so no reference breaks.

*Playback state* (server memory only, like PRE-09 positions)
- [ ] Each music source, a room's jukebox (PRE-14) or a lounge room (PRE-15), has one playback state in server memory:
  the current track, `started_at` (the server time at which offset 0 played) and, when paused, the paused offset. No
  table, no migration and no audit row for play, pause, skip, pick or a track change (amends SYS-03 "every change", as
  D92 did for chat posts; OQ-164); never in exports, search, the Dashboard or logs. Single instance (§8): a server
  restart stops every jukebox and, by default, empties every lounge queue (OQ-160).
- [ ] Track ends need no background job: the server moves a source past ended tracks by their stored durations
  whenever it reads or writes that source (how is a plan choice; the result equals a timer's).
- [ ] Every change (play, pause, skip, pick, a queue add or removal, a playlist edit that changes the current track)
  sends a data-free `music` room signal (D93; a new kind beside `presence`, `chat`, `positions` and `emotes`) and each
  viewer re-reads the room's music state once: source kind, track id, title, artist, duration, `started_at` or the
  paused offset, the server's current time and, for a lounge, the queue. Clients compute the offset themselves (server
  time minus `started_at`, corrected for clock skew by the server time in the read) and re-read when the current track
  ends. While the stream is down, the PRE-06 fallback poll also re-reads the music state.
- [ ] **Sync target:** two listeners of one source hear the same position within about 1 s; a client that drifts more
  than about 0.5 s seeks back to the computed offset (method: plan choice). Fetching the next track early is a plan
  choice.

*Listening* (check-in view only; the layout editor and every other page are silent)
- [ ] Audio is **off by default**. A **volume slider** (0 to 100 % in steps of 5; position Ming, 2026-12-08, slider
  Ming, 2026-12-09, D175) sits in the top-right corner of the map, drawn over the map frame on the check-in view and
  always shown there. **0 means off.** The speaker icon beside it shows off or on by its shape and is a button that
  mutes, or restores the last level above 0, with one click. The slider is named "Music volume"; its value shows as a
  percentage or "Off" in visible text and to screen readers, never by colour alone (D98). It has a 44 px touch target at
  390 px and never covers the map's own controls. There is one global volume **remembered per browser** (local storage;
  not a server setting, not per org or room), default 0. A browser that had listening on under the former mute button
  starts at 50 %. The heard level is the volume times the source's level: PRE-14 falloff for a jukebox; a lounge has no
  falloff (PRE-15).
  Browsers block autoplay: with the volume above 0 and no user gesture yet, "Click to listen" shows under the slider and
  the first click or key on the page starts audio; moving the slider counts. Off (volume 0): nothing is fetched or
  played, and going to 0 stops and releases audio at once.
- [ ] Only the shown room's source plays. Switching rooms or leaving the check-in view stops it at once. A hidden tab
  keeps playing (the signal stream still pauses, PRE-06); while hidden the client makes only the track-end re-read,
  and it re-reads again when the tab shows.
- [ ] When the shown room has a source with a current track, the view shows a "now playing" line (title, artist,
  playing or paused), screen-reader labelled and never by colour alone (D98). With `prefers-reduced-motion` nothing
  in it or on the map animates for music.
- [ ] Emotes, chat, notifications and every other event stay silent (PRE-11; D157 amended for music only, D173). No
  sound effects.
- [ ] Every control is keyboard-operable and screen-reader labelled, and works at 390 px.

**PRE-14 Music phase B: jukebox fixture** (D173; Ming, 2026-12-08; built first, before PRE-15)
- [ ] **Fixture.** A new library item `jukebox` (LAY-07): placeable (shown in palette, group "music"), 1 × 1,
  blocking, not directional, not sittable, resizable under the LAY-07 rules; art is a Claude-drawn sprite (D45, D138),
  the square placeholder until it exists. At most one jukebox per room (OQ-162): a layout save that places a second is
  refused (422 `jukebox_limit`).
- [ ] **Playlist (stored).** Each room has one jukebox playlist: an ordered list of library tracks, at most 100 entries,
  a track at most once. It belongs to the room, not to the placed fixture, so moving or re-placing the jukebox keeps
  it; removing the jukebox from the layout keeps the playlist but stops playback. It is deleted with the room
  (ROO-01). Playlist edits are audited (SYS-03) and org-scoped (R6).
- [ ] **Controls: Admin only** (including the D86 super-admin grant). An Admin plays, pauses, skips to the next entry,
  picks an entry to play now, and adds (from the library), removes and reorders entries. A Manager or User is refused
  with 422 `not_allowed`; a room with no placed jukebox 409 `no_jukebox`; play with an empty playlist 409
  `playlist_empty`; another org's room 404 (SYS-01). Auth refusals only from the auth wrapper, before any change (R7).
- [ ] **Order.** The playlist plays in order and loops: after the last entry the first plays again. Removing the
  playing entry moves on to the next. Play after a stop (restart, jukebox removed and re-placed) starts the entry that
  was current, else the first, at its start.
- [ ] **Idempotent** (R7: `apiFetch` re-sends once on 401/403): play while playing and pause while paused return 200
  and change nothing; skip and pick name the track the Admin saw as current and are a 200 no-op when it no longer is.
- [ ] **Where.** Clicking or keyboard-activating the jukebox on the check-in map opens a music panel for every member:
  now playing and the playlist in order. An Admin also gets the controls and playlist editing there. The layout
  editor only places the fixture.
- [ ] **Who hears** (OQ-161): every member viewing the room on the check-in view with listening on, checked in or not.
  The volume falls off with the distance in tiles from the listener's character to the nearest tile of the jukebox:
  the character's PRE-09 position, else their checked-in seat spot when checked in to this room. Full volume within 2
  tiles, falling linearly to silent at 12 tiles; walls and furniture do not damp it. A viewer with no character in the
  room (not checked in here, browse mode, the D86 super-admin) hears it at a fixed 30%. While a character walks, the
  volume follows smoothly (no steps or clicks).
- [ ] While a track plays the jukebox shows a playing state (VIS-05 furniture state); static with reduced motion.
- [ ] **Stops.** A layout save that removes the jukebox (LAY-01), disabling the room (ROO-03), deleting it (ROO-01) or
  a server restart stops playback (state cleared). It plays again only when an Admin presses play.

**PRE-15 Music phase C: music lounge** (D173; Ming, 2026-12-08; after PRE-14)
- [ ] **Setting.** An Admin (including the D86 grant) marks a room as a music lounge, or unmarks it, in the room edit
  dialog (ROO-01); stored on the room by a forward-only expand migration (R2). A Manager cannot (422 `not_allowed`).
  Every change is audited. Unmarking stops playback and empties the queue. A disabled room keeps the mark but plays
  nothing and has no queue (ROO-03).
- [ ] **One source per room** (OQ-162): in a lounge the room's jukebox, if placed, is silent and its controls are
  hidden (its playlist is kept); the lounge plays room-wide with no distance falloff: every listener hears it at their own volume (PRE-13), the same anywhere in the room (D175).
- [ ] **Add.** Any member of every tier with an active check-in in the lounge room adds a track from the org library to
  the shared queue, including tracks other members uploaded (OQ-180), or uploads one (below; OQ-155, D177). No
  links: YouTube or other URLs are never fetched (D177; an embed option is deferred, §10). Refusals: no active check-in 409
  `not_checked_in`; checked in to another room 422 `not_checked_in_here` (as PRE-09); no member row (the D86
  super-admin) 422 `not_allowed`; not a lounge 409 `not_a_lounge`. Limits (OQ-156, Ming): at most 10 pending items per member
  (409 `queue_limit`), 50 in the queue (409 `queue_full`); a track already pending is 409 `already_queued`, which also
  makes a re-sent add harmless. While points are on, an add costs the org's queue price (default 1 cookie) and an
  upload costs the upload price plus the queue price (default 2 in total), charged when the item joins the queue
  (PTS-12; Ming 2026-12-10); a short balance is 422 `not_enough_points` after every refusal above. While points are
  off, adding and uploading stay free (Ming 2026-12-10).
- [ ] **Member upload** (OQ-155 answered with its alternative, D177, Ming 2026-12-09; details OQ-178 to OQ-181, defaults
  accepted by Ming): any member of every tier with an active check-in in the lounge room uploads an MP3 file from the
  queue panel. MP3 only (an MP4 is 422 `audio_invalid`), the PRE-13 per-file limits (15 MB, 10 minutes, OQ-179),
  title and artist rules and licence confirmation (OQ-178). The upload adds the track to the org library (uploaded
  by the member, with the time) and puts it at the end of the queue as the member's item, in one request (OQ-180).
  Every check runs before any DB or Drive call, in this order: the add refusals above (`not_checked_in`,
  `not_checked_in_here`, `not_allowed` for the D86 super-admin, `not_a_lounge`, `queue_limit`, `queue_full`), then
  `licence_not_confirmed`, the `audio_*` checks, 409 `library_full`, the member quota: at most 500 MB of the
  member's own tracks in the org, hidden included, deleted not (409 `member_quota`, OQ-179; raised from 100 MB, D206), and, while points are on
  and a price applies, the balance (422 `not_enough_points`, PTS-12). If the DB write fails
  after the Drive write, the Drive file is removed. While a price applies the upload carries a browser request id
  (D168) and a re-send with the same id charges once and creates one track (PTS-12); otherwise a network retry may
  create a second track (an idempotency key is a plan choice); a 401/403 re-send cannot, since auth refusals come
  before any side effect (R7). The library row, not the queue, is audited (SYS-03).
- [ ] **Order: strict FIFO** by server arrival. No voting, reordering or pause. The head item plays; when it ends it
  leaves the queue and the next starts at once. An empty queue is silent.
- [ ] **Member skip** (Ming 2026-12-10, cookies x music brainstorm; drops the earlier "no member skip" rule; details
  PTS-12): a member of any tier with an active check-in in the lounge room skips the playing item, which leaves the
  queue at once and the next starts. Skipping one's own item is free; skipping another member's item costs the org's
  skip price (default 2 cookies, flat, no cap on the number of skips) and its owner gets 50% of what they paid back.
  Skips are anonymous: no screen names the skipper. The request names the item the member saw playing: if it is no
  longer playing the answer is 200 with nothing skipped and nothing charged, so a re-send or a second parallel skip
  never charges twice (R7). Refusals as *Add* (`not_checked_in`, `not_checked_in_here`, `not_allowed` for the D86
  super-admin, `not_a_lounge`), then 422 `not_enough_points`. While points are off, skipping another member's item
  follows OQ-203.
- [ ] **Remove** (OQ-157, Ming): only an Admin (including the D86 grant) removes queue items, any item, including the
  one playing (which skips to the next), free and unchanged by PTS-12 (Ming 2026-12-10); whether the owner gets cookies
  back is OQ-195. The adder, a Manager or a User: 422 `not_allowed` (the member skip above covers only the playing
  item). Removing an item that is already gone returns 200.
- [ ] **Queue panel.** On a lounge's check-in view every member sees now playing (title, artist, added by, uploaded
  by and when) and the queue in order with who added each item. A member checked in there gets "Add track" (the
  library list without hidden or deleted tracks, searchable by title and artist, each row with uploader and upload
  date, D177) and "Upload MP3" (file picker, title, artist, licence checkbox, own quota used). While points are on,
  both show the price and the member's balance, and a member checked in there gets **Skip** on the playing item
  ("Skip (free)" on their own item, the price on another's; OQ-201). An Admin gets remove on every item instead of the
  paid skip; the uploader gets "Delete my upload" on their own tracks in the list (OQ-181). Nothing in the panel says
  who skipped (Ming 2026-12-10).
- [ ] **Who hears** (OQ-165, Ming): only members with an active check-in in the lounge room and listening on, synced
  as PRE-13. Other viewers (not checked in, checked in elsewhere, browse mode, the D86 super-admin) see now playing and
  the queue but hear nothing; checking in starts the audio, checking out or moving to another room stops it.
- [ ] **Queue storage** (OQ-160, Ming): in server memory with the playback state, org-scoped (R6); a restart empties it. No
  audit row, never in exports, search, the Dashboard or logs (no member id plus track pair in logs). Paid items make
  a restart lose cookies unless refunded; how is OQ-196, and the order of the ledger write and the in-memory change
  is OQ-194 (PTS-12).
- [ ] **Nobody listening, day end, leavers** (OQ-158, OQ-159): the clock runs whether or not anyone listens, so tracks
  end on time; a member's pending items stay after they check out; a deactivated member's pending items leave the queue;
  the queue empties at the UTC+7 day end (a queue of an earlier work date counts as empty when read, no job). A
  deactivated member's uploads stay in the library, still named as uploader; an Admin hides or deletes them (OQ-184).
  Refunds for paid items that leave this way are OQ-195 (PTS-12).

**PRE-16 Lobby (sảnh): check in without a seat** (D216; Ming, 2026-12-17 brainstorm: "Tôi muốn brainstorm 1 loại
phòng là sảnh. Nơi user nào trong Org cũng checkin được, không cần có seat"; defaults accepted: "Ổn, chạy /idea với
các phương án gợi ý"; amends PRE-01 to PRE-06, ROO-01, ROO-03, LAY-02 and DSH-01)

*Problem.* Check-in needs a seat in the room (PRE-03). A member with no seat yet (new joiner, visitor, someone between
teams) can only browse (D108): they never appear as "here", never earn the check-in cookies (PTS-04) and cannot use
the room's social layer (free movement, lounge music). A lobby is a room where anyone in the org can be "here" without
taking a seat. It is not hot-desking or booking: no seat exists in a lobby and nothing is reserved (§9 unchanged).

*Setting*
- [ ] An Admin (including the D86 grant) marks a room as a lobby, or unmarks it, in the room edit dialog (ROO-01);
  stored on the room as a yes/no flag by a forward-only expand migration (R2). A Manager cannot (422 `not_allowed`).
  Every change is audited (SYS-03). An org may have many lobbies. A lobby may also be a music lounge (PRE-15).
- [ ] **No seats in a lobby** (phase 1; OQ-280): marking a room that has any seat is refused with 409
  `room_has_seats`; placing a seat in a lobby (layout save LAY-01, SEA-01, ROO-04 import, LAY-08 output) is refused
  with 422 `lobby_no_seats`, checked in the write transaction. The layout editor hides the seat sets from the palette
  for a lobby (LAY-02). Fixtures, sit spots (`chair.public`, `sofa`), the jukebox and the kiosk work as in any room.
- [ ] Unmarking a lobby ends its active check-ins, checked out by `system` (D82), in the same transaction (OQ-287).
  Disabling (ROO-03) or deleting (ROO-01) a lobby ends them the same way.

*Check in*
- [ ] Any member of every tier with a linked, active member record checks in to any open lobby (PRE-03 with the room
  named); no seat is needed or taken, the presence `seat` stays empty. Members who have a seat may check in to a lobby
  instead of their seat room (OQ-284). The D86 super-admin (no member row) cannot (422 `not_allowed`, as PRE-15).
- [ ] Refusals (domain codes, never 401/403 after the auth wrapper, R7): a disabled lobby 422 `room_disabled`
  (ROO-03); checked in to another room 409 `already_checked_in` unless *Move room* applies; a lobby with no free tile
  to stand on 409 `lobby_no_space` (OQ-289). Checking in again to the same lobby returns 200 and writes nothing.
- [ ] No headcount cap (OQ-282). Every read and write is scoped by the token's `org` (R6); another org's room is 404
  (SYS-01). Check-in and check-out are audited as in PRE-03.
- [ ] Points: the first check-in of the work date in a lobby runs the PTS-04 rules like any check-in (honour system;
  Ming 2026-12-17).

*Move room* (extends PRE-03 move seat, D77)
- [ ] While checked in, the member moves the check-in from a lobby to a room where they have a seat (lowest seat code,
  D77), from a seat room to a lobby, or from one lobby to another (OQ-286), without checking out: the row keeps its
  checked-in at and source, its room (and seat) change, and no points are paid again. One active check-in stays the
  rule; a move from one seat room to another seat room is still 409 `already_checked_in`.
- [ ] Refusals: no active check-in 409 `not_checked_in`; a non-lobby target where the member has no seat 422
  `no_seat_in_room`; a disabled target 422 `room_disabled`; a lobby target with no free tile 409 `lobby_no_space`.
  Moving to the room of the active check-in returns 200 and writes nothing (idempotent, R7). Every move is audited.
- [ ] A move clears the member's PRE-09 position and sit spot; the character walks out of the old room and walks in
  to the new one for every viewer (room signals, D93); lounge audio stops or starts as PRE-15 *Who hears*.

*On the map*
- [ ] Walk-in: the character appears at the lobby's nearest `door` tile (PRE-07), else at any free walkable tile
  (LAY-01), and stands there; then it moves freely as PRE-09 (free tiles and free sit spots of `chair.public` and
  `sofa`). Walk-out starts from its current position. Reduced motion: shown standing at the spot, no walk.
- [ ] With no position (just checked in, position cleared, layout change, server restart) a lobby member is drawn at
  that spawn tile instead of a seat. "Back to my seat" and the open tag never show in a lobby.
- [ ] The Online tab lists lobby members as PRE-06 with "Lobby" in place of the seat code; chat (PRE-08), status
  (PRE-10), emotes (PRE-11) and find a colleague (PRE-12, which names the lobby) work as in any room.
- [ ] No list of who is in a lobby beyond the map and the Online tab for Managers or Admins (D78 stays; OQ-283). No
  new sprite: a lobby is a flag, its look comes from the MapItem catalog (OQ-285).

*Entry points* (UI copy in `src/ui/copy/`, D36)
- [ ] Welcome card (PRE-02): lobbies listed after seat rooms as "<name> (Lobby)". Request-a-seat card (PRE-02, D109):
  "Check in to lobby" when a lobby is selected, default the org's default lobby (first open lobby by room code).
  First room (PRE-01): a seatless member falls back to the default lobby. Room switcher: "Lobby" label. Check in button
  in every open lobby for every tier, "Move here" where *Move room* applies (PRE-01).
- [ ] Provider check-in (PRE-04) of a seatless member goes to the default lobby (OQ-281).
- [ ] Dashboard (DSH-01): lobbies are outside seat capacity; an "In lobbies now" count (OQ-288).
- [ ] Keyboard-operable and screen-reader labelled (the lobby label is text, never colour alone); works at 390 px.

*Data* (D216)
- [ ] Presence gains `room` (§4): expand migration adds the column, backfills it from each row's seat's room and makes
  `seat` optional; every read of the check-in's room uses `room`. The previous image keeps working on the expanded
  schema (it never writes a seatless row). Contract steps (constraints, dropping reads through the seat) follow in a
  later migration (R2).

**PRE-17 Scenes: step in and take a picture** (Ming, 2026-12-29 brainstorm: "1 item dạng tiểu cảnh để user có thể vào
chụp hình", then "Làm góc Tết trước"; P1 for Tết)

*Status.* Decided by Ming: a scene item members can enter to take a picture, and the Tết corner (Góc Tết) comes first.
Every other detail is an accepted default of OQ-389 to OQ-393 (D262, same day). Target: on `main` by about
2027-01-22, like the other Tết tickets (D229).

*Second scene (D264).* The Tết bamboo bench (LAY-07 *Scene items*) has sit spots instead of standing spots: members sit
on it by the PRE-09 sit rules as soon as it ships. Every rule below holds for both scenes, with "stands" read as "sits",
the scene's own name in the texts, and the pet resting as beside any sit spot (VIS-08) instead of at the owner's feet.
The bench's texts are "Sit on the Tết bamboo bench", "The Tết bamboo bench is full" and "Check in to this room to sit
down". The names in the texts of both scenes stay fixed when an Admin renames the item.

*Several scenes in one room (D274).* Each placed scene works on its own, also beside one of the same kind: its spots, texts, 10-minute rule and picture.
- [ ] A click on a spot goes to that spot's scene. Any other click where the pictures of two scenes overlap goes to the one drawn in front. A taken spot leads to the next free spot of the same scene only.
- [ ] A full scene shows its own "full" text over itself and never sends the member to another scene; the 10-minute rule looks only at the spots of the scene asked for.
- [ ] A member in one scene who clicks another walks there once the server gives a spot; only then is the old spot freed. The last click wins: a click on the own scene while the other one is still being asked for keeps the member where they are.
- [ ] Each scene has its own keyboard control, ordered top to bottom, then left to right. When a kind appears more than once, its controls are numbered in that order ("Step into the Tết corner 1", "Step into the Tết corner 2"); moving a scene can change its number.
- [ ] A picture shows only the scene the member is in. Changing scene stops a countdown.
- [ ] Moving or removing one scene does not clear the people in another scene that did not change.

A scene's picture covers the 2 rows above its footprint. With fewer than 2 empty rows between two scenes, one behind the other, the front one hides people in the rear one. The editor allows it.

*Problem.* Offices put up a Tết corner so colleagues can take pictures together. The Tết decor on the map (LAY-07) can
only be looked at: a member cannot stand in it or take away a memory of it.

*Stepping in* (check-in view; PRE-09 rules unless stated)
- [ ] An Admin places the scene (LAY-07 *Scene items*). A member checked in to that room clicks or taps it: their
  character walks to the free standing spot with the shortest path (ties: the leftmost), stands and faces the viewer.
  Clicking a free spot itself goes to that spot. The scene is also one keyboard-operable, labelled control ("Step into
  the Tết corner"), and an arrow key steps onto a free spot as onto a sit spot.
- [ ] A viewer who is not checked in to that room (browsing, another room, the D86 super-admin) sees the scene and who
  stands in it; activating it only shows "Check in to this room to step in".
- [ ] A spot holds one member, arbitrated by the server like a sit spot (409 `spot_taken`): the client then tries the
  next free spot. No free spot: the character does not move and the text "The Tết corner is full" shows. No path to a
  spot: the PRE-09 "can't reach" cue.
- [ ] **Holding a spot** (OQ-393). A member who has held a spot for more than 10 minutes keeps it only until someone
  else wants it: when no spot is free, the next member takes the longest-held such spot and the earlier holder's position
  is cleared. Under 10 minutes a spot is never taken over.
- [ ] The pet comes along and sits at its owner's feet, on the owner's tile (there is no free tile behind), half a step
  to the side. A small pet is drawn in front; a big one (its sitting frame taller than half a tile) partly behind its
  owner, so it does not hide them. The Butterfly circles as usual (VIS-08). The browser computes it, no server call.
- [ ] Characters and pets are drawn in front of the backdrop; a character behind the scene is hidden by it (PRE-09
  *Drawing*).
- [ ] **Leaving.** Walking elsewhere, "Back to my seat", check-out and every other PRE-09 rule that clears a position
  frees the spot. A layout save that removes or moves the scene clears the positions its new layout makes invalid: those
  characters return to their seat, or to the spawn tile in a lobby (PRE-16).

*Taking the picture*
- [ ] A **Take photo** button shows on the member's own screen only, while their character stands on a spot (not while
  walking to it). The map's Capture button is unchanged.
- [ ] It starts a 3-2-1 countdown, then a short flash, then opens the preview. Countdown and flash show in that browser
  only; nothing is sent. Esc or a Cancel control stops the countdown, and so does losing the spot (moved, taken over,
  scene removed, check-out): no picture is made. Switching to another tab or app during the countdown stops it too.
- [ ] Reduced motion: no flash and no animated numbers; the countdown is plain text. Screen readers hear the
  countdown and "Picture ready".
- [ ] **What is in it** (OQ-389). The scene and every character standing on its spots at the flash, with their pets, all
  in still poses, in a polaroid-style frame with the item's catalog name and the date (UTC+7). Not in it: anyone else in
  the room, characters still walking to a spot, chat bubbles, statuses, emotes, other furniture, and the time-of-day tint
  or season effects. Only pixel characters are drawn, never a profile photo (POR-05, LAY-06). Behind them is a plain
  cream backdrop with a floor strip, the same in every room, not the room's floor. A Butterfly is drawn a little higher
  than on the map and in front of its owner, so hair and headwear do not hide it.
- [ ] **Names** are off each time the preview opens. A "Show names" switch adds the display names of everyone in the
  picture (diacritics kept, long names shortened) and redraws it without a new countdown. Each name is under the
  picture, below its own person, on up to two lines.
- [ ] The preview is a dialog (focus kept inside, Esc closes) with **Download**, **Copy**, **Retake** and Close. The PNG
  is scaled by a whole number with sharp pixels, its long edge between 800 and 1,600 px. Closing discards it. An open
  preview stays usable when the member leaves the scene or the scene is removed; Retake is then disabled.
- [ ] Download saves `<scene name> <YYYY-MM-DD>.png`, with characters that file names do not allow replaced. Copy is
  hidden where the browser cannot copy images; when a copy fails, a message points to Download. On phones (390 px) the
  preview is a normal image, so press and hold also saves or copies it.
- [ ] If the picture cannot be made (for example the art is not loaded), a message offers to try again. A custom image
  that cannot be loaded falls back as on the map (LAY-06).

*Data and privacy* (OQ-390)
- [ ] The picture is made in the browser and never sent to or stored on the server: no upload, table, audit row, log or
  notification, and no cookies earned. Others in the picture are not told. simap therefore cannot count pictures.
- [ ] Standing in a scene is a PRE-09 position: server memory only, display-only (D78), org-scoped (R6). Refusals are
  domain codes (R7). The only schema change is the seed of the catalog row.
- [ ] Unit tests cover the spot choice, the 10-minute takeover on both sides of the limit, clearing on layout save, who
  is in the picture, the file name, and that taking a picture makes no request.

*Out of scope:* see §10 *Scene extras*.

**Phasing**
- P0: role-based home and the room view with "Who's here" shell (PRE-01).
- P1: presence record, self check-in/check-out/move-seat API, popup, present/away on the map, polling,
  simple walk (PRE-02, PRE-03, PRE-05, PRE-06, PRE-07 phase 1).
- P2: multi-direction walking sprites, third-party provider interface with mock (PRE-04), unreachable-chair warning.
- P3: social extras. Room chat with speech bubbles (PRE-08, D92) and free movement (PRE-09, owner 2026-12-07; phase A
  local movement, sittable items and depth-sorted drawing, phase B shared positions and sit spot arbitration, built
  together on the GAME track), presence status (PRE-10), emote reactions (PRE-11) and find a colleague (PRE-12,
  D156–D158) are in scope; the other social extras stay later candidates (§10). Music (PRE-13 to PRE-15, D173) is a
  P3 social extra that Ming wants built next ("start now", 2026-12-08): the library and phase B jukebox (PRE-13,
  PRE-14) ship first, then the phase C music lounge (PRE-15). The music tickets go ahead of the waiting points
  tickets on the board (Ming, 2026-12-08).
- Lobby (PRE-16, D216): the presence `room` and room lobby migration first, then the server/API (check-in, move room,
  provider, disable/unmark), then the UI entry points. Seats in a lobby are out of phase 1 (OQ-280).
- Scenes (PRE-17): the Tết corner item and art first, then the standing spots, then the picture.

### VIS — Visual overhaul (characters, living office, wardrobe)

Source: `docs/visual-overhaul/README.md` (proposal, 2026-12-03), phases 1–5; owner answers D134–D141. Points, unlocks,
shop and rankings are a separate feature, PTS (D160; was §10). Where the proposal and this spec disagree, this spec wins.

*Problem.* The map's furniture is real art, but every character frame is a code-drawn placeholder: seated frames
exist only for `front`/`back` (east- and west-facing chairs draw a wrong pose), there is no standing frame, typing is
a 1 px bob, and the look is three flat tints from hard-coded ramps that no Admin can change. VIS turns the end-user
surfaces (D52) into a small living office: characters that stand, walk, sit, type and blink, an office that moves a
little, and characters that members dress from the options their Admin sets up.

*Constraints for every VIS requirement.*
- Canvas 2D in `src/lib/sprites` and `src/ui/roomlayout`; no game engine or new rendering library (D41). Pixel Agents
  (MIT) ideas or code may be ported with its notice kept; none of its art is used.
- Art only from licence-checked packs (D45) or frames Claude draws, reviewed by Ming; no AI pixel-art generators (D138).
- Motion follows `prefers-reduced-motion`: static `sit`/`stand` frames, no ambient animation, instant camera.
- Presence stays display-only (D78): nothing in VIS records, scores or reports presence (the only points rules on
  presence are the PTS-04 check-in rules, D164, D180).
- Management screens keep the clean UI kit (D52, D139); only places that already show the pixel character (room
  maps, chat avatar fallback, Online cards, welcome card, POR-06 preview) get the new one.
- Data that VIS adds is org-scoped (R6); migrations are forward-only, expand then contract (R2); auth refusals come
  only from the auth wrapper and domain refusals are 409/422 (R7).

**VIS-01 Character renderer** (phase 1; D134)
- [ ] A character is drawn from layers, bottom to top: shadow → body (skin) → pants and shoes → top / outfit → head
  (skin) → face → hair → headwear → hand prop. An empty slot draws nothing.
- [ ] Head split: body frames exist per pose (skin arms and hands); head, face, hair and headwear exist per direction
  only. Each body frame declares a head anchor `(dx, dy)` in the manifest; the renderer attaches the head layers there.
- [ ] Three-tone colouring: a recolourable layer is drawn in three index colours (light, mid, dark), which the renderer
  remaps to a ramp derived from the chosen colour. Pixels in any other colour (outline, fixed details) keep their
  colour. This replaces today's flat tints.
- [ ] Mirroring: a `w` frame is the mirrored `e` frame unless the manifest has a `w` override for that frame (D134).
- [ ] Fallback: a layer or item with no frame for an animation or direction draws the base layer's frame for it, so
  adding an animation later never breaks an item; a missing base frame falls back to `stand`, then to the placeholder.
- [ ] Headwear sets the hair mode `full | trim | hidden`. `trim` draws the hair style's trim variant (top rows cut); a
  style with no trim variant draws as `hidden`.
- [ ] Proportions: chibi, about 2.5 heads, 26–28 px tall in the 32 × 32 cell, feet at the bottom centre of the tile
  (D134).
- [ ] Overlays are drawn by code, not as frames: bubbles, emotes, status icons, name tags.
- [ ] Keys follow today's pattern (`avatar.body.sit.e`, `avatar.body.walk.e.0`, `avatar.body.type.s.1`,
  `avatar.head.e`, `avatar.hair.<style>.e`); the old `front`/`back` keys alias `sit.s`/`sit.n`. Swapping art stays
  atlas + manifest only. No DB change in phases 1–3.
- [ ] Unit tests cover layer order, anchor maths, palette remap, mirroring and fallback (pure lib code).

**VIS-02 Animation set** (P1 in phase 1, P2 in phase 3; D135)

| Animation | Directions | Frames | Timing and use |
|---|---|---|---|
| `stand` | 4 | 1 | Start and end of walks; the desk-only standing spot (D107) |
| `walk` | 4 | 4: stand, left step, stand, right step | About 90 ms per frame; 357 ms per tile kept (PRE-07) |
| `sit` | 4 | 1 | `e` and `w` fix side-facing chairs |
| `type` | 4 | 2 (frame 0 = `sit`) | About 250 ms per frame with random pauses; phase offset per character so a room never types in sync |
| `blink` | 4 (head layer) | 1 | Eyes closed about 150 ms every few seconds, random per character |

- [ ] Present at a desk-and-chair seat = `type` with blink (replaces the 1 px bob of PRE-06). Chair-only seat = `sit`
  with blink, no type (D107). Desk-only seat = `stand` with blink (P1 has no standing type frames).
- [ ] Seated draw order: chair facing `s` → the character is drawn before the desk (the desk hides the legs); chair
  facing `n` → after the desk.
- [ ] Reduced motion: static `sit` or `stand`; no type, blink or walk frames (PRE-07 skip rules kept).
- [ ] P2 (phase 3): a `sit↔stand` transition frame per direction, played between the walk and the seated pose in both
  directions. `wave` (2 frames, front only; standing and seated at front seats, D193) is drawn and ships with emote reactions (SIM-090), not here (D135).
- [ ] Later candidate, outside VIS: hand props for statuses (PRE-10 is icon-only, D156; display-only, D78) would use the hand slot of VIS-01.

**VIS-03 Character art** (phase 2; D136, D138)
- [ ] MetroCity (JIK-A-4, CC0, checked 2026-12-03; sheets in `assets/art/sources/metrocity/`) is the base. Its stand
  and walk frames, hair, outfits and shadow are cut by `assets/art/sprite-map.json` and packed by `pnpm sprites:pack`.
  Recuts: the head is cut out of the body sheet; outfits are split into top and pants, or kept as one `outfit` item
  covering both; the 2.0 uniform hats are cut into the headwear slot. Each layer's colours are mapped to the three
  index colours.
- [ ] Claude draws the missing frames in MetroCity's style: `sit` in 4 directions (`s`/`n` from the stand frame with
  the legs cut and the body lowered 3–4 px; `e`/`w` with bent legs), `type` arms, `blink`, side or back hair frames
  where missing, seated frames per outfit, and `trim` hair variants together with the first brimmed hat. Default tool:
  pixel grids in code; an Aseprite MCP may be tried if review finds the quality short. Ming reviews every sheet
  before it ships (D138).
- [ ] At least 6 built-in hair styles (today 3) (D136). Stored styles 1–3 map to three of them, so existing looks keep
  a style.
- [ ] Pants and shoes are their own layer from the start (D136).
- [ ] Before the first MetroCity sprite ships: its `assets/art/CREDITS.md` row (moved out of "checked, not used yet")
  and the in-app Credits entry "Character art: MetroCity by JIK-A-4 (jik-a-4.itch.io), CC0" (D45).
- [ ] Template sheet: a script generates one PNG per layer kind with the 32 × 32 grid, head-anchor and feet guides
  and one labelled cell per frame (labels outside the cells). Claude draws on it; Admin uploads reuse it (VIS-07).
  `docs/art/style-guide.md` §5 and §7 are updated to this frame set.
- [ ] The new head and hair replace today's pixel head wherever it already shows outside the map: chat avatar
  fallback (PRE-08), Online cards (PRE-06), the welcome card (PRE-02) and the POR-06 preview (D139).

**VIS-04 Furniture palette pass** (phase 1)
- [ ] Imersa and 2dPig sprites are recoloured to the style guide §3 palette so they read as one set with the
  characters (both licences allow modification, `CREDITS.md`). The 2dPig 16 px art keeps its 2× scale (no redraw). The
  recolour is done in the pack step or as exported PNGs (style guide §8b); no key changes. Ming reviews before and
  after.
- [ ] The remaining code-drawn furniture placeholders (rack server, phone, PC, whiteboard, ...): OQ-99.

**VIS-05 Living office** (phase 3)
- [ ] Furniture manifest entries may declare on/off states and animation frames (frame list, ms per frame); keys
  without them draw as today.
- [ ] On the check-in view map: a seat's monitor glows while its member is checked in (the PRE-06 "monitor on"),
  plants sway, mugs steam, and characters and furniture get soft contact shadows on the floor layer (style guide §4).
- [ ] Light follows the UTC+7 time of day (D35): a soft morning, day, evening and night tint over the room, computed
  in the browser from the clock (no data). Name tags, bubbles and seat-state overlays are drawn above the tint and keep
  their contrast.
- [ ] Performance: a busy room (8 walkers plus ambient animation) stays smooth. Ambient frames tick at 8 fps or less,
  the overlay canvas repaints only when a frame changes, and everything stops while the browser tab is hidden. Reduced
  motion: static frames; the tint stays (it is not motion).
- [ ] The layout editor canvas stays static (no ambient animation, no tint).
- [ ] Camera: zoom eases between the D88 steps and panning by buttons, keys or wheel eases; drag panning follows the
  pointer as today. Zoom range and steps are unchanged (D88, D91). Reduced motion: instant. Flying to a colleague
  stays SIM-091.

**VIS-06 Character options and wardrobe (Admin)** (phase 4; D136, D137; amends POR-06 and D71)
- [ ] An Admin has a "Characters" management page (clean UI kit, D52) with sections Colours, Hair styles and Items. Any
  member reads the org's options (the map needs them); only an Admin changes them. Every change is audited (SYS-03)
  and refused for any org but the token's (R6).
- [ ] **Colours.** Four lists: skin, hair, shirt, pants and shoes. The Admin adds a colour (name at most 40
  characters, unique within the list, case- and space-insensitive; colour input: OQ-97), renames, reorders, hides or
  shows it. The three tones are derived from the colour and previewed on a sample character.
- [ ] **Hair styles.** The built-in styles (VIS-03). The Admin chooses which are offered (hide/show), their names and
  order. Hair styles are not uploaded.
- [ ] **Items.** Slots: top, outfit (top + pants), headwear (with its hair mode), face (glasses and other face
  accessories) and, with VIS-08 (D208), pet (one fixed, never recolourable pet that follows the character). A starter set of bundled items (licence-checked, D45, or drawn by Claude) is seeded per org;
  Admin-uploaded items follow VIS-07. The Admin renames, reorders, hides or shows items. Hand-slot items come only with
  status hand props (later candidate, D156). Which member colour recolours an item: OQ-98.
- [ ] **Tết clothing** (D251). Five more bundled items, seeded in every org, visible, each priced 200 cookies (PTS-09):
  outfits "Red áo dài" (`ao-dai-red`), "Men's áo dài" (`ao-dai-men`) and "My colour áo dài" (`ao-dai-colour`, the tunic
  takes the member's shirt colour and the trousers their pants colour, OQ-98), and headwear "Khăn đóng" (`khan-dong`)
  and "Mấn" (`khan-man`), which keep the full hair. Any member may wear any of them. Independent of the Tết season
  switch (SHL-07). Drawn by Claude, reviewed by Ming (D138).
- [ ] **Seed.** An expand-only migration seeds, per org, one option per entry of today's ramps (skin 4, hair 6,
  shirt 7), the built-in hair styles, a starter pants and shoes list and the bundled items (visibility: OQ-100).
  Existing stored looks map to the seeded rows; nothing changes on any map and no Admin action is needed.
- [ ] **Hidden, never deleted** (as D107). Hiding removes an option or item from the member picker; members who
  already wear it keep it until they change their look, and maps keep drawing it. Hiding the last visible option of a
  colour list or of hair styles is refused (409 `last_option`).
- [ ] Every visible item is free to wear, except items the Admin prices in the shop (prices shown in cookies, D179) while points are on
  (PTS-09, D160): those are worn only after the member unlocks them. Colours and hair styles are never priced.
- [ ] **Look storage** (D143). The reference form lives in a new nullable column `members.pixel_look_v2` (jsonb):
  references to the org's option and item rows for skin, hair colour, hair style, shirt, pants and shoes, and the
  optional item slots `top`/`outfit`, `headwear` and `face` (and `pet`, VIS-08, D208). `members.pixel_look` (index form) and its check stay
  untouched, so the previous image keeps reading and writing it (R2 expand). Reads use `pixel_look_v2` when set,
  else map the index form to the seeded rows. A later contract migration copies remaining index looks into
  `pixel_look_v2` and drops `pixel_look` once no running image writes it. A reference to another org's row is
  refused (422 `not_allowed`, R6, R7); a reference to a hidden row still draws; an unknown reference draws the base
  layer.
- [ ] A member without a stored look gets a derived look (D71); how it is derived once options are configurable:
  OQ-96.

**VIS-07 Admin-uploaded wardrobe items** (phase 5; D137)
- [ ] **Template per slot.** The Admin downloads a PNG template for the slot (VIS-03 template: grid, head-anchor
  guides, one cell per frame, required cells marked). Required: headwear and face, one frame per direction `s`, `e`,
  `n` (`w` mirrored), plus the headwear's hair mode; top and outfit, every P1 body pose (stand, walk steps, sit,
  type) for `s`, `e`, `n`. Optional: `w` overrides and P2 frames.
- [ ] **Upload checks.** PNG only (no APNG: an `acTL` chunk is refused), exactly the template's size, transparent
  background, at most 64 KB; the header is checked on the server before any DB or Drive call. Every required cell must
  contain pixels: a missing required frame is refused with 422 `missing_frame` (naming the cells); an empty optional
  cell falls back to the base layer (VIS-01). A recolourable item must use the template's three index colours in the
  parts that take the member's colour (422 `no_index_colours`). Refusals are 422, never 401/403 (R7).
- [ ] **Preview before save.** The item is shown on a sample character in every direction and animation at 1× and 2×,
  from the local file, before it is uploaded.
- [ ] **Licence.** The Admin confirms they have the right to use the art (D45 applies to org uploads); without the
  confirmation the upload is refused (422 `licence_not_confirmed`). Who confirmed and when is stored and audited.
- [ ] **Storage.** As map item images (SIM-036.5): Google Drive, server-chosen file name, org-scoped, served behind
  the bearer with ETag and `private, no-cache`. The Admin can replace an item's sheet (same checks); open maps show it
  at the next layout load.
- [ ] Uploaded items belong to their org and are worn only there (D137); they are hidden, never deleted.

**VIS-08 Pets** (D208; Ming, 2026-12-16 brainstorm: "thêm tính năng trang bị thú cưng dắt theo, mua bằng cookie"; after
VIS-06 and PTS-09; amends VIS-06 slots, PTS-09 and POR-06)

*Problem.* Cookies have one sink, the wardrobe shop (PTS-09), and the check-in map has nothing that is about a member
other than their character. A small pet that follows its owner around the room and naps beside the desk gives members
something to save cookies for and makes the living office (VIS-05) warmer, without touching presence data (D78).

*Phase 1*
- [ ] **A pet is one wardrobe item.** A new optional wardrobe slot `pet` (VIS-06). Each pet is one fixed item, for
  example "Orange cat" or "Shiba"; there is no species chosen first and then customised, and pets wear no clothes
  (Ming: "Mỗi con là 1 item, không phải chó hay mèo là chủ thể và lựa quần áo"). A pet is never recolourable: no
  index colours, no member colour (Ming: "không cho chọn màu, chỉ chọn con pet, nó như 1 món hàng vậy không được
  custom chỉ có thể mua thêm con khác để thay đổi"). To change the look the member equips another pet.
- [ ] **Name.** The pet's displayed name is the item name, set and renamed by the Admin on Configurations → Characters
  like any item (VIS-06 name rules); members never name a pet (Ming: "Tên thú cưng như tên món đồ, do admin đặt như là
  giá vậy"). Where the name shows: OQ-255.
- [ ] **Starter set.** An expand-only migration (R2) widens the wardrobe slot list with `pet` and seeds, per org, 19
  bundled pets (names: OQ-256; default Orange cat, Black cat, Shiba, Corgi; Butterfly, Snake and Snowman added by D218; Chibi boy and Coat boy added by D223, D224; White snake added by D230; Chibi girl added by D234; Dress girl and Suit boy added by D235; Dino, Bell cat, Bear kid, Kung fu kid, Detective kid and Magician added by D237), visible, each priced 500 cookies (D208).
  Existing orgs and new orgs get the same set (as the VIS-06 seed). The Admin renames, reorders, hides, shows, reprices
  or clears the price (empty = free) like any item (PTS-09). Two releases (R2): today's
  image does not ignore `pet` rows (the wardrobe list fails) or a `pet` look key (the whole stored look is rejected),
  so a release that only tolerates unknown slots and look keys ships and is live in production before the migration
  that seeds pets or allows the `pet` key (architecture consult, 2026-12-16). Pets are seeded org data (R6); they are hidden, never
  deleted.
- [ ] **Buying.** A priced pet is unlocked through the existing PTS-09 Unlock flow (a `purchase` ledger row and a
  WardrobeUnlock in one transaction, the same refusals, final, owned forever, kept under "Owned" when hidden or
  repriced). While points are off every visible pet is free to wear (OQ-143). A member may own many pets.
- [ ] **Equipping.** One pet at a time, stored under the optional key `pet` of `members.pixel_look_v2` (VIS-06 look
  storage; empty = no pet). The look save checks it like any item: the org's own `pet`-slot item, visible or already
  worn (else 422 `not_allowed`), unlocked when priced while points are on (else 422 `item_locked`). Domain refusals
  only (R7); audited as a look change (SYS-03). Open maps show the new pet at the next layout load (POR-06).
- [ ] **Art.** Claude draws every pet in MetroCity style (pixel grids in code, as VIS-03); Ming reviews every sheet
  before it ships (D138); no AI pixel-art generators. Frame set: `walk` 4 directions (`w` mirrored from `e` unless
  overridden, VIS-01), `sit` and `sleep` (OQ-252); cell size and scale: OQ-251. Packed by `pnpm sprites:pack` (atlas +
  manifest); keys follow the VIS-01 pattern (`pet.<key>.walk.e.0`, `pet.<key>.sit.s`, `pet.<key>.sleep`). The pet
  layer has its own shadow. Credits are unchanged (Claude-drawn art needs no new entry).
- [ ] **Following on the check-in map.** The equipped pet of every character drawn on the check-in map (own and
  others', PRE-06, PRE-09) follows its owner one tile behind along the owner's PRE-07 / PRE-09 walk path at the same
  speed: on walk-in it enters behind the owner, on walk-out it leaves behind the owner, and on a free move it walks the
  owner's path one tile behind. The pet's position is computed in each browser from the owner's drawn path and the
  room's saved layout only: no server call, no position sync, nothing stored, no audit (display-only, D78; PRE-09
  shared positions are unchanged). Pets do not block anyone and may overlap characters and each other.
  Exception (GAM-11, D236): during a pet battle the two fighters' pets, a Butterfly too, are drawn on the arena on every
  map surface that would show them, then return to their owners.
  The Butterfly flies instead (D221): on the check-in map it never walks behind its owner; it circles around the top of
  its owner's head (seated, standing or walking) with its wings flapping and its shadow on the floor below it.
- [ ] **Resting.** When the owner stands still, the pet sits on the tile behind them. When the owner sits (own seat, a
  public chair or sofa sit spot), the pet sits on a free tile beside the chair, or overlaps the chair's tile when none
  is free (rule: OQ-253). If the owner stays seated for a while (delay: OQ-254) the pet plays `sleep` with a
  code-drawn "zzz" overlay (VIS-01 overlays); it wakes when the owner stands. At a desk-only seat the pet rests beside
  the standing spot by the same rule. On a scene's standing spot the pet sits at its owner's feet (PRE-17). The Butterfly does not rest on a tile and never sleeps (D221): it keeps circling
  above its owner's head, takes no OQ-253 tile (other pets may use one it used to hold) and shows no "zzz".
- [ ] **Drawing.** Pets are depth-sorted with characters and furniture by tile row (PRE-09 drawing); name tags,
  bubbles, seat-state overlays and the VIS-05 tint stay above. The Butterfly flies on a flat ellipse around the top of its owner's head, below the name
  tag's line, passing in front of the head on the near half and behind it on the far half; one lap takes about 4 s, its
  position and wing frame step with the ambient clock, and its phase comes from the owner so every viewer sees the same
  circle (D221). Pets are decorative: not focusable, not clickable (a
  click on a pet's tile acts as a click on that tile), not announced by the map's live region. Performance: one extra
  small sprite per character; a busy room stays within the VIS-05 bar (8 walkers, their pets and ambient animation),
  pet frames tick with the ambient clock (8 fps or less) and stop while the tab is hidden.
- [ ] **Reduced motion.** The pet shows its static `sit` frame at its resting tile and jumps with its owner; no walk
  or sleep animation and no "zzz". The Butterfly shows one still frame (wings open) on top of its owner's head, no
  circling and no flapping, with its shadow below (D221).
- [ ] **Room maps.** On room maps that show present members (PRE-06), a present member's pet sits beside their seat
  by the OQ-253 rule; no follow animation outside the check-in view. Exception (D221): a present member's Butterfly circles above their
  head on room maps too. The layout editor shows no pets (static, VIS-05).
- [ ] **Picker and shop.** The POR-06 picker has a **Pet** section: "No pet" plus every visible pet with its name,
  price and Unlock action (PTS-09), and owned pets under "Owned". (D215: the Unlock action is the locked pet's card.) The preview shows the pet beside the character in
  `s`, `e` and `n` (`walk`, `sit`, `sleep`). The Characters page Items section lists pets in their own slot group with
  a preview (no recolour). Pets are not in management screens (D52); Online cards and chat avatars: OQ-255.
- [ ] **Not uploadable in phase 1.** The VIS-07 upload refuses slot `pet` (422, as any slot without a template) until
  phase 2 (GAME-043).
- [ ] Unit tests cover the follow-one-tile-behind maths, the resting-tile rule (free tile order, overlap fallback,
  deterministic for every viewer), the sleep timer, reduced motion and the look validation of `pet` (another org's
  item, wrong slot, locked priced pet, hidden but worn).

*Phase 2* (Ming, 2026-12-16: "ok"; each a later ticket, not built with phase 1)
- [ ] **Hearts.** Clicking or tapping a pet on the check-in map shows a short code-drawn hearts overlay above it,
  display-only, local or shared (to decide when ticketed); keyboard reach and reduced motion as PRE-11.
- [ ] **Admin-uploaded pets.** A VIS-07-style template for slot `pet` (the phase 1 frame set and cell), with the VIS-07
  checks (PNG only, exact size, required cells, 64 KB, licence confirmation, Drive storage), no index colours (pets are
  never recolourable). Template (GAME-043): 16 px cells in a 4 × 4 grid on a 32 px pitch, a 128 × 128 px sheet (rows:
  `walk` `s`, `e`, `n` frames 0–3, then `sit.s`, `sit.e`, `sit.n`, `sleep`), feet guide at the bottom centre, all 16
  cells required, no `w` column. A pet sheet with index colours is refused with 422 `index_colours_not_allowed`
  (naming the cells). The starter pets cannot have their sheet replaced.

### PTS — Points, shown as Cookies (tích điểm)

**Status: shaped with Ming, 2026-12-08 (D160–D166); open points OQ-136 to OQ-151 answered with their defaults (D167).** Moves "Points,
unlocks, shop and rankings" out of §10 (D140, D141 refined by D161). 2026-12-10: the currency is shown to people as
**Cookies** (D179, PTS-11; display only, details OQ-186 to OQ-189), and the first check-in rule is added beside the
early check-in rule (D180, PTS-04; details OQ-190 to OQ-193). 2026-12-11: a member-facing **Cookie rules** page is
added from Ming's idea (PTS-13, D185; details OQ-205 to OQ-211), and a **cookie celebration** pop-up when a member
has just been credited cookies (PTS-14, Ming 2026-12-11: design B, marker in the browser; details OQ-212 to OQ-215).
2026-12-16: cookies get a third sink, the
**SiLoteri** lottery (GAM, D210); its ledger sources are excluded from earned totals and the ranking (PTS-01, PTS-08).
2026-12-23: members may stake cookies against each other in **pet battles** (GAM-08 to GAM-12, D236).
2026-12-17: an Admin **bulk grant** from the Members page (PTS-15, D217; moves "seasonal gifts" out of §10), and every
manual grant is shown to its recipient as given by **the system**, never by the granter's name (D217, PTS-03).
In this section "points" is the code and data name; every screen and notification says cookies.

*Problem.* Company tasks that keep the office running (returning devices on time, keeping a profile complete, joining
a survey, helping a colleague) are invisible and unrewarded, so they slip. PTS rewards them with points in a light,
game-style way that fits the pixel office: members earn points, unlock wardrobe items with them and see friendly
cookie boards inside their org.

*Goal and success signal.* More members doing company tasks on their own. Signals Ming can check by hand after a
month with the feature on: share of devices returned on or before expiry, share of members with a complete profile,
mission completion per mission, kudos sent per week. No new analytics screen is built for this (§9).

*Constraints for every PTS requirement.*
- **Points rule (next to R6; D161).** Points data is org data: every ledger, settings, mission, claim, kudos and
  unlock row has `org_id`, and every read and write is scoped by the verified token's `org` claim (R6). Spend balance
  and ranking are per org. The only cross-org view is the account's own total across its orgs (PTS-08), which the
  browser adds up from per-org calls made with each org's own token; no server query reads or sums points across
  orgs, and an Admin never sees cross-org totals.
- Points are never bought with money, never turned into money and never sold between members (kudos come from a
  free budget, not from the sender's balance). Cookies pass between members in three ways only, all inside one org: a
  cookie gift (PTS-16, D233), where a member gives cookies from their own balance, the pot of a pet battle (GAM-10,
  D236), where both fighters stake the same amount and the winner takes both stakes, and a xì dách round (GAM-15, D254),
  where the banker and each player win from or lose to each other. A music skip fee (PTS-12) goes to nobody; the skipped
  owner's refund comes from their own payment, so a skip moves no cookies between members.
- Points are never used for performance evaluation: not on the Dashboard (DSH), not in any export (DSH-02), not in
  reports. The UI says so on the Points page and on the Admin settings page.
- Append-only ledger (§4 PointsLedger): no balance column; corrections are negative `reversal` rows; spend balance =
  sum of all rows; earned = sum of every row except spends and their refunds (`purchase`, the PTS-12 music rows,
  Ming 2026-12-10, and `gift_sent`, PTS-16) and the SiLoteri rows (`lottery_ticket`, `lottery_prize`, which under D219 also carries the 2-digit prize, OQ-297; GAM-03, OQ-272) and the pet battle rows (`battle_stake`, `battle_payout`, `battle_refund`; GAM-12, OQ-352) and the xì dách rows (`xidach_hold`, `xidach_return`; GAM-17): luck
  never counts as earned and never moves the ranking. The tug-of-war rows (`tug_play`, `tug_reward`; GAM-22) are not earned either. The event hold rows (`event_hold`, `event_return`; D242) are not
  earned either.
- Auth refusals only from the auth wrapper; domain refusals 409/422 (R7). Every write that pays or spends runs in one
  transaction with its domain change, and every paying event is idempotent through unique (org, member, source, ref),
  so an `apiFetch` re-send never pays twice.
- Management screens use the clean UI kit (D52); the member Points tab, missions and ranking may use the pixel
  character head (VIS-03). Copy in `src/ui/copy/points.ts` (D36).
- **Display name (D179).** People see the currency as **Cookie / Cookies** with a pixel cookie icon (PTS-11). Code,
  API routes and fields, error codes (`points_off`, `not_enough_points`, ...), URLs (`?tab=points`), DB tables and
  columns, ledger sources and audit actions keep the name `points`: no migration and no API change come from the
  rename.
- Super-admin grant accounts (D86) have no member row: they configure and grant as Admin but never earn, spend or rank.

*Phases.* P1: PTS-01 to PTS-05. P2: PTS-06. P3: PTS-07. P4: PTS-08. P5: PTS-09. PTS-10 applies to every phase.
PTS-11 (cookie display name) and the PTS-04 first check-in rule (D180) come after P5 (after SIM-176 and SIM-177).
PTS-12 (music costs, Ming 2026-12-10) comes after the first check-in rule schema (both extend the ledger sources and
the settings row) and needs PRE-15. PTS-13 (Cookie rules page, D185) comes after PTS-12 and its refund
work (SIM-196.1), so the page describes the refund rules that actually run. PTS-14 (cookie celebration) is UI only
and needs PTS-11 (cookie sprite and wording), the BUG-023 What's new pop-up (style and ordering) and the BUG-024
header balance; it does not depend on PTS-13. PTS-15 (bulk grant, D217) needs PTS-03 and the Members page (MEM-01);
the D217 sender label (PTS-03) is copy and API shape only and can ship before it.

**PTS-01 Points ledger** (P1; D160, D161)
- [ ] A new append-only table holds every point movement (§4 PointsLedger). The DB refuses `amount = 0`, an unknown
  source, a `reversal` without `reverses`, and a second row with the same (org, member, source, ref) for every source.
  Updates and deletes are refused (no API path; a DB rule or trigger as the plan chooses).
- [ ] Human-started writes (grant, reversal, kudos, mission claim decision, purchase) carry a request id generated by
  the browser (UUID) and stored as the row's `ref`. A repeat with the same id (the `apiFetch` re-send after 401/403,
  a double click) writes nothing new and returns the first result (D168).
- [ ] Balances are computed on read: spend balance (all rows), earned this month and earned all time (all rows except
  `purchase`, the PTS-12 music spend and refund rows, `gift_sent`, the GAM-03 SiLoteri rows, the GAM-12 pet battle rows, the
  GAM-17 xì dách rows, the GAM-22 tug-of-war rows and the D242 event hold rows), inside the token's org only. A reversal counts in the month of the row it reverses (OQ-149).
- [ ] Every paying or spending path writes its ledger row in the same transaction as its domain change (SYS-02).
  Spending locks the member's row so two parallel purchases cannot overspend.
- [ ] Unit tests cover the balance and month sums, the reversal month rule and the idempotency key per source.

**PTS-02 Org switch and settings (Admin)** (P1; D162, D163, D164, D166)
- [ ] Configurations → **Cookies** (SHL-05; label OQ-186) is an Admin page: an on/off switch (default **off**; no row = off), each
  auto rule (PTS-04, including the first check-in rule of D180 next to the early one) with its own on/off and points, the early check-in cutoff time (UTC+7, default 09:00), kudos
  points (default 5), kudos weekly budget (default 3), kudos pair limit (OQ-137), and the Manager limits (OQ-136).
  Rule points and kudos points are whole numbers 1–1000; out-of-range values are refused (422). The **limit settings**
  (kudos weekly budget, kudos pair limit, Manager per-grant cap, Manager weekly budget, Admin per-grant cap) have no fixed
  maximum (D209): whole numbers from their lower bound (weekly budget 0, Manager budget 0, the rest 1) up to the database
  `integer` ceiling 2,147,483,647, with the rules Manager cap ≤ Admin cap and Manager cap ≤ Manager budget (when the
  budget is not 0); anything else is refused (422). A **Music** group sets the three
  music prices of PTS-12 (upload 1, queue 1, skip 2 by default; whole numbers 0–1000, 0 = free; Ming 2026-12-10).
  An **Event** switch, **Show the event ranking** (default off, D241), swaps the ranking boards for the PTS-08 event
  boards; any member may read it. While it is on no new xì dách round opens (GAM-13) and, by default, no new
  tug-of-war play starts (GAM-18, OQ-379).
- [ ] **Event hold** (D242): an Admin sets every positive balance in the org to 0 with one ledger row per member and
  later returns exactly those amounts, once. One hold is open at a time. Admins and inactive members are included.
  Refused while cookies are off; starting one is also refused during a xì dách round (GAM-17). No notification; one audit row per action with the member count only.
- [ ] Turning points **off** stops every earning and spending path (409 `points_off`), hides every points control
  for every tier and keeps all data; turning it back on resumes without back-fill (OQ-140, OQ-143).
- [ ] Every settings change writes one audit row with old and new values (SYS-03). Any member may read whether points
  are on and the public values (rule points, kudos budget); only an Admin changes them (SYS-01).

**PTS-03 Manual grants and reversals** (P1; D163)
- [ ] A Manager+ grants points to an active member of the org with a required reason (1–200 code points, NFC). A
  member never grants to themselves (422 `self_grant`).
- [ ] A Manager's grant must stay within the Admin-set per-grant cap and the Manager's weekly budget (grants plus
  mission approvals, PTS-06, counted per UTC+7 ISO week, Monday to Sunday, a reversal does not refund; D209); above it
  the grant is refused with 422 `grant_limit` (`limit` `weekly`) and the remaining budget. Admin grants have their own
  per-grant cap and no weekly budget (OQ-136).
- [ ] Grants are whole positive numbers. Taking points away is done only by an Admin **reversing** one ledger row
  (whole row, reason required), which writes a negative `reversal` row; purchases are never reversed (music spends
  and refunds: OQ-204; SiLoteri rows: OQ-273, default never; pet battle rows: never, GAM-12; xì dách rows: never, GAM-17; tug-of-war rows: never, GAM-22; event hold rows: never,
  D242) and a reversal
  may leave the spend balance below zero (OQ-149).
- [ ] Each grant and reversal writes an audit row (SYS-03) and notifies the member (NTF-01, OQ-142).
- [ ] **Sender shown as the system** (D217, Ming 2026-12-17: "Hệ thống đã tặng" instead of the granter's name; every
  grant, single and bulk (PTS-15), Admin and Manager). Wherever the recipient sees a grant (the NTF-01 notification, their
  own Cookies history, PTS-05, and the PTS-14 celebration) it reads as given by the system: "The system gave you 5
  cookies" with the reason, and "From the system" in the history. The member's own history API carries no granter
  name or id for `grant` rows (OQ-295). The real actor is unchanged everywhere else: the ledger row, the audit row
  (SYS-03), the Admin's view of a member's history and a Manager's list of their own grants (PTS-05, OQ-144). The
  Manager per-grant cap and weekly budget (D209) are unchanged. Mission approvals and kudos keep their wording (OQ-294).

**PTS-04 Auto rules** (P1; D160, D164; first check-in rule D180)
- [ ] **First check-in** (D180, Ming 2026-12-10: "tách 2 rule riêng để biết có checkin là được và sớm thì được thêm
  cookie"; details OQ-190 to OQ-193, answered with these defaults, D181): the first check-in of a UTC+7 work date earns the
  rule's points whatever the time, source `checkin`, ref = work date. It is its own rule with its own on/off and
  points (default off for every org, 2 points when turned on, OQ-190). An early first check-in writes this row **and**
  the early row below: two ledger rows, one per rule, each reversible on its own (OQ-191). Self and provider check-ins
  both count; a reopen or a later check-in the same day never pays; turning the rule on pays no past days
  (OQ-192). The same privacy rule as the early rule applies: the row stores only the work date, the API never returns
  the check-in time with points data, and no list shows who checked in (OQ-193). Needs a forward-only expand
  migration (R2): the `checkin` ledger source and the rule's on/off and points settings columns.
- [ ] **Early first check-in** (D164, amends D78; with D180 it is the bonus on top of the first check-in rule and pays
  on its own even when the first check-in rule is off): the first check-in of a UTC+7 work date (D35) whose server time is
  before the org's cutoff earns the rule's points, source `checkin_early`, ref = work date. Self and provider
  check-ins both count (PRE-04, OQ-146). A reopen the same day (D81) or a later check-in never pays. Honour system: no
  location proof; the copy says so. The ledger row stores only the work date: the API never returns the check-in time
  with points data, and no points view lets a Manager or Admin see a member's arrival time.
- [ ] **Device returned on time**: when an Admin confirms a return to the org inventory (DEV-09) that the holder
  started on or before the expiry date in force at that moment (an approved extension counts, OQ-139), the holder
  earns the rule's points, source `device_return_on_time`, ref = handoff id. A device with no expiry date, an Admin
  direct take-back and a transfer earn nothing.
- [ ] **Profile complete**: the first time the member's profile meets the definition of OQ-138 while points are on
  (checked on every own profile save and on opening My Portal), the member earns the rule's points once, source
  `profile_complete`, ref `profile`. Removing a part later takes nothing back.
- [ ] Each rule pays only while points and that rule are on, only to an active member, and at most once per event
  (PTS-01 key). Auto credits notify nobody and are not audited (SYS-03 exception, OQ-147).

**PTS-05 My Portal → Cookies** (P1; POR-01; tab label "Cookies" since D179)
- [ ] A cookie card at the top of the tab: spend balance, earned this month and a line
  "Cookies are for fun and are never used to evaluate your work" (D179; plus the OQ-188 line). Under the card
  (PTS-13, D188) sit two equal shortcut cards: **Cookie ranking** ("Richest and top of the week", pixel trophy) and **Cookie
  rules** ("How to earn and spend", cookie sprite); they replace the former "Monthly ranking" text link (the monthly ranking itself was replaced by D226).
- [ ] History, newest first, paged: date (UTC+7; `checkin` and `checkin_early` rows show the work date only), cookies (+/−), source
  label, reason, and who granted (for missions and kudos; a grant reads "From the system", D217; never who skipped,
  for a PTS-12 refund). Every tier
  sees only their own history. SiLoteri rows (GAM-03) read "SiLoteri ticket 472 · draw #12", "SiLoteri prize · draw
  #12"; under D219 the prize row names its parts from the ticket rows: "SiLoteri prize · draw #12 (jackpot 1,234 + 2
  digits × 3 tickets 300)" or "SiLoteri prize · draw #12 (2 digits × 3 tickets)" (OQ-297). Pet battle rows name the
  opponent (GAM-12 *History*), xì dách rows the banker or the players (GAM-17 *History*), and
  tug-of-war rows the machine's opponent (GAM-22 *History*).
- [ ] While SiLoteri is on (GAM-01), or the member has tickets in a draw still pending after it was switched off,
  the tab shows a read-only SiLoteri section (GAM-05; Ming 2026-12-16: "chỉ xem"):
  no buying there.
- [ ] An Admin opens any member's points history and balance in their org (on the Members page: the
  row's Cookies button, or the member's name, SIM-277) and reverses a row there (PTS-03). A Manager sees only the grants and mission approvals they made (OQ-144).
- [ ] **Leave out of Top Hoa Hậu** (D253): in that dialog an Admin switches a member off both Top Hoa Hậu boards, for
  example after cheating, or back on. It stays until an Admin changes it. The member is not notified; no cookies change.
  One audit row per change (SYS-03). Only Admins can read or change it.
- [ ] A Manager+ grants from the member page (or member card) with a dialog showing their remaining weekly budget ("Remaining this week").
- [ ] Keyboard-operable, screen-reader labelled, works at 390 px.
- [ ] The spend balance also shows in the app header (SHL-01), linking here.
- [ ] New credits in this history are celebrated once per browser with the PTS-14 pop-up, whose **See history** link
  opens this tab; the history itself is unchanged by it.

**PTS-06 Missions** (P2; D163, D165)
- [ ] A Manager+ creates a mission: title (1–100), description (≤ 1,000), optional external link (`https` only, e.g. a
  survey form; simap has no in-app survey), reward points (within the creator's per-grant cap; shown as "Reward: N
  cookies", D179), optional max
  claimants and due date. The creator edits or closes it; missions are never deleted. Creating, editing and closing
  are audited.
- [ ] Every active member sees open missions in a Missions list (nav entry while points are on) and their own claims.
  The member opens the link (new tab, `rel="noopener noreferrer"`), then clicks **Done**, which creates one pending
  claim (one per member per mission; the creator cannot claim their own mission; a full or closed mission or one past
  its due date refuses with 409 `mission_closed`). The member may withdraw a pending claim. simap never checks the
  external site.
- [ ] The creator (or any Admin) sees pending claims per mission and approves or rejects them in bulk (select several,
  one optional note); each approval writes one `mission` ledger row (ref = claim id) and counts against the approver's
  Manager weekly budget (PTS-03, D209); a claim over the budget is skipped with a reason, the rest apply (DEV-14 pattern).
  Claims stay decidable after the mission closes.
- [ ] The Missions list shows the creator a count of claims waiting for them; no NTF-01 per claim (OQ-142).

**PTS-07 Kudos** (P3; D166)
- [ ] An active member sends a cookie (**Send a cookie**; the action was "Thanks" until D179, Ming 2026-12-10; the
  code name stays `kudos`; wording of amount and budget per OQ-187) to another active member of the org with a required reason (1–200 code
  points, NFC), from the member card, the Online card (PRE-06), the seat detail of an occupied seat (SEA-05) and a
  chat message's author menu (PRE-08). The recipient earns the org's kudos points (source `kudos`); the sender's
  balance does not change.
- [ ] A sender has the org's weekly budget (default 3 per UTC+7 week, Monday to Sunday); the dialog shows what is left.
  Over budget: 422 `kudos_budget`. Self-kudos: 422 `self_kudos` (and a DB check).
- [ ] Anti ping-pong: two members may exchange at most the pair limit of kudos, both directions counted together, per UTC+7 ISO week, the same week as the sender's weekly budget (OQ-137, amended D209); above it: 422 `kudos_pair_limit`.
- [ ] Kudos are visible to the sender, the recipient (with reason, in their history) and Admins in the member's
  history; there is no public kudos feed (OQ-145). The recipient is notified (NTF-01).

**PTS-08 Cookie boards and own cross-org total** (P4; D141, D161, D226)
- [ ] A Ranking view (from the Points tab and the Missions list) shows three boards, inside the token's org only
  (D226, Ming: "cập nhật bảng xếp hạng (bỏ bảng xếp hạng month hiện tại)"; it replaces the monthly ranking, OQ-151
  superseded). Each board lists the top 10 and the viewer's own rank and cookies even outside the top 10. Rows: rank,
  avatar (the profile photo, POR-05, or the pixel head when there is none, D227), display name, cookies (D179). The week is Monday 00:00 to Sunday 24:00 Asia/Ho_Chi_Minh (UTC+7), the
  current week only; there is no previous-week view.
  - **Top đại gia** (richest): the current cookie balance, the same value as the member's own balance (PTS-01).
  - **Top Hoa Hậu** (top earners): cookies given to the member by other members in the current week (D226, Ming
    2026-12-18): `kudos` (Thanks) rows received, whose giver is always another member (`kudos_not_self_check`). No
    other source counts (check-in, missions, grants, device and profile rows, and every spend, refund and SiLoteri row
    are left out); a reversal of a `kudos` row counts in the week of the row it reverses (OQ-149). Cookie gifts
    received (`gift_received`, PTS-16, D233) count too: their giver is always another member. A pet battle pot does
    not count (GAM-12, OQ-352), nor do xì dách winnings (GAM-17) or tug-of-war rewards (GAM-22).
  - **Kẻ hủy diệt cookie** (top spenders): cookies spent in the current week minus `music_refund` rows of the week
    (spends: `purchase`, music upload, queue and skip, SiLoteri tickets, cookie gifts sent `gift_sent`, PTS-16, D233).
    Tug-of-war fees count too (GAM-22, OQ-380). A SiLoteri prize or a tug-of-war reward is not subtracted. Pet battle stakes, payouts and refunds do not count (GAM-12, OQ-352), nor
    do xì dách rows (GAM-17).
  - The three titles keep these Vietnamese names, each with an English subtitle (D226 exception to D36).
- [ ] **Event boards** (D241): while the Admin's event switch (PTS-02) is on, the Ranking view shows only two boards
  instead of the three above. **Top đại gia**: the current cookie balance, exactly like the normal board, with no
  start date (D252; it was every cookie earned since the start). An event hold (D242) sets it to 0 until the return.
  **Top Hoa Hậu**: `kudos` and `gift_received` since the start. The start is fixed, 2026-12-24 00:00 UTC+7, with no
  weekly reset and no end date; a reversal counts at the time of the row it reverses. The common rules below are unchanged. Switching the event off brings the three boards
  back; switching changes no cookie data.
- [ ] Common rules: ties share a rank and are ordered by display name. Members with 0 or less on a board, deactivated
  members, members who left or are leaving, super-admin accounts and Admins (`members.tier = admin`, D187, on every
  board) are not listed; an Admin or super-admin viewer sees the lists without an own-rank row. A member not listed
  sees "Not ranked yet". A member an Admin left out (PTS-05, D253) is treated the same on both Top Hoa Hậu boards,
  weekly and event, and stays on the others.
- [ ] Every member of the org sees the boards while points are on. They are never exported or shown on the Dashboard.
- [ ] **Own total across orgs** (D161): the Cookies tab can show "All my orgs: N cookies earned", the sum of the account's own
  earned totals in each org it belongs to where points are on. The browser lists the orgs (AUT-06), gets a token per
  org and calls each org's own-balance endpoint; nothing is summed on the server and no other person sees it
  (OQ-148).

**PTS-09 Wardrobe shop** (P5; D160; needs VIS-06)
- [ ] On Configurations → Characters (VIS-06) an Admin sets or clears a price on any wardrobe item (whole points
  1–10,000, shown in cookies, D179; empty = free). Price changes are audited and never affect existing unlocks.
- [ ] In the POR-06 picker, a priced item the member has not unlocked shows its price and an **Unlock** action; it
  is enabled only when the spend balance covers the price. Unlocking writes a `purchase` ledger row (−price, ref =
  item id) and a WardrobeUnlock in one transaction (422 `not_enough_points`, 409 `already_unlocked`, idempotent).
  Purchases are final. (D215: the Unlock action is the locked item's card; the confirm shows a short balance and stays disabled.)
- [ ] An unlocked item is kept forever: it stays in the member's picker under "Owned" even if the Admin hides it or
  changes its price later (as VIS-06 hidden items keep rendering).
- [ ] The server refuses a look that wears a priced item the member has not unlocked (422 `item_locked`), except an
  item the member already wore before it was priced (kept until they change it, like hidden items). While points are
  off every visible item is free to wear (OQ-143).
- [ ] (VIS-08, D208) Pets are wardrobe items in slot `pet` and go through this shop unchanged: the seeded pets start
  at 500 cookies each, the Admin changes or clears the price, and an unlocked pet is owned forever. No other shop
  rule changes.

**PTS-10 Privacy and fairness** (every phase; D160, D164)
- [ ] No points data in any export (DSH-02), on the Dashboard (DSH-01, DSH-03) or in an audit `meta` beyond ids and
  amounts. Points, kudos and ranking are never used for performance evaluation; the Points tab and the Admin page
  say so.
- [ ] Points never reveal arrival times or attendance: no list of who checked in (early or at all), no per-day check-in
  history, no streaks; the history shows a member their own `checkin` and `checkin_early` rows by date only, and an
  Admin sees them only inside one member's history for corrections. The D180 first check-in rule makes each paid day
  visible in that history and makes the ranking partly reward attendance; OQ-193 asks Ming to accept or limit this.
- [ ] Unit tests cover every limit (grant cap, weekly budget, kudos budget, pair limit, self rules) and the R6 points
  rule (another org's member, mission or ledger id answers 404).

**PTS-11 Cookies: display name and icon** (after P5, after SIM-176 / SIM-177; D179, Ming 2026-12-10: "ok đồng ý")
- [ ] Every member-facing text that names the currency says **cookie** (one) or **cookies** (other counts, including
  0 and negatives: "1 cookie", "0 cookies", "−3 cookies"): the My Portal tab **Cookies** (POR-01), the cookie card and
  history (PTS-05), grant and reversal dialogs (PTS-03), mission rewards (PTS-06), **Send a cookie** with its dialog,
  entry buttons and the sender's list (PTS-07), the ranking (PTS-08), shop prices, the Unlock action and its
  refusals (PTS-09), the fairness lines (PTS-10), notification text (NTF-01) and the user messages for API error codes.
  Admin-facing text (Configurations page, Admin member history) follows OQ-186.
- [ ] Only copy changes: all words live in `src/ui/copy/` (D36, mainly `points.ts`, `kudos.ts`, `missions.ts`,
  `ranking.ts`, `portal.ts`, `shell.ts`, `configurations.ts`, `notifications.ts`, `api.ts`). No route, field, error
  code, URL, table, column, ledger source or audit action is renamed; no migration (R2 not triggered).
- [ ] A pixel-art cookie icon is drawn to the sprite style guide (`docs/art/style-guide.md` §3 palette, §4 drawing
  rules, §8 / §8b files and sprite map), drawn by Claude and reviewed by Ming (D138), shown at integer scale with
  `image-rendering: pixelated`. It is decorative (empty `alt`, `aria-hidden`) and always sits next to the word or a
  number plus the word, never alone, so screen readers and colour-blind users get the text. The 🍪 emoji is not used
  in the UI. Placement and size per OQ-189.
- [ ] Browser-cookie confusion is handled per OQ-188; any privacy or sign-in text about browser storage never uses
  the word "cookie" for the currency and vice versa.
- [ ] Copy tests (Vitest) cover singular and plural for 1, 0, 2 and a negative amount.
- *Out of scope:* an Admin-configurable currency name or icon per org (§10).

**PTS-12 Music costs: upload, queue and skip in the lounge** (after the PTS-04 first check-in schema; needs PRE-15;
Ming 2026-12-10, cookies x music brainstorm; D182; details OQ-194 to OQ-204)

*Problem.* The lounge queue is strict FIFO with no member skip (PRE-15): one member can fill it with tracks nobody
else wants, and the only way out is an Admin. Cookies have only one sink today (the wardrobe shop, PTS-09). PTS-12
puts a small cookie price on taking the lounge's airtime and lets a checked-in member buy a skip, so the queue
self-regulates and cookies gain a second everyday use.

*Success signal* (checked by hand, no new analytics, §9): fewer Admin removes in lounges after a month with points
on; members still queue tracks (the price does not empty the lounge).

*Decided by Ming (2026-12-10):*
1. The PRE-15 "no member skip" rule is dropped: a member with an active check-in in the lounge may skip another
   member's playing item, paying cookies. Skipping one's own item is free. Admin remove (any item, the playing one
   included) stays free and unchanged.
2. The charge happens when the item is added to the queue, not when it starts playing.
3. The skip price is flat (default 2): no escalation, no cap on the number of skips.
4. The owner of a skipped item gets 50% of what they paid back (rounding and base: OQ-197).
5. Skips are anonymous: no screen shows the skipper's name to anyone; the skipper's own history shows their spend
   (ledger actor: OQ-202).
6. Uploading an MP3 from the lounge (which also queues it, one request, OQ-180) costs 2 cookies in total (upload
   price 1 + queue price 1). Picking a library track into the queue costs 1.
7. While the org has points off (D162), music stays free exactly as today (as wardrobe items are free, OQ-143).
8. The Admin sets the three prices on Configurations → Cookies (PTS-02): upload 1, queue 1, skip 2 by default; whole
   numbers 0–1000, 0 = free.

- [ ] **Prices.** Configurations → Cookies gets a Music group with the upload, queue and skip prices (defaults 1, 1,
  2; whole numbers 0–1000, 0 = free; out of range 422). Stored on the PointsSettings row (§4) by a forward-only expand
  migration (R2; OQ-199); an org with no settings row has points off, so music is free. Every change is audited with
  the other settings (PTS-02). Any member may read the prices (public values, PTS-02).
- [ ] **Charge on add** (decisions 2, 6). While points are on, a lounge add (PRE-15 *Add*) spends the queue price; a
  lounge upload (PRE-15 *Member upload*) spends the upload price and the queue price. A price of 0 writes no row (the
  ledger refuses `amount = 0`, PTS-01). The balance check comes after every other PRE-15 refusal and, for an upload,
  before any Drive or DB write; a short balance is 422 `not_enough_points` (as PTS-09). The spend row is written in
  one DB transaction that locks the member's row (PTS-01), with the library row for an upload; the in-memory queue
  change cannot join that transaction (OQ-160), so the order and the compensation on failure are OQ-194. The request
  carries a browser request id (D168): a re-send with the same id charges once and returns the first result; for an
  upload the id is looked up before the Drive write, so a re-send creates no second track. Each item remembers what
  was paid for its queue price, so refunds use the amount paid, not today's price (OQ-200).
- [ ] **Skip** (decisions 1, 3, 5). A member of any tier with an active check-in in the lounge room skips the playing
  item (PRE-15 *Member skip*). Own item: free, no ledger row, no refund (OQ-198). Another member's item: spends the
  skip price (flat, any number of times) and writes the owner's refund (below) in the same transaction. The request
  names the item id the member saw playing; when that item is no longer playing (it ended, someone else skipped it,
  an Admin removed it) the answer is 200 with nothing skipped and nothing charged, and two parallel skips of one item
  charge only the first (the queue is checked and advanced under one per-room lock; the ledger key also allows one
  skip row per member per item, OQ-199). Refusals: as PRE-15 *Add*, then 422 `not_enough_points`. An Admin removes
  instead of skipping (free, PRE-15 *Remove*).
- [ ] **Refund to the skipped owner** (decision 4): 50% of what the owner paid for that item, as a positive refund
  row for the owner, written in the skip's transaction; base and rounding per OQ-197 (default: 50% of the queue price
  paid, rounded up, so 1 back at the default price; nothing when they paid 0). The refund row's actor is `system`
  and its history label says "Your track was skipped" with the track title, never the skipper (OQ-202). Refunds for
  paid items that leave the queue without a member skip (Admin remove, track hidden or deleted, deactivation, room
  disabled or unmarked, day end, restart) are OQ-195 and OQ-196.
- [ ] **Not earnings.** Music spend and refund rows count in the spend balance but never in "earned this month",
  "earned all time", the own cross-org earned total or the ranking (PTS-01, PTS-08), like `purchase`. They never
  appear in exports, the Dashboard or audit `meta` beyond ids and amounts (PTS-10). Spends and refunds are not
  audited one by one (the ledger is the record; queue changes stay unaudited, OQ-164).
- [ ] **Points off** (decision 7): adding and uploading are free and write no row; the panel shows no prices or
  balance; whether a member may still skip is OQ-203 (default: own item yes, free; another's item no, 422
  `not_allowed`, as before PTS-12). Turning points on later charges nothing for items already queued.
- [ ] **UI** (OQ-201). "Add track" and "Upload MP3" show the price ("Add · 1 cookie", "Upload and queue · 2 cookies")
  and the balance, disabled with a reason when the balance is short. The playing item shows **Skip** to a member
  checked in there: "Skip (free)" on their own item, "Skip · 2 cookies" on another's, with a confirm step for the
  paid skip. Zero prices read "free". Words in `src/ui/copy/` (D36), cookie wording and icon per PTS-11; keyboard
  operable, screen-reader labelled, works at 390 px.
- [ ] **R6 and R7.** Every read and write is scoped by the token's `org` (R6, points rule D161); another org's room,
  item or track is 404. Auth codes only from the auth wrapper, before any ledger, Drive or queue change (R7); domain
  refusals 409/422 as listed. The jukebox (PRE-14, Admin-run) is unchanged and costs nothing.
- [ ] **Tests.** Unit tests cover price 0 (no row), default and changed prices, the refund rounding, the own-item
  free skip, the stale-item 200 no-op, two parallel skips charging once, request-id re-sends charging once, the
  earned and ranking sums excluding music rows, and the R6 rule (another org's item answers 404).
- *Out of scope:* escalating or capped skip prices (decision 3), paying the skip fee to the owner, an owner withdrawing
  their own pending item (OQ-157 unchanged), skip votes, prices on the jukebox, and a "who skipped" view for anyone.

**PTS-13 Cookie rules page** (2026-12-11 from Ming's idea: "tôi muốn có page dành cho các rule cookie đang
được set. có nút truy cập rule trên cookie"; after PTS-12 and SIM-196.1; decided D185, details OQ-205 to OQ-211)

*Problem.* The cookie rules live only on the Admin's Configurations → Cookies page. A member sees cookies arrive and
leave in their history but cannot see, in one place, what earns cookies in their org, how much, and what costs
cookies. Rules they cannot see do not change behaviour, which is the point of PTS (more members doing company tasks on
their own).

*Success signal* (checked by hand, no new analytics, §9): fewer "how do I get cookies" questions to Admins; the PTS
signals (on-time returns, complete profiles, missions, kudos) do not drop after rules change.

*Data.* No new endpoint and no schema change. The page reads what members may already read, all scoped by the token's
`org` (R6, points rule D161): the public points settings (`GET /api/points/settings`, PTS-02: on/off, each auto rule's
on/off and points, the early cutoff, kudos points, weekly budget and pair limit, the three music prices; the Manager
and Admin grant limits are left out, OQ-207), the open missions list (PTS-06) and the wardrobe item list with prices
(PTS-09). It reads no ledger row and shows no other member's data. Auth refusals come only from the auth wrapper
(R7); the page makes no write.

- [ ] **Access.** One page (route per OQ-209) for every active member of every tier while points are on in the token's
  org (OQ-205). While points are off the page is absent: no entry button, and the URL falls back as the Cookies tab
  does (POR-01). A super-admin grant account (D86) may open it read-only.
- [ ] **How to earn cookies.** One row per earning way, amount right-aligned in cookie wording (PTS-11, "+5 cookies"):
  - *First check-in* (PTS-04, D180): "Your first check-in of the day", amount, once per work date (UTC+7).
  - *Early check-in bonus* (PTS-04): "First check-in before HH:MM (UTC+7)", amount, "on top of the first check-in"
    when both are on; the honour-system line.
  - *Device returned on time* (PTS-04): "An Admin confirms your device return on or before its expiry date (an
    approved extension counts)", amount; "devices with no expiry date do not count".
  - *Profile complete* (PTS-04, OQ-138): "Once: change your display name, add a profile photo and save your
    character", amount, "one time only".
  - *Send a cookie* (PTS-07): "A colleague sends you a cookie", the kudos amount; "You can send N per week (Monday to
    Sunday); the same two people can exchange at most M per week"; sending costs the sender nothing.
  - *Missions* (PTS-06): "Do a mission and a Manager approves it", "reward set per mission", with the number of open
    missions and a link to the Missions page (OQ-211).
  - *Grants* (PTS-03): "A Manager or Admin can give cookies for help, with a reason" (no limits shown, OQ-207).
  Rules that are off follow OQ-206 (default: not listed). If no automatic rule is on, the section says so and still
  lists Send a cookie, missions and grants.
- [ ] **What costs cookies.** One row per spending way, price in cookie wording, "free" for 0 (PTS-12):
  - *Music lounge* (PTS-12, D182, D183): "Add a track to the lounge queue", queue price; "Upload an MP3 and queue it",
    upload + queue price; "Skip someone else's playing track", skip price; "Skip your own track: free". Refund lines:
    "If your track is skipped you get back half of what you paid to queue it, rounded up"; "If your track is removed
    before it plays (by an Admin, the track removed, the room closed, or the day ends) you get the queue price back";
    "The upload price is not refunded"; "A server restart clears the queue without a refund".
  - *Wardrobe shop* (PTS-09): "Unlock wardrobe items", the number of visible priced items (hidden items left out,
    VIS-06) and the lowest to highest price,
    "unlocks are permanent and final", with a link to the character picker (My Portal → Profile, POR-06) (OQ-211).
  - When every music price is 0 the music rows read "free"; when no wardrobe item is priced the row says "All
    wardrobe items are free".
  - *SiLoteri* (GAM-03, D210; OQ-276): while the lottery is on, "SiLoteri ticket at the kiosk", the ticket price, "a
    draw every 4 hours; match all 3 digits in any order to share the jackpot; match exactly 2 to win N cookies"
    (the 2-digit part only while the 2-digit prize is above 0, D219; the interval in the GAM-01 player wording, e.g.
    "every minute", "every 90 minutes", D222). Read from the public lottery settings (GAM-01).
  - *Pet battles* (GAM-12, D236): while battles are on, "Battle another member's pet at an arena: both stake the same,
    1 to N cookies, and the winner takes both stakes; a draw returns them", with the daily stake cap. Read from the
    public battle settings (GAM-08).
  - *Xì dách* (GAM-17, D255): while the game is on, one row with the text of GAM-17 *Cookie rules*. Read from the public
    xì dách setting (GAM-13).
  - *Tug-of-war* (GAM-22, D256): while the game is on, one row with the fee, the five rewards and how often they pay. Read
    from the public tug-of-war setting (GAM-18).
- [ ] **Fair play.** The page ends with the PTS-10 line ("Cookies are for fun and are never used to evaluate your
  work"), "Cookies cannot be bought, sold or turned into money" (the rows list cookie gifts, PTS-16, D233), and the
  OQ-188 browser-cookie note.
- [ ] **Fresh values.** Values are read when the page opens (no-store, as the settings route); an Admin change shows
  on the next open. No live update and no notification of rule changes.
- [ ] **Entry points** (OQ-208, D185 as amended by D188): one shared pair of shortcut cards, **Cookie ranking** (pixel
  trophy, "Richest and top of the week") and **Cookie rules** (cookie sprite, "How to earn and spend"), each a whole-card link
  (at least 64 px tall, keyboard focus ring), two columns on wide screens and stacked on a phone, under the cookie card
  in My Portal → Cookies (PTS-05) and under the heading of the Missions page; they replace the former "Monthly
  ranking" text link on both pages and are hidden while points are off. The header cookie balance (SHL-01, BUG-024)
  keeps linking to My Portal → Cookies. Mockup: `docs/art/mockups/cookie-entry-points.html`. The Missions nav item
  stays highlighted on `/missions/rules` and `/missions/ranking`.
- [ ] **UI.** Clean UI kit (D52); cookie icon per PTS-11 and OQ-189 (decorative, next to text). Words in
  `src/ui/copy/points.ts` or a new `src/ui/copy/cookie-rules.ts` (D36), including the singular/plural rule of PTS-11.
  Keyboard-operable, headings for each section, screen-reader labelled; works at 390 px per OQ-210.
- [ ] **Tests.** Unit tests (Vitest) for the pure function that turns public settings, open-mission count and item
  prices into rows: each rule on and off (OQ-206), cutoff formatting (UTC+7), price 0 shown as free, refund wording,
  singular and plural, no grant limits in the output, and the points-off case (no rows, page absent).
- *Out of scope:* per-member progress on the page (for example "profile complete: done"), the Manager/Admin grant
  limits (unless OQ-207 changes it), a rules changelog or notification when the Admin changes a value, Admin editing
  from this page, and any new API or migration.

**PTS-14 Cookie celebration** (2026-12-11 from Ming's idea; Ming chose design B and browser storage: "chọn B, lưu
trên trình duyệt, tạo ticket và mở PR"; after PTS-11, BUG-023 and BUG-024; details OQ-212 to OQ-215; mockup
`docs/art/mockups/cookie-celebration.html`, option B)

*Problem.* Cookies arrive silently: the header number changes (SHL-01) and a row appears in the history (PTS-05), and
most auto credits notify nobody (PTS-04, OQ-147). A reward nobody notices does not reinforce the behaviour PTS wants
(checking in, returning devices on time, helping colleagues). Ming's idea: when a member has just been credited
cookies, show it, e.g. "You got 5 cookies for check-in", "10 cookies for checking in before 09:00", "UserA sent you 3
cookies".

*Success signal* (checked by hand, no new analytics, §9): members mention or react to the celebration; the PTS
signals (first check-ins, on-time returns, kudos sent) do not drop; no reports of the pop-up getting in the way.

*Decided by Ming (2026-12-11):*
1. Design B of the mockup: a centred celebration pop-up in the pixel style of the NTF-02 "What's new" pop-up (D184),
   with a scene where cookies rain. Options A (corner toast) and C (bubble from the header balance) were not taken.
2. The "already celebrated up to" marker is stored in the browser (localStorage), per account and per org, not on the
   server. A member who uses two devices or browsers may see the same celebration on each; this is accepted.

*Data.* UI only: no new endpoint, no schema change, no migration. It uses reads the member already has, all scoped by
the token's `org` (R6, points rule D161): the own balance (`GET /api/points/me`, the BUG-024 header read), the own
history (`GET /api/points/me/history`, PTS-05, newest first, at most 50 rows per page) and the public settings
(`GET /api/points/settings`, PTS-02, for on/off and the early cutoff). It makes no write. A `checkin` or
`checkin_early` row carries only its work date (PTS-04, D180, OQ-193), so the pop-up never shows or implies a
check-in time; it shows only the member's own rows, to the member.

- [ ] **What is celebrated** (OQ-212). Only positive credits to the member in the token's org: first check-in and
  early check-in (`checkin`, `checkin_early`), device returned on time, profile complete (PTS-04), kudos (PTS-07),
  grants (PTS-03) and mission approvals (PTS-06). Never a debit or a correction: no `purchase`, no music spend, no
  `reversal`, and a credit that is already reversed when it is read is skipped. Music refunds per OQ-212 (default:
  not celebrated). A SiLoteri prize (`lottery_prize`, GAM-06, D210) is celebrated with the line "SiLoteri draw #12
  won +1,234"; a prize row holding 2-digit prizes (D219, OQ-297) with "SiLoteri draw #12: 2 digits × 3 tickets
  +300" (or "jackpot +1,234, 2 digits × 3 tickets +300"); SiLoteri tickets are not (OQ-266). Pet battle payouts and refunds are not (GAM-12, OQ-355), nor are xì dách rows (GAM-17) or tug-of-war rewards (GAM-22).
- [ ] **Marker** (decision 2). The browser keeps one marker per (account `sub`, org id) in localStorage: the id of
  the newest own history row already handled. It holds only that opaque id (no amounts, names or reasons) and
  survives sign-out (it is per account). Every row newer than the marker is handled once: celebrated if it qualifies,
  otherwise just passed over. The marker moves to the newest row read when the pop-up opens (OQ-215), and is moved
  without a pop-up when nothing qualifies. While localStorage cannot be read or written (private mode, blocked
  storage) the celebration never opens, so a member is never flooded. Copy and code call it browser storage, never a
  "cookie" (PTS-11, OQ-188).
- [ ] **First use.** With no marker yet for this account and org (first visit after the feature ships, a new device,
  cleared storage, a newly joined org), the marker is set to the newest own history row with no pop-up, so old history
  is never celebrated. With an empty history the marker stays empty and the first credit later is celebrated.
- [ ] **When it checks** (OQ-213). Only while points are on in the token's org (PTS-02) and for a member with a
  member row (a D86 super-admin grant account never earns, so it never sees it):
  - on provider mount (page load, sign-in, org switch), one history read;
  - on each page navigation, only when the header balance re-read (SHL-01, BUG-024) is higher than the value the tab
    last saw; a balance that did not rise causes no history read;
  - when the bell sees a new unread notification while the member stays on a page (the NTF-01 unread count rose on a
    stream signal, poll or focus refresh), the header balance is re-read once; the check runs only when that balance
    rose, like after a navigation. Any kind of notification triggers the re-read, because the unread count carries no
    kinds; a notification that brought no cookies causes no history read (BUG-026, D189). Credits that send no
    notification (provider check-in, device return, profile complete) stay on the next navigation or page load; there
    is no timer;
  - right after the member's own check-in succeeds (PRE check-in, PTS-04), the balance is re-read at once and the
    check runs as soon as the check-in control has closed, so the first check-in credit shows straight away. A
    check-in made for the member by someone else (provider check-in) is picked up on the next navigation or page load.
  A credit that arrives while the balance also drops (for example a check-in credit and a lounge spend between two
  navigations) is still found on the next check that runs, because the history read always starts from the marker.
- [ ] **When it opens** (OQ-213; reconciles NTF-02 / D184). It opens only in the visible tab, only when no modal
  dialog is open and focus is not in an editable field (input, textarea, select, contenteditable). A page navigation,
  a page load, the end of the member's own check-in and a new notification that brought cookies (BUG-026) are
  natural breaks, so unlike the NTF-02 pop-up it may open in an already open tab; for the notification trigger,
  "never in the middle of other work" rests on the dialog and editable-focus guards. When it is blocked it waits: it
  opens when the blocking dialog closes, or on the next navigation. **What's new goes first:** when the NTF-02 pop-up
  is due on the same page load, the celebration opens only after What's new is closed. It is not shown on the
  sign-in, sign-up, password-reset or org-picker screens.
- [ ] **Never stacked.** At most one celebration pop-up at a time, in one tab. Credits that arrive while it is open
  are not added to it and do not open a second one; they join the next celebration. Other tabs of the same browser do
  not open the same credits again, because the marker has moved (OQ-215).
- [ ] **Content** (design B; grouping and limits OQ-214). Title: the total of the celebrated credits, "+7 cookies!"
  ("+1 cookie!" for one; singular and plural per PTS-11). Below it one short line per reason, newest first:
  - an early first check-in pairs with its first check-in of the same work date into one line: "First check-in +2
    and before 09:00 +5" (cutoff from the public settings; "checked in early" when unknown); a lone row reads "First
    check-in +2" or "Checked in before 09:00 +5". When the work date is not today (UTC+7) the line names the date
    ("on 10 Dec"), never a time;
  - kudos: "Lan sent you 3 cookies" with the kudos reason quoted below in a muted style;
  - grant (single or bulk, any granter): "The system gave you 5 cookies" with its reason (D217; replaces "Minh gave
    you 5 cookies" and "An administrator gave you 5 cookies"); mission: "Mission approved +20" with the history label of
    PTS-05; device returned on time and profile complete: their PTS-05 history labels with the amount.
  More than four lines fold into "and N more" with a **See history** link to My Portal → Cookies (OQ-214). One button,
  **Yay!**, closes it; Esc and the "×" also close it; a backdrop click does nothing (as NTF-02). No auto-close timer.
- [ ] **Presentation.** A centred modal `<dialog>` over a dimmed page, cream card in the NTF-02 pixel style (D184):
  a scene band at the top where pixel cookies (the PTS-11 sprite `public/sprites/cookie.png`, integer scale,
  `image-rendering: pixelated`) fall for a few seconds behind a larger cookie that pops in, then the title, the reason
  lines and the pixel-green **Yay!** button. Scene images are decorative (empty `alt`, `aria-hidden`). It sits in the
  top layer above menus, toasts and the SHL-06 snow layer and fits 320 CSS px (reason lines scroll inside the card if
  needed). Tokens only; the dark theme keeps the contrast pairs.
- [ ] **Reduced motion and accessibility.** With `prefers-reduced-motion: reduce` there is no rain and no pop: the
  scene shows a still cookie. The dialog is modal, labelled by its title (a heading) and described by the reason
  lines; it is not an `alert`. The native focus trap applies; focus starts on **Yay!**; the "×" is a real button named
  "Close cookie celebration"; on close focus returns to the element focused before. Text meets 4.5:1 in light, dark
  and every season palette, reflows at 320 CSS px and 200 % zoom; keyboard-operable.
- [ ] **No effect on other features.** Opening or closing the celebration marks no NTF-01 notification read (kudos,
  grants and missions keep their bell items, NTF-01) and changes no NTF-02 close state. Points off: no check, no
  pop-up, the marker is kept.
- [ ] **UI and copy.** Words in a new `src/ui/copy/cookie-celebration.ts` (D36), cookie wording per PTS-11. The pop-up
  lives in `src/ui/**` and is driven from the signed-in shell provider and the check-in view (R1: no server import).
- [ ] **Tests.** Unit tests (Vitest) for the pure selection function: rows after the marker only, first use sets the
  marker with nothing to show, debits, reversals and reversed credits skipped, music refunds per OQ-212, the check-in
  pair merged by work date, totals, singular and plural, the four-line cap with "and N more", a marker missing from
  the page (OQ-214), and no time in any check-in line. A small test for the gate (dialog open or editable focus
  defers; What's new first).
- *Out of scope:* a server-side "celebrated" flag or cross-device sync (decision 2), celebrating debits or reversals,
  sounds, a member setting to turn the celebration off, celebrating for other members (no
  public feed, OQ-145), Admin configuration of the effect, and any new API or migration.

**PTS-15 Bulk grant (Admin)** (2026-12-17 from Ming's idea: "tôi muốn thêm bulk action cho member để tôi có thể tặng
grant cookie chung cho cả ORG"; decided D217, details OQ-291 to OQ-295; needs PTS-03 and MEM-01; moves "seasonal
gifts" out of §10)

*Problem.* An Admin who wants to give every member cookies at once (a seasonal gift, a thank-you after an office
move) has to open each member and grant one by one. PTS-15 grants one amount with one reason to many members in one
step.

*Success signal* (checked by hand, no new analytics, §9): an org-wide gift takes one action instead of one grant per
member.

- [ ] **Who.** Only an Admin (including the D86 super-admin grant) selects members on the Members page (MEM-01) and
  runs a bulk grant; a Manager or User gets 422 `not_allowed` and sees no selection checkboxes or bulk action bar.
  Managers keep single grants within their cap and weekly budget (PTS-03, D209). While points are off the action is
  hidden and the API answers 409 `points_off` (PTS-02).
- [ ] **Selecting.** The Admin either ticks members by row checkbox (at most 1,000 per action, as DEV-14) or uses
  **Select all**, which grants every active member of the org, whatever the list's filter or page; the server
  resolves "all" when it runs (OQ-293). Pending invitations, deactivated members and members who left or whose removal
  is pending are never selectable and are never part of "all" (MEM-01, OQ-141). Other Admins and Managers are included
  (OQ-292).
- [ ] **One amount, one reason.** A dialog takes one whole positive amount and one required reason (1–200 code points,
  NFC), and before confirming shows the recipient count and the total ("Give 5 cookies to 42 members, 210 cookies in
  total"). The amount must be within the Admin per-grant cap (PTS-03, OQ-136), checked per recipient, which with one
  amount means the whole request: above it 422 `grant_limit`, nothing written. Admin grants have no weekly budget.
- [ ] **Skip invalid members** (DEV-14 pattern). A selected member the grant cannot apply to is skipped with a reason:
  the granting Admin themselves (`self_grant`; with **Select all** they are simply left out), a member deactivated or
  removed since the list was loaded (`inactive`), an unknown id or another org's member (`not_found`, R6). Every other
  member is granted. The response lists the granted count and the skipped members (id, reason); the dialog shows
  them.
- [ ] **Writes.** Each recipient gets one ordinary `grant` ledger row (PTS-01), one audit row (SYS-03, meta carries the
  bulk request id) and one NTF-01 notification ("The system gave you N cookies" with the reason, D217), all in one
  transaction (SYS-02). The request carries one browser request id (UUID, D168) used as each row's `ref`; the
  (org, member, source, ref) key makes a re-send or double click write nothing new for members already granted, and
  they are reported as granted. Every query is org-scoped (R6); domain refusals are 409/422, never 401/403 (R7).
- [ ] **What recipients see.** As any grant (D217): "From the system" in the history, "The system gave you N cookies"
  in the notification and the PTS-14 celebration; never the granting Admin's name. Bulk grants count as earned and
  in the ranking like single grants (PTS-01, PTS-08; OQ-291).
- [ ] **UI and copy.** Clean UI kit (D52); selection bar "Give cookies (N)" and **Select all** "Give cookies to all
  active members (N)"; keyboard-operable, screen-reader labelled, works at 390 px. Words in `src/ui/copy/points.ts`
  (D36), cookie wording per PTS-11.
- [ ] **Tests.** Unit tests for the recipient filter and skip reasons (self, inactive, unknown, other org), the cap
  check, the 1,000 limit and the idempotent re-send; a DB integration test (`pnpm test:db`) for the one-transaction
  write of ledger, audit and notification rows.
- *Out of scope:* different amounts per member, scheduled or recurring gifts, bulk reversal, Manager bulk grants,
  selection by group or room (beyond the list's filter plus checkboxes), and a gift to several orgs at once (R6).

**PTS-16 Gift cookies to another member** (2026-12-21 from Ming's idea: "Cho phép user tặng cookie của mình cho user
khác"; decided D233; needs PTS-01, PTS-07 and NTF-01)

*Problem.* Kudos (PTS-07) come from a free weekly budget, so a member cannot share their own cookies with a colleague
(a thank-you bigger than one kudos, help to buy an item). PTS-16 lets a member give part of their own balance.

*Success signal* (checked by hand, no new analytics, §9): gifts sent per week.

- [ ] **Who and to whom.** Any active member (every tier) gives cookies to another active member of the same org.
  Giving to oneself: 422 `self_gift` (and a DB check). A recipient who is deactivated, left, has a pending removal, is
  a pending invitation or belongs to another org: 422 `not_found` (R6). While points are off the action is hidden and
  the API answers 409 `points_off` (PTS-02).
- [ ] **Amount.** A whole positive number. The only limit is the sender's balance (Ming 2026-12-21: no Admin switch, no
  weekly cap): more than the current spend balance is 422 `not_enough_points`, nothing written. Two gifts sent at the
  same time can never take the balance below 0 (the balance check and the write run under one per-member lock in one
  transaction, SYS-02).
- [ ] **Message.** Optional, 0–200 code points after NFC and trimming; empty is stored as no message.
- [ ] **Writes.** One CookieGift row (§4), one `gift_sent` ledger row for the sender (−amount) and one `gift_received`
  row for the recipient (+amount), both with ref = the browser request id (UUID, D168), one audit row (SYS-03) and one
  NTF-01 notification to the recipient ("<sender> gave you N cookies" with the message), all in one transaction. A
  re-send or double click writes nothing new and returns the first result. Every query is org-scoped (R6); domain
  refusals are 409/422, never 401/403 (R7).
- [ ] **Earned and boards** (Ming 2026-12-21: "tính cả"). `gift_received` counts as earned for the recipient
  (PTS-01) and in **Top Hoa Hậu**; `gift_sent` is a spend: not earned, and it counts in **Kẻ hủy diệt cookie**
  (PTS-08). Balances, and so **Top đại gia**, change on both sides.
- [ ] **What people see.** The sender's and the recipient's history show the gift with the other member's name and the
  message (unlike grants, D217, the giver is named). The recipient gets the NTF-01 notification and the PTS-14
  celebration. Admins see gifts in a member's history like kudos (OQ-145); there is no public gift feed.
- [ ] **UI and copy.** A **Gift cookies** action next to **Send a cookie** in the same places (member card, Online card,
  seat detail of an occupied seat, chat author menu; PTS-07) opens a dialog with the recipient, the amount (shows the
  sender's balance), the optional message and a confirmation ("Give 20 cookies to An?"). Clean UI kit (D52),
  keyboard-operable, screen-reader labelled, works at 390 px. Words in `src/ui/copy/points.ts` (D36), cookie wording
  per PTS-11. The Cookie rules page (PTS-13) mentions gifts.
- [ ] **Tests.** Unit tests for the validator (amount, message, self) and refusal order; DB integration tests
  (`pnpm test:db`) for the one-transaction write, the idempotent re-send, the balance check under two concurrent gifts
  and the board sums.
- *Out of scope:* gifts to several members at once, gifts across orgs (R6), scheduled gifts, taking a gift back by
  the sender (an Admin reversal, PTS-09, stays the only correction), Admin limits or a switch for gifts.

### GAM — Games (paid in cookies)

**Status: shaped with Ming, 2026-12-16 (D210); details OQ-257 to OQ-279 opened with PM defaults; OQ-258, OQ-263,
OQ-271 and OQ-274 answered the same day (D210, amended), plus a jackpot ceiling of 99,999,999; at batch approval OQ-257
and OQ-261 answered and OQ-267, OQ-270, OQ-272, OQ-273, OQ-277 accepted; the rest stay open. Rule change 2026-12-17
(D219): digits match in any order and a new fixed 2-digit prize; OQ-296 to OQ-304 opened with PM and architect defaults and accepted the same day (Ming: "Duyệt mặc định"). Custom draw
interval 2026-12-17 (D222): hours + minutes, 1 minute to 24 hours, counted from the enable moment; OQ-321 to OQ-327
opened with PM defaults and accepted the same day (Ming: "Duyệt mặc định D222"). Second game 2026-12-23 (D236): pet
battles, GAM-08 to GAM-12; OQ-343 to OQ-356 opened with PM defaults and accepted the same day. Third game
2026-12-29 (D254, D255): xì dách, GAM-13 to GAM-17; OQ-357 to OQ-376 answered or accepted the same day. Fourth game
2026-12-29 (D256, D257): the tug-of-war machine, GAM-18 to GAM-22; OQ-377 to OQ-388 accepted the same day.** A new feature area
for small games on the office map, paid in cookies (PTS). The first game is **SiLoteri**, a three-digit lottery with an
org-wide jackpot and one kiosk on the map; the second is **pet battles** at an arena on the map; the third is **xì dách**
at a card table on the map; the fourth is a **tug-of-war machine** for one member. The text up to GAM-07
is about SiLoteri unless it says otherwise. Game settings live on one Admin page, Configurations → **Gaming** (SHL-05).

*Problem.* Cookies pile up: PTS has few sinks (wardrobe shop, pets, lounge music) and nothing a member does together
with colleagues on the map at a fixed moment. Ming's idea (2026-12-16): a lottery "làm theo kiểu vietlot, nhưng chỉ
chơi 3 con số tức là 000-999", played at a shared machine on the map, gives the map a regular shared moment (the draw)
and cookies a playful use.

*Success signal* (checked by hand, no new analytics, §9): after a month with SiLoteri on, members buy tickets in most
draws; people gather near the kiosk at draw times; no reports that the game feels unfair or that cookies became
worthless (watch the seed inflation, OQ-258, and the 2-digit prize, which mints about 12.4 cookies per ticket at the
defaults, D219, OQ-296).

*Decided by Ming (2026-12-16, D210):*
1. A ticket is one three-digit number 000–999, picked or random ("chỉ chơi 3 con số tức là 000-999").
2. A draw every 4 hours by default ("Mỗi 4 giờ sẽ có 1 lượt sổ số"); Admin-configurable (from 1 minute to 24
   hours, D222 decision 19).
3. Starting jackpot 1000 cookies by default ("Số cookie ban đầu sẽ là 1000cookie"); Admin-configurable.
4. Ticket price 10 cookies by default ("Mỗi vé là 10 cookie"); Admin-configurable.
5. Ticket revenue is added to the jackpot, which rolls over when nobody wins ("Số tiền thường cộng dồn sau mỗi lần
   quay thưởng").
6. After a win the jackpot resets to the starting jackpot ("Nếu có người trúng thì giải thưởng reset lại
   1000cookie").
7. Several winners split equally ("Nếu có hơn 1 người trúng thì sẽ chia đều giải.").
8. One kiosk for the whole org ("1 máy chung cho cả org"); the jackpot is org-wide.
9. Buying requires the member's own character near the kiosk; only then the Buy button shows ("bắt buộc. đứng gần sẽ
   hiện nút mua").
10. My Portal → Cookies shows SiLoteri read-only ("chỉ xem").
11. With no kiosk placed, the lottery still runs when enabled but nobody can buy; the Admin page says so ("đúng").
12. A Configurations sub-entry **Gaming** with a first section SiLoteri: draw interval, ticket price, default
    jackpot ("Thêm 1 submenu nằm trong configuration tên là Gaming. Trong page này cho config rule hoặc các giá trị
    khác của game. Đầu tiên là vé số đặt lên SiLoteri. Cho phép config thời gian cách nhau mỗi lần quay số. Config giá
    vé, config default giải thưởng").
13. Map presentation (Claude's proposal, accepted as the shape): GAM-04 below; phase 2 items in §10.

*Rule change, decided by Ming (2026-12-17, D219; amends decisions 1 and 7):*
14. **Order does not matter.** The three drawn digits are drawn one by one (x, then y, then z, each 0–9 on its own,
    repeats possible), and a ticket's three digits are three separate picks, not one number ("mỗi số là 1 lựa chọn
    riêng biệt chứ k phải 3 số gọp lại thành xyz. Ví dụ quay số sẽ quay từng số x rồi y rồi z. Ví dụ số trúng là "1" ,
    "5", "8" vé của tôi là "5" "8" "1" thì vẫn trúng."). A ticket wins the jackpot when its digits equal the drawn
    digits in any order.
15. **2-digit prize.** A ticket matching exactly 2 of the 3 drawn digits wins a fixed prize ("nếu tôi đúng 2 số "5" "0"
    "1" thì trúng 100 cookie"): default 100 cookies, Admin-configurable on Configurations → Gaming, paid by the system
    as prize ledger rows, **not** taken from the jackpot ("Cố định, Admin chỉnh"). Ming was told that at price 10 /
    prize 100 the game pays out about 12.4 cookies per ticket on average (it mints cookies) and the jackpot is hit
    about 5 times as often (about 0.5% instead of 0.1% per ticket); he chose this, and the Admin can lower the prize.
16. **Counting repeats.** Each digit counts once (multiset match, "Đếm từng chữ số"): drawn 1 1 5 against ticket 1 5 5
    is 2 matches (2-digit prize); only 1 1 5 in any order wins the jackpot. A 3-match ticket gets its jackpot share
    only, not also the 2-digit prize; 1 or 0 matches win nothing.
17. **One ticket per digit set.** 581 and 158 are the same ticket: a member holds a digit set at most once per draw
    ("Không, coi là một vé").
18. **From the next draws.** Draws opened before the deploy keep the old exact-order rule and settle under it; the new
    rule applies to draws opened after the deploy ("Áp từ lượt sau").

*Custom draw interval, decided by Ming (2026-12-17, D222; amends decision 2, OQ-261 and OQ-267):* "cho phép config
custome time cho mỗi kì quay, có thể cách nhau 1 phút".
19. **Hours + minutes.** The Admin sets the interval as hours and minutes (two fields), from 1 minute to 24 hours in
    total; it replaces the fixed list 1, 2, 3, 4, 6, 8, 12, 24 hours ("Giờ + phút"). Default stays 4 hours.
20. **Sales close.** Under a 10-minute interval sales close **10 seconds** before the draw; at 10 minutes or more,
    **1 minute** before, as today ("Ngừng bán 10 giây trước").
21. **Counted from enabling.** Draw times are no longer aligned to 00:00 UTC+7: they are counted from the moment the
    Admin turns SiLoteri on (or the interval change takes effect) and evenly spaced after it ("Tính từ lúc bật").

Odds per ticket under D219 (each draw 1,000 equally likely digit sequences): three different digits 0.6% jackpot /
14.4% exactly 2; one pair 0.3% / 7.6%; a triple 0.1% / 2.7%; over all tickets 0.514% / 12.447%.

*Constraints for every GAM requirement.*
- **No money, ever.** Games are played only with cookies, which have no cash value and cannot be bought or sold. SiLoteri
  moves no cookies between members; a pet battle moves the loser's stake to the winner (GAM-10, D236) and a xì
  dách round moves cookies between the banker and the players (GAM-15, D254); with cookie gifts (PTS-16) these are the
  only ways cookies pass between members (PTS). There are no prizes other than cookies, no real-money stakes, no external payment, and
  no real lottery data: simap never fetches Vietlott or any other real draw result. The UI says "Just for fun. Cookies
  have no cash value."
- **Points rule and R6.** Every lottery row has `org_id` and every read and write is scoped by the token's `org` (D161);
  each org has its own settings, draws, jackpot and kiosk. Another org's draw, ticket or room answers 404.
- **R7.** Auth refusals only from the auth wrapper, before any ledger or ticket write; domain refusals 409/422.
- **PTS-10 applies.** SiLoteri is never used for evaluation and is not on the Dashboard, in exports or in audit `meta`
  beyond ids and amounts. No screen lists who played, who lost or how many tickets anyone bought; only the winners
  of a settled draw may be named (OQ-265).
- **Points off ⇒ SiLoteri off** (OQ-263, answered D210): off stops new purchases only; draws that already have
  tickets still settle and pay (GAM-02). Nothing is cancelled or refunded. Super-admin grant accounts (D86) have no member row: they configure and view
  but never buy or win.
- Management screens use the clean UI kit (D52); the kiosk panel may use pixel styling like the music panel. Words in
  `src/ui/copy/gaming.ts` and `src/ui/copy/lottery.ts` (D36), cookie wording and icon per PTS-11.

*Phases.* P1: GAM-01 to GAM-07. Phase 2 (§10, needs Ming's go): a hand-held ticket prop (VIS-01 hand slot), a walking
ticket-seller NPC, sounds. SiLoteri needs PTS-01 to PTS-05, PRE-09 and the LAY-07 catalog; it comes after SIM-213.

**GAM-01 Configurations → Gaming (Admin)** (D210 decision 12)
- [ ] An Admin page (clean UI kit) at Configurations → **Gaming** (SHL-05, after Cookies). Managers and Users do not see
  the entry; the API refuses their writes (403 from the auth wrapper, R7) and their reads of Admin-only fields.
- [ ] Section **SiLoteri** with: an on/off switch (default **off**, no row = off; OQ-263), **draw interval** as two
  number fields **hours** (0–24) and **minutes** (0–59) (D222; default 4 h 0 min; total at least 1 minute and at most
  24 hours, so 24 h only with 0 min; anything else 422 `invalid_settings` with field `drawInterval`; draws are counted
  from the enable moment, GAM-02 *Schedule*), with a hint under the fields that names the sales close: "Sales close 10
  seconds before each draw" under 10 minutes, else "Sales close 1 minute before each draw", and, under 10 minutes,
  "Every member who buys gets a result message after each draw" (OQ-326), **ticket price** (default 10),
  **starting jackpot** (default 1000), **2-digit prize** (D219; default 100, range OQ-296; 0 turns the 2-digit prize
  off) and **show winner names** (default on, OQ-265). Under the 2-digit prize the page shows the average payout per
  ticket, "On average about N cookies per ticket go back to players as 2-digit prizes (price P)", computed as
  0.12447 × prize and rounded to one decimal, plus "The jackpot is extra" (OQ-299). There is no ticket-cap
  setting: the only limit is a fixed 500 tickets per member per draw (OQ-257), 80 on `any_order` draws by default
  (D219, OQ-302). Ranges per OQ-277; anything else 422 `invalid_settings` with the field.
- [ ] While points are off (PTS-02) the switch is disabled with "Turn cookies on first" and a link to Configurations
  → Cookies.
- [ ] **Changes apply from the next draw** (OQ-268): each draw copies the price and the 2-digit prize (D219) when it
  opens; a saved change
  applies to draws opened after the save. A new interval (D222, OQ-321) keeps the open draw's time; the new spacing
  counts from that draw time (the next draw is the open draw's time + the new interval), or from the save moment
  when no draw is selling. A new starting jackpot applies at the
  next reset (first enable, or the draw after a win). "Show winner names" applies at once (display only). The page
  says "Changes apply from the next draw" under the Save button.
- [ ] **Status block** (read-only): current draw no., draw time (UTC+7), current jackpot, number of tickets sold in the
  open draw (a count only, no names or numbers), and where the kiosk is ("Kiosk in C302") or the hint **"No SiLoteri
  kiosk is placed. Members cannot buy tickets until you place one in a room's layout"** with a link to the Rooms list
  (D210 decision 11).
- [ ] Turning SiLoteri **off** only stops new purchases (OQ-263, answered D210: no cancel, no refund). Every draw
  that already has tickets still settles at its draw time and pays out normally (GAM-02); no new draw opens after it.
  The carried jackpot is kept for a later re-enable. Turning points off does the same for SiLoteri. The page then
  shows "SiLoteri is off. Draw #12 still settles at 16:00" while such a draw is pending.
- [ ] Every save writes one audit row (SYS-03) with old and new values (OQ-279). Any member may read the public values
  (on/off, interval, price, 2-digit prize, show names) for the panel and the Cookie rules page. The interval is shown
  to players as "every 4 hours", "every hour", "every 90 minutes" (under 2 hours and not whole), "every 5 minutes",
  "every minute", or "every 2 h 30 min" (2 hours or more and not whole) (D222, OQ-325).
- [ ] Keyboard-operable, screen-reader labelled, works at 390 px.

**GAM-02 SiLoteri draws and jackpot** (D210 decisions 2, 3, 5, 6, 7; D219 decisions 14–16, 18; D222 decisions 19–21)
- [ ] **Schedule** (D222, replaces the 00:00 UTC+7 alignment of OQ-267). While enabled, the org has one draw open for
  sales. Draw times are the **schedule anchor** + a whole number (1 or more) of draw intervals. The anchor is set to
  the save moment, rounded up to the next whole minute (OQ-321), when the Admin turns SiLoteri on (also a re-enable,
  or points coming back on with SiLoteri on); on an interval change it is set to the open draw's time (or the save
  moment, rounded up to the minute, when no draw is selling), so the open draw keeps its time (GAM-07). So the first
  draw after enabling is always at least one full interval away and every draw time falls on a whole minute (example:
  enabled at 09:17:40 with 1 h 30 min → anchor 09:18, draws 10:48, 12:18, 13:48, …; with 1 minute → 09:19, 09:20, …).
  A new draw takes the first anchor slot more than the sales-close window away. A gap with no request opens no draws
  in between (draws open lazily, *Settlement* below), but the next draw still lands on an anchor slot. **Sales close** (D222) **10 seconds** before the draw time when the draw's
  interval is under 10 minutes, else **1 minute** before (OQ-261); the window is fixed per draw when it opens. At the
  close the next draw opens for sales, so a purchase after the close goes to the next draw. Times are shown in UTC+7
  as today.
- [ ] **Fairness by commit-reveal** (OQ-262). When a draw opens the server picks its number with a cryptographic random
  generator (uniform 000–999) and a random salt, stores both, and the API returns only the commitment
  SHA-256(`<org id>:<draw no.>:<number as 3 digits>:<salt hex>`). At draw time the API reveals the number and salt with
  the result; the UI shows no hash, salt or "how to check" (D213). Nobody, Admins included, can read the number before draw time
  through simap; the drawn number never depends on the tickets sold. Under D219 the drawn number is read as three
  digits drawn one by one (hundreds, tens, units = x, y, z), each uniform 0–9 and independent, repeats possible; this
  is the same uniform 000–999 pick, so the RNG, the stored value and the commitment format are unchanged.
- [ ] **Matching** (D219). On an `any_order` draw a ticket's matches = the size of the multiset intersection of its
  three digits and the drawn three digits (each digit counts once: drawn 1 1 5, ticket 1 5 5 → 2). 3 matches = jackpot
  ticket (status `won`), exactly 2 = 2-digit ticket (`won_2`), 0 or 1 = `lost`. On an `exact` draw (opened before
  the deploy, OQ-298) only a ticket whose number equals the drawn number wins the jackpot; there is no 2-digit prize.
  The match rule is a pure lib function shared by settlement and the UI result marks.
- [ ] **Jackpot.** jackpot = carry in + the seed added (starting jackpot, only for the first draw after enabling and the
  draw after a jackpot win; a 2-digit win never resets it) + every active ticket's price paid in the draw. With no
  jackpot ticket the whole jackpot carries
  into the next draw. With jackpot tickets (3 matches under *Matching*), each gets
  floor(jackpot ÷ jackpot tickets) as one `lottery_prize` ledger row per winner (ref = draw id; a member holds a digit
  set once per draw, so they hold at most one jackpot ticket), the remainder carries
  into the next draw, and the next draw adds the seed again (OQ-259, OQ-260). The seed is not a ledger row of its own:
  cookies enter balances only through the prize rows (OQ-258, answered D210).
- [ ] **2-digit prize** (D219). Each 2-digit ticket wins the draw's 2-digit prize (copied from the settings at
  opening). It is paid by the system, never from the jackpot: it does not lower the jackpot, the carry or the seed, and
  the jackpot ceiling does not apply to it. A member's winnings in one draw are paid as **one** `lottery_prize` row
  (amount = their jackpot share + prize × their 2-digit tickets, ref = draw id as today), so unique (org, member,
  source, ref) holds, no ledger migration is needed and a big buyer gets one history line, not dozens (OQ-297; never a
  suffixed ref). With the prize at 0 no 2-digit amount is added and tickets with 2 matches are `lost`. The prize row is written even while SiLoteri or points are off
  (*Off* below). Largest row: 99,999,999 + 500 × 10,000 = 104,999,999 (OQ-296, OQ-302), inside the 32-bit `integer`.
- [ ] **Jackpot ceiling** (D210, Ming 2026-12-16: "trần là 99999999"). The jackpot never exceeds **99,999,999**
  cookies: every jackpot value (carry in, seed plus remainder, the draw's jackpot and the carried jackpot) is capped
  there. Once the jackpot is at the ceiling, ticket revenue no longer adds to it: tickets still sell at full price, and
  the part of the revenue above the ceiling is not carried anywhere (those cookies are simply spent). The ceiling is a
  constant in code, not an Admin setting. Every amount (price, starting jackpot, jackpot, prize, ledger `amount`)
  then fits the ledger's 32-bit `integer` type (max 2,147,483,647), so no column needs `bigint`.
- [ ] **Settlement without a scheduler** (OQ-262). simap has no cron or job runner (NTF-01, PRE and chat retention all
  work "no cron, no background job"; the only timers are in-memory sweeps of PRE-09 positions and emotes). A draw is
  settled lazily by the first request that sees it past its draw time: any SiLoteri read or write, the Gaming page,
  and the own balance read (`GET /api/points/me`, BUG-024). Browsers showing the kiosk or a SiLoteri view call at the
  countdown's end, so the result shows on time while anyone is looking. Missed draws settle in order in one pass
  (a draw with no tickets settles with no winner). Settlement runs under a per-org lock in one transaction with its
  prize rows (jackpot and 2-digit), ticket statuses and matches, notifications (GAM-06) and the next draw's opening
  (with match rule `any_order`, D219); it is idempotent (a draw settles
  once) and sends a data-free `lottery` signal (D93) so viewers re-read.
- [ ] **Off** (OQ-263, answered D210: "chọn kiến trúc sư"). Disabling SiLoteri or points stops new purchases only.
  Draws that already have tickets settle at their draw time and pay out normally; settlement keeps working while off
  (the same triggers above; the SiLoteri reads stay available) and writes prize rows even while points are off, as
  an exception to PTS-02 "points off stops every earning path" (the cookies were spent while points were on; the only
  other exceptions are a running pet battle, GAM-08, an open or running xì dách round, GAM-13, and a running
  tug-of-war play, GAM-18).
  After the last such draw no new draw opens until SiLoteri is on again; re-enabling sets a new schedule anchor and
  opens a draw one interval later (*Schedule*, D222), with the carried jackpot and no new seed unless the last draw was
  won. If a draw from before the switch-off is still before its sales close at re-enable, it sells again and the
  anchor is its draw time instead (OQ-321). Nothing is ever
  cancelled or refunded.
- [ ] **Deactivated members** (OQ-274, answered D210: "kiến trúc sư"). Tickets of a member deactivated after buying
  still play; a winning one is paid to their ledger like any other (the ledger takes rows for any member of the org).
  No refund.
- [ ] **Short intervals** (D222). At 1 minute an org can open up to 1,440 draws a day, but only while someone's
  requests keep opening them (lazy opening, no empty catch-up draws). Settlement per draw stays one transaction under
  the per-org lock; the countdown-end call from every open browser is the normal load (one settle, the rest read). Draw
  rows are kept indefinitely as today (OQ-327). Result notifications stay one per holder per draw (OQ-271, OQ-326).
- [ ] **Migration** (D222, R2 expand then contract, OQ-322). Expand: add a nullable `draw_interval_minutes` (check 1–1,440)
  and a nullable `schedule_anchor_at` to `lottery_settings`, backfill minutes = hours × 60; keep
  `draw_interval_hours` and its check so the previous image keeps working. The new image reads minutes (falling back to
  hours × 60) and also writes hours when the new interval is one of the old allowed values, else leaves hours as it
  was. Contract (drop `draw_interval_hours`) only in a later ticket after the new image is live.
  SIM-247 (app only) stops reading and writing hours and drops `intervalHours` from the public API; SIM-247.1 dropped
  the column and its check and made minutes not null, default 240.
- [ ] **Tests.** Unit tests (pure lib) for anchor slots (D222: 1 minute, 9 minutes, 10 minutes, 1 h 30 min, 24 h;
  rounding the anchor up to the minute; a long idle gap landing on an anchor slot; an interval change keeping the open
  draw's time; across UTC+7 midnight), the sales-close boundary (10 s under 10 minutes, 1 minute at 10 minutes and
  over), the interval range (0, 1, 1,440, 1,441 minutes; 24 h 1 min refused), the commitment format, jackpot carry, seed after a win and on first enable, the split floor and remainder,
  the 99,999,999 ceiling (revenue above it dropped, seed plus remainder capped), catch-up of several missed draws, and
  settlement after SiLoteri or points were switched off. D219: matching for distinct, pair and triple tickets against
  distinct, pair and triple draws (drawn 1 1 5 / ticket 1 5 5 → 2; 1 1 5 vs 5 1 1 → 3), 3 matches paying only the
  jackpot share, one prize row per member summing jackpot share and 2-digit prizes, prize 0 adding nothing, an `exact` draw settling under the old rule
  with no 2-digit prize, and a check that the matching odds over all 1,000 × 1,000 pairs give 0.514% / 12.447%.
  DB tests for one settlement under two parallel requests.

**GAM-03 Buying tickets at the kiosk** (D210 decisions 1, 4, 9; D219 decision 17)
- [ ] **Where.** A member buys only at the kiosk: they need an active check-in in the kiosk's room (PRE-03) and their
  own character within **2 tiles** of the kiosk (OQ-275), measured from their PRE-09 position, else their checked-in
  seat spot, to the nearest of the kiosk's tiles (D214), as the server sees it (in-memory positions, PRE-09). The Buy button shows only then;
  the server checks again on every buy. Refusals in order: no placed kiosk or kiosk room disabled 409 `no_kiosk`; no
  active check-in 409 `not_checked_in`; another room 422 `not_checked_in_here`; too far 422 `too_far`.
- [ ] **What.** One request buys 1 to 500 tickets for the open draw: a list of three-digit numbers (000–999), each typed
  or filled by **Random** in the browser (a random number the member does not already hold in this draw). A number
  the member already holds in this draw is refused (422 `number_taken`). On an `any_order` draw (D219) "already
  holds" means the same digit set in any order: holding 581, buying 158 (or listing 581 and 158 in one request) is
  422 `number_taken` with the held ticket ("You already hold 5 8 1 in this draw"), and **Random** picks a digit set
  the member does not hold. The ticket is stored and shown as entered (581 stays 5 8 1); the digit set is only the uniqueness and matching key (D228, OQ-303). On an `any_order` draw
  only 220 digit sets exist, so 500 would let one member buy every set (2,200 cookies at price 10) and win the jackpot
  every draw: the per-member limit there is **80** by default (about 48% coverage, like 500 of 1,000 today; OQ-302)
  and stays 500 on `exact` draws. More than the member's remaining
  allowance for the draw is 422 `ticket_cap` with the remaining count (OQ-257). No limit on the draw's total. Other members may hold the same number.
- [ ] **Pay.** Price × tickets is spent in one transaction that locks the member's row (PTS-01): one `lottery_ticket`
  ledger row (−price paid, ref = ticket id) and one ticket row per number. A short balance is 422 `not_enough_points`.
  SiLoteri off 409 `lottery_off`; points off 409 `points_off`; sales closed for the draw named in the request 409
  `draw_closed` with the next draw (the browser re-asks for the next draw; nothing is charged).
- [ ] **Idempotent** (D168). The request carries a browser request id; a re-send with the same id writes nothing new
  and returns the first result.
- [ ] **Not a limit spend.** Ticket spends and prizes count toward no weekly or monthly limit (kudos budget, pair
  limit, Manager budget, D209); a prize is not a grant (OQ-269). Ticket and prize rows count in the spend
  balance only, never in earned totals or the ranking (PTS-01, PTS-08, OQ-272), and are never reversed (OQ-273).
- [ ] **Who.** Every active member of every tier, Admins included (OQ-264). Super-admin grant accounts cannot buy (422
  `not_allowed`).
- [ ] **Privacy.** A member sees only their own tickets. Nobody else (Admins included) sees which numbers anyone bought
  or how many; the Gaming page shows only the open draw's ticket count.
- [ ] **Tests.** Unit and DB tests: proximity in and out, every refusal above, cap and duplicate number, parallel buys
  not overspending, request-id re-send charging once, the R6 rule (another org's draw 404); D219: a permutation of a
  held ticket refused on an `any_order` draw and allowed on an `exact` draw, two parallel buys of 581 and 158 by one
  member leaving one ticket (the DB unique index decides), the 80 limit on `any_order` and 500 on `exact` draws,
  tickets stored as entered with the sorted digit set.

**GAM-04 SiLoteri kiosk on the map** (D210 decision 8; presentation accepted as the shape)
- [ ] **Fixture.** `kiosk.lottery`, one per org (LAY-07 *SiLoteri kiosk*, 422 `kiosk_limit`). Art drawn by Claude to
  the sprite style guide and reviewed by Ming (D138); a square placeholder until it exists.
- [ ] **Living kiosk.** The kiosk is a standing machine as wide as the whiteboard (2 × 1, D214; Ming: "nó phải to như
  Whiteboard để hiển thị số tiền jackpot và count down") whose head is mostly one large LED screen. On the check-in
  view and room maps the code-drawn LED shows the jackpot and the time to the draw **at the same time on two lines**
  (jackpot above, e.g. "1,250", countdown below, e.g. "3:41:12"; D214, replacing the alternating compact LED); its lights blink faster in the last 5 minutes, or in the last fifth of the interval when the interval is under
  25 minutes (D222, OQ-323; the countdown keeps its formats, e.g. "00:50" under an hour) (VIS-05 furniture
  state, at most 8 fps, stopped while the tab is hidden). Reduced motion: static LED and lights. SiLoteri off: while a
  draw with tickets is still pending the LED keeps its countdown and the panel says "No new tickets. Draw #12 still
  settles at 16:00"; after it the LED is dark and the panel says "SiLoteri is closed".
- [ ] **Open.** Clicking or keyboard-activating the kiosk opens the SiLoteri panel (GAM-05) for anyone viewing the room,
  checked in or not, as the jukebox does (PRE-14). It never moves the character; walking there is PRE-09.
- [ ] **Buy button** (D212): while GAM-03 *Where* holds and a draw is selling, a **Buy** button floats on top of the
  kiosk on the member's own screen only (other viewers never see it); walking away hides it. It opens the SiLoteri Buy
  sheet (GAM-05). Keyboard-reachable like the kiosk itself.
- [ ] **Buying pose.** While the member's own Buy sheet is open their own character faces the kiosk in their own
  browser. Other viewers never see the numbers being bought.
- [ ] **Draw moment.** Everyone viewing the kiosk's room at draw time sees three rolling digits above the kiosk stop one
  by one over 3–5 s (x, then y, then z, D219), then a bubble "Draw #12: 4 7 2" for a few seconds; on an `any_order`
  draw the bubble adds "Any order wins" and, when the 2-digit prize is on, the count of 2-digit tickets ("8 tickets
  matched 2 digits", a count only, OQ-300). Viewers who arrive later see the last result in
  the panel only. Reduced motion: the bubble appears at once without rolling. With a short interval (D222) the bubble
  stays at most until the next draw's moment starts, and the LED already counts down to the next draw (it opened at
  the sales close, 10 s before this draw); the moment never delays the next draw (OQ-323).
- [ ] **Winner moment.** When names are shown (OQ-265) and a winner's character is in that room, the character gets a
  short pixel confetti burst and a bubble "+1,234 cookies!"; with names hidden there is no character effect, only "1
  winner" in the result bubble. The LED then shows the reset jackpot; with no winner it counts up to the rolled-over
  amount. Reduced motion: no confetti and no count-up. 2-digit winners (D219) are never named and get no character
  effect on the map (OQ-300); they learn it from their notification, PTS-14 and their ticket list.
- [ ] Performance: the VIS-05 bar holds (8 walkers plus ambient animation).

**GAM-05 SiLoteri panel and My Portal section** (D210 decisions 9, 10)
- [ ] **Panel** (from the kiosk): jackpot, draw no. and draw time (UTC+7) with a live countdown, ticket price, "my tickets this draw" (members only), and the last 10 results (draw no., time, number,
  winning ticket count, prize per winner, winner names when shown; OQ-278; D219 adds the 2-digit ticket count and the
  2-digit prize per ticket, and shows the drawn digits as three separate balls). A rule line under the jackpot reads
  "Match all 3 digits in any order: share the jackpot. Match 2: +N cookies." (N = the open draw's 2-digit prize; the
  2-digit part only while it is above 0; an `exact` draw still open at deploy reads "This draw: exact order", OQ-298). "My
  tickets this draw" marks, once settled, each ticket's matched digits. No SHA-256 hash, salt or "how to check"
  is shown anywhere in the UI (D213, Ming: "ẩn tất cả SHA hash khỏi UI"); the API keeps returning them (OQ-262).
- [ ] **Buy sheet** (D212; Ming: "Khi user move lại gần thì trên top của kiosk hiện nút Buy. Mở nút buy hiện UI chọn
  số như Vietlot"): opened only from the kiosk's Buy button (GAM-04), never from the panel. A Vietlott Max 3D-style
  picker: the ticket being built shows as three large number balls; below, three rows of ten balls 0–9 (1st, 2nd and
  3rd digit; D219: three separate picks whose order does not matter on an `any_order` draw) pick each digit; **Random**
  fills all three; **Add ticket** adds it to a ticket slip listing the tickets of this
  purchase (each removable, leading zeros kept, numbers already held or already on the slip refused; on an
  `any_order` draw the same digits in another order count as the same ticket, "Same as 5 8 1" names the matching ticket as entered, and an added ticket keeps the picked order
  (D228)); under the balls a short odds line reads "Three different digits: 6 in 1,000 for the jackpot. A pair: 3 in
  1,000. Three of a kind: 1 in 1,000." (OQ-304); the slip shows
  the total in cookies and the member's balance; **Buy** is disabled with a reason when short, over the per-member limit of the draw (500 `exact`, 80 `any_order`, OQ-302)
  or during sales close. Jackpot, draw no. and countdown stay visible at the top. The panel shows no Buy area; while the
  member is away from the kiosk it shows "Walk up to the kiosk to buy".
- [ ] **My Portal → Cookies** (Ming: "chỉ xem"): while SiLoteri is on, or the member holds tickets in a draw that is
  still pending after it was switched off, a read-only SiLoteri card with the jackpot,
  next draw time and countdown, my tickets this draw, and my last results (jackpot share and 2-digit prize per draw,
  D219); a link "Go to the kiosk" opens the check-in
  view of the kiosk's room when one is placed. No Buy control there.
- [ ] Copy says "Just for fun. Cookies have no cash value." on the My Portal card (not on the kiosk panel, D213). Keyboard-operable,
  screen-reader labelled (the countdown is not announced every second; the result is announced once; D222, OQ-324:
  the "5 minutes" cue fires only when the interval is over 10 minutes and the "1 minute" cue only at 10 minutes or
  more, so a 1-minute draw does not announce a cue every minute), works at 390 px.

**GAM-06 Results: notifications and celebration** (D210, D219)
- [ ] NTF-01 *SiLoteri result*: one per ticket holder per draw, win or no win (OQ-271, answered D210). Unchanged
  for short intervals (D222, OQ-326): at 1 minute a member who buys into every draw gets up to 60 an hour.
- [ ] A winner's `lottery_prize` row is celebrated by PTS-14 (OQ-266) on their next check, including a row that holds
  only 2-digit prizes (D219, one celebration per member per draw: "SiLoteri draw #12: 2 digits × 3 tickets +300").
- [ ] The result notification (NTF-01) covers both prizes in one message per holder per draw (D219): jackpot share,
  2-digit tickets and amount, or "No win this time" when neither.
- [ ] Winner names appear only on the kiosk bubble, the panel results and the winner's own notification, and only
  while "show winner names" is on; there is never a list of losers or of players. 2-digit winners are never named
  anywhere, only counted (OQ-300).

**GAM-07 Fairness and privacy** (every phase; PTS-10)
- [ ] The drawn number comes only from the server's cryptographic random generator at draw opening; no Admin control
  picks, re-rolls or triggers a draw early. Settings changes never touch an open draw's price, 2-digit prize, match
  rule, time or sales close (GAM-01, D219, D222).
- [ ] The match rule shown to players is the one settlement uses (D219): an `exact` draw is labelled so wherever its
  tickets or result appear, and a rule change never re-settles or re-pays a settled draw.
- [ ] The drawn number and salt are never in logs, audit, API answers or signals before draw time.
- [ ] Draws and tickets are not audited one by one (the draw rows and the ledger are the record); settings changes
  are (OQ-279).
- [ ] Unit tests cover that the API never returns an unrevealed number, and the R6 rule on every endpoint.

*Out of scope (GAM P1, SiLoteri):* bigger number ranges, prize tiers beyond the jackpot and the fixed 2-digit
prize (D219; no 1-digit prize, no position-exact bonus), buying away from the kiosk or from
My Portal, ticket gifting or trading, Admin manual draws, a public player list, sounds, phase 2 items (§10), and
anything involving money or real lottery data.

**Pet battles (GAM-08 to GAM-12)** (2026-12-23 from Ming's idea: "tôi muốn làm 1 trò cho những con pet giao đấu"; decided
D236; details OQ-343 to OQ-356 opened with PM defaults and accepted the same day (Ming: "Duyệt và tạo 8 ticket"); needs VIS-08, PRE-09, PTS-01, GAM-01
and LAY-07)

*Problem.* A pet (VIS-08) costs 500 cookies by default and then only follows its owner: there is nothing to do with it,
and nothing on the map that two colleagues play against each other. Pet battles give equipped pets a use and two members
in the same room a short shared game.

*Success signal* (checked by hand, no new analytics, §9): after a month with battles on, matches are played in most
weeks and by more than a few members; matches last about a minute; no reports that members feel pressed to bet or that
the game is unfair.

*Decided by Ming (2026-12-23, D236):*
1. **Gameplay:** tactical rock-paper-scissors ("Oẳn tù tì chiến thuật"). Each round both players secretly choose Attack,
   Guard or Special (Tấn công / Đỡ / Tuyệt chiêu), which counter each other; the match runs until one pet is out of HP,
   about 1 minute; no fast network needed. Shown as Rock, Paper and Scissors since D246 (GAM-10).
2. **Place:** an arena object on the map ("Tại sàn đấu trên map"). The Admin places it and members must be there to
   fight, like the SiLoteri kiosk.
3. **Cookies:** both sides stake cookies and the winner takes the pot ("Hai bên đặt cược"). Ming was told that this
   changes the rule on moving cookies between members and gives the game a gambling-like feel; he chose it.
4. **Strength:** all pets are equally strong ("Bằng nhau hết"). Pets differ only in look and move effects, so new and
   Admin-uploaded pets work immediately.

*Constraints.* The GAM constraints above apply (no money, R6, R7, PTS-10). The pot only moves the two fighters' own
cookies: a battle never creates or destroys cookies, and there is no house fee. One difference from SiLoteri: people
viewing the room see who is fighting and who wins while it happens (GAM-11), but nothing lists it later. Words in a new
`src/ui/copy/pet-battle.ts` (D36), cookie wording per PTS-11.

*Phases.* MVP: GAM-08 to GAM-12. Extras in §10, each needing Ming's go.

**GAM-08 Pet arena and settings (Admin)** (D236 decisions 2, 3)
- [ ] **Fixture.** The Admin places `arena.pet` in a room's layout (LAY-07 *Pet arena*): 3 × 2 tiles, at most one per
  room, any number of rooms (OQ-347). Lobbies may have one. Art is drawn by Claude to the sprite style guide and reviewed
  by Ming (D138); a square placeholder until it exists.
- [ ] **Settings.** Configurations → Gaming gets a second section **Pet battles**: an on/off switch (default **off**, no
  row = off), **highest stake per match** (default 20, range 1–1000) and **daily stake cap per member** (default 50,
  range 1–10,000, not below the highest stake) (OQ-344). Anything else is 422 `invalid_settings` with the field. The
  lowest stake is always 1. Only an Admin changes them; any member may read them. Every save writes one audit row with
  old and new values (SYS-03).
- [ ] The section says where arenas are ("Arenas in C302, C401") or that none is placed and nobody can battle. While
  points are off the switch is disabled with "Turn cookies on first", as GAM-01.
- [ ] **Changes and switching off** (OQ-350). Turning battles or points off, lowering a limit, removing the arena, or
  disabling or deleting its room stops new challenges and acceptances at once. A match already running finishes under the
  stake it started with and pays normally, also while points are off (as GAM-02 *Off*).
- [ ] Keyboard-operable, screen-reader labelled, works at 390 px.

**GAM-09 Challenge and stakes** (D236 decisions 2, 3)
- [ ] **Where.** To open or accept a challenge a member needs an active check-in in the arena's room and their own
  character within 2 tiles of the arena, by the GAM-03 *Where* rule. The server checks this at both steps, and not
  again during the match (OQ-349).
- [ ] **Open a challenge.** A **Battle** button floats on the arena on the near member's own screen. It opens a sheet
  with the member's pet, the balance, the stake (whole cookies) and what is left of today's cap. Confirming opens a
  challenge that everyone viewing the room sees on the arena ("Lan · Shiba · 10 cookies"). No cookies are taken yet. The
  challenger may cancel; closing the waiting sheet cancels too; it expires after 2 minutes (OQ-346).
- [ ] **Accept.** Another checked-in member of the room sees **Accept** and, once near, confirms the same stake
  ("Stake 10 cookies? The winner takes 20."). The first accepted request wins; a later one is 409 `challenge_gone`. The
  server rechecks the challenger too (check-in, distance, pet, balance, cap, active member); if the challenger no longer
  qualifies the challenge is cancelled, the accepter gets 409 `challenge_gone` and nobody pays.
- [ ] **Walking over** (D245). From anywhere in the arena's room, **Accept** walks the member's own character to the
  nearest free tile within 2 tiles of the arena that they can reach. The accept sheet opens when the character has
  arrived, the server has the new position and a room read sent after that still shows the challenge; nothing is staked
  before the member confirms. Another walk or step, a check-out, move or room change, or a hidden page drops it, and no
  sheet opens. If the challenge ends on the way, or no free tile can be reached, a message says so. **Battle** still
  shows only near the arena.
- [ ] **Escrow.** Accepting starts the match and writes one `battle_stake` ledger row (−stake, ref = match id) for each
  fighter in the same transaction, with both balances checked under both members' locks (PTS-01), taken in a fixed order
  so two acceptances cannot deadlock. Either both rows are written or none.
- [ ] **Refusals.** 409: `battles_off`, `points_off`, `no_arena`, `not_checked_in`, `arena_busy` (the arena has an open
  challenge or a running match), `already_in_battle` (the member has one elsewhere). 422: `not_checked_in_here`,
  `too_far`, `no_pet`, `own_challenge`, `stake_limit`, `daily_stake_limit` (with what is left), `not_enough_points`,
  `not_allowed` (D86 grant accounts, which have no member row). 429: `too_many_challenges` (*Opening limit*), checked
  last, and `too_many_battle_requests` (*Requests at once*).
- [ ] **One at a time.** An arena holds one open challenge or one running match. A member is in at most one challenge or
  match in the org. The server guarantees both under parallel requests.
- [ ] **Opening limit** (D244). A member opens at most one challenge every 3 seconds and 10 in 10 minutes, per org. Every
  opened challenge counts, whether it was cancelled, expired or played; refused openings and re-sends do not. Beyond
  that: 429 `too_many_challenges` with `Retry-After` (the longer wait when both limits apply); nothing is written and no
  signal is sent. Accepting is not limited.
- [ ] **Requests at once**. One member's battle writes (open, accept, cancel, move, give up) in one org are handled one
  at a time by each app instance. Up to 4 more wait, at most 5 s; beyond that 429 `too_many_battle_requests` with
  `Retry-After`, nothing is written and no signal is sent. The fighter's page sends a refused move or give up again.
- [ ] **Daily cap.** Counts the member's stakes in matches started on the UTC+7 day (D35); stakes refunded by a draw or
  a void match do not count.
- [ ] **No pet** (OQ-348). A member with no pet equipped sees "Equip a pet to battle" with a link to the picker
  (POR-06). A pet is fixed for the match when it starts; changing it later affects the next match.
- [ ] **Idempotent** (D168). Opening and accepting carry a browser request id; a re-send writes nothing new and returns
  the first result.

**GAM-10 Rounds and result** (D236 decisions 1, 4; numbers OQ-343)
- [ ] **HP and moves.** Each pet starts with 3 HP, whatever the pet. **Attack** beats Special for 1 damage, **Guard**
  beats Attack for 1 damage (a counter), **Special** beats Guard for 1 damage (D247; 2 before). The same move on both sides does nothing.
  **Shown as rock, paper, scissors** (D246): Attack is **Rock** (beats Scissors, 1), Guard is **Paper** (beats Rock, 1)
  and Special is **Scissors** (beats Paper, 1). Only the words and pictures change; the API and the database keep
  `attack`, `guard` and `special`, and this spec uses those names for the rules.
- [ ] **Rounds.** After a 5 s "Get ready", each round gives 8 s to choose, then 2 s to show both moves. A round resolves
  as soon as both have chosen. A choice is final: the same choice sent again returns the first result, another one is 409
  `already_picked`, a late one is 409 `round_closed`. The server's clock decides.
- [ ] **No choice in time** (OQ-345). If only one fighter chose, the other loses 1 HP. If neither chose, nothing
  happens. A fighter who misses two rounds in a row forfeits.
- [ ] **End, checked in this order after each round.** (a) A pet at 0 HP loses. (b) Both fighters reach two misses in a
  row in the same round: the match is void. (c) One fighter reaches two misses in a row: void if that fighter never chose
  a move in the match, otherwise they forfeit. (d) After round 10 the higher HP wins; equal HP is a draw. So a match
  always ends, at the latest 105 s after it starts.
- [ ] **Give up.** A fighter may give up after a confirmation; the opponent wins at once.
- [ ] **Outsiders**. Cancel, move and give up refuse a member who is not part of the match without locking it; the
  answers are the same.
- [ ] **Pot.** The winner gets one `battle_payout` row (+2 × stake). A draw or a void match gives each fighter one
  `battle_refund` row (+stake). All use ref = match id. The result and its ledger rows are written in one transaction,
  once per match.
- [ ] **Leaving** (OQ-349). Closing the tab, losing the connection, walking away or checking out does not end a match:
  the missed rounds decide it. A fighter who comes back sees the running match and can go on. A member deactivated during
  a match can no longer choose, so the same rules end it; a payout or refund still reaches their ledger.
- [ ] **No scheduler** (as GAM-02 *Settlement*). Match, choices and deadlines are stored in the database, so a restart
  loses no stake. An overdue round is resolved by the next request that sees it: any battle read or write in the org, or
  a fighter's own balance read. Several overdue rounds are resolved in order from their stored deadlines, so the result
  does not depend on when it is read.
- [ ] **Tests.** Unit tests (pure lib): all nine move pairs, the third hit, each end rule and their order, the
  10-round end, overdue rounds resolved in order. DB tests: two parallel acceptances start one match, a member's
  parallel acceptances on two arenas start one, balances never go below 0 through a stake, two parallel resolutions pay
  once, and the ledger rows of every finished match sum to 0.

**GAM-11 Battle on the map** (D236 decisions 1, 2, 4)
- [ ] **Fighter's sheet.** Both pets, HP as hearts with a number, the round, the countdown, three move buttons (a rock, paper or
  scissors hand with its word, D246) with what each beats, the opponent's state ("Choosing" or "Ready", never the move), the moves of past rounds, the pot, and
  **Give up**. The end shows the result and the cookies won, lost or returned.
- [ ] **On the arena.** During a match every viewer of the room sees the two pets on the arena instead of beside their
  owners, with three hearts above each pet, and a board with the names, each round's moves after it resolves, and the result ("Lan's Shiba wins!"). The losing pet
  lies down (`sleep` frame); no blood or injury. Characters stay where they are. If the arena is removed during the
  match, the pets return to their owners on the map and the match goes on in the fighters' sheets. Fights use the existing pet frames plus
  code-drawn effects (the hand each fighter chose, D246), so every pet works with no new art (OQ-354).
- [ ] **The fight** (D245, D247, D248, D249). When a round has resolved, the winner's pet attacks in one of three styles
  (a headbutt, a pounce or a dash) and touches the loser's pet, with a small impact spark; the loser's pet is thrown up
  and back and returns to its place. The style is picked at random per round, never the same twice in a row, is the same
  for every viewer and says nothing about the move. On the same move both bump in the middle and bounce back, and nobody
  is hurt. A pet whose fighter did not choose is hit by the other one;
  if neither chose, nothing moves. The hands are drawn behind both pets, and the pets only touch at their edges, so no face is hidden. The heart changes when the hit lands and "-1" floats up. The animation ends before
  the next round opens, and a viewer who arrives later sees the end state. Pets do not bounce while the fighters
  choose. Without room above the arena for the hearts, and for the arena button above them when the viewer can get one, the hearts are just below it, clear of the button. During a match the board and the hearts are drawn
  above name tags.
- [ ] **Spectators** (OQ-351). Anyone viewing the room may watch, checked in or not. They cannot bet, act or see a move
  before the round resolves. The stake shows on the open challenge; during and after the match only the fighters see it.
- [ ] **Updates.** Each change sends a data-free `battle` room signal (D93) and viewers re-read the match. While the
  signal stream is down the two fighters' browsers poll every 2 s and other viewers use the PRE-06 fallback.
- [ ] **Reduced motion and accessibility.** With `prefers-reduced-motion` moves and results appear as still icons and
  text, with no shaking or flashing; pets do not move and there is no spark, and hearts just change; nobody gets more than 3 flashes a second. Moves differ by icon and word, not colour
  alone. The sheet is keyboard-operable (keys 1, 2, 3 choose while it has focus), announces each round's start and
  result once and not every second, and works at 390 px.
- [ ] Performance: the VIS-05 bar holds with one running match in the room.

**GAM-12 Battle cookies, records and privacy** (every phase; PTS-10)
- [ ] **Not earned, not on the weekly boards** (OQ-352). `battle_stake`, `battle_payout` and `battle_refund` change the
  spend balance, and so **Top đại gia**, only. They never count as earned, in **Top Hoa Hậu** or in **Kẻ hủy diệt
  cookie**, so two members cannot climb a weekly board by playing each other. They count toward no kudos or Manager limit
  and are never reversed (PTS-03).
- [ ] **Collusion** (OQ-353). Losing on purpose hands cookies to a colleague, which PTS-16 already allows openly and
  without a cap. A battle creates no cookies, so there is no per-pair limit.
- [ ] **History** (PTS-05). "Pet battle stake · vs Lan", "Pet battle won · vs Lan", "Pet battle returned · vs Lan". An
  Admin sees these rows in a member's history like any other row. There is no public match list, win count or list of
  losers.
- [ ] **Notifications** (OQ-355). None in NTF-01, and no PTS-14 pop-up: the sheet already shows the result.
- [ ] **Records.** Matches are not audited one by one (the match row and the ledger are the record) and are kept
  indefinitely. They are never on the Dashboard, in exports or used for evaluation.
- [ ] **Secrecy.** A choice is never in an API answer to anyone but its owner, in a signal, log or audit row before its
  round resolves. Unit tests cover this and the R6 rule on every endpoint.
- [ ] The stake sheets say "Just for fun. Cookies have no cash value." The Cookie rules page lists battles while they
  are on (PTS-13).

*Out of scope (pet battle MVP):* pet stats, levels, types or items; battles away from an arena, across rooms or across
orgs; challenging a chosen member; more than two fighters; spectator bets; matches with no stake (OQ-344); playing
against the machine; win boards, ranks, seasons and tournaments; rematch button; sounds; prizes added by the system.

**Xì dách (GAM-13 to GAM-17)** (2026-12-28 from Ming's idea: "thêm idea làm game xì dách"; decided
2026-12-29, D254 and D255; needs PRE-09, PTS-01, GAM-01 and LAY-07)

Xì dách is Vietnamese blackjack, the third game beside SiLoteri and pet battles.

*Decided by Ming (2026-12-29, D254; every detail below follows the defaults of OQ-358 to OQ-376, accepted the same day, D255:
"Duyệt & tạo 10 ticket"):*
1. **Build it** ("Làm").
2. **The member who opens a round is its banker (nhà cái)** ("người mở đầu ván game sẽ làm cái"). At most **7 people** per
   round, the banker included ("Tối đa 7 người chơi cho 1 ván bao gồm cái"), so 1 to 6 players against the banker.
3. **Special hands pay more; ngũ linh pays double** ("có. ngũ linh ăn gấp đôi").
4. **No maximum bet. The banker sets the bet range** of the round ("không tối đa cược. Rank cược cho cái quy định").

*Problem.* SiLoteri is mostly waiting for a draw, and a pet battle needs a pet and exactly one willing opponent. No game
lets a group of colleagues in the same room play a short round together at any time.

*Success signal* (checked by hand, no new analytics, §9): after a month with the game on, rounds are played in most weeks
and often with three or more people; no reports of pressure to bet, of unfair cards or of cookies passed on by losing on
purpose.

*Gambling.* Xì dách is a gambling card game, and the closest thing to a casino in simap. Cookies have no cash value,
cannot be bought, sold or turned into money, and win nothing outside simap. What makes it feel like gambling is still
there: members win cookies from each other by luck and may want to win them back. With no maximum bet (decision 4), a
member can lose their whole balance in one round. simap also cannot see deals made outside the app. What softens this:
off until an Admin turns it on, the most a member can lose is shown and held before the cards are dealt, no reminders and no
winner boards.

*Main risk: cookies passed on purpose* (OQ-371). With no maximum bet, two members can move any amount between them by one of
them playing badly on purpose. Gifts (PTS-16) already have no cap, so the amount is not new. What is new is that it looks like luck: a gift names
the giver, notifies, is audited and can be reversed by an Admin, and a lost round is none of these. It also raises the
event **Top đại gia**, which ranks by balance (D241, D252), and two accounts were just found cheating (D253). Leaving a
member out (D253) covers only the Top Hoa Hậu boards. Accepted answer (D255): no new round while the event ranking is on
(GAM-13), and the history names the other member (GAM-17). The normal Top đại gia stays exposed.

*Constraints.* The GAM constraints above apply (no money, R6, R7, PTS-10). A round only moves cookies between its banker and
its players: it never creates or destroys any, and there is no house fee.

*Phases.* P1: GAM-13 to GAM-17, built with a 3 × 2 table without chairs (SIM-280 to SIM-288). Next: the bigger table with
chairs (D269: GAM-13 *Fixture*, *Chairs*, *Old 3 × 2 tables*; GAM-16 *Sitting at the table*), best released before an
Admin turns the game on. Not in P1: see *Out of scope*.

**GAM-13 Xì dách table and settings (Admin)** (D254 decision 4; D255)
- [ ] **Fixture** (D269; was `table.xidach`, 3 × 2 without chairs). One item of **7 × 5 tiles**: a 5 × 3 table top in the
  middle and 7 chairs around it, seeded per org by an expand-only migration (R2, High path) under the new library key
  `table.xidach.large`. Palette group "games", not directional, fixed size, at most one xì dách table per room, old or new,
  in any number of rooms (422 `xidach_table_limit`, OQ-358). The LAY-08 AI generator never places it. A room without
  7 × 5 free tiles cannot have it. Art is drawn by Claude and reviewed by Ming (D138).
- [ ] **Chairs.** Tiles are (column, row) from the set's top-left tile (0, 0); the table top is columns 1–5, rows 1–3.

  | Chair | Tile | Faces |
  |---|---|---|
  | Banker | (3, 0) | the viewer (south) |
  | Player seat 1 | (1, 0) | south |
  | Player seat 2 | (5, 0) | south |
  | Player seat 3 | (0, 2) | east |
  | Player seat 4 | (6, 2) | west |
  | Player seat 5 | (2, 4) | north, back to the viewer |
  | Player seat 6 | (4, 4) | north, back to the viewer |

  The seat number is the order of the bets (GAM-15), so nobody chooses a chair. The table top and the chairs block
  walking; the other 13 tiles are open floor that anyone may walk on, but no other fixture or seat may stand there
  (rugs and wall decor included; floor zones are allowed).
- [ ] **Room behind the banker** (OQ-397, default). The banker's chair is reached only through a free tile directly above columns
  2, 3 or 4 of the set. When a layout has none (for example the set against the top wall), the editor warns "The banker
  cannot reach their chair. Leave a free row above the table." and still saves; play works, the banker just does not sit.
- [ ] **Old 3 × 2 tables** (OQ-394, default). A placed `table.xidach` stays where it is and is played as before this change: same
  size, reach, card places and buttons, no chairs and no automatic walk. It leaves the palette when the new item appears and
  cannot be placed again; saving a room that already has one still works. The **Xì dách** section marks each room that
  has one: "Small table without chairs. Replace it with the new one to sit around it. It cannot be placed again once
  removed." Replacing it in one layout save counts as moving the table (*Stopping*).
- [ ] **Settings.** Configurations → Gaming gets a section **Xì dách**: an on/off switch only (default **off**, no row = off).
  There is no bet limit to set (decision 4). Only an Admin changes the switch, any member may read it, and every change
  writes one audit row (SYS-03).
- [ ] **During an event** (OQ-371): while the event ranking is on (PTS-02, D241) no new round opens (409
  `event_running`), and the section says so.
- [ ] The section names the rooms with a table, or says that none is placed and nobody can play. While points are off
  the switch is disabled with "Turn cookies on first", as GAM-01.
- [ ] **Stopping.** Turning the game or points off, turning the event ranking on, removing the table, or disabling or deleting its
  room stops new rounds and bets at once. A round with no bet yet is cancelled and its bank returned. A round with a bet is
  dealt, finishes by the GAM-15 rules and pays. Both also write their ledger rows while points are off (as GAM-08).
  Moving the table inside its room stops nothing.
- [ ] Keyboard-operable, screen-reader labelled, works at 390 px.

**GAM-14 Cards and hands** (D254 decision 3; OQ-360 to OQ-363, OQ-372)
- [ ] **Deck.** One new 52-card deck per round, no jokers. 2 to 10 count their number; J, Q and K count 10.
- [ ] **Ace.** In a hand of 2 or 3 cards an ace counts 1, 10 or 11, whichever gives the best total not over 21. With 4 or 5
  cards it counts 1 (OQ-360).
- [ ] **Hands, strongest first:**
  1. **Xì bàng**: two aces as the first two cards.
  2. **Xì dách**: an ace and a 10, J, Q or K as the first two cards.
  3. **Ngũ linh**: five cards with a total of 21 or less.
  4. **Points**: 16 to 21, the higher total wins.
  5. **Quắc**: over 21.
- [ ] **Non.** A hand under 16 is not old enough ("chưa đủ tuổi") and cannot stand: its holder must draw. The banker follows the
  same rule (OQ-362).
- [ ] **Result.** Each player is compared with the banker only. The stronger hand wins. The same hand or the same points is
  a tie, and so are two ngũ linh or two quắc (OQ-363).
- [ ] **Payout.** The winning hand sets what is paid: points 1 × the bet; ngũ linh, xì dách and
  xì bàng 2 × the bet (OQ-361). It is the same in both directions: a banker who wins with one of these takes 2 × the bet
  (OQ-372). A tie moves nothing.
- [ ] The rules are pure lib functions used by the server and the sheet. Unit tests cover every ace case by hand size,
  every pair of hand kinds in both directions, ties and payouts. A repeatable simulation reports the average result of the
  banker against a player, so Ming can see whether being the banker is an advantage.

**GAM-15 A round** (D254 decisions 2 and 4; OQ-359, OQ-365, OQ-373 to OQ-375)
- [ ] **Where.** Opening a round and betting need an active check-in in the table's room and the member's own character within 2
  tiles of the table (the GAM-03 *Where* rule), checked only at these two steps. The distance is measured to the whole
  item, so to the 7 × 5 set with its chairs: an area of 11 × 9 tiles, was 7 × 6 (OQ-396, default).
- [ ] **Open.** The opener is the banker of this round. They set the lowest and highest bet (whole cookies, at least 1, no
  upper limit from simap) and the **bank**, the cookies they put up. The bank must be at least 2 × the highest bet and within their
  balance. It is held at once (OQ-373).
- [ ] **Bet.** Up to 6 members each place one bet within the range. simap holds **2 × the bet**, the most the player can lose, and
  the sheet says so before they confirm. A bet is accepted only while the bank covers 2 × all bets, so every result can always be paid;
  otherwise 422 `bank_limit` with the highest bet that still fits. A bet is final. Before betting, that highest bet is
  sent only to a member within reach of the table (*Where*) who is in no round, because it lets a reader work out exact
  bets and nearly the whole bank (D260).
- [ ] **Start** (OQ-375). Betting lasts at most 60 s. The banker may deal earlier once there is a bet, and cards are dealt at once when the sixth player has
  bet. With no bet the round is cancelled and the bank returned. The banker may cancel only before the first
  bet; closing the waiting sheet then cancels too.
- [ ] **Deal.** Two cards to each player and two to the banker. If the banker has xì bàng or xì dách, the round goes straight to
  the reveal, because no draw could change a result.
- [ ] **Players draw.** All players have the same 40 s to **Draw** ("Rút") one card at a time or **Stand** ("Dằn"). A hand ends only
  when its player stands or the time ends, also at five cards, over 21 or with a special hand. So the moment
  a hand ends never tells the banker what it is.
- [ ] **Banker draws.** When all players have ended, the banker has 30 s to draw or stand by choice, from 16 like a player
  (OQ-362), seeing only their own cards and how many cards each player holds.
- [ ] **Reveal ("xét bài").** When the banker ends, all hands are shown together for 10 s (OQ-374). Results and ledger rows are
  written in the same transaction, once per round, when the 10 s start. The round is then finished for every other rule;
  only the table stays busy until the 10 s are over. All of it takes at most 140 s.
- [ ] **Next round** (OQ-375). The table is then free and any near member may open the next round and be its banker.
- [ ] A draw names the number of cards its holder already has, and opening and betting carry a browser request id, so a re-send never
  draws or pays twice (D168).
- [ ] **Timeout or leaving, banker or player** (OQ-365). Closing the tab, losing the connection, walking away or checking out ends
  nothing and returns nothing, so nobody can leave to escape a bad hand. If the banker is gone during betting, bets
  are still taken and the *Start* rules apply when the time ends. At a drawing deadline the server draws for that hand until it has 16 or more,
  then stands. A member who comes back in time plays on. The hand of a member deactivated during a round is finished the same way and
  what they get back still reaches their ledger.
- [ ] **No scheduler** (as GAM-10). Deck, hands and deadlines are in the database, so a restart loses nothing. An overdue
  step is resolved by the next xì dách request in the org or a participant's own balance read, in seat order from the stored
  deck, so the result does not depend on when it is read.
- [ ] **Maintenance** (SHL-08). While it is on, Managers and Users get 403 `org_maintenance` and cannot act; Admins
  can. An open or running round goes on by the *Start* and timeout rules and pays on the next request that resolves it.
- [ ] **Refusals.** 409: `xidach_off`, `points_off`, `event_running`, `no_table`, `table_busy` (a round is open, running or being shown),
  `not_checked_in`, `round_gone`, `round_started`, `table_full`, `already_playing` (a member is in one round at a time in the
  org, as banker or player), `round_has_bets` (cancelling too late), `no_bets` (dealing too early), `not_your_turn`, `hand_ended`. 422: `not_checked_in_here`, `too_far`,
  `invalid_range`, `bank_too_small`, `bet_out_of_range`, `bank_limit`, `not_enough_points`, `under_16`, `cannot_draw` (five
  cards, over 21 or a special hand), `not_allowed` (D86
  grant accounts, which have no member row). 429: `too_many_xidach_requests`, one write at a time per member with a short
  queue (as GAM-09 *Requests at once*), and `too_many_rounds`, 5 opened rounds without a bet in 10 minutes (D260). Another org's
  table or round is 404 (R6).
- [ ] **Number size.** A bank is at most 1,000,000,000 so that every ledger row fits its 32-bit `integer`. This is a technical ceiling,
  not a game limit.
- [ ] **Who.** Every active member of every tier, Admins included (OQ-368). Grant accounts may configure and watch only.
- [ ] DB tests: two members opening one table at once; parallel bets for the sixth place, for the last of the bank, at two
  tables and over the balance; a re-sent draw; two parallel settlements paying once; an overdue round giving the same
  result whenever it is read; the ledger rows of every finished or cancelled round sum to 0.

**GAM-16 The table on the map and the sheets** (OQ-366, OQ-369)
- [ ] **Words.** "Xì dách" and the hand names stay Vietnamese in the English UI (exception to D36, D255); buttons and the
  rest are English, in `src/ui/copy/xidach.ts`.
- [ ] **Open and join.** On the near member's own screen a button lies on the middle of the table: **Open a round** when it
  is free, **Join** while betting is open; the label with the banker never covers it. The open sheet asks for the range and the bank, with the balance and "You can lose up to N
  cookies". The bet sheet shows the banker's name, the range, the highest bet the bank still covers, the balance, the bet
  and the same line. Both say "Just for fun. Cookies have no cash value."
- [ ] **Play sheet.** Own cards and total, each other person's name and number of cards, whose phase it is, the countdown,
  **Draw** and **Stand** (disabled under 16, with the reason). The banker's sheet is the same and also shows each
  player's bet. The reveal shows all hands, each result by name ("Xì dách", "Ngũ linh", "Quắc") and the viewer's own cookies
  won, lost or returned.
- [ ] **The look** (D276). The top of the waiting, play and result sheets, as panel and as dialog, is a card table:
      green while betting is open, on the viewer's turn and when they won; dimmed while others play; grey when they
      lost; blue for a tie. It holds the phase, the time left and the viewer's own cards; at the result a tape ("You
      won", "You lost", "Tie", or "Even" for a banker whose net is 0), their cookies and their hand. It does not scroll
      away on the panel, and the viewer's result, **Draw** and **Stand** are always in view. In the last 10 s of the
      viewer's own turn the countdown is white with dark red text and a clock. Each other player has two lines at the
      result: name, a tick, cross or equals sign with the word (and the amount, for the banker), then the hand, the bet
      (for the banker) and the cards. A banker over 21 is a hand, not a result. The colours are the same in both themes;
      nothing moves.
- [ ] **On the map.** Every viewer of the room sees the banker, the bet range while betting is open, the players, face-down
  cards, and at the reveal all hands and who won. Each bet is shown only to its player and the banker, the bank only to the
  banker. Nothing lists rounds, wins or losses later.
- [ ] **Updates.** Each change sends a data-free `xidach` room signal (D93) and viewers re-read. While the stream is down
  players poll every 2 s and other viewers use the PRE-06 fallback.
- [ ] Reduced motion: cards appear without dealing or flipping. Suits differ by shape, not colour alone. The sheet is
  keyboard-operable, reads each new own card and the result once, and works at 390 px. The VIS-05 performance bar holds.

*Chatting while playing* (D273; both tables)
- [ ] **Playing does not block the page.** On a wide screen (from the `lg` width, 1024 px, where the chat stands beside the
  map) the waiting, play and result sheets are a panel in the lower right corner of the map area, not a modal dialog: the
  chat, the map, the zoom and the page's other controls stay usable, and nothing is dimmed. The open sheet and the bet
  sheet stay modal, because they ask for cookies. Below that width every sheet stays modal, as today; closing it leaves
  the **Back to xì dách** chip and the round goes on.
- [ ] **The panel never takes the typing.** When it opens or changes by itself (the deal, the banker's turn, the result) the
  focus stays where it is; Enter, Space and other keys typed in the chat never press **Draw** or **Stand**. What
  changed is announced politely. The panel comes next to the map in the tab order, and Escape closes it only while the
  focus is inside it. With the lights off (LAY *Room view*) the panel is hidden with the map, and on a wide screen so is
  the chip.
- [ ] **What it covers.** The panel keeps clear of the chat, the zoom control and the page's fixed buttons, and is at most
  360 px wide (OQ-398). On a low window (below about 650 px of height) it may cover the music controls at the top right
  of the map. It can be folded to one line with the phase, the countdown and, while the viewer acts, **Draw** and
  **Stand** (in a row under that line); folding is remembered until the round ends, so the result shows in full. **X** closes it to the chip, with the same rules as
  today: closing the waiting sheet before the first bet cancels the banker's round, and the panel says so beforehand.
- [ ] Making the window narrower or wider during a round moves the same round between panel and dialog: nothing sent is
  lost or sent twice. A dialog takes the focus, so at narrowing it goes to the dialog's text, never to a button, and
  widening gives it back.
- [ ] **Quick lines** (OQ-399, OQ-400). The waiting, play and result sheets, as panel and as dialog, show a group of six
  buttons, all visible and wrapped over as many rows as they need (two in the panel with a mouse, about three otherwise; no sideways scroll), that post a fixed line to the chat of the round's room, as an ordinary message of the member (PRE-08: stored,
  shown as a bubble, can be unsent, same access, checks and rate limit). The lines are Vietnamese in the English UI, as
  the game's own words are, and fixed in `src/ui/copy/xidach.ts`: "Hên quá!", "Xui ghê!", "Rút nữa đi!", "Dằn thôi!",
  "Nhanh lên nào!", "Ván nữa không?". None says anything about the sender's cards by itself. A folded panel has none,
  and there is none while the chat is not on the page (loading, failed, the welcome and request-seat views).
- [ ] After a press the row waits 3 s before the next one (OQ-401). A refused or lost line says so beside the row and is
  not sent again by itself; a lost one says that it may have arrived. A line waiting for a security check (PRE-08) is
  sent once when the check is answered. It never delays or blocks **Draw** and **Stand**. A member who may not post in
  the room sees no row.

*Sitting at the table* (D269; the new table only; PRE-09 rules unless stated; which chair: GAM-13 *Chairs*)
- [ ] **Walking to the chair.** When the server has accepted an open or a bet, the member's character walks by itself from
  where it is to its own chair by the shortest path and sits; a walk already running is re-routed. The browser tab that
  sent the open or bet starts this, once per round, also when a re-send returns the first result; never another tab and
  never a reload. Nothing moves before the answer, so a refused open or bet (also `not_checked_in` and
  `not_checked_in_here`) leaves the character where it is.
- [ ] **The walk never decides the game.** The open or bet stands and the round never waits for the walk: cards are
  dealt to the place at once. No path: the character stays and the PRE-09 "can't reach" cue shows on the chair. Position
  write lost, or the page closed before it was sent: the character stays where it is, and a click on the chair or **Back
  to my chair** sends the write again. Write refused because the chair is not theirs (409 `not_your_chair`): the
  character moves to a free tile beside the chair, or home without one. A page closed later leaves it seated (D170). In
  each case the member may go to their chair later (*Walking away and back*).
- [ ] **One owner per chair.** During a round, until the reveal is over, the server lets only the participant a chair belongs
  to sit down on it; anyone else, and everyone when no round is on, gets 409 `not_your_chair` (R7). A repeated position of
  someone who already sits on the chair is accepted and changes nothing. Two bets at once get two seat numbers, so two
  chairs. If someone from an earlier round still sits on the chair, the owner gets it and the other character stands on the
  nearest free tile beside it (one of its four neighbours that can be reached from their own seat), or returns to its own
  seat when there is none. That member reads once "A player in the new round has this chair, so you stood up.".
- [ ] **Not playing.** A member of the room who clicks a chair that is not theirs does not move and reads "Chairs are for
  players. Open or join a round to sit here."; a participant of the round reads "That chair is another player's." instead.
  Arrow keys treat it as blocked. Everyone may stand on the set's open floor.
- [ ] **Walking away and back.** A participant may walk anywhere during the round. Their cards and name stay at their
  place and nobody else can take the chair. They return by clicking their chair, stepping onto it with an arrow key, or
  with a **Back to my chair** button beside "Back to my seat", shown only while they are in the round, checked in to
  this room and away from the chair. The game never pulls them back.
- [ ] **When the round ends or is cancelled** (OQ-395, default). Everyone stays seated until they walk away or a later round
  gives their chair to someone else (*One owner per chair*). Once they have left it, they cannot sit down again without a new round.
- [ ] **Check-out and layout changes.** Check-out, and every other PRE-09 rule that clears a position, empties the chair;
  the round goes on (GAM-15) and the cards and name stay. Moving or removing the table clears everyone on its chairs:
  they draw at their own seat, or on the spawn tile in a lobby (PRE-16). After a move, cards and names show at the new
  place and participants can go back to their chairs. After a removal: GAM-13 *Stopping*. A server restart empties the
  chairs and changes nothing in the round.
- [ ] **Cards and names.** Each place's cards lie on the table top in front of its chair, before and at the reveal, with
  up to five cards. At the table each person has one name: while the participant is not on the chair, their name shows
  at the place (left out only where a person from an earlier round sits on that very chair and their tag or face is in
  the way; the list beside the map has it); once a person rests on a chair, their own tag shows round it instead (above the two upper side chairs
  and the banker, outwards from the two side chairs, below the two lower ones). Someone who walks elsewhere keeps the
  name tag on the character (PRE-09). At rest, no character, pet, name tag, status pill, state label or button covers
  a card, with 7 people, long Vietnamese names and at every zoom; long names are shortened, in full on hover or focus.
  For the two lower chairs the name tag and status pill therefore sit below the character. A chair's tag is as tall as
  a place name and has no presence dot. The status pill becomes its icon, then hides, where it would cover another
  label or leave the map. Against a wall with no room above an upper chair the tag lies over the body, under a lower
  chair over the legs, and that person has no status pill. In a room hardly larger than the set, below zoom 0.9, the
  state label and button may cover a card. Chat bubbles, emotes, people walking past and a Butterfly may cover a card
  for a moment. Below zoom 0.5 the names, tags and pills are hidden on the map; the list beside it shows the names.
- [ ] **Pets** rest by the VIS-08 rule, but never on the table top.
- [ ] Reduced motion: the character appears on its chair without a walk.
- [ ] **Keyboard, screen reader, phone.** The chairs are not seven extra tab stops: **Back to my chair** is the one
  labelled control. The live region says once "You are at the xì dách table". At 390 px the whole set can be panned into
  view and both Back buttons fit without covering each other.
- [ ] Sitting is a PRE-09 position: server memory only, no table, audit row or log, org-scoped (R6).
- [ ] Unit tests cover the seat-to-chair table, the open floor, a set against the top wall (warning, and no path to the
  banker's chair), the owner rule for participants and others, freeing a held chair for its owner, clearing on a move
  and a removal, an old table without chairs or walk, and card boxes against tag boxes. DB test: two parallel bets get two chairs.

**GAM-17 Fairness, cookies and privacy** (OQ-367, OQ-370, OQ-371, OQ-376)
- [ ] **Server deals.** The server shuffles with a cryptographic random generator after betting closes, stores the order, and
  never reshuffles. No client value, setting or Admin control affects a card.
- [ ] **Hidden cards stay on the server.** Before the reveal an API answer holds only the caller's own cards and, for everyone
  else, only the number of cards. The banker gets no more than the others: never a player's cards or total, whether a hand is
  over 21, has ended, is a special hand or was played by the server. The deck is never sent. No undealt or hidden card is in
  a signal, log, error or audit row. Unit tests cover this for the banker, players, spectators, Managers and Admins, and the R6
  rule on every endpoint. simap cannot stop people from telling each other their cards.
- [ ] **Ledger.** Two sources: `xidach_hold` (− the bank, or − 2 × the bet) and `xidach_return` (+ what is left after the
  result; no row when nothing is left), ref = round id for the banker and hand id for a player. The rows of a round sum to 0.
  Each hold is written under the member's lock (PTS-01), so parallel requests cannot overspend. They are never earned, never
  reversed (PTS-03) and count toward no kudos or Manager limit.
- [ ] **Boards** (OQ-367). They change the balance, and so **Top đại gia**. They never count in **Top Hoa Hậu** or **Kẻ hủy
  diệt cookie**.
- [ ] **Event hold** (OQ-376, amends D242). Starting a hold first resolves every overdue round. If a round in the org is still
  open or running it is refused with 409 `xidach_running`, also when a round opens at the same moment, and the page says to
  turn xì dách off and try again in about two minutes. Otherwise a member could keep a whole balance out of the hold by
  opening a round just before it. Returning a hold is never blocked.
- [ ] **History** (PTS-05). A player's rows name the banker ("Xì dách held · banker Lan", "Xì dách returned · won 20 from
  Lan"); the banker's rows name the players and each result. So an Admin who opens a member's history sees who won from whom.
- [ ] **Notifications.** None in NTF-01 or Web Push, and no PTS-14 pop-up.
- [ ] **Cookie rules** (PTS-13). While the game is on, one row says that the opener is the banker and sets the bet range, what
  each hand pays, that 2 × the bet is held, and that a tie moves nothing.
- [ ] Rounds are not audited one by one (the round rows and the ledger are the record), and are never on the Dashboard, in exports
  or used for evaluation (PTS-10).

*Out of scope (P1):* the house as banker; the banker checking players one by one (OQ-374); a bank shared by several members;
doubling a bet during a round, split, insurance and side bets; bets by spectators; practice rounds without a bet; private tables and invitations; win boards,
streaks and tournaments; chat at the table; sounds; play away from the table or across orgs; choosing or swapping chairs;
chairs for spectators; turning or resizing the table (D269).

**Tug-of-war machine (GAM-18 to GAM-22)** (2026-12-29 from Ming's idea: "branstorm máy trò chơi đập đập kéo co như ở các
game center"; the points under *Decided* are D256, every other detail is an accepted default of OQ-377 to OQ-388, D257; needs PRE-09,
PTS-01, GAM-01 and LAY-07)

An arcade machine for one member against the machine: tap fast to pull the rope, hold to brace. It is the fourth game.

*Decided by Ming (2026-12-29, D256):*
1. **One member plays against the machine**, not two teams ("ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi").
2. **Build it without a prototype** ("làm luôn không thử").
3. **Five rewards, in this order: 50, 100, 200, 300, 500 cookies** ("các mức thưởng sẽ lần luọc là 50 100 200 300 500
   cookie").
4. **A play costs 50 cookies** ("1 lượt chơi tốn 50 cookie").
5. **A lobby may have several machines** ("Có thể đặt nhiều máy trong sảnh").

*Problem.* Every game so far needs a draw time or a willing colleague. Nothing on the map can be played alone, at any
time, in under a minute, and won by skill.

*Success signal* (checked by hand, no new analytics, §9): after a month with the game on, the machines are used in most
weeks by more than a few members, some members reach the dragon and some do not, and shop prices still mean something.

*Economy: the main risk* (OQ-377). SiLoteri aside, the other games only move cookies between members; this one creates
them. If every win paid, a member who can beat the last opponent would gain 450 cookies in about 20 seconds, without end.
So by default each opponent pays once per member per week:

| Opponent | Reward | Net after one 50-cookie play |
|---|---|---|
| 1 | 50 | 0 |
| 2 | 100 | 50 |
| 3 | 200 | 150 |
| 4 | 300 | 250 |
| 5 | 500 | 450 |
| **All five, each won first try** | **1,150** | **900 a week at most** |

For comparison, a normal week at the default settings is about 40 to 50 cookies: 25 from five early check-ins (5 each,
PTS-04), 10 more if the Admin turns on the first check-in rule (2 each, OQ-190), and about 15 from Thanks (3 sent per member
per week, 5 cookies each, PTS-02). Grants, missions and one-off rules come on top. So a full week on the machine is worth
about 18 to 22 normal weeks, and more than one pet (500, PTS-09). The other side: a play costs about a week of normal
earning, so a new member can seldom afford a second try. That is why the first opponent must be easy (GAM-19).

*Cheating* (OQ-381). An auto-clicker or a script can play a perfect match, and simap cannot reliably tell. Members have
cheated before (D253). The checks in GAM-20 stop only crude cheating; the real protection is the weekly limit.

*Constraints.* The GAM constraints above apply (no money, R6, R7, PTS-10). No cookies move between members: the fee goes to nobody
and the reward comes from the system.

*Phases.* P1: GAM-18 to GAM-22. Extras in §10, each needing Ming's go.

**GAM-18 Machine and settings (Admin)** (D256 decisions 3 to 5; OQ-379, OQ-385, OQ-387)
- [ ] **Fixture.** `machine.tug`, a library key seeded per org by an expand-only migration (R2, like `arena.pet`): palette
  group "games", 2 × 1, blocking, not directional, not sittable, fixed size. Unlike the other game fixtures a room may have
  **several**, by default at most 10 (422 `tug_machine_limit`), in any number of rooms, lobby or not (OQ-385). The LAY-08 AI
  generator never places it. Art is drawn by Claude and reviewed by Ming (D138).
- [ ] **Which machine.** A machine is identified by its room and tile, because a layout save replaces the room's fixture rows.
- [ ] **Settings.** Configurations → Gaming gets a section **Tug-of-war**: an on/off switch only (default **off**, no row =
  off). The fee and the five rewards are shown, not edited (OQ-387). Only an Admin changes the switch, any member may read
  it, and every change writes one audit row (SYS-03).
- [ ] The section names the rooms with machines and how many, or says that none is placed and nobody can play. While
  points are off the switch is disabled with "Turn cookies on first", as GAM-01.
- [ ] **During an event** (OQ-379): while the event ranking is on (PTS-02, D241) no new play starts (409 `event_running`),
  and the section and the machine say so.
- [ ] **Stopping.** Turning the game or points off, turning the event ranking on, removing or moving the machine, or disabling or
  deleting its room stops new plays at once. A running play finishes and pays, also while points are off (as GAM-08).
- [ ] Keyboard-operable, screen-reader labelled, works at 390 px.

**GAM-19 Match and opponents** (D256 decisions 1 and 3; OQ-378, OQ-383)
- [ ] **Match.** After 3-2-1 a match lasts at most 15 s. Each tap pulls the rope towards the member; without taps it
  drifts to the machine; **holding** braces: no pull, but the rope hardly moves. Pulling the marker over the member's
  line wins at once, and over the machine's line loses at once. When the time ends, the side with the marker wins; exactly in the middle the
  machine wins.
- [ ] **Five opponents, in order.** Each shows what it is about to do, by its pose and by a word and icon.
  1. **Sleepy cat** (50): falls asleep now and then. Pull while it naps.
  2. **Buffalo** (100): lowers its head, then yanks hard. Brace in time or lose much rope.
  3. **Monkey** (200): pulls in an irregular rhythm. Pull in its pauses.
  4. **Elephant** (300): starts slowly and gets heavier until the end. Take the lead early.
  5. **Dragon** (500): naps, yanks and changes rhythm.
- [ ] **Ladder.** One paid play is one match against one opponent. The cat is open to everyone; each next opponent opens by
  beating the one before it in the same week. The week is Monday to Sunday, UTC+7 (as PTS-08), taken from the start of the play; the
  ladder starts again each week.
- [ ] **Fair to slower fingers.** At most 10 taps a second count; more are ignored. A test simulation shows that a steady
  6 taps a second with the right reactions beats every opponent, that 4 taps a second beats the cat, and that fast
  tapping without ever bracing loses to the buffalo and the dragon.
- [ ] The match is a pure lib function in fixed time steps with whole-number maths, used by the browser and the server: the same start value
  and input always give the same result.

**GAM-20 A play** (D256 decision 4; OQ-377, OQ-381, OQ-382, OQ-384)
- [ ] **Where.** Starting needs an active check-in in the machine's room and the member's own character within 2 tiles of
  the machine (the GAM-03 *Where* rule), checked only at the start.
- [ ] **Start.** The server checks the rules, takes the fee (`tug_play`, −50) and stores the play with a random start value
  in one transaction under the member's lock (PTS-01). If the start fails, nothing is charged.
- [ ] **Result.** The browser plays the match and sends only its list of presses and releases, never a result. The server
  replays it and decides. It refuses (422 `invalid_timeline`) input that is out of order, longer than the match, too large, or
  sent sooner than the match could have been played.
- [ ] **Reward.** The first win over an opponent in the week pays its reward (`tug_reward`), in the transaction that stores
  the result. A database rule allows one paid win per member, opponent and week. Playing a beaten
  opponent again costs 50 and pays nothing; the sheet says so before the member pays.
- [ ] **Leaving** (OQ-382). Closing or reloading the page, or losing the device, ends the match as lost, and the fee is not
  returned; otherwise a losing member could reload for a refund. A short network loss or a server restart does not matter: the match
  runs in the browser, which keeps sending the result for up to 2 minutes after the match. After that the play counts
  as unfinished: no reward, no refund.
- [ ] **One at a time.** A machine takes one player at a time and is free again when the result arrives, or when the match time is
  over. A member has one match at a time in the org; after its match time they may start a new one, which closes the
  old play as unfinished.
- [ ] **Re-sends** (D168). Starting and sending the result carry a browser request id or the play id, so a re-send never charges or
  pays twice and returns the first answer.
- [ ] **Refusals.** 409: `tug_off`, `points_off`, `event_running`, `no_machine`, `machine_busy`, `not_checked_in`,
  `already_playing`, `play_closed`, `tug_rules_changed` (a tab with older game rules, before the fee; D261). 422: `not_checked_in_here`, `too_far`, `opponent_locked`, `not_enough_points`,
  `invalid_timeline`, `not_allowed` (D86 grant accounts, which have no member row). Another org's machine or play is 404 (R6).
- [ ] **No scheduler.** An unfinished play needs no clean-up: its stored times say when it is over.
- [ ] DB tests: two members starting on one machine, one member starting on two, a start with too few cookies, a re-sent
  start and result, two parallel results paying once, a second win in the week paying nothing, a play across Sunday midnight
  counting for the week it started in.

**GAM-21 The machine on the map and the sheet** (OQ-384, OQ-386, OQ-388)
- [ ] **Play button.** On the near member's own screen **Play** floats on the nearest free machine. A busy machine shows who is
  playing.
- [ ] **Sheet.** The five opponents with reward and state (open, locked, beaten this week), the fee, the balance and "Just
  for fun. Cookies have no cash value." Paying starts 3-2-1. The match shows the rope, the opponent and its warning, the time left and one
  big button. Space or the button: tap to pull, hold to brace. Key repeat is not a tap. Leaving during a match
  asks first and says the fee is lost.
- [ ] **On the map.** Everyone viewing the room sees the character facing the machine, the opponent on its screen, and for a few seconds
  a win ("Lan beat the buffalo!"). The rope is not shown live, a loss is not announced, and nothing lists plays later.
  Each start and end sends a data-free `tug` room signal (D93).
- [ ] **Hold to play.** A switch on the sheet for members who cannot tap fast: holding pulls at a steady 6 taps a second and letting go
  braces. Same opponents and rewards, open to everyone, no reason asked. The browser remembers it.
- [ ] **Accessibility.** With reduced motion nothing shakes or flashes and warnings still show as a word and icon. No
  warning relies on colour, motion or sound alone. The time and the result are announced once each, not every second.
- [ ] **Phone.** Works at 390 px with one thumb; tapping never zooms, scrolls or selects text.
- [ ] The VIS-05 performance bar holds with the highest number of machines in the room, all in use. Words in `src/ui/copy/tug.ts` (D36).

**GAM-22 Cookies, records and privacy** (OQ-379, OQ-380; PTS-10)
- [ ] **Ledger.** Two sources, both with ref = play id: `tug_play` (−50) and `tug_reward` (+ the reward). Never earned, never reversed
  (PTS-03), counted toward no kudos or Manager limit.
- [ ] **Boards** (OQ-380). Both change the balance, and so **Top đại gia**. The fee is a spend and counts in **Kẻ hủy diệt
  cookie**, like a SiLoteri ticket; the reward is not subtracted. Neither counts in **Top Hoa Hậu**.
- [ ] **Event hold** (D242). A hold may start during a play. A reward paid after it stays with the member as event cookies, as for
  SiLoteri; at most one play per member is affected.
- [ ] **History** (PTS-05): "Tug-of-war play · Buffalo", "Tug-of-war won · Buffalo". **Cookie rules** (PTS-13): while the game is on,
  one row with the fee, the five rewards and "each opponent pays once a week".
- [ ] No NTF-01 notification and no PTS-14 pop-up: the sheet already shows the result.
- [ ] Plays are not audited one by one (the play row and the ledger are the record), and are never on the Dashboard, in exports or
  used for evaluation. Only the member sees their own ladder and results, apart from the moment on the map.

*Out of scope (P1):* two players or teams; free practice; room records and win boards; seasonal opponents; a special
item for beating the dragon; sounds; Admin-set fee, rewards or difficulty; detection of auto-clickers; play away from the machine
or across orgs.

### v1 done means
- Every acceptance criterion above passes, except those waiting on an open question that Ming has deferred.
- Light unit tests cover each locked invariant check, seat code generation, token verification, role mapping and org
  scoping (D2). seatMGT's e2e flows (sign in, manager assigns, devices, seat-request flow, layout designer) are checked
  by hand before go-live; an e2e suite is a later candidate.
- The app is deployed to production at `simap.mmlabs.online` through the `migrate` → replace flow, and seatMGT can be
  switched off. simap starts empty; orgs enter their data from scratch (D6).

## 7. What changes vs. seatMGT

| Area | seatMGT | simap |
|---|---|---|
| Tenancy | One office, global data | Multi-org: every row belongs to an Identity org, scoped by the token's `org` claim (D5) |
| Auth | better-auth with email/password, local `Account`, `Session`, `AuthCredential`, `Verification` tables, server session cookie | mmlabs Identity tokens held in browser memory, bearer calls to route handlers (D4). No local credential or session tables. The account is the token `sub`. |
| Roles | `Account.role` column, changed in-app (`setAccountRole`) | Org roles (`org_roles`) granted in Identity; admins appointed by mmlabs Super Admin (D5) |
| Data access | Prisma, server actions, whole DB loaded into a client store | `pg` + SQL behind route handlers; pages fetch what they show (D2, D4) |
| Database | Prisma on its own Postgres | Its own database and role `simap` on the shared mmlabs Postgres (D3) |
| Migrations | Prisma migrations, forward only | tudocuatui migrator: plain SQL, forward-only, expand/contract (D3). Applied by the one-shot `migrate` container. |
| Tests | Vitest against a real DB + Playwright e2e | Light Vitest unit tests only in the first phase (D2) |
| Data | seatMGT production data | None moved; start empty (D6) |
| Deploy | Its own Dockerfile and compose | tudocuatui pattern: image, home server, Cloudflare Tunnel, `migrate` before replace, config through the deployment repo |
| Seat status | Stored `SeatStatus` column kept in sync by hand | Not stored; derived (invariant 6) |
| Room metadata | `layoutMeta` JSON (`podCols`, `podRows`, `seatCount`, `floor`, `features`) | Real `floor` field. Seat count is computed. Pod/grid capacity fields are dropped along with the legacy editor. |
| Seat geometry | Three overlapping sets (`posX/posY`, `col/row/colSpan/rowSpan`, `x/y/rotation/w/h`) | One set, owned by the single layout editor |
| UI language | English | English by default, all copy in per-feature copy files so another language can be added (D36) |

**Not carried over:**
- The legacy layout editors: route `edit-legacy`, redirect `edit-new`, `components/seatmap/_legacy`,
  `RoomFeatureTile`, and the `@deprecated` actions `saveSeatPositions`, `addRoomRow`, `addRoomColumn`,
  `addRoomFeature`, `moveRoomFeature`, `deleteRoomFeature` (LAY-04 capacity "walls").
- Mock data (`src/lib/mock/data.ts`, the client `AppStore` fed from it), `dev.log`, and seed files with real-looking
  data. Dev and test seeds may exist but contain no production data.
- better-auth (`/api/auth/[...all]`, `lib/auth/*`). (The `cannotSeat` flag is kept and now blocks assignment, D26.)

## 8. Non-functional requirements

- **Language (D36, D40):** UI copy is **English** by default and v1 ships English only. All user-facing text lives in copy files (no literals in
  components) so another language can be added later. People's names and data stay as entered: Vietnamese diacritics
  must display, sort and search correctly. Text is stored as Unicode NFC. Code, comments, docs and commits in English.
- **Time (D35):** stored in UTC, shown in Asia/Ho_Chi_Minh (UTC+7) for every org in v1; a per-org time zone is a later candidate.
  The presence work day (PRE-05) uses the same UTC+7 day for every org (D79), and so do the points cutoff, weeks and
  months (PTS-02, PTS-07, PTS-08).
- **Security:**
  - Role checks run on the server for every route handler, server action and protected page (SYS-01). The UI only
    hides what the server already refuses.
  - Token verification fails closed (AUT-02).
  - No secrets, tokens, raw claims or personal data in logs or client bundles. Logs carry only fixed error codes.
  - Mutating requests are protected against cross-site use.
  - Points rule (D161, PTS constraints): points data is org data under R6; the account's own cross-org total is
    assembled in the browser from per-org calls, never by a server query across orgs.
- **Config:** from environment variables only. Names go in `.env.example` with no values (R3). The `DATABASE_URL`
  secret comes from the deployment repo's env file, never from the image. `SIMAP_AI_KEYRING` (LAY-08, D117) holds the
  master keys that encrypt per-org AI API keys (ids + keys, first = current); it also comes from the deployment env
  file. Per-org AI API keys are stored encrypted in the DB (D111), not in env. LAY-08 phase 2 (room plan images) adds
  no env variable and no outbound host: images live in Postgres and go to the providers already listed below. LAY-08
  phase 3 (new room from floor plan, D203) adds none either.
- **Database:**
  - Every schema change ships with a reviewed forward-only migration that keeps the previous image working
    (expand/contract). An applied migration is never edited (R2, D3). Rollback = previous image, or fix forward, or
    restore the pre-release backup.
  - Every org table has `org_id NOT NULL` and every unique key and foreign key includes it.
  - Invariants are backed by constraints where Postgres allows, for example a partial unique index for one primary
    device per seat.
  - All multi-row changes run in one transaction.
- **Availability:** a single instance on the home server is acceptable. A short window during deploy is acceptable.
  The app needs outbound network access to `api.mmlabs.online` (JWKS), and for LAY-08 to `api.anthropic.com` and
  `generativelanguage.googleapis.com` (D112, approved by Ming 2026-12-11, D190).
- **Size:** a handful of orgs at first, each with tens of rooms and hundreds of seats, members and devices. Lists are
  paginated or bounded.
- **Accessibility:** forms and actions work by keyboard. Status is never shown by colour alone. Decorative motion
  (VIS-05 ambient frames, SHL-06 snow) honours `prefers-reduced-motion`, never takes pointer or keyboard input and
  never carries meaning.
- **Browsers:** current desktop Chrome, Edge, Safari and Firefox. The room view and seat detail must work on mobile;
  the layout editor is desktop only.

## 9. Non-goals (v1)

- Local accounts, passwords or SSO/AD inside simap. Identity owns accounts and passwords; simap only hosts the
  Identity sign-up and password-reset screens (D53).
- Time-based booking, reservations, hot-desking, QR check-in, seat auto-release, waitlists, meeting-room booking.
  **Presence check-in is in scope** (PRE, D76): self check-in in the app or through a third-party check-in system, only
  to a seat the member already occupies, ended by check-out or the end of the UTC+7 day. The end-of-day check-out ends
  presence only; the seat stays assigned. Presence is display-only and never used for attendance or reporting (D78);
  the single exception is the PTS-04 early check-in points rule (D164), which adds no report, export or arrival-time
  view.
  The same holds for free movement (PRE-09): a character's position or a sit on a public chair or sofa is never a
  booking, location proof or attendance signal, and positions are never stored or reported.
- Buildings/floors/zones as separate entities (a room has a `floor` text field only). Multi-org **is** in scope
  (D5); several sites inside one org are modelled only through room names and the `floor` field.
- Creating orgs, appointing org admins, billing or plans inside simap (the admin portal owns these). Entitlements
  (`ent`) are not read or enforced in v1 (D9).
- Moving seatMGT data (D6).
- Notifications by email or push, notification preferences and digests, calendar integrations, visitor/guest flows.
  Exceptions: a Web Push notification to a member mentioned in room chat (D105; SIM-101, SIM-102), push for any other
  event stays a non-goal; the **in-app notification centre is in scope** (NTF-01, D118), and so is the **in-app org
  announcement popup** (NTF-02, in-app only: no email or push for it either).
- Analytics beyond DSH-01 and the DSH-03 seat-usage history (D123): presence-based reporting, scheduled reports,
  other trends.
- Native mobile apps or offline mode.
- Import from Excel (`.xlsx`) or any format other than CSV, and import that edits or deletes existing rooms or
  devices. **CSV create-only import of rooms and seats** (ROO-04, D119) **and of devices** (DEV-13, D128) **is in
  scope.**
- `.xlsx` export: CSV is the only export format (D27, D120).
- For the visual overhaul (VIS): a game engine or new rendering library (D41); any art from the Pixel Agents repo
  (its art licence is unclear); AI pixel-art generators (D138); photos on the map (D44); pixel styling of management
  screens (D52, D139). Points, unlocks, a shop and rankings are a separate feature, PTS (D160).
- For points (PTS, D160): buying points with money or turning them into money; moving points between members other than
  by a cookie gift (PTS-16, D233), a pet battle pot (GAM-10, D236) or a xì dách round (GAM-15, D254); moving points between orgs; ranking across orgs; using points, kudos or ranks for performance evaluation, reports or exports; an
  in-app survey builder (missions link to external forms, D165); streaks or attendance-based badges.
- For games (GAM, D210): any real money, payment, cash-value prize or prize other than cookies; real lottery results
  or any external lottery data; buying lottery tickets away from the kiosk; a list of players or losers; bets by anyone
  but the two fighters of a pet battle (D236) and the banker and players of a xì dách round (D254).
- For music (PRE-13 to PRE-15, D173): streaming services or links (Spotify, YouTube, radio URLs), downloading audio
  from YouTube or any URL on the server (D177: YouTube ToS and copyright, risk to the shared Drive), member uploads
  outside a lounge they are checked in to (D177), voice or calls, sound effects for emotes, chat or other events, and any listening history, play counts or reports.
- For chat images (PRE-08 *Images*, Ming 2026-12-11): an upload button, file picker or camera button (Ming:
  paste or drag and drop, not upload, "cho kéo thả, k có nút upload"; no phone fallback, OQ-217, D192), files other than one static PNG or JPEG image per message, WebP, video and animated images, captions on the image message itself, thumbnails, a download button, image editing,
  galleries, image search and automated content scanning.

## 10. Later candidates (not v1; need Ming's decision to move up)

- From seatMGT open items: Viewer tier (D25: not v1). `.xlsx` export was dropped (D120, now a non-goal); the floor-plan
  background image (D20) is merged into the LAY-08 image-input later phase (D121).
- Playwright e2e suite and DB integration tests (after the first phase, D2).
- Plan limits from Identity entitlements (`ent.limits`, e.g. max seats per org) (D9: not now).
- From the non-authoritative draft PRD: building/floor hierarchy; time-based booking with QR check-in and
  auto-release. None of these is in seatMGT, and none is in v1. (Bulk CSV import moved into scope as ROO-04, D119; the
  in-app notification centre as NTF-01, D118.)
- Presence social extras (PRE phase P3, from the 2026-11-26 brainstorm; only after PRE ships), other than room chat.
  Room chat with speech bubbles moved into scope as PRE-08 (D92, 2026-12-01); presence status, emote reactions and
  find a colleague as PRE-10, PRE-11, PRE-12 (D156–D158, 2026-12-08); browsing chat by day was already PRE-08 (D159).
  Hand-slot props for statuses (VIS-01 hand slot) stay here (D156). Each remaining extra needs its own
  scope and Ming's decision; chat stays one channel per room (no direct messages, threads, edits, files or reactions)
  unless Ming decides otherwise.
- Free movement extras beyond PRE-09: walking in a room other than the check-in room, diagonal or free-pixel movement,
  collision between standing characters, emotes or gestures at a position, "fly to a colleague" by position (SIM-091
  stays seat-based), more sittable items than `chair.public` and `sofa`, and keeping positions across a server
  restart or in the DB.
- Music extras beyond PRE-13 to PRE-15 (D173), each needing Ming's decision: several jukeboxes per room, shuffle,
  a per-source volume per listener, skip votes or reordering in the lounge, sound damped by walls, listening outside
  the check-in view, and keeping playback or the lounge queue across a server restart (unless OQ-160 says so). A
  YouTube embed option for the lounge (deferred, not decided, D177, Ming 2026-12-09; it cannot be synced or
  falloff-mixed like library audio and brings YouTube's own terms).
- Points, unlocks, shop and rankings moved into scope as PTS (D160–D166, 2026-12-08). Points extras that stay here,
  each needing Ming's decision (seasonal gifts, an Admin grant to everyone at once, moved into scope as PTS-15,
  D217): scheduled or recurring gifts, repeatable or recurring
  missions, inventory-check missions with a device scan, a public kudos feed, other sinks than wardrobe items (seat
  decorations, map items), badges, team or group rankings, and a per-org time zone for cutoffs (D35). An
  Admin-configurable currency name or icon per org (out of scope of D179, which fixes the name Cookies for every org).
- Pet extras beyond VIS-08 (D208), each needing Ming's decision: several pets out at once, member-chosen pet names,
  pet colours or clothes (Ming ruled both out for phase 1), pets that walk on their own (wander) or play with other
  pets outside an arena match (pet battles moved into scope as GAM-08 to GAM-12, D236), pet sounds, pets off the room maps (Online cards, chat avatars: OQ-255), and pet positions shared through the
  server (a match only tells viewers which two pets stand on the arena, GAM-11). VIS-08 phase 2 (hearts on click, Admin-uploaded pets) is approved (Ming, 2026-12-16) and waits for its
  tickets.
- Game extras beyond GAM P1 (D210), each needing Ming's go: SiLoteri phase 2 — a hand-held ticket prop (VIS-01 hand
  slot, with the status hand props of D156), a walking ticket-seller NPC, and draw sounds (sounds also need a D157
  amendment); more games as sections of Configurations → Gaming; more kiosks per org.
- Pet battle extras beyond the GAM-08 to GAM-12 MVP (D236), each needing Ming's go: win boards, ranks, seasons and
  tournaments; playing against the machine; matches with no stake; challenging a chosen member with a notification;
  rematch button; own move effects or attack frames per pet; sounds.
- Tug-of-war extras beyond GAM-18 to GAM-22 (D256), each needing Ming's go: a special item for beating the dragon (the GAM rule
  that cookies are the only prize would change), room records (the GAM rule that no screen lists who played would change),
  seasonal opponents, sounds, free practice, two players on one machine.
- Drawing the remaining code-drawn furniture placeholders (rack server, phone, PC, dual monitor, whiteboard, glass
  partition, stairs, elevator, bookshelf, floor lamp, `desk.pair`, keyboard, mouse): OQ-99.
- Seasonal decorations on top of SHL-04 colour themes (Ming, 2026-12-06: out of SHL-04 scope, he tickets them later):
  banners (decorative art; the Admin text announcement is NTF-02 and unrelated), seasonal sprite items (Santa
  hats on characters), seasonal map tiles, seasonal copy or logos, and effect
  kinds other than snowfall and the season cursor. The Christmas decor items on the map (tree, snowman, Santa, Snow
  Queen) are LAY-07 *Christmas decor* (SIM-250, Ming, 2026-12-17). Falling snow and the
  season cursor moved into scope as SHL-06 (Ming, 2026-12-07). More seasons after Christmas (Tet, Halloween…) are list
  entries on the SHL-04 framework, each with its own palette and, optionally, SHL-06 effects. Tết is SHL-07
  with LAY-07 *Tết decor* (D229). Tết extras kept here, each needing Ming's go:
  fireworks or a Giao thừa countdown (a new effect kind, OQ-334), a lì xì / red-envelope cookie mechanic beyond the
  PTS-15 bulk grant (OQ-338), Tết hand props on characters (áo dài moved to VIS-06, D251), a Year of the Goat mascot beyond the map
  decor `decor.tet.goat` (D238), banners and sounds.
- Scene extras beyond PRE-17 (2026-12-29 brainstorm), each needing Ming's go: extra poses, a room album (pictures stored
  on the server), swappable backdrops, and other scenes than the two Tết ones (Hội An, street café, beach, podium).
- More everyday decor items (same brainstorm; Ming asked for more decor, this first batch of six is a proposal and needs
  his go): aquarium, beanbag, trophy cabinet, green plant divider, flower bicycle, stone tea table set.
- Announcement extras beyond NTF-02, each needing Ming's decision: a write from mmlabs into every org (a platform
  sender publishing once to all orgs; not built: OQ-177 chose per-org Admins, and it would need a decision against R6
  and D86), targeting by room, group or tier, scheduled or auto-expiring announcements, severity levels, editing a
  published text, several announcements at once, realtime push to open tabs, a bell copy or an "earlier
  announcements" (changelog) list for members, and named read receipts.

## 11. Open questions

Owner: Ming for all of them. Each blocks the tickets named after it. IDs are stable: an answered question moves to
`work/decisions.md` and keeps its number here, marked answered. Gaps in the numbering are intentional.

**Answered (see `work/decisions.md`)**
- **OQ-1 Data migration** — answered D6: no seatMGT data is moved; simap starts empty.
- **OQ-2 Member ↔ account link** — partly answered D5/D6: users belong to the org in Identity. Remaining detail is OQ-34.
- **OQ-3 Join policy and role grants** — answered D5: org admins are appointed by mmlabs Super Admin in the admin
  portal (as ricotdin). How managers/users enter an org: OQ-33.
- **OQ-5 Role-change delay** — answered D7: re-mint or revoke the token on role change.
- **OQ-6 Session location** — answered D4: option A, token in browser memory, bearer to route handlers.
- **OQ-7 Hostname and app key** — answered D8: `simap.mmlabs.online`; Ming registers the app later.
- **OQ-24 Down migrations** — answered D3: forward-only, as tudocuatui. CLAUDE.md R2 updated.
- **OQ-31 Scaffold choices** — answered D2: same tooling as tudocuatui, no extras, light unit tests only.

- **OQ-4** — answered D15 (highest tier wins). **OQ-32** — answered D10 (Super Admin only). **OQ-33** — answered D11
  (invite from simap + admin portal). **OQ-34** — answered D12 (no records without an account). **OQ-35** — answered
  D13 (several orgs per account). **OQ-36** — answered D9 (no plan limits for now). **OQ-37** — answered D14.

- **OQ-38** — answered D16 ((a) now + (b) request to org-admin-api). **OQ-39** — answered D17.

**Behaviour (seatMGT 🟡 items and gaps found in its code)**
- **OQ-8 Viewer tier.** *Answered D25: not v1 (later candidate, §10).* Add a read-only `simap:viewer` tier (AUT-05)?
- **OQ-9 Request scope.** *Answered D21.* In which rooms may a User request a seat: any room, or a limited set (REG-01)?
- **OQ-10 Self-release.** *Answered D22.* Is REG-03 in v1: can a User release their own seat and remove their own device from a seat?
- **OQ-11 Request for someone else.** *Answered D23.* seatMGT lets any user file a request with another member as the subject. Keep
  that, or self only?
- **OQ-12 Assign to an occupied seat.** *Answered D18.* Replace the occupant (seatMGT behaviour, which demotes the primary), or refuse
  until the seat is released?
- **OQ-13 Manager and other people's devices.** *Answered D19.* `features.md` says a Manager can place and move any device (DEV-04/05).
  seatMGT code lets only the owner or an Admin manage a device. Which is right?
- **OQ-14 Layout style.** *Answered D20.* Keep the free-form editor (what seatMGT ships today), or use a simple grid? Is a floor-plan
  background image in v1?
- **OQ-40** — answered D45, D46, D48. (Was: **OQ-40 Pixel-art assets.**) D42 sets free assets customised in-house as the direction. Open: sourcing
  rules (licences allowed), who customises and with which tool, where sources live, credits page. *Blocks: the sprite
  atlas ticket's final art (placeholder art can start).*
- **OQ-15** — D26. **OQ-16** — D27. **OQ-17** — D28. **OQ-18** — D29. **OQ-19** — D30. **OQ-21** — D31.
  **OQ-26** — D32. **OQ-29** — D33. **OQ-30** — D34. **OQ-8** — D25.

**Device lifecycle (D63, 2026-11-25).** Each has a default the tickets follow until Ming answers (reversible).
- **OQ-41 Who creates devices.** *Answered D63 (default taken).* Ming: "khi admin thêm device". Default: Admin only; Users and Managers no longer
  create devices (supersedes D19 for create). *Blocks: SIM-037.1.*
- **OQ-42 Extension.** *Answered D63 (default taken).* Default: the owner requests a new date, an Admin or Manager approves or rejects; an Admin or
  Manager can also edit the expiry directly. *Blocks: SIM-037.5.*
- **OQ-43 Expiry on transfer.** *Answered D63 (default taken).* Default: the expiry date carries over to the recipient; an Admin or Manager can change
  it. *Blocks: SIM-037.3.*
- **OQ-44 Owner deactivated or removed.** *Answered D63 (default taken).* Default: the device stays assigned (deactivation already returns placed
  devices to the owner's inventory, D34), pending handoffs to or from that member are cancelled, and an Admin can take
  the device back directly (DEV-09). *Blocks: SIM-037.4.*
- **OQ-45 Existing devices.** *Answered D63 (default taken).* simap is not live, so only dev/test data exists. Default: the migration keeps each
  device's owner with no expiry; no backfill. *Blocks: SIM-037.1.*

**Map item catalog (LAY-07, D64, D66, 2026-11-25).**
- **OQ-46** — answered D66: 32 px per tile of the item's size, up to 32 px upward overhang, at most 64 KB, PNG, no APNG.
- **OQ-47** — answered D66: `desk.single` is a catalog row (rename, art per direction; size and slots fixed; one desk
  look per org); `chair.office` is a non-placeable row for chair art. Per-desk looks are a later phase.
- **OQ-48** — answered D66: custom images per direction (n/e/s/w); a missing direction falls back; never rotated.
- **OQ-49** — answered D66: the packed atlas of the licensed pack is committed; Credits page (SIM-033 re-scoped).
- **OQ-50** — answered D66: device types can also pick a bundled package sprite.
- **OQ-51** — answered D66: walls, windows and floors are catalog rows; custom upload allowed for them.

Still open (defaults stand until Ming answers; reversible):
- **OQ-52 Resizing an item that has custom images.** Answered 2026-11-25 (Ming: "mặc định"): the default below. Default: a size change (only possible while the item is not
  placed anywhere) deletes the item's custom images after a warning, since they no longer fit. Alternative: refuse
  the resize until the Admin removes the images. *Blocks: SIM-039.2.*
- **OQ-53 Package sprite on a resized item.** Answered 2026-11-25 (Ming: "mặc định"): the default below. Default: when the item's size differs from the sprite's frame, the
  sprite draws at its own size, bottom-left aligned in the footprint, and the whole footprint blocks; the Admin page
  suggests uploading fitted art. Alternative: nearest-neighbour stretch by whole tiles. *Blocks: SIM-039.4.*

**Device visibility and My Portal (D69–D71, 2026-11-26).** Each has a default the tickets follow until Ming answers
(reversible).
- **OQ-54 Home page.** *Answered 2026-11-26: default approved by Ming (SIM-044/044.1/045/046/047 plans). Amended
  2026-11-26 by D76: a User's home is the check-in room view; Manager/Admin keep the Dashboard plus a "Check in" entry.* Is My Portal the User's home page instead of the Dashboard? Default: the Dashboard stays the
  home page for every tier; My Portal is a nav entry. *Blocks: the My Portal page ticket (nav only).*
- **OQ-55 Devices at seats for Users.** *Answered 2026-11-26: default approved by Ming (SIM-044/044.1/045/046/047 plans).* Do room-map device sprites at seats still show to Users (sprite only, no
  details), and what does the seat panel show about devices a User does not hold? Default: sprites still draw for
  every tier, and for a User the layout API returns per such device only its type/slot (no id, name, inventory
  number, MAC or owner); the seat panel lists the User's own devices in full and only "N other devices" for the rest.
  *Blocks: the device visibility ticket (layout and seat APIs).*
- **OQ-56 Profile photo limits.** *Answered 2026-11-26: default approved by Ming (SIM-044/044.1/045/046/047 plans).* Default: PNG or JPEG (no APNG or other animation), square, 64 × 64 to 512 × 512 px,
  at most 256 KB, stored and served like device type images (SIM-036.5); no server-side resizing (no image library,
  stack unchanged). *Blocks: the profile photo ticket.*
- **OQ-57 Where the photo and the character show.** *Answered 2026-11-26: default approved by Ming (SIM-044/044.1/045/046/047 plans).* Default: the photo shows in the shell avatar, the Members list and
  member card, the seat panel's occupant row and the Profile tab; without a photo those places show the pixel
  character's head (or initials). The pixel character shows only on the room map and in its Profile preview.
  *Blocks: the profile photo ticket.*
- **OQ-58 Members list for Users.** *Answered 2026-11-26: default approved by Ming (SIM-044/044.1/045/046/047 plans).* Do Users still see the Members page? Default: yes (names, employee code, seats),
  without other members' devices (MEM-02, D69); the member picker for transfers (DEV-08) stays either way.
  *Amended 2026-12-02 by D97: the page stays open to Users, but their nav has no Members entry.*
  *Blocks: the device visibility ticket (MEM-02 API), the My Portal page ticket (nav).*
- **OQ-59 Device badge in the nav for Users.** *Answered 2026-11-26: default approved by Ming (SIM-044/044.1/045/046/047 plans).* Default: Users have no Devices entry; the badge moves to the My Portal
  entry and counts transfers waiting for their confirmation plus their overdue devices. Manager+ keep the Devices badge
  (Admins: pending returns too) and get the same My Portal badge for their own items. *Amended 2026-11-26 (D74):* the
  My Portal badge also counts the caller's seat request decisions not yet seen (moved from the removed "My requests"
  entry); opening My seat marks them seen. The Approvals badge (Manager+) is unchanged. *Blocks: the My Portal page
  ticket.*
- **OQ-60 Dashboard device counts for Users.** *Answered 2026-11-26: default approved by Ming (SIM-044/044.1/045/046/047 plans).* DSH-01 shows org-wide "devices placed vs. in inventory". Default: Users
  keep these counts (numbers only, no lists); device rows never appear. *Blocks: the device visibility ticket.*
- **OQ-61 Who may change a member's photo or character.** *Answered 2026-11-26: default approved by Ming (SIM-044/044.1/045/046/047 plans).* Default: only the member sets their own photo and
  character; a Manager+ can remove another member's photo (audited) but not upload one; the character is the
  member's alone. *Blocks: the profile photo ticket.*

**Presence and check-in (PRE, raised in a brainstorm on 2026-11-26; answered by Ming 2026-11-26).**
- **OQ-62 Approve PRE scope.** *Answered D76: approved; §9 changed, OQ-54 answer amended, polling amends D24 for the
  presence view only.* Does Ming accept PRE? Accepting it changes the §9 non-goal "QR check-in" (presence
  check-in allowed; booking, hot-desking, QR and seat auto-release stay out), reopens the OQ-54 answer (a User's home
  becomes the check-in room view; Manager/Admin keep the Dashboard plus a "Check in" entry) and is subject to OQ-65
  and OQ-66. *Blocks: every PRE ticket.*
- **OQ-63 Several seats in one room.** *Answered D77: lowest seat code; an open tag on each other own desk in the room
  moves presence there.* A member may occupy several seats in the same room (invariant 2). Which seat
  does a check-in use? Default: the lowest seat code in that room, with a seat picker in the popup only when there
  are several. *Blocks: the self check-in API and popup tickets.*
- **OQ-64 Display-only presence.** *Answered D78: yes, display-only, never for attendance, reporting or exports;
  retention moved to OQ-70.* Is self check-in display-only (no location proof) and never used for attendance,
  time tracking or reporting? Default: yes; no presence reports or exports, presence is not in CSV export or DSH,
  and old presence rows are kept only as long as needed (retention period to decide, e.g. a fixed number of days;
  audit rows follow D38). *Blocks: the presence record ticket (retention), any reporting request.*
- **OQ-65 Org time zone.** *Answered D79: keep D35, UTC+7 for every org; no per-org time zone.* PRE-05 ends presence at the end of the day in the org's time zone, but D35 fixes UTC+7
  for every org in v1. Add a per-org time zone setting now (Admin, default `Asia/Ho_Chi_Minh`; amends D35), or use
  UTC+7 for every org until a later ticket? *Blocks: the presence record ticket.*
- **OQ-66 Name tags in the presence view.** *Answered D80: always visible in the presence view (amends D50 there
  only).* The mockup shows tags on the map (grey for away) and needs them readable
  when seats are adjacent; D50 says tags appear only on hover or focus. Keep D50 (presence shown by the character /
  empty chair and the "Who's here" list), or show tags always in the presence view (amends D50)? *Blocks: the
  present/away map ticket.*
- **OQ-67 Check in again the same day.** *Answered D81: default taken (reopen the day's row).* With one presence row per member per day, what happens on a second check-in
  after a check-out (same or another room)? Default: the day's row is reopened with the new seat, source and time and
  checked-out cleared; the audit log keeps the earlier check-in. Alternative: one row per check-in, with at most one
  active per member. *Blocks: the presence record ticket.*
- **OQ-68 Seat lost while checked in.** *Answered D82: default taken.* The member's seat is released or reassigned, or the member is deactivated,
  while they are checked in. Default: the check-in ends in the same transaction (checked out by the system, audited).
  *Blocks: the presence record ticket.*
Still open:
- **OQ-69 Third-party check-in API details.** *Partly answered D83: a REST API that simap pulls; no webhook.* Open:
  (a) Does the provider report per person or per seat? (b) Which identifier matches a member: email, employee code,
  or the provider's own id stored on the member? (c) One provider for all orgs, or per-org credentials, and how do
  per-org credentials fit R3 (config from env only; storing secrets in the DB would need Ming's decision)? *Blocks:
  the real provider adapter (the mock adapter can start).*
- **OQ-70 Presence retention.** How long are old presence rows kept (presence is display-only, D78)? Proposal for
  Ming: delete rows older than a fixed number of days; audit rows still follow D38. *Blocks: nothing in P0/P1 (rows
  are small); a cleanup step once answered.* Room chat retention is separate and already decided: 7 days, cleaned up
  on each POST (PRE-08, D92); it does not answer this question. **Linked to D164 (2026-12-08):** early check-in now
  earns points (PTS-04), so decide retention with it in view. The points ledger keeps only the work date and does not
  reference presence rows, so any retention keeps points intact; a short retention (e.g. 30–90 days) also limits how
  much arrival-time data simap holds now that presence feeds points. Still open.

OQ-72 to OQ-78 (disable a room) were answered by Ming on 2026-12-01; see D96 and ROO-03.

**Seat sets (LAY-07 phase 2, raised from Ming's idea on 2026-12-02).** Answered by Ming on 2026-12-02: every default
below is accepted (D107, LAY-07 phase 2). Kept for the record.
- **OQ-79 Approve seat sets scope.** Seat sets amend LAY-02 (desk = seat), LAY-07 phase 1 (`chair.office` never
  placeable; one desk look per org, D66 (2)) and touch LAY-06, PRE-06 and PRE-07. Default: approve as LAY-07 phase 2,
  priority P2, after the work already on the board; first slice = model + default set with no visible change, then
  desk-only/chair-only, then several looks. *Blocks: every seat set ticket.*
- **OQ-80 One set per org or several.** Default: several sets per org. The seeded set "Standard" (`desk.single` +
  `chair.office`) is the default; each visible set is one palette entry in the editor's seat group, and each placed
  seat stores its set. Sets are never deleted, only hidden (as LAY-07 items); the default set cannot be hidden.
  Alternative: one set per org (the whole org switches look and mode at once; desk-only/chair-only then applies to
  every seat). *Blocks: the model ticket.*
- **OQ-81 Which items can be a desk or a chair.** Today the catalog has one desk (`desk.single`) and one chair
  (`chair.office`); `desk.pair` exists in the sprite library but is not a catalog row. So "choose the desk / chair"
  only gives real choice with more items or per-set art. Default: desk = catalog items in library group "desk",
  chair = group "chair"; each set may also carry its own art per direction for its desk and chair (LAY-07 art rules
  and fallback, then the item's art), which gives several looks without new item kinds (D66 (1) stays). Alternative:
  any placeable catalog item of a fitting size (e.g. a sofa as the chair). *Blocks: the Map items page ticket, the
  per-set art ticket.*
- **OQ-82 Desk size and device slots.** `desk.single` is a fixed 2 × 1 with fixed device slots (D61, D62). Default:
  a set's desk must have the 2 × 1 footprint in this phase, so slots, the chair rule and the validator hold; other
  desk sizes (e.g. `desk.pair` as two seats) are a later phase. *Blocks: the layout rules ticket.*
- **OQ-83 Devices at a chair-only seat.** The seat has no desk to draw devices on. Default: devices can still be
  placed at the seat (DEV data, seat panel, CSV unchanged); the map draws no device sprites there and shows one
  small "devices here" marker (not colour alone). Alternative: refuse device placement at a chair-only seat (422
  `no_desk`), which needs a rule for sets changed later. *Blocks: the map drawing ticket.*
- **OQ-84 Presence at a desk-only seat.** Default: the near-side tile where the chair would be stays reserved
  (bounds and overlap checked, as chair tiles are today) as the seat's standing spot; the walk ends there; present =
  character standing with typing idle and monitor on; away = no character, grey name tag plus an "away" icon or text
  (PRE-06 never by colour alone). Alternative: no reserved tile, the character is drawn at the desk edge. *Blocks:
  the layout rules ticket, the presence ticket.*
- **OQ-85 Presence at a chair-only seat.** Default: the chair tile is the seat's anchor and footprint (1 × 1,
  rotation = the way the chair faces); present = character seated, no typing idle and no monitor; away = empty chair
  and grey name tag as today. The open tag (PRE-06) sits on the chair. *Blocks: the layout rules ticket, the presence
  ticket.*
- **OQ-86 Chair position.** Default: not configurable; one tile on the near side, centred, facing the desk (today's
  rule). Per-set side or offset is a later phase. *Blocks: nothing (default keeps the code path).*
- **OQ-87 Existing seats.** Default: an expand-only migration seeds the "Standard" set per org and points every
  existing seat at it; nothing changes on any map; no Admin action needed. *Blocks: the model ticket.*
- **OQ-88 Changing a set, or a placed seat's set.** Default: changing a set's mode (desk + chair / desk only / chair
  only) or its desk item is refused with 409 `item_in_use` while any seat uses it (as D66 (7) for resize); rename,
  art, chair swap (both 1 × 1) and hide are allowed. Changing a placed seat to another set in the editor keeps the
  seat record (code, occupant, devices) when the new footprint fits without overlap, else the save is refused (422);
  this swap is a later ticket, and until then the Admin removes and re-places the desk (SEA-01 guard). *Blocks: the
  seat sets API ticket, the editor swap ticket.*
- **OQ-89 Deep link for a member with a seat who has not checked in today.** *Answered 2026-12-03 (D109): the default below.* D108 sends Users' old `/rooms` links,
  "View on map" (POR-02) and search seat results to `/checkin?room=<code>&seat=<code>`. PRE-02 (D99) shows the
  welcome card first to a member with a seat who has not checked in today, so such a link would not show the linked
  room or seat. Default: the welcome card still shows (D99 kept); after "Check in & enter room" the view opens the
  linked room (not the checked-in room) with the linked seat's detail open, and the member can switch back with the
  room switcher. Alternative: a link with `?room=` skips the card and opens that room in browse mode, with the Check
  in button where the member has a seat. *Blocks: the D108 check-in deep-link ticket only (the rest of D108 does not
  depend on it).*

**AI layout generation (LAY-08).**
- **OQ-90 Stack change for LAY-08 (D112).** *Answered 2026-12-11 (Ming: "Duyệt M-127", D190): D112 and D111 approved, D110–D117 confirmed.* LAY-08 has no open product questions (settled with the user 2026-11-30 /
  2026-12-01, D110–D117). D112 is a stack change and needs Ming's explicit OK (CLAUDE.md): outbound REST calls with
  `fetch` (no SDK, no new dependency) to `api.anthropic.com` and `generativelanguage.googleapis.com`. Related: D111
  stores per-org secrets (AI API keys, encrypted) in the DB, which OQ-69 (c) notes needs Ming's decision under R3.
  *Blocks: the provider adapter ticket and every LAY-08 ticket after it.*
- **OQ-91 Seat-usage history and seat changes without `seat.*` audit rows (DSH-03, D123).** *Answered 2026-12-03 (D124): (a), and disabled rooms do not count.* D123 rebuilds the history
  from `seat.create`, `seat.delete`, `seat.assign`, `seat.unassign`, `seat.release` and `seat.replace`. Today some
  paths change seats without writing those rows: the layout editor and AI generation create or delete seats under one
  `room.layout_save` row (LAY-02, LAY-08); a forced room delete removes its seats under one `room.delete` row (ROO-01);
  deactivating a member with release clears their seats under one `member.deactivate` row (MEM-01). The ROO-04 import
  will also create seats. Should (a) those paths also write per-seat `seat.*` rows from now on (history before that
  stays approximate), (b) the rebuild also read `room.layout_save` / `room.delete` / `member.deactivate` meta (which
  may not hold enough detail today), or (c) accept the drift? Also: do disabled rooms (ROO-03, left out of DSH-01)
  count in the history while disabled? *Blocks: the DSH-03 ticket.*
- **OQ-92 Notifications when a room is disabled (ROO-03, NTF-01).** *Answered 2026-12-03 (D125): notify; same for forced room delete and member deactivation.* ROO-03 says no notification is sent when an Admin
  disables a room, but disabling releases occupied seats and rejects pending requests, which D118 events (1) and (2)
  cover when done by someone else. Notify the affected members (amend ROO-03), or keep room disable silent? The same
  question applies to the forced room delete (ROO-01) and to the release offered when a member is deactivated (MEM-01).
  *Blocks: the NTF-01 event ticket for seat changes.*
- **OQ-93 Who is notified of a waiting device return (NTF-01, D118 event 4).** *Answered 2026-12-03 (D126): every Manager and Admin.* D118 sends "work waiting" to Manager+,
  but only an Admin confirms a return (DEV-09); Managers can decide seat requests and extensions. Notify every Manager+
  of a waiting return (as D118 reads), or Admins only? *Blocks: the NTF-01 "work waiting" ticket.*

- **OQ-94 Duplicate MAC or serial in a device import (DEV-13, D128).** *Answered 2026-12-03 (D129): null + warning,
  the device is still created.* Ming said invalid optional values become null
  ("nhận hết mọi giá trị nếu không hợp thì để null"). DEV-13 reads a `mac` or `serial` that duplicates an existing
  device of the org or another row of the file as invalid, so it is stored as null with a warning and the device is
  still created. Confirm this, or make a duplicate MAC/serial a row error (the device is not created)? Default: null
  + warning. *Blocks: the DEV-13 API ticket (row rules).*
- **OQ-95 Notify on a manual assign (DEV-07, NTF-01).** *Answered 2026-12-03 (D129): yes, as a separate ticket.* DEV-13 notifies members who receive devices from an import
  (D128), but NTF-01 has no event for a manual assign from the org inventory (DEV-07). Notify the member on a manual
  assign too, for consistency? Default: yes, as a separate small ticket, not inside the DEV-13 tickets. *Blocks: no
  DEV-13 ticket; blocks only that follow-up.*


**Visual overhaul (VIS, D134–D141, 2026-12-03).** The 18 brainstorm questions are answered (D134–D141); these are
the points the answers left open. All five were answered on 2026-12-03 with their defaults (D143).
- **OQ-96 Derived look once options are configurable (VIS-06, POR-06).** *Answered 2026-12-03 (owner: "dùng mặc định", D143): the default below.* A member with no stored look gets a look
  derived from the member id (D51, D71). Default: the id picks from the org's **visible** options at draw time, so an
  Admin's lists apply to everyone who never chose; the look is stable while the lists do not change, and hiding an
  option re-derives the members who never chose. Alternative: derive only from the seeded built-in rows (hidden or
  not), so a derived look never changes but may show options the Admin hid. *Blocks: the member look ticket.*
- **OQ-97 How Admins enter a colour (VIS-06).** *Answered 2026-12-03 (owner: "dùng mặc định", D143): the default below.* Default: a free `#rrggbb` colour, with the light and dark tones
  derived and a live preview on a sample character; no contrast rule. Alternative: pick only from a curated palette
  (style guide §3 plus the avatar ramps), which keeps every org in one art style. *Blocks: the character options API
  ticket.*
- **OQ-98 Which colour recolours a recolourable item (VIS-06, VIS-07).** *Answered 2026-12-03 (owner: "dùng mặc định", D143): the default below.* Default: a recolourable top or outfit takes
  the member's shirt colour (and an outfit's pants part their pants colour); headwear and face items are not
  recolourable in this feature (drawn as uploaded). Alternative: each item carries its own Admin-chosen colour, or the
  member picks an item colour from a list. *Blocks: the wardrobe items ticket.*
- **OQ-99 Remaining furniture placeholders (VIS-04).** *Answered 2026-12-03 (owner: "dùng mặc định", D143): the default below.* Phases 1–5 include only the furniture palette pass; 13 furniture
  keys are still code-drawn (§10). Default: not in VIS; Admins can already give them custom art (D64), and drawing
  them stays a later candidate. Alternative: Claude draws them in VIS phase 3 with the same review step as the
  characters. *Blocks: nothing.*
- **OQ-100 Visibility of the seeded options (VIS-06).** *Answered 2026-12-03 (owner: "dùng mặc định", D143): the default below.* Default: every seeded option and bundled item starts visible
  (Admins hide what they do not want), so members see the new hair styles and pants colours at once. Alternative:
  today's choices visible, the new styles, pants colours and items hidden until an Admin shows them. *Blocks: the
  character options model ticket.*

**Seasonal colour themes (SHL-04, Ming 2026-12-06).** Ming decided: Admin on/off per org in the DB, no member
opt-out, colour tokens only (decorations later), a general season framework with Christmas first. These points are
open; each has a PM default.
- **OQ-101 Where the Admin control lives (SHL-04).** *Answered 2026-12-06 (Ming, D147): a new Admin nav group
  Configurations with Device types, Map items, Characters and Theme; the season control is the Theme page (SHL-05).* Default: a new **Settings → Appearance** page next to Settings →
  AI (LAY-08), Admin only, clean UI kit (D52): a season dropdown ("None" plus every season in the list), a light and
  dark preview of the season colours, Save. Alternative: a toggle on the Dashboard or in the org switcher menu.
  *Blocks: the SHL-04 Admin UI ticket.*
- **OQ-102 Which tokens a season may override (SHL-04).** *Answered 2026-12-06 (Ming: "ok", D146): the default below.* Default: only the brand and accent group, in light and dark:
  `--color-workspace-primary`, `--color-workspace-hover`, `--color-workspace-action`,
  `--color-workspace-action-hover`, `--color-pixel-primary`, `--color-pixel-hover` and `--color-focus`. Never text,
  surface, canvas, border, status, tint, map (`--color-room-*`) or radius/space tokens. The token test fails if a
  season file sets any other token. Alternative: also `--color-canvas` / `--color-cream` for a stronger seasonal look
  (more contrast pairs to check). *Blocks: the SHL-04 framework ticket and the Christmas palette ticket.*
- **OQ-103 Manual only, or an optional automatic end date (SHL-04).** *Answered 2026-12-06 (Ming: "bằng tay", D146): manual on/off only.* Default: manual on/off only. The Admin turns the
  season off. Alternative: an optional end date (a UTC+7 day, D35/D79); after that day the season counts as off with no
  cron (checked when read), and the setting row keeps the key. *Blocks: the SHL-04 DB/API ticket (schema shape).*
- **OQ-104 Sign-in and other pre-org screens (SHL-04).** *Answered 2026-12-06 (Ming, D146): the alternative, the season of the org last used on the device.* No org is known on the sign-in, sign-up and password-reset
  screens (D53) or on the org picker. Default: no season there, always the base theme. Alternative: show the last season
  kept on the device (may show one org's season to a person signing in to another org on a shared device).
  *Blocks: the SHL-04 framework ticket (first-paint rule).*
- **OQ-105 How members' open tabs pick up a change (SHL-04).** *Answered 2026-12-06 (Ming: "ok", D146): the default below.* Default: an open tab picks up the new setting the next
  time it reads `GET /api/me` (every page load and the existing token or permission refresh); no push. Alternative: a
  realtime signal (like D93) so open tabs change within seconds. *Blocks: the SHL-04 DB/API ticket.*
- **OQ-106 Priority and Christmas date (SHL-04).** *Answered 2026-12-06 (Ming: "P1", D146): P1.* Today is 2026-12-06. Default: P1, so Christmas can be turned on
  before 25 December. Alternative: P2, and Christmas 2026 may be missed. *Blocks: ticket order only.*

- **OQ-107 Configurations on the rail and mobile bar (SHL-05).** *Answered 2026-12-06 (Ming: "mặc định", D147): the default below.* Default: on the icons-only rail the Configurations icon
  opens a small menu beside it with the four sub-entries; on the mobile bottom bar it opens a Configurations page that
  lists the four sub-pages as cards. *Blocks: the SHL-05 nav ticket.*
- **OQ-108 Other Admin settings under Configurations (SHL-05).** *Answered 2026-12-06 (Ming: "mặc định", D147): the default below.* Default: Settings → AI (LAY-08) and later Admin-only
  org settings pages are added as Configurations sub-entries, not as separate nav entries. *Blocks: nothing now.*

**New map item kinds (LAY-07 phase 3, raised from Ming's idea on 2026-12-06).** *Answered 2026-12-06 (Ming: "đồng ý",
D151): every default below.*
- **OQ-109 Approve scope and priority.** Phase 3 amends D66 (1) ("no Admin-created item kinds") and touches LAY-03,
  LAY-06, LAY-08 and the §4 MapItem row. Default: approve as written, priority P2, after the current board. *Blocks:
  every phase 3 ticket.*
- **OQ-110 Item behaviour fields.** A library item's layer, blocking and directions come from the sprite library; a new
  item has none. Default: the Admin picks kind (furniture / wall / floor), blocks (default yes; floors never block) and
  directional (default no) at creation, fixed afterwards. Alternative: one fixed behaviour (furniture, blocks,
  non-directional) and no choice. *Blocks: the DB/API ticket.*
- **OQ-111 Art required at creation.** Default: art for every needed direction (4 for directional, 1 otherwise) is
  required to save, and a direction's art can be replaced but not removed. Alternative: only `s` (or the one image) is
  required; a missing direction draws the square placeholder. *Blocks: the DB/API and page tickets.*
- **OQ-112 New items as desks or chairs.** Default: no; seat sets keep library desks and chairs, and several desk looks
  come from seat-set art (D107). Alternative: allow a new 2 × 1 desk or 1 × 1 chair kind (needs device slots and seat
  rules; much larger). *Blocks: nothing if the default stands.*
- **OQ-113 Deleting a new item.** Default: never deleted, only hidden, like library items and seat sets. Alternative:
  delete allowed while the item was never placed. *Blocks: the DB/API ticket.*
- **OQ-114 Duplicate.** Default: every row gets "Duplicate" (pre-filled New item form, images copied). Alternative: no
  duplicate in this phase. *Blocks: the page ticket.*
- **OQ-115 Limit per org.** Default: at most 200 Admin-created items per org, hidden ones included (409 `item_limit`).
  Alternative: no limit. *Blocks: the DB/API ticket.*
- **OQ-116 AI layout uses new items.** Default: yes, LAY-08 offers new items shown in palette like library items.
  Alternative: library items only. *Blocks: the LAY-08 follow-up ticket only.*
- **OQ-117 Licence confirmation on upload.** VIS-07 asks the Admin to confirm the right to use uploaded art; LAY-07
  phase 1 uploads do not. Default: no confirmation, same as phase 1 map item uploads. Alternative: the VIS-07 rule
  (422 `licence_not_confirmed`, who and when audited) for new items' uploads. *Blocks: the DB/API ticket.*

**Free movement (PRE-09; owner, 2026-12-07: run /idea with defaults, phases A and B together).** Owner already set:
shared positions over SSE, `chair.public` plus sofa sit spots with server arbitration, own-seat sit is visual only,
standing overlap allowed. All answered 2026-12-07 with their defaults (D152).
- **OQ-118 Arrow keys: move or pan (PRE-09).** *Answered 2026-12-07 (owner: "dùng mặc định", D152): the default below.* Today arrow keys pan the camera (VIS-05). Default: in the room of the
  viewer's active check-in, plain arrows move the character one tile, Shift + arrows pan, and the camera follows the
  character when it comes within 2 tiles of the frame edge; everywhere else arrows pan as today. Alternative: arrows
  keep panning and a toggle ("Move mode") switches them to the character. *Blocks: the input model ticket.*
- **OQ-119 What replaces "any click or key skips the walk" (PRE-07).** *Answered 2026-12-07 (owner: "dùng mặc định", D152): the default below.* Default: Esc skips every running walk; clicks,
  taps, arrows and drag never skip. Alternative: a small "Skip" button over the map during a walk-in/walk-out (Esc
  too). *Blocks: the input model ticket.*
- **OQ-120 How long a position lives without the member's page.** *Answered 2026-12-07 (owner: "dùng mặc định", D152): the default below.* *Re-answered 2026-12-08 (Ming: "Keep until check-out", D170): no page-based expiry; the position lives until one of the PRE-09 clear rules.* Was: kept while the member has an open room
  signal stream for that room in any tab; 60 s after the last one closes (tab closed, hidden or network lost), the
  position is cleared and the character is back at the seat. Alternative: a fixed 15-min idle timeout since the last
  move (a long sofa meeting would snap back). *Blocks: the position API ticket.*
- **OQ-121 Seat look while its present member is elsewhere (PRE-06).** *Answered 2026-12-07 (owner: "dùng mặc định", D152): the default below.* Default: empty chair, monitor stays on, no tag at
  the seat (the tag follows the character); the member stays "present" in the Online list. Alternative: a small "away
  from desk" marker on the seat (not colour alone). *Blocks: the depth-sorted rendering ticket.*
- **OQ-122 How the member returns to their own seat.** *Answered 2026-12-07 (owner: "dùng mặc định", D152): the default below.* A click on a seat opens its detail, so a click cannot also walk
  there. Default: "Sit here" in the detail of the member's own checked-in seat, a "Back to my seat" control beside
  the map's Capture button while they are away from it, and arrow keys onto the seat spot. Alternative: a click on the own checked-in
  seat walks there and sits, and its detail opens from a second click or the keyboard. *Blocks: the input model ticket.*
- **OQ-123 Sofa sit spots.** *Answered 2026-12-07 (owner: "dùng mặc định", D152): the default below.* Default: one spot per tile of the seating row facing the sofa's direction, one per tile of
  width when the Admin resized it; back-row tiles block (SIM-252: for a vertical sofa the seating column is the east or west column). Alternative: sofas stay blocking fixtures, only `chair.public`
  is sittable. *Blocks: the grid and sit targets ticket.*
- **OQ-124 `chair.public` catalog row.** *Answered 2026-12-07 (owner: "dùng mặc định", D152): the default below.* Default: library key `chair.public`, fixture group "seating", 1 × 1, directional,
  fixed size, shown in palette for every org (seeded by an expand-only migration), art falls back to the `chair.office`
  sprite until a dedicated sprite or Admin custom art exists. Alternative: hidden in the palette until an Admin shows it.
  *Blocks: the sittable chair catalog ticket.*
- **OQ-125 Position write payload and rate.** *Answered 2026-12-07 (owner: "dùng mặc định", D152): the default below.* Default: one write per walk start (destination tile + optional sit spot,
  not every step); at most 5 per second and 60 per 10 s per member, 429 `too_many_moves` above that; a write sends a
  `positions` room signal that carries no member data (D93); viewers then re-read the room's positions (one read,
  auth re-checked), coalesced per 250 ms like other signals (D152). Alternative: a write per step (simpler sync, about 3 writes per
  second per walker). *Blocks: the position API and SSE payload tickets.*
- **OQ-126 Several tabs of one member.** *Answered 2026-12-07 (owner: "dùng mặc định", D152): the default below.* Default: last write wins; the member's other tabs draw their character at the
  server position like any viewer; *re-answered 2026-12-08 (Ming: "Keep until check-out", D170): a reload adopts the server position.* Was: a reload in any tab resets the position to the seat. Alternative: only the newest
  tab may move, older tabs become view-only. *Blocks: the reconciliation ticket.*

**Seasonal effects (SHL-06, Ming 2026-12-07).** Ming decided: two separate Admin switches (Snowfall, Season cursor)
under the chosen season on Configurations → Theme, stored per org with the season, audited; no member opt-out;
reduced motion hides the snow; snow on every page including the map and the pre-org screens, never blocking input,
light on CPU; the stocking replaces only the default arrow (amended by D154: a red arrow with a bow, arrow and hand); changes reach members as in SHL-04. All answered
2026-12-07 with their defaults (D153).
- **OQ-127 How the switches are stored (SHL-06).** *Answered 2026-12-07 (Ming: "dùng mặc định", D153): the default below.* Default: one new column on `org_settings`, `effects text[] not null
  default '{}'`, each key format-checked in the DB like `season` and checked against the season list in code at the
  API (keys `snowfall`, `season-cursor`), so a later season reusing an effect kind needs no migration; expand-only, the
  previous image ignores it. Alternative: two boolean columns (`snowfall`, `season_cursor`), one migration per new
  effect kind. *Blocks: the SHL-06 DB/API ticket.*
- **OQ-128 Switch state when the Admin picks a season, and existing orgs.** *Answered 2026-12-07 (Ming: "dùng mặc định", D153): the default below.* Default: picking a season in the dropdown
  turns on every effect it defines in the form (the Admin can turn them off before Save); nothing is applied until
  Save. Saving "None" or a season that does not define an effect clears that effect from the stored list. Orgs that
  already had Christmas on before SHL-06 ships have no effects until an Admin turns them on (no backfill, no surprise
  snow). Alternative: the switches start off for every new pick. *Blocks: the Theme page ticket.*
- **OQ-129 Snow layer order.** *Answered 2026-12-07 (Ming: "dùng mặc định", D153): the default below.* Default: one fixed full-viewport layer above page content, the room map and its name
  tags, bubbles and overlays, and below dialogs, menus, popovers, tooltips, toasts and the nav rail tooltips (SHL-03).
  Alternative: below the map's name tags and bubbles only (needs the snow inside the map canvas stack plus a second
  layer for the rest of the page). *Blocks: the snowfall ticket.*
- **OQ-130 Flake look.** *Answered 2026-12-07 (Ming: "dùng mặc định", D153): the default below.* Default: square pixel flakes everywhere (one style; 2, 3 or 4 CSS px, snapped to whole
  pixels), at most 0.8 opacity; the season entry sets the flake colour per mode: dark mode white, light mode white with
  a 1 px pale slate edge so flakes show on light surfaces. Alternative: soft round flakes outside the map and pixel
  flakes only inside the map frame (two layers, more code). *Blocks: the snowfall ticket.* *Amended 2026-12-07 (D154): Christmas flakes are a teal six-armed snowflake image
  (`public/seasons/christmas/snowflake.svg`, 12, 16 or 22 CSS px, opacity 0.6 to 0.8, no edge); the squares only show
  until the image has loaded.*
- **OQ-131 Density, speed and budget.** *Answered 2026-12-07 (Ming: "dùng mặc định", D153): the default below.* Default: about 1 flake per 15,000 CSS px² of viewport, at most 120 (about 25 at
  390 × 844); fall speed 20 to 60 px/s with a slow sideways drift, drawn at up to 30 fps; snow work at most about 2 ms
  per frame on the reference laptop, measured in the plan with the VIS-05 busy room. Alternative: a fixed 60 flakes at
  every size. *Blocks: the snowfall ticket.*
- **OQ-132 Stocking art and hotspot.** *Answered 2026-12-07 (Ming: "dùng mặc định", D153): the default below.* Default: the stocking is drawn tilted so its toe points up-left like an arrow;
  the hotspot is the toe tip pixel (about (2, 2) at 32 × 32, (4, 4) at 64 × 64); a test checks the declared hotspot
  matches an opaque pixel at the tip. Ming reviews the art before merge. Alternative: an upright stocking with the
  hotspot at the top-left corner of its cuff. *Blocks: the season cursor ticket.* *Amended 2026-12-07 (D154): the art
  is now a red arrow with a gold bow; the hotspot is its tip pixel, still (2, 2) at 32 × 32.*
- **OQ-133 Cursor over plain page text.** *Answered 2026-12-07 (Ming: "dùng mặc định", D153): the default below.* Browsers show the I-beam over any text when nothing sets a cursor; a page-wide
  custom arrow would replace that. Default: the I-beam stays in text fields, text areas, the chat input and other
  editable text; over plain page text (labels, table cells, paragraphs) the stocking shows, like the arrow on
  most app UIs. Alternative: the I-beam also over plain text (needs a rule on every text element; more risk of
  missing places). *Blocks: the season cursor ticket.*
- **OQ-134 Forced colours and high contrast.** *Answered 2026-12-07 (Ming: "dùng mặc định", D153): the default below.* Default: with `forced-colors: active` (Windows high contrast) no snow is
  drawn and the normal arrow shows, since the art ignores the user's chosen colours. Alternative: keep both effects in
  forced colours. *Blocks: the snowfall and season cursor tickets.*
- **OQ-135 WCAG 2.2.2 (pause, stop, hide) risk check.** *Answered 2026-12-07 (Ming: "dùng mặc định", D153): the default below.* Snow is moving content shown next to other content for more
  than 5 s; WCAG 2.2.2 (level A) expects a way to pause or hide it, and Ming decided no member opt-out (2026-12-07),
  leaving the OS reduced-motion setting as the only way. Default: keep Ming's decision; the Admin switch and reduced
  motion are the controls; note the gap in the accessibility notes. Alternative: a "Pause snow" item in the user menu
  that lasts only for the browser session (not stored, not a setting). *Blocks: nothing if the default stands.*

**Points (PTS, Ming 2026-12-08 points brainstorm).** Ming decided D160–D166 (per-org balance and ranking, own
cross-org total only, org switch default off, Manager grants and missions within Admin limits, early check-in points
amending D78, missions with external links, kudos with a weekly budget). The points below are open with PM defaults.
- **OQ-136 Manager and Admin grant limits.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: Manager per-grant cap 50 points and monthly budget 300 points per
  Manager (grants plus mission approvals, UTC+7 calendar month); Admin per-grant cap 500, no monthly budget; nobody
  grants to themselves; all three values Admin-configurable. Alternative: one shared org-wide monthly pool for all
  Managers. *Blocks: the core API ticket.* *Amended 2026-12-16 (D209, SIM-213): the Manager budget counts per UTC+7 ISO
  week (stored values keep their number, now per week; default 300 per week) and the three values have no fixed
  maximum, only the lower bound and the `integer` ceiling.*
- **OQ-137 Kudos ping-pong rule.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: two members exchange at most 2 kudos per UTC+7 calendar month, both
  directions counted together (A→B and B→A share the limit); the number is Admin-configurable (1–10). Alternative: B
  cannot thank A within 7 days after A thanked B (blocks the instant return only). *Blocks: the kudos ticket.* *Amended
  2026-12-16 (D209, SIM-213): counted per UTC+7 ISO week (Monday to Sunday, the week of the sender's budget), not per
  calendar month; configurable from 1 up to the `integer` ceiling (no 10 maximum); default stays 2.*
- **OQ-138 What "profile complete" means.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: the member has changed their display name at least once (any
  save, D17), uploaded a profile photo (POR-05) and saved their own pixel look (POR-06). Employee code and group are
  left out (Managers set them). Alternative: display name and pixel look only (no photo, for members who do not want
  a photo). *Blocks: the auto rules ticket.*
- **OQ-139 On-time return when the expiry was extended or missing.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: "on time" compares the day the holder
  started the return (UTC+7) with the expiry in force at that moment, so an approved extension counts; the Admin's
  confirmation may come later; no expiry = no points; one payment per handoff. Alternative: compare with the first
  expiry ever set, so an extension forfeits the points. *Blocks: the auto rules ticket.*
- **OQ-140 Retroactive points when an org turns points on.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: none; only events after the switch pay, except
  profile complete, which pays the first time it is detected while on (a member whose profile was already complete
  earns on their next profile save or My Portal visit). Alternative: no exception (profile complete pays only on a
  save after the switch). *Blocks: the auto rules ticket.*
- **OQ-141 Deactivated or removed member.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: the ledger and unlocks are kept; while deactivated the member
  earns nothing, cannot unlock, send or receive kudos or claim missions, and is not ranked; reactivation resumes with
  the same balance. Pending mission claims stay decidable. Alternative: balances reset on deactivation. *Blocks: the
  core API ticket.*
- **OQ-142 Notifications.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: NTF-01 for a manual grant or reversal, a mission claim decision and kudos received;
  none for auto credits, new missions or new claims (the Missions list shows the creator a waiting count). Alternative:
  also notify every member of a new mission. *Blocks: the core API, missions and kudos tickets.*
- **OQ-143 Behaviour while points are off.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: no earning or spending, all points UI hidden, data kept; every
  visible wardrobe item is free to wear (prices ignored, unlocks kept); turning on again resumes without back-fill.
  Alternative: priced items stay locked while off. *Blocks: the settings and shop tickets.*
- **OQ-144 Who sees a member's points history.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: the member their own; an Admin any member of the org (to
  correct mistakes); a Manager only the grants and mission approvals they made. Alternative: Admins see balances only,
  not the history. *Blocks: the points UI ticket.*
- **OQ-145 Kudos visibility.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: private to the sender, the recipient and Admins (member history); no public
  feed. Alternative: an org-wide kudos feed on the Points tab (more social, but every member sees who thanks whom).
  *Blocks: the kudos ticket.*
- **OQ-146 Early check-in details.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: cutoff 09:00 UTC+7 (Admin sets it in 15-min steps); self and provider
  check-ins both count; every calendar day counts, weekends included (the Admin can turn the rule off). Alternative:
  Monday to Friday only. *Blocks: the auto rules ticket.*
- **OQ-147 Audit of points.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: audit rows for human management actions (grants, reversals, mission create /
  edit / close, claim decisions, settings, prices); auto credits, kudos and purchases are recorded only in the
  append-only ledger (it carries the actor), as chat posts are not audited (PRE-08). Alternative: one audit row per
  ledger row. *Blocks: the core API ticket.*
- **OQ-148 Own total across orgs.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: shown on the Points tab as "All my orgs: N earned", assembled in the
  browser from each org where points are on, with that org's token; P4. Alternative: drop the cross-org total and keep
  every points view per org. *Blocks: the ranking ticket.*
- **OQ-149 Reversals and negative balances.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: only an Admin reverses, one whole row at a time, with a reason;
  a reversal may leave the spend balance below zero (unlocks stay; the member cannot unlock again until it is
  positive); purchases are never reversed; a reversal counts in the ranking month of the row it reverses. Alternative:
  partial reversals, or refuse a reversal that would go below zero. *Blocks: the core API ticket.*
- **OQ-150 Mission rules.** *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: one claim per member per mission (no repeats), the creator cannot claim, a mission
  past its due date or at max claimants refuses new claims, pending claims stay decidable after close, rejection note
  optional. Alternative: repeatable missions (once per week) now. *Blocks: the missions ticket.*
- **OQ-151 Ranking months shown.** *Superseded 2026-12-17 by D226 (current week only).* *Answered 2026-12-08 (Ming: "dùng mặc định", D167): the default below.* Default: current and previous UTC+7 month; members with 0 earned are not listed;
  the viewer's own row shows "Not ranked yet" at 0. Alternative: current month only. *Blocks: the ranking ticket.*

**Music (PRE-13 to PRE-15, Ming 2026-12-08 music room brainstorm).** Ming decided D173 (phase B jukebox first, then
phase C lounge; Admin-only jukebox control; lounge open to every checked-in tier with strict FIFO; Admin uploads to
an org library on Drive with a licence confirmation; in-memory playback state with a data-free signal and client-side
offsets; muted by default with a per-browser mute; D157 amended for music only). Ming answered OQ-153, OQ-154,
OQ-156, OQ-157, OQ-160, OQ-161 and OQ-165 and part of OQ-152 on 2026-12-08 (D174); a hidden tab keeps playing and a
mute button sits in the map's top-right corner (D174). D175 (Ming, 2026-12-09) replaces the mute button with a
per-browser volume slider (0 = off). The other points stay open with PM defaults; the spec is written to the answers
and defaults.
- **OQ-152 Formats and size limits.** Answered in part (Ming, D174): MP3 and MP4 (`.mp4` / `.m4a` with AAC audio;
  only the audio plays). *Answered 2026-12-09 (Ming, D177):* at most 15 MB per file (raised from the 10 MB default)
  and 10 minutes per track, for Admin and member uploads (the client downloads the whole file before playing).
- **OQ-153 Drive quota per org.** Answered (Ming, D174): 1 GB (2 GB since D239) of audio per org, hidden tracks included (409
  `library_full`).
- **OQ-154 Removing a track.** Answered (Ming, D174): hide, never delete; the Drive file is kept, the track leaves
  every playlist and queue, and an Admin can show it again. *Amended 2026-12-09 (Ming, D177): the Music page also
  gets Delete; details in OQ-182, OQ-183.*
- **OQ-155 Lounge queue source.** *Answered 2026-12-09 (Ming, D177) with the alternative:* any member of every tier
  with an active check-in in the lounge room uploads an MP3 file from the queue panel; every upload records and shows
  the uploader and upload time (Music page and lounge). Not YouTube links: server-side YouTube download is rejected
  (YouTube ToS and copyright, risk to the shared simap Drive); a YouTube embed option is deferred, not decided (§10).
  Details in OQ-178 to OQ-185 (defaults accepted, D177).
- **OQ-156 Queue limits.** Answered (Ming, D174): at most 10 pending items per member. Default kept: 50 in the queue
  and no duplicate pending track. *Confirm the 50 total with the lounge queue ticket.*
- **OQ-157 Who removes queue items.** Answered (Ming, D174): only an Admin (including the D86 grant) removes queue
  items, the playing one included (= skip); the adder and Managers cannot.
- **OQ-158 Disabled rooms and other stops.** Default: disabling a room (ROO-03) stops its jukebox (playlist kept) and
  empties a lounge queue; deleting a room deletes its playlist; unmarking a lounge empties its queue; re-enabling
  does not restart playback. Alternative: keep the lounge queue through a disable. *Blocks: the jukebox playback and
  lounge queue tickets.*
- **OQ-159 Nobody listening.** Default: the clock always runs (no server work, state is computed when read), so a
  jukebox keeps "playing" and a lounge queue drains on time with no listener; the lounge queue empties at the UTC+7
  day end; a deactivated member's pending items leave it. Alternative: a lounge pauses while nobody is checked in to
  the room and resumes at the same offset. *Blocks: the lounge queue ticket.*
- **OQ-160 Lounge queue storage.** Answered (Ming, D174): server memory, lost on restart; no table.
- **OQ-161 Distance falloff.** Answered (Ming, D174): walls are ignored. Default kept: full volume within 2 tiles,
  linear to silent at 12; a viewer with no character in the room hears a fixed 30% (open: whether the jukebox, like the
  lounge, should be heard only by members checked in to the room). *Blocks: the listening client ticket.*
- **OQ-162 Jukeboxes per room, and jukebox in a lounge.** Default: at most one jukebox per room (422
  `jukebox_limit`); in a lounge the jukebox is silent and the lounge plays room-wide with no falloff. Alternative:
  in a lounge the jukebox is the speaker (falloff from it) and plays the queue. *Blocks: the jukebox fixture and
  lounge tickets.*
- **OQ-163 R6 and R7 shape.** Default: every music read and write is scoped by the token's `org` (another org's room
  or track is 404); playback state is keyed by (org, room); auth codes only from the auth wrapper; every domain
  refusal is 409/422 as listed in PRE-13 to PRE-15 (`not_allowed`, `no_jukebox`, `playlist_empty`, `jukebox_limit`,
  `not_a_lounge`, `queue_limit`, `queue_full`, `already_queued`, `library_full`, `audio_*`, `licence_not_confirmed`).
  Alternative: none proposed; confirm. *Blocks: every music API ticket.*
- **OQ-164 Audit of music.** Default: library uploads, renames and removals, playlist edits and the lounge mark are
  audited; play, pause, skip, pick and queue adds or removals are not (like chat posts, D92). Alternative: audit
  Admin playback controls and Manager queue removals too. *Blocks: the jukebox playback and lounge queue tickets.*
- **OQ-165 Who hears a lounge.** Answered (Ming, D174): only members checked in to the lounge room hear it; other
  viewers see now playing and the queue in silence.

**Announcement banner / What's new (NTF-02, Ming 2026-12-09 idea).** Ming decided (2026-12-09): an admin sends a
banner to all users; it shows when the user comes into the app after it was sent; closing it hides it for good; a new
announcement resets that; a user who missed earlier ones sees only the latest. Ming added (2026-12-09) that it is a
"What's new" message: after each version update the update information shows when the user opens the app. Ming
answered OQ-177 (2026-12-09): each org's Admin publishes for their own org, so "all users" is every member of the
Admin's org (R6). The other points below are open with PM defaults; the spec is written to the defaults.
- **OQ-166 What "shows once" means.** Default (release-notes pattern): the banner first shows on the member's next app
  open (page load) after it was published, then on every signed-in page, across reloads, sign-ins and devices, until
  the member closes it; being displayed never counts as closing. The closed state is stored on the server per (org,
  `sub`, announcement). Alternative: it shows on that one app open only and counts as seen as soon as it was
  displayed, closed or not (a member who misses it on a busy page never sees it again). *Blocks: the NTF-02 DB/API
  ticket.*
- **OQ-167 Who can publish.** Default: Admin only (including the D86 super-admin grant), as in Ming's idea.
  Alternative: Managers too. *Blocks: the NTF-02 DB/API ticket.*
- **OQ-168 Live delivery to open tabs.** *Default changed 2026-12-09 after Ming's "What's new" framing ("hiện lên khi
  mở app").* Default: no push, like SHL-04 (OQ-105): an open tab sees it on its next `GET /api/me` read or when it
  becomes visible again; other tabs of the same browser follow at once; nobody is interrupted mid-task. Alternative:
  publish and withdraw send a data-free `announcement` signal to every open member stream of the org
  (`GET /api/me/events`, D93; a new org-wide fan-out) and tabs re-read within about a second. *Blocks: the NTF-02
  banner ticket (and a delivery ticket only if the alternative is picked).*
- **OQ-169 Edit, withdraw, expiry.** Default: no edit (publish a new one instead); the Admin can withdraw the current
  one; no automatic end date (manual, like OQ-103). Alternative: an optional end date (UTC+7 day, checked when read,
  no cron), and/or edit without resetting closes (risk: members who closed it never see the correction). *Blocks: the
  NTF-02 DB/API ticket (schema shape).*
- **OQ-170 Content and presentation.** *Default changed 2026-12-09 (release notes are longer than a one-line notice).*
  Default: a title (1–80 code points), an optional version label (1–20, e.g. "v1.4", shown as a chip) and a plain-text
  body (1–2,000 code points, NFC; lines starting "- " show as a list; `https://` URLs as links, new tab, no referrer);
  no Markdown, HTML or images. *Answered (Ming, 2026-12-10, BUG-023): alternative (1), a modal "What's new" popup on
  the first open after publish, closed with a button (more visible, but it blocks the page until closed); it replaces
  the earlier default, a top strip with "Show more".* Other alternative: (2) the earlier one-line text,
  1–300 code points, no title or version. *Blocks: the NTF-02 DB/API and UI tickets.*
- **OQ-171 Style and severity.** Default: one neutral `info` style with a sparkle icon and the "What's new" label.
  Alternative: the Admin picks info / warning / critical (status colours plus icon, never colour alone), with
  "Announcement" as the label for non-release messages. *Blocks: the NTF-02 UI ticket.*
- **OQ-172 Members who join later, and the sender.** Default (kept after the "What's new" framing, since Ming said a
  user who never saw earlier ones sees the newest): a member who joins after it was published sees the current
  announcement on their first visit; the sending Admin sees it too and closes it like anyone. Alternative: only
  members who existed at publish time see it (a new joiner gets no release notes about a version they never used
  before), and the sender's own copy counts as closed. *Blocks: the NTF-02 DB/API ticket.*
- **OQ-173 Admin history and reach.** Default: the Announcements page lists the org's past announcements (title,
  version label, sender, published, withdrawn) with a count of accounts that closed each one; no names. Alternative: current one only, no
  history or counts (history stays in the audit log). *Blocks: the NTF-02 Admin page ticket.*
- **OQ-174 Bell item and reading it again.** *Default changed 2026-12-09 (release notes are often reread).* Default:
  no NTF-01 item; a "What's new" entry in the floating help button (SYS-05, next to Credits and the release version)
  opens the current announcement again at any time, without changing close state; no list of earlier ones.
  Alternatives: (1) each publish also writes one NTF-01 notification per member (re-readable from the bell for 30 days,
  one row per member per publish); (2) no way to reopen a closed announcement. *Blocks: the NTF-02 banner ticket.*
- **OQ-175 Where the Admin page lives.** Default: Configurations → Announcements, the sixth sub-entry after Points
  (OQ-108 rule). Alternative: a "Send announcement" action on the Dashboard (Admin only). *Blocks: the NTF-02 Admin
  page ticket.*
- **OQ-176 Priority.** Default: P2, after the current board (music and points). Alternative: P1, ahead of them.
  *Blocks: ticket order only.*
- **OQ-177 Who sends, and to which orgs.** *Answered 2026-12-09 (Ming: "chọn (a) Admin mỗi org tự đăng cho org
  mình."; D176): option (a).* Each org's Admin (D86 grant included)
  writes and publishes announcements for their own org only, within R6 and D86, as NTF-02 describes; OQ-167, OQ-169,
  OQ-173, OQ-175 and the SHL-05 Announcements sub-entry apply. Not chosen: (b) a platform sender (mmlabs Super Admin or
  an operator) publishing once to every org, a cross-org write that R6 and D86 forbid (kept in §10, not built); (c)
  both; (d) release notes shipped with the build as a repo file.

**Music member uploads and delete (D177, Ming 2026-12-09 music follow-up).** Ming answered OQ-155 (members upload MP3
in a lounge, no YouTube download, embed deferred), asked that every upload shows its uploader and time, and added
Delete to the Music page (amends OQ-154). *Answered 2026-12-09 (Ming, D177): every default below is accepted*; the
spec is written to them.
- **OQ-178 Member licence confirmation.** *Answered (Ming, D177): the default.* Default: the same licence checkbox as an Admin upload on every member
  upload; the member's id and the time are stored on the track and in the audit row; no confirmation, 422
  `licence_not_confirmed`. Alternative: an org-level Admin policy text the member accepts once. *Blocks: the member
  upload API ticket.*
- **OQ-179 Member file limits and quota.** *Answered (Ming, D177): the default.* Default: MP3 only (Ming said MP3), the PRE-13 per-file limits (15 MB, 10
  minutes; OQ-152), and at most 100 MB (500 MB since D206) of own tracks per member inside the org's 1 GB (2 GB since D239), hidden included, deleted not
  (409 `member_quota`); Admin uploads have no per-person quota. Alternative: MP4 for members too; a per-day upload
  count instead of a size quota; a per-org Admin setting for the member quota. *Blocks: the member upload API ticket.*
- **OQ-180 Where a member upload goes.** *Answered (Ming, D177): the default.* Default: both: it joins the org library (shown with its uploader) and is
  queued as the uploader's item in the same request; every member can then queue it from the library, and an Admin
  can add it to a jukebox playlist. Alternative: queue only (a one-off track, deleted when it leaves the queue), or
  library only (queued in a second step). *Blocks: the member upload API ticket.*
- **OQ-181 Moderation and own delete.** *Answered (Ming, D177): the default.* Default: an Admin (including the D86 grant) renames, hides, shows and deletes
  any track, member uploads included; the Music page marks member uploads and filters by them. The uploader (any
  tier) deletes their own upload at any time while an active member, without a check-in, from the lounge panel; they
  cannot rename, hide or show it, and deleting another member's track is 422 `not_allowed`. Trade-off: an own delete
  also drops other members' pending items of that track and can skip the playing one, a narrow exception to OQ-157
  (only Admins remove queue items). Alternative: only Admins delete; or the uploader may delete only while the track
  is not queued (409 `track_in_use`); or the uploader may also rename. *Blocks: the member upload API and delete tickets.*
- **OQ-182 What Delete does.** *Answered (Ming, D177): the default.* Default: a soft-delete tombstone (`deleted at`, `deleted by`; metadata kept, never
  shown, never undone); the playlist entries go in the same transaction; pending queue items leave and a playing
  source moves on (one `music` signal per room); the Drive file is removed after the commit and its size is freed
  (a failed removal is logged by file reference only, not retried in v1); the audit row is kept with the track id
  and title; a deleted track is 404 `not_found` everywhere; a repeated delete is 200 (R7). Alternative: hard delete
  the row (a re-sent delete then cannot tell "already deleted" from "never existed", so both return 200, and the
  uploader name for old audit rows lives only in audit meta). *Blocks: the delete API ticket.*
- **OQ-183 Hide beside delete.** *Answered (Ming, D177): the default.* Default: keep hide (reversible, keeps the file and quota) beside delete
  (permanent, frees quota). Alternative: drop hide and migrate hidden tracks to deleted. *Blocks: the delete UI
  ticket.*
- **OQ-184 Deactivated member's uploads.** *Answered (Ming, D177): the default.* Default: they stay in the library and in playlists, still named as the
  uploader (marked deactivated); their pending queue items leave (OQ-159); an Admin hides or deletes them; they still
  count toward the org's 1 GB (2 GB since D239). Alternative: hide them automatically on deactivation. *Blocks: the member upload API
  ticket.*
- **OQ-185 R6 and R7 for upload and delete.** *Answered (Ming, D177): the default.* Default: as OQ-163; every upload and delete is scoped by the token's
  `org`; auth codes only from the auth wrapper, before any Drive or DB call; every check in PRE-15 *Member upload*
  runs before the Drive write; domain refusals are 409 (`member_quota`, `library_full`, the queue and check-in codes)
  or 422 (`not_allowed`, `audio_*`, `licence_not_confirmed`); delete is idempotent (200). New codes join the OQ-163
  list: `member_quota`. *Blocks: every ticket below.*

*Cookies display name (PTS-11, D179, 2026-12-10). Decided by Ming: the name Cookie / Cookies, "Send a cookie" for
kudos, the My Portal tab "Cookies"; display only. Open, with PM defaults:*

- **OQ-186 Admin- and Manager-facing wording.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D181): the default.* Default: the same word everywhere a person reads it: Configurations
  sub-entry and page title **Cookies**, page line "Turn cookies on or off and set how many cookies each rule gives",
  "Grant cookies" and "Reverse" in the member page, "Cookie history" in the Admin member view, audit-log labels
  ("Cookies granted"); audit action names and URLs keep `points`. Alternative: keep "Points" on Admin and Manager
  screens only. *Blocks: the rename ticket.*
- **OQ-187 "Send a cookie" when the kudos value is more than 1.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D181): the default.* The kudos value is an Admin setting (default 5), so
  one "Send a cookie" gives the recipient 5 cookies. Default: keep the setting and its default (display only); the
  button and dialog title say **Send a cookie**, the dialog says "Lan gets 5 cookies", the budget line says "Sends
  left this week: 2 of 3" (it counts sends, not cookies), the sender's list is "Cookies you sent", the history source
  label is "Cookie from <name>", the notification says "<name> sent you a cookie: +5 cookies". Alternative: change the
  kudos default to 1 for orgs with no settings row so the label is literal (a behaviour change, not display only).
  *Blocks: the rename ticket.*
- **OQ-188 Confusion with browser cookies.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D181): the default.* Default: one short line on the cookie card, "simap cookies are rewards
  from your team, not browser cookies.", and the cookie icon next to every amount; no other notice. simap keeps the
  Identity token in memory (D4), so no browser-cookie banner exists to clash with. Alternative: no extra line.
  *Blocks: the rename ticket.*
- **OQ-189 Icon size and placement.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D181): the default.* Default: one 16×16 px sprite (style guide §3 palette, two-tone dough with three
  or four dark chips, 1 px dark outline), shown at 1× next to amounts in lists and 2× on the cookie card balance and
  the shop price chip; used on member-facing screens (cookie card, history amounts, ranking, mission reward, Send a
  cookie dialog, shop price) and in the My Portal tab label; not in clean-kit Admin tables (D52) or the nav rail.
  Stored as its own PNG under `public/sprites/` (not packed into `office.png`, so it does not touch the map atlas).
  Alternative: pack it into the office atlas. *Blocks: the icon ticket.*

*First check-in rule (PTS-04, D180, 2026-12-10). Decided by Ming: two separate rules, a plain first check-in earns
cookies and an early one earns extra on top. Open, with PM defaults:*

- **OQ-190 Default on/off and amount.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D181): the default.* Default: the new rule `checkin` is **off** for every org (existing and new)
  until an Admin turns it on, so no org starts rewarding plain attendance without choosing to; when on, 2 points per
  day (range 1–1000 like every rule). The early rule keeps its current default (on, 5) and its settings label becomes
  "Early check-in bonus". Alternative: on by default with 2 points. *Blocks: the check-in rule tickets.*
- **OQ-191 One row or two.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D181): the default.* Default: two ledger rows on an early first check-in, `checkin` and `checkin_early`, both
  with ref = work date (the D168 key (org, member, source, ref) stays unique per rule); each shows in the history and
  is reversed on its own. Existing `checkin_early` rows are not changed or split. Alternative: one combined row
  (needs a new source and changes how early rows read). *Blocks: the check-in rule schema ticket.*
- **OQ-192 Re-check-in, provider check-ins and back-fill.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D181): the default.* Default: as the early rule: only the first check-in of a
  UTC+7 work date pays; a reopen (D81), move or second check-in the same day pays nothing; self and provider
  check-ins both count (OQ-146); turning the rule (or points) on pays no earlier days (OQ-140); a deactivated member
  earns nothing. *Blocks: the check-in rule API ticket.*
- **OQ-193 Attendance and privacy (amends D78, D164 and PTS-10).** *Answered 2026-12-10 (Ming: "theo mặc định hết", D181): the default.* A row for every paid day shows each day a member
  checked in, and a day with a `checkin` row but no `checkin_early` row shows they came after the cutoff; the monthly
  ranking also starts to reward days present. Default: accept it with the D164 guardrails: rows carry the work date
  only, never the time; no list, report, export or Dashboard figure of who checked in; the member sees their own rows;
  an Admin sees them only inside one member's history for corrections; a Manager sees none (OQ-144); the Cookies tab
  and Admin page keep "never used to evaluate your work". Alternative: hide `checkin` rows from the Admin member
  history (Admins then cannot reverse them one by one). *Blocks: the check-in rule tickets; needs Ming's explicit
  answer because it amends D78 and PTS-10.*

*Music costs (PTS-12, Ming 2026-12-10 cookies x music brainstorm). Decided by Ming: member skip allowed for cookies
(own item free, Admin remove free and unchanged), charge on add, flat skip price 2 with no cap, 50% refund to the
skipped owner, anonymous skips, upload 2 in total and library pick 1, free while points are off, Admin-set prices
0–1000 on Configurations → Cookies. Open, with PM defaults unless marked:*

- **OQ-194 Ledger write versus the in-memory queue.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): option (a), the architect consult's recommendation (all queue refusals run before the commit; commit, then change the queue with no await in between; the per-member key of OQ-199 makes a re-sent or repeated refund harmless).* The ledger row is in the DB, the queue in server memory
  (OQ-160), so a charge or a skip with its refund is not one transaction with the queue change. Options, no PM
  default (architect consult, then Ming): (a) hold the per-room queue lock, check the queue, commit the DB
  transaction, then change the queue (a commit followed by a crash before the queue change leaves a paid item that
  never joined, or a skip charged but not applied); (b) change the queue first, then commit, and undo the queue change
  if the commit fails (a crash after the queue change leaves a free item or a free skip); (c) persist paid queue items
  in a table so both sit in one transaction (amends D174 / OQ-160, see OQ-196). For each, say what a reconciling read
  or a support refund (an Admin grant, PTS-03) covers. *Blocks: the music charge API ticket.*
- **OQ-195 Refunds when a paid item never plays or is cut short without a member skip.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* Default: an item that leaves
  the queue before it starts gets back the full queue price paid, as a refund row with actor `system`, for: Admin
  remove of a pending item, the track hidden or deleted (D177, including the uploader's own delete dropping other
  members' items, OQ-181), the room disabled or the lounge mark cleared, and the UTC+7 day-end clear (OQ-196). An item
  cut short while playing by an Admin remove, a hide or delete, a disable or an unmark gets 50% back, as a skip.
  A deactivated member's dropped items get nothing (they cannot spend; an Admin may grant on reactivation). The upload
  price is never refunded (the track stays in the library). Alternatives: no refund except the member skip (simplest,
  members lose cookies to Admin moderation); or a full refund also for the deactivated member. *Blocks: the music
  charge API ticket.*
- **OQ-196 Day end and restart.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* The day-end clear has no job (a queue of an earlier work date counts as empty when
  read, PRE-15) and a restart loses the queue (OQ-160). Default: the day-end refunds are written by the first read or
  write of that lounge on a new work date, from the stale items still in memory, before they are dropped; a restart
  loses paid pending items with no refund, accepted like the queue loss (D174), and the panel says "A restart clears
  the queue". Alternatives: (a) persist paid queue items (a small table, org-scoped; amends D174); (b) a reconciliation
  that refunds today's `music_queue` rows with no "played" or refund marker (needs a played marker written when an
  item starts, which today is computed on read with no server work); (c) accept the loss for day end too.
  *Blocks: the music charge API ticket.*
- **OQ-197 Refund base and rounding.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* Cookies are whole numbers. Default: 50% of the queue price paid for that
  item only (the upload price buys the library track and is not refunded), rounded **up**, so at the default price 1
  the owner gets 1 back and the refund never exceeds what was paid. Alternatives: round down (0 back at the default
  price, so decision 4 does nothing until an Admin raises the queue price); or 50% of everything paid including the
  upload price (2 paid → 1 back). *Blocks: the music charge API ticket.*
- **OQ-198 Which skips refund.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* Default: every paid skip of another member's item refunds 50%, whatever the
  position in the track; a member skipping their own item gets nothing back (it is free, and a refund would make
  queue-then-skip a cheap way to recover cookies). Alternatives: refund only skips in the first part of the track
  (e.g. the first 30 seconds); refund own skips too. *Blocks: the music charge API ticket.*
- **OQ-199 Ledger sources, refs and migration.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* Default: four new sources, `music_upload`, `music_queue` and
  `music_skip` (negative) and `music_refund` (positive), refs: the browser request id for `music_upload` and
  `music_queue` (one upload writes both rows with the same ref, which the per-source key allows), the queue item id
  for `music_skip` (one paid skip per member per item) and for `music_refund` (one refund per item); plus three price
  columns on the settings row (defaults 1, 1, 2, check 0–1000). One forward-only expand migration (R2, High path,
  plan approval), ordered after the first check-in schema (SIM-191), which also widens the source list. Queue item ids
  are UUIDs so a ref never repeats after a restart. Alternative: reuse `purchase` for the spends plus one new
  `refund` source (fewer sources, but the history and the "not earnings" rule cannot tell music from the shop).
  *Blocks: the music charge schema ticket.*
- **OQ-200 Price changes while items are pending.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* Default: refunds use what the owner paid (stored on the item),
  never the current price; the add, upload and skip requests carry the price the member saw and a mismatch is 409
  `price_changed` with nothing charged (as SIM-193 for the shop). Alternative: charge the current price with no
  guard. *Blocks: the music charge API ticket.*
- **OQ-201 Skip and price display, owner notification.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* Default: Add, Upload and Skip show the price and the
  member's balance; the paid skip asks to confirm; the skipped owner gets no NTF-01 notification, only the refund row
  in their history ("Your track was skipped", track title, no name). Alternatives: an anonymous notification "Your
  track was skipped: +1 cookie"; no confirm step. *Blocks: the music charge UI ticket.*
- **OQ-202 Anonymity in the ledger and history.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* Ming decided no screen names the skipper (decision 5). Default: the
  skipper's `music_skip` row has the skipper as actor and shows in their own history ("Skipped a track", title) and
  in an Admin's view of that member's history (PTS-05, one member at a time); the owner's refund row has actor
  `system`; no API returns the item ref of either row, so no screen joins a skip to a refund; no audit row, no log
  line with a member id and track. Trade-off: anyone with DB access can still join the two rows by ref. Alternative:
  hide `music_skip` rows from the Admin member view too. *Blocks: the music charge API ticket.*
- **OQ-203 Skips while points are off.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* Decision 7 keeps music "free exactly as today", and today there is no member
  skip. Default: while points are off a member may still skip their own playing item (free either way), but skipping
  another member's item is 422 `not_allowed` and its button is hidden. Alternatives: no member skip at all while off
  (strictly as today); or free skips of any item while off. *Blocks: the music charge API ticket.*
- **OQ-204 Reversing music rows.** *Answered 2026-12-10 (Ming: "theo mặc định hết", D183): the default.* Default: like purchases, music spend and refund rows are never reversed (PTS-03);
  an Admin fixes a lost charge with a grant. Alternative: an Admin may reverse them like any earning row. *Blocks: the
  music charge API ticket.*

*Cookie rules page (PTS-13, Ming's idea 2026-12-11). Answered at the PM defaults (D185):*

- **OQ-205 Who sees the page.** *Answered 2026-12-11 (Ming: "theo mặc định hết", D185): the default.* Default: every active member of every tier in the org, only while points are on;
  while off there is no entry and the URL falls back (as the Cookies tab, POR-01), because with points off no rule
  runs and a list of rules would mislead. A super-admin grant account may open it read-only. Alternative: keep the
  page reachable while off and show "Cookies are off in this org" with no rules. *Blocks: the page ticket.*
- **OQ-206 Rules that are off.** *Answered 2026-12-11 (Ming: "theo mặc định hết", D185): the default.* Default: not listed; the page shows only what earns or costs cookies today, which is
  what "đang được set" asks for. Alternative: list them greyed with "Off" so members know the rule exists (this also
  tells members which rules the Admin chose not to run). *Blocks: the page ticket.*
- **OQ-207 Manager and Admin grant limits.** *Answered 2026-12-11 (Ming: "theo mặc định hết", D185): the default.* Default: not shown; the public settings keep leaving them out
  (PTS-02, `toPublicSettings`), the page says only that Managers and Admins can give cookies with a reason, so no
  member asks a Manager for "the rest of your budget". Alternative: show the per-grant caps (Manager and Admin) and
  the Manager monthly budget; needs the public projection widened (one lib change, PTS-02 amended) and a small
  separate ticket. *Blocks: nothing unless the alternative is chosen.*
- **OQ-208 Where the button goes.** *Answered 2026-12-11 (Ming: "b", D185), then changed the same day (D188, Ming: "Đổi UI của nút Ranking luôn. Và Bấm vào cookie trên header đi vào Page Cookie trong portal chứ k phải trang rule"): the header balance keeps linking to My Portal → Cookies; Monthly ranking and Cookie rules become a pair of shortcut cards under the cookie card and on the Missions page.* Default: a **Cookie rules** button on the cookie card in My Portal → Cookies
  (PTS-05), and a text link next to the Ranking link on the Missions page; the header balance (SHL-01, BUG-024) stays
  one link to the Cookies tab, so the rules are two taps from the header. Alternatives: (a) the header balance opens
  a small menu with "My cookies" and "Cookie rules"; (b) the header balance links straight to the rules page (the
  history then needs the My Portal nav). Ming's words ("nút ... trên cookie") may mean the header; please confirm.
  *Blocks: the entry-points ticket.*
- **OQ-209 Own route or a tab.** *Answered 2026-12-11 (Ming: "theo mặc định hết", D185): the default.* Default: its own page at `/missions/rules`, beside the ranking (`/missions/ranking`,
  PTS-08), behind the same points gate and reachable from the Cookies tab, the Missions page and the header per
  OQ-208; My Portal keeps holding only the member's own data (POR-01). Alternatives: a fifth My Portal tab
  (`?tab=rules`), or a section under the cookie card in the Cookies tab. *Blocks: the page ticket.*
- **OQ-210 Layout at 390 px.** *Answered 2026-12-11 (Ming: "theo mặc định hết", D185): the default.* Default: one column; three sections (How to earn, What costs cookies, Fair play),
  each a list of rows with the label and its detail line on the left and the amount right-aligned on one line
  ("+5 cookies", "free"); detail lines wrap, amounts never wrap; no table and no horizontal scroll; links are full
  44 px touch targets. Desktop uses the same list, max width as the Cookies tab. *Blocks: the page ticket.*
- **OQ-211 How much of missions and the shop to list.** *Answered 2026-12-11 (Ming: "theo mặc định hết", D185): the default.* Default: a summary only: the number of open missions with a
  link to the Missions page, and the number of priced wardrobe items with the lowest and highest price and a link to
  the character picker; no per-mission or per-item rows (those pages already show them). Alternative: list each open
  mission's reward and each priced item. *Blocks: the page ticket.*

*Cookie celebration (PTS-14, Ming's idea 2026-12-11). Decided by Ming: design B (centred pixel pop-up with cookie
rain) and the "celebrated up to" marker in browser storage per account and org (Ming: "chọn B, lưu trên trình
duyệt, tạo ticket và mở PR"). Ming asked for the ticket and PR at once, so these defaults are taken for the first
build (D186); he can change any of them in the PR.*

- **OQ-212 Which credits are celebrated; music refunds.** Default: positive rows of `checkin`, `checkin_early`,
  `device_return_on_time`, `profile_complete`, `kudos`, `grant` and `mission`; a credit already reversed when read is
  skipped. `music_refund` is **not** celebrated: it gives back part of a spend and its label is "Your track was
  skipped", which is not good news (PTS-12, OQ-202). `purchase`, the music spends and `reversal` are never
  celebrated (Ming's rule: never debits or reversals). Alternative: celebrate music refunds too ("Your track was
  skipped: 1 cookie back"). *Blocks: the celebration ticket (default taken).*
- **OQ-213 When it opens in an open tab.** NTF-02 (D184) opens only on provider mount, never over work in an open
  tab; that would hide a check-in credit until the next reload, which defeats Ming's main example. Default: it checks
  on provider mount, on each page navigation when the header balance rose, when a new unread notification arrives (balance re-read, check on a rise; BUG-026, D189), and right after the member's own check-in;
  it opens only in the visible tab with no modal dialog open and focus not in an editable field, otherwise it waits
  for the dialog to close or the next navigation; What's new opens first on a shared page load. Alternatives: (a)
  provider mount only, like NTF-02 (calmest, but late); (b) check on a timer too (finds provider check-ins sooner,
  costs a read every few minutes). *Blocks: the celebration ticket (default taken).*
- **OQ-214 Many credits at once and long absences.** Default: one history read of up to 50 rows from the newest; the
  title sums every qualifying credit newer than the marker within those rows; at most four reason lines (a check-in
  pair counts as one line), the rest fold into "and N more" with a **See history** link. When the marker is not among
  those 50 rows (a long absence), only the credits in those rows are celebrated and the marker moves to the newest;
  older credits stay in the history only. Alternative: when the marker is missing, move it silently with no pop-up.
  *Blocks: the celebration ticket (default taken).*
- **OQ-215 When the marker moves; several tabs.** Default: the marker moves when the pop-up **opens**, written by the
  one visible tab that opens it, so another tab of the same browser never shows the same credits; a reload while it
  is open does not show it again. Alternative: move it on close (a reload re-shows it, but two tabs can both open it).
  *Blocks: the celebration ticket (default taken).*

*Chat images (PRE-08 Images, Ming's idea 2026-12-11: paste into the composer, not upload). Ming decided the way in
(clipboard paste or drag and drop, no upload button: "cho kéo thả, k có nút upload"). **All of OQ-216 to OQ-227
answered 2026-12-11 (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR"; D192):** the architect's
alternatives replace the PM defaults for OQ-218 (formats and limits), OQ-219 (no server image library), OQ-220 (no
thumbnail), OQ-221 (bytes in Postgres) and OQ-222 (one raw-body request); every other question takes its PM default
as written, adjusted only where it depended on a replaced default (captions, Drive files, `images_unavailable`).
Each answer is noted under its question. Tickets: SIM-202, SIM-203, SIM-204.*

- **OQ-216 What counts as an image paste.** Default: the paste is an image paste only when the clipboard holds an
  image file item and no `text/plain`; when it holds text (for example cells copied from a spreadsheet, which carry
  both), the text pastes as text as today. One image per message; a second paste replaces the preview; a paste of
  several images takes the first and says "Only one image per message". Alternative: (a) image wins whenever one is
  present. *Drag-and-drop part answered 2026-12-11 (Ming: "cho kéo thả, k có nút upload"): the former alternative (b),
  allow drag and drop as well, is taken; an image file may be dragged onto the chat panel as well as pasted, still with no upload button, file picker or
  camera button. PM defaults for the details (PRE-08 *Images*, Drag and drop): the whole chat panel is the drop
  target with a dashed "Drop image to attach" hint while dragging; the same one-image rule, re-encode and limits as a
  paste; a non-image file is refused with "Only images can be added to chat"; a drop of several files is refused
  whole with "Drop one image at a time" (taking only the first would silently drop the rest).* *Paste part answered
  2026-12-11 (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR", D192): the default is taken.*
- **OQ-217 Phones.** Pasting an image is rare on phones (Android keyboards that insert images and iOS long-press
  Paste work in some browsers). Ming said paste, not upload. Default: no fallback; paste works wherever the browser
  delivers an image on paste, and the composer shows no image hint on touch devices. Revisit if members ask.
  Alternative: an "Add image" button on touch devices only (a file picker, which goes against Ming's wording, so it
  needs his explicit yes). *Answered 2026-12-11 (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR", D192):
  default taken, no phone fallback.*
- **OQ-218 Formats and limits.** Default: static PNG, JPEG or WebP; long edge at most 1,600 px after the browser
  scales it down; at most 1 MB per image (the browser lowers quality or switches format to fit, refusing only when
  it cannot); thumbnail long edge at most 320 px and at most 64 KB. The server also refuses headers above 1,600 px per
  edge, so no oversized image is ever decoded. Alternatives: 2,048 px and 2 MB (sharper screenshots, four times the
  bandwidth); PNG and JPEG only, as profile photos (OQ-56). *Answered 2026-12-11 (Ming: "theo architect, giữ mặc
  định, tạo ticket và mở PR", D192): the architect's view: static PNG and JPEG only (no WebP, no GIF or animation);
  the browser scales the long edge to at most 1,600 px; the server refuses more than 1 MB or more than 2,048 px on
  either side (headroom over the browser limit); no thumbnail (OQ-220).*
- **OQ-219 Re-encoding and metadata (architect).** OQ-56 kept the stack free of an image library. Default: the browser
  re-encodes through a canvas (drops EXIF, GPS, XMP); the server, in pure code under `src/lib/validate/`, reads the
  header for format, dimensions and animation and refuses a file with metadata segments or chunks (JPEG APP1 EXIF or
  XMP and COM; PNG `tEXt`, `iTXt`, `zTXt`, `eXIf`, `acTL`; WebP `EXIF`, `XMP `, `ANIM`), keeping colour-profile and
  basic chunks. Alternatives: (a) the server strips those segments in pure code instead of refusing; (b) a server
  image library such as `sharp` that decodes, re-encodes and makes the thumbnail (strongest guarantee, but a native
  dependency and a stack change that needs Ming's explicit decision, CLAUDE.md). *Answered 2026-12-11 (Ming: "theo
  architect, giữ mặc định, tạo ticket và mở PR", D192): the architect's view: the browser re-encodes through a canvas;
  the server checks the header in pure code in `src/lib/validate/`, reusing the profile-photo parsers and their
  metadata strip (the stored bytes carry no metadata segments or chunks, whatever the browser sent); no server image
  library (no `sharp`), so no stack change.*
- **OQ-220 Thumbnail.** Without a server image library the server cannot make one. Default: the browser makes the
  thumbnail and sends it with the image; the server checks it like the image and stores it beside it; the list loads
  only thumbnails, the full image on open. Alternative: one file only, shown scaled down (simpler, about 10 to 20
  times the bytes per list view). *Answered 2026-12-11 (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR",
  D192): the architect's view: no thumbnail in v1; one stored image, CSS-scaled to at most 240 px in the list
  (loaded lazily), full size in a dialog.*
- **OQ-221 Where the bytes live (architect).** Default: Google Drive through `src/server/drive`, as profile photos,
  device type and map item images and music (D61, SIM-036.5, D173), file references on the message; files removed
  after the commit, as music deletes (D177). Alternative: a separate Postgres table of bytes keyed by (org, message),
  which makes expiry, unsend and room deletion part of the same transaction and leaves no orphans, at the cost of up
  to the OQ-224 cap per org in the shared database and its backups. Drive's request rate for a busy chat is a factor
  either way. *Answered 2026-12-11 (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR", D192): the
  architect's view: bytes in Postgres, in a separate table `chat_image` (org, message, mime, width, height, size in
  bytes, sha256, bytes, created at), foreign key (org, message) to the chat message with on delete cascade, index
  (org, created at); deleted in the same transaction as unsend, expiry, room disable and room delete. No Drive, no
  orphans, no after-commit file deletes, no 503 `images_unavailable`; chat images work without Drive. Departs from
  D61 (Drive for org images) for chat images only.*
- **OQ-222 Request shape and re-sends (architect).** Default: one multipart `POST` to the existing messages endpoint
  (caption, mentions, image, thumbnail), so a message never exists without its image; checks in order: auth wrapper,
  room and rate limits, header and size checks, storage write, then the insert transaction; if the insert fails the
  stored files are removed. A browser request id (UUID, unique per org and author, D168 precedent) makes a re-sent
  post write nothing new. Alternative: upload first to a pending-image endpoint and post a reference (better
  progress and retry, but pending images need their own expiry). *Answered 2026-12-11 (Ming: "theo architect, giữ
  mặc định, tạo ticket và mở PR", D192): the architect's view: one request whose body is the raw image,
  `POST /api/rooms/[id]/chat/images?requestId=<uuid>` (`image/png` or `image/jpeg`), creating the message and its
  image in one transaction; a re-send with the same request id returns the stored message (D168 precedent). Text in
  the composer is sent as a separate normal text message right after the image, so an image message has no caption
  in v1; captions and mentions never travel in the query string. Read with
  `GET /api/rooms/[id]/chat/images/[messageId]`.*
- **OQ-223 Clean-up without a cron (architect).** Expired rows are deleted only when someone posts in that room, so a
  quiet room keeps expired image files (unreadable, but still stored and counted), and failed removals leave orphans.
  Default: each image POST also removes up to 20 expired chat images of the whole org (not only the room) after its
  commit, and removal failures are logged by file reference for a later clean-up, as music (D177); the OQ-224 cap
  counts only live images. Alternatives: (a) a small sweep on server start and every N hours inside the process (a
  timer, still no external cron); (b) accept quiet-room leftovers until the next post there. *Answered 2026-12-11
  (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR", D192): default taken, adjusted to OQ-221: each image
  POST also deletes, in its own transaction, up to 20 expired image messages of the whole org (not only the room);
  their `chat_image` rows go with them by cascade. There are no files, so nothing is removed after the commit and
  nothing can be orphaned.*
- **OQ-224 Abuse limits.** Default: at most 10 image messages per member per 10 minutes (429 `too_many_images`), on
  top of the message limit, and at most 250 MB of live chat images per org (409 `chat_images_full`, the paste error
  says "This organisation's chat image space is full; older images free up within 7 days"). Not configurable by
  Admins in v1. Alternatives: a per-member daily cap (for example 50); a different org cap. *Answered 2026-12-11
  (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR", D192): default taken.*
- **OQ-225 How an image message reads where only text fits.** Default: map bubble = pixel picture icon + "Image" +
  first ~30 characters of the caption; bell notification and Web Push excerpt = "[Image] " + caption (or just
  "[Image]"); the tab title and unread counts treat it as one message. Alternative: show a tiny thumbnail in the bubble
  (rejected by default: the map stays photo-free, D44). *Answered 2026-12-11 (Ming: "theo architect, giữ mặc định,
  tạo ticket và mở PR", D192): default taken, adjusted to OQ-222 (no caption): map bubble = pixel picture icon +
  "Image"; bell notification and Web Push excerpt = "[Image]".*
- **OQ-226 Viewing, saving and copying.** Default: a full-size dialog (Escape closes, focus returns to the image);
  no download or copy button, but the browser's own context menu on the shown image may save or copy it. Alternatives:
  (a) add a "Download" button; (b) open the image in a new tab (needs a URL that carries no token, so not by
  default). *Answered 2026-12-11 (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR", D192): default taken.*
- **OQ-227 Moderation.** Default: unchanged rights: the author or an Admin unsends (a Manager does not, PRE-08); no
  report button, no automated scanning; an unsent image is gone for everyone at once and its file is removed. The D45
  licence confirmation used for org uploads is not asked (images are short-lived chat content, not org assets).
  Alternatives: let Managers unsend image messages; ask the sender to confirm they may share the image. *Answered
  2026-12-11 (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR", D192): default taken; "its file is removed"
  reads as "its `chat_image` row is deleted in the unsend transaction" (OQ-221).*

**AI layout image input (LAY-08 phase 2, scoped 2026-12-13 for SIM-119.6 from D20 and D121).** All answered at
their defaults by Ming on 2026-12-13 (D200).

- **OQ-228 Formats and limits.** *Answered D200 (default).* Default: static PNG and JPEG only; the browser downscales to a long edge of at most
  2,048 px and re-encodes; the server refuses more than 2 MB or a side over 2,048 px (422 `image_too_large`) and a bad
  header (422 `image_invalid`), reusing the chat-image and photo parsers and metadata strip; PDF must be exported to an
  image first. Alternatives: (a) also accept WebP (needs a new parser); (b) accept PDF (needs a renderer, a new
  dependency); (c) a larger cap (4,096 px / 5 MB) for detailed plans, at higher provider token cost and DB size.
- **OQ-229 Storage.** *Answered D200 (default).* Default: bytes in Postgres, table `room_plan_image`, one row per room, cascade with the room
  (D192 precedent; no Drive dependency, nothing orphaned). Alternative: Google Drive in the org folder as D61 (device
  type images, photos, map item art), keeping large binaries out of the DB and its backups.
- **OQ-230 Per-org cap.** *Answered D200 (default).* Default: none; one image per room (≤ 2 MB) bounds it. Alternative: an org cap (for example
  100 MB, 409 `plan_images_full`), as chat images have.
- **OQ-231 Who sees the background.** *Answered D200 (default).* Default: Admins in the layout editor only; never on the check-in map or room
  view. Alternative: a per-room switch to show the plan faintly to every member on the room view (needs the GET opened
  to all tiers and a privacy review: plans may show building details).
- **OQ-232 Placement and opacity.** *Answered D200 (default).* Default: fitted "contain" and centred on the grid area, drawn above the floor layer
  and below everything else; opacity 0–100 % in steps of 10, default 40 %, saved per room (shared, not audited); a
  per-browser show/hide toggle. Alternatives: (a) drawn above every layer as a tracing overlay; (b) opacity as a
  per-browser preference only; (c) audit opacity changes.
- **OQ-233 Sending the image to AI.** *Answered D200 (default).* Default: "Use the floor plan image" checked by default whenever the room has an
  image; the server loads the stored image (requests carry only its version; 409 `plan_image_changed` on mismatch); the
  image is re-sent in every model call of the run, repair rounds included. Alternatives: (a) unchecked by default
  (explicit opt-in per run); (b) send the image only in the step 0–1 and first step 2 calls, not in repair rounds
  (cheaper, less positional accuracy in repairs).
- **OQ-234 Prompt with an image.** *Answered D200 (default).* Default: a prompt is still required (1–2,000 chars; the `ai_layout_runs` prompt
  check is unchanged); an empty box is prefilled "Lay out this room following the floor plan image."; on conflict the
  prompt wins. Alternative: allow an image-only run (empty prompt), which needs the prompt check relaxed by an expand
  migration and a stored placeholder.
- **OQ-235 Scale.** *Answered D200 (default).* Default: no metres-per-tile setting; the model infers scale from drawn desks, doors or labelled
  dimensions and keeps the image's aspect ratio; the Admin corrects the size in step 1 as today. Alternative: an
  optional "room width in metres" field in the dialog, turned into tiles by a fixed rule (needs a tile-size decision).
- **OQ-236 Model support.** *Answered D200 (default).* Default: the model picker is unchanged; a provider refusal of the image becomes 422
  `ai_image_unsupported` (new AI failure code, reason `image_unsupported`) with a hint to pick another model or uncheck
  the image. Alternative: filter the model list to vision-capable models when an image is attached (needs capability
  data the providers' list endpoints do not all return).
- **OQ-237 Privacy notice and licence.** *Answered D200 (default).* Default: one line under the checkbox ("The image is sent to <provider> with your
  prompt."); metadata stripped; no D45 licence confirmation. Alternatives: (a) no notice (as prompts, user 2026-12-01);
  (b) a one-time confirmation per org that floor plans may be sent to the provider.
- **OQ-238 Retention.** *Answered D200 (default).* Default: the image is kept until replaced, removed or the room is deleted; runs keep only the
  image's sha256, width and height, never the bytes; set and remove are audited without bytes. Alternative: keep a copy
  of the image with each run (reproducible audit trail, more DB growth and a longer life for possibly sensitive plans).
- **OQ-239 Out of phase 2.** *Answered D200 (default).* Default: no move/scale/rotate of the image apart from the grid, one image per room, no PDF
  or multi-page input, no tracing tools, no member visibility. Alternative: add manual offset and scale handles in this
  phase (better alignment when the plan has margins; more editor work).

**New room from floor plan (LAY-08 phase 3, proposed 2026-12-14 from Ming's idea).** All answered at their defaults
by Ming 2026-12-14 (D203).

- **OQ-240 Image before the room exists.** *Answered D203 (default).* Default: no temporary upload. The browser keeps the downscaled bytes in
  memory and sends them with the suggest request (not stored) and again with the create request. The server re-checks
  and strips them each time and stores them only in the create transaction. Alternatives: (a) a temporary upload
  table with a TTL and cleanup (a new table and an orphan path); (b) create the room first (the Admin types code and
  name), then attach and run phase 2. Option (b) loses the AI name suggestion Ming asked for.
- **OQ-241 Run record before the room exists.** *Answered D203 (default).* Default: the server reserves the new room's id at suggest time and
  records the `size` run against it (`room_id` has no foreign key, so no migration). An id that is never used leaves a
  run like a deleted room's. Alternative: make `ai_layout_runs.room_id` nullable and link it at create (an expand
  migration; the old image's run readers must accept null).
- **OQ-242 Failure or cancel partway.** *Answered D203 (default).* Default: nothing is created before the Admin confirms. The create (room, grid
  size, plan image) is one transaction. After it, the room is kept on any generate failure, cancel or leaving without
  saving: an empty room with its image and size, with "Try again" in the editor. There is no automatic rollback.
  Alternative: delete the room automatically when no layout is saved. This is rejected by default: a late delete has
  side effects after other writes, can race with another Admin, and the generated layout is a draft (D110) anyway.
- **OQ-243 Suggested code and name.** *Answered D203 (default).* Default: the AI suggests code, name and size. The server cleans them with the
  ROO-01 validators: an invalid suggestion comes back empty, and a code already used is flagged "Already used" and
  blocks "Create" until changed. The final uniqueness check happens in the create transaction (409
  `room_code_taken`). The Admin always confirms before anything is created. Alternatives: (a) auto-suffix a taken code
  (`C302-2`), which may mislead; (b) the AI suggests the name only and the Admin always types the code.
- **OQ-244 Floor, building, description.** *Answered D203 (default).* Default: floor and description are shown as optional empty fields and the
  AI does not suggest them. There is no building field (§9: rooms have `floor` text only). Alternative: the AI also
  suggests floor when the plan shows a floor label.
- **OQ-245 Rate limits.** *Answered D203 (default).* Default: no new limit (D201). Suggest counts as a size check (30/hour/org) and its lease
  toward "2 at once"; generate counts toward 50/day and 2 at once; room creation is not limited. Alternative: a
  separate "new room" bucket (for example 10/hour), which needs a new counter kind in `ai_call_log`.
- **OQ-246 How long a suggest run can be used to create.** *Answered D203 (default).* Default: within 60 minutes, by the same Admin, once (a
  repeat after success returns the created room). Otherwise 422 `ai_run_invalid`, and the Admin analyses again.
  Alternatives: no time limit; or 24 hours to match the generate window.
- **OQ-247 Where generation runs.** *Answered D203 (default).* Default: after create, the browser opens `/rooms/<code>/edit`, where the
  SIM-119.6e Generate dialog continues with the suggest run id. The result is an unsaved draft the Admin saves (D110).
  Alternatives: (a) generate inside the Rooms dialog and save automatically, which departs from D110 and needs a new
  save path; (b) stop after create and let the Admin press Generate, which costs a second size call.
- **OQ-248 Who sees the entry.** *Answered D203 (default).* Default: Admins only (D86 grant included), when the org has a working AI setting,
  desktop only. Otherwise it is hidden. Alternative: show it disabled with "Set up AI in Settings → AI" when AI is
  off.
- **OQ-249 Audit shape.** *Answered D203 (default).* Default: no new actions. `room.create` meta gains `source: "floor_plan"`, `runId`, grid
  `w × h` and `kept: { code, name, size }`; `room.plan_image_set` is written as in phase 2; the suggest run's audit row
  carries `newRoom: true`. Alternative: a new `room.create_from_plan` action (simpler filtering, one more action
  name to support).
- **OQ-250 Out of phase 3.** *Answered D203 (default).* Default: no several rooms from one plan (Ming, 2026-12-14), no PDF or multi-page input,
  no crop or rotate before analysis, no AI floor or description, no automatic save, no plans in CSV import, no Manager
  access, no mobile. Alternative: allow crop before analysis (helps plans with wide margins; more UI work).

- **OQ-251 Pet size and cell (VIS-08).** Default: pets are drawn in a 16 × 16 px cell at 1× map scale (the character
  cell is 32 × 32), about 10–14 px tall, feet at the bottom centre of their tile, so a pet reads as smaller than a
  chibi character and needs no change to tile size or zoom steps. Alternative: a 32 × 32 cell with the pet in its
  lower half (simpler shared template and tooling, more empty pixels in the atlas).
- **OQ-252 Pet frame set (VIS-08).** Default: `walk` with 4 frames per direction for `s`, `e`, `n` (`w` mirrored;
  frame 0 doubles as standing), `sit` with 1 frame for `s`, `e`, `n`, and `sleep` with 1 frame (side view, mirrored by
  facing); about 90 ms per walk frame as VIS-02, so 12 + 3 + 1 = 16 frames per pet. Alternative: a 2-frame walk
  (half the drawing work per pet, choppier at the 357 ms tile speed).
- **OQ-253 Where a pet rests at a seat (VIS-08).** Default: candidate tiles in order — left of the chair, right of the
  chair (as seen from the chair's facing), then behind the chair; the first that is a PRE-09 free tile (in the room,
  not blocked, not a desk, chair or standing spot) and not already taken by another pet wins. Taken is decided the same
  way in every browser: pets are placed in member id order. When none is free, the pet overlaps the chair's tile,
  drawn at the character's feet offset 8 px to the side away from the desk. At a public chair or sofa sit spot the same
  order applies around the spot. Alternative: always overlap the chair tile (simplest, pets often hidden behind desks).
- **OQ-254 Sleep delay (VIS-08).** Default: the pet falls asleep ("zzz") after its owner has been seated without
  moving for 60 seconds, timed in each browser from when that browser drew the owner seated (a reload restarts the
  timer; no server time). Alternative: 5 minutes (sleepy pets are rarer, the map looks livelier); or sleep only when
  the owner's PRE-10 status is away-like.
- **OQ-255 Where pets show besides the maps (VIS-08).** Default: only on the check-in map, on room maps with presence
  and in the POR-06 picker preview and Characters page; not on Online cards, chat avatar fallbacks, the welcome card,
  the cookie ranking or management screens (D52). The pet's name (the item name) shows only in the picker, the shop
  and the Characters page; no name tag on the map. Alternative: a small pet icon on the member's Online card.
- **OQ-256 Starter set names and keys (VIS-08).** Default: "Orange cat" (`pet.cat_orange`), "Black cat"
  (`pet.cat_black`), "Shiba" (`pet.shiba`), "Corgi" (`pet.corgi`), then "Butterfly" (`pet.butterfly`), "Snake" (`pet.snake`) and "Snowman" (`pet.snowman`) (D218), "Chibi boy" (`pet.chibi_boy`) (D223), "Coat boy" (`pet.coat_boy`) (D224), "White snake" (`pet.snake_white`) (D230), "Chibi girl" (`pet.chibi_girl`) (D234), "Dress girl" (`pet.dress_girl`) and "Suit boy" (`pet.suit_boy`) (D235), "Dino" (`pet.dino`), "Bell cat" (`pet.bell_cat`), "Bear kid" (`pet.bear_kid`), "Kung fu kid" (`pet.kungfu_kid`), "Detective kid" (`pet.detective_kid`) and "Magician" (`pet.magician`) (D237), in that order, visible, 500 cookies each (D208).
  Alternative: other breeds or more pets in the starter set (each adds about 16 frames of drawing and one Ming review).

**SiLoteri (GAM, D210; opened 2026-12-16 with PM defaults; OQ-258, OQ-263, OQ-271 and OQ-274 answered the same day;
OQ-257 and OQ-261 answered and OQ-267, OQ-270, OQ-272, OQ-273, OQ-277 accepted at batch approval; the rest not yet
confirmed by Ming)**

- **OQ-257 Ticket cap.** **Answered 2026-12-16 (Ming: "Không tối đa vé bán. Tối đa 500 vé trên mỗi người."):** no
  limit on the tickets a draw sells and no Admin cap setting; a fixed limit of 500 tickets per member per draw, and a
  member holds each number at most once per draw. Former default: at most 10 tickets per member per draw, and a member holds each number at most once
  per draw; the Admin sets the cap (1–100) on Configurations → Gaming. Stops one member from buying all 1,000 numbers
  for a sure win when the jackpot is high. Alternative: no cap (only the balance limits), or a fixed cap.
  *Blocks: the schema and buy tickets.*
- **OQ-258 Where the starting jackpot comes from.** *Answered 2026-12-16 (Ming: "ok", D210): the default (default
  1000, Admin 0–100,000).* Default: it is not a ledger row of its own (ledger rows belong to a
  member; a "lottery seed" row would need a system account and would break "spend balance = sum of member rows"). The
  draw records the seed added; the cookies enter balances only as the winners' prize rows. The Admin may set it to 0
  (the jackpot is then ticket revenue only, a pure pool). Trade-off to note: every win mints up to the seed (1000 by
  default, two pets' worth, against 2–5 cookies a day from check-ins), so the shop prices lose weight over time;
  Ming may prefer a lower default. Alternative: a system-owned seed row (needs a nullable member, schema change to
  PTS-01). *Blocks: the schema and engine tickets.*
- **OQ-259 Split per ticket or per member.** Default: per winning ticket. Under OQ-257 a member holds a number at most
  once, so each winner has exactly one winning ticket and per ticket equals per member. Alternative: per member
  (only differs if OQ-257 changes). *Blocks: the engine ticket.* (D219: still true, a member holds a digit set once
  per draw, so at most one jackpot ticket.)
- **OQ-260 Uneven split.** Default: each winner gets floor(jackpot ÷ winners); the remainder carries into the next
  jackpot (on top of the seed). Alternative: round the remainder away (lost) or give it to the first buyer.
  *Blocks: the engine ticket.*
- **OQ-261 Sales close.** **Amended 2026-12-17 (D222, Ming: "Ngừng bán 10 giây trước"):** under a 10-minute interval
  sales close 10 seconds before the draw; at 10 minutes or more 1 minute before; the first draw after enabling is one
  interval away (GAM-02 *Schedule*). **Answered 2026-12-16 (Ming: "đóng bán trước 1 phut"):** sales close 1 minute before the
  draw (fixed); at that moment the next draw opens; on enable the first draw is the first slot more than 1 minute away.
  Former default: sales close 5 minutes before the draw (fixed, not an Admin setting); at that moment
  the next draw opens, so a later purchase goes to the next draw. On enable the first draw is the first slot more than
  5 minutes away. Alternative: Buy disabled until the draw settles; or an Admin-set close window. *Blocks: the engine
  and panel tickets.*
- **OQ-262 Fairness and settlement.** Default: commit-reveal (SHA-256 commitment over org id, draw no., number and salt,
  published at opening, revealed at draw time), number and salt from Node's crypto RNG; no real lottery results
  fetched. simap has **no scheduler**: every time-based rule today is evaluated on request ("no cron, no background
  job" in NTF-01, PRE and chat retention; the only timers are unref'd in-memory sweeps for PRE-09 positions and
  emotes, which do not survive a restart and run per process). So draws settle lazily on the first SiLoteri read or
  write, the Gaming page, or the own balance read after draw time, plus the countdown-end call from any browser
  showing SiLoteri; missed draws settle in order. Result: with nobody online, a winner's prize and notification arrive
  when someone next opens simap; the number itself was fixed at opening, so a late settlement cannot change it.
  Alternative: an in-process timer per org (lost on restart, needs a leader with several instances) or an external
  cron calling a protected route (new infra, High path). *Blocks: the engine ticket.*
- **OQ-263 Default state and switching off.** *Answered 2026-12-16 (Ming: "chọn kiến trúc sư", D210): the
  architect's option, not the PM default. Off by default; points off ⇒ SiLoteri off; switching either off only stops
  new purchases; a draw that already has tickets still settles at its draw time and pays out normally (prize rows are
  written even while points are off); no cancel, no refund, no cancel notification; the carried jackpot is kept for a
  re-enable.* Former PM default (not taken): off for every org; points off ⇒ SiLoteri off. Switching either
  off cancels the open draw(s) and refunds every active ticket at its price paid, in the same transaction, with one
  cancel notification per holder; the carried jackpot is kept for a later re-enable. Alternative: freeze the open draw
  and settle it when turned back on; or reset the jackpot to the seed on re-enable. *Blocks: the settings and engine
  tickets.*
- **OQ-264 Who plays.** Default: every active member of every tier, Admins included (prizes never count in the ranking,
  OQ-272, so the D187 Admin exclusion is not needed). D86 super-admin accounts never play. Alternative: Admins cannot
  play (they configure the game). *Blocks: the buy ticket.*
- **OQ-265 Winner names.** Default: winner display names shown on the kiosk bubble, the panel results and in the
  winner's own notification; the Admin can hide names ("show winner names", default on), then results show only the
  winner count. Never a list of losers or players. Alternative: names always hidden. *Blocks: the panel and
  presentation tickets.*
- **OQ-266 Celebration.** Default: a prize gets the PTS-14 pop-up and, in phase 1, a confetti burst on the winner's
  character in the kiosk room (GAM-04); tickets are not celebrated. Alternative: map confetti in phase 2.
  *Blocks: the results ticket.*
- **OQ-267 Allowed intervals.** **Superseded 2026-12-17 by D222 (Ming: "Giờ + phút", "Tính từ lúc bật"): any
  interval from 1 minute to 24 hours set as hours + minutes, counted from the enable moment, no 00:00 UTC+7
  alignment (this is the former alternative, extended down to 1 minute).** **Accepted 2026-12-16 (Ming: "Còn lại mặc định").** Default: 1, 2, 3, 4, 6, 8, 12 or 24 hours (the divisors of 24), slots aligned to 00:00
  UTC+7, so draw times are the same every day (D35). Alternative: any 1–24 h, aligned to the enable time.
  *Blocks: the settings and engine tickets.*
- **OQ-268 Settings changes and the open draw.** Default: a draw copies the price when it opens and keeps it; a
  change applies to draws opened after the save; a new interval keeps the open draw's time and the new spacing counts
  from it (D222, OQ-321; was: the first aligned slot of the new interval after the current draw time); a new starting jackpot applies at the next reset; "show names" applies at
  once. Alternative: changes apply at once and refund tickets bought at the old price. *Blocks: the settings and engine
  tickets.*
- **OQ-269 Weekly limits.** Default: ticket spends and prizes count toward no limit (kudos weekly budget, pair limit,
  Manager weekly budget, D209); a prize is not a grant. Alternative: a weekly SiLoteri spending cap per member.
  *Blocks: the buy ticket.*
- **OQ-270 Kiosk count rule.** **Accepted 2026-12-16 (Ming: "Còn lại mặc định").** Default: one `kiosk.lottery` per org: a layout save that would leave two placed anywhere
  in the org is 422 `kiosk_limit` (checked in the save transaction, backed by a DB partial unique index on placed
  kiosk fixtures per org, so two Admins saving two rooms at once cannot both win). A disabled room keeps its kiosk
  placed but nobody can buy (409 `no_kiosk`, panel "The SiLoteri kiosk is closed"); a deleted room loses it; draws go
  on in both cases. The AI layout generator (LAY-08) never places one; hiding the item in the palette follows the
  usual LAY-07 rule (a placed kiosk keeps working). Alternative: one per room with a shared jackpot. *Blocks: the schema and layout
  tickets.*
- **OQ-271 Who gets result notifications.** *Answered 2026-12-16 (Ming: "ok", D210): the default.* Default: every member who held a ticket in the draw gets one NTF-01 for it
  (win or "no win this time"). With a 4-hour interval that is up to 6 a day for a regular player. Alternative: winners
  only. *Blocks: the results ticket.*
- **OQ-272 Earned totals.** **Accepted 2026-12-16 (Ming: "Còn lại mặc định").** Default: `lottery_ticket` and `lottery_prize` count in the spend balance
  only, never in earned this month, earned all time, the cross-org earned total or the ranking (luck should not top a
  ranking built for company tasks). Alternative: prizes count as earned. *Blocks: the schema ticket (balance sums).*
- **OQ-273 Reversing lottery rows.** **Accepted 2026-12-16 (Ming: "Còn lại mặc định").** Default: never (like `purchase`); a mistake is fixed with a grant (PTS-03).
  Alternative: an Admin may reverse a prize row. *Blocks: the schema ticket.*
- **OQ-274 Deactivated members.** *Answered 2026-12-16 (Ming: "kiến trúc sư", D210): the alternative, as the
  architect recommended. A deactivated member's tickets still play and a winning one is paid to their ledger (the
  ledger takes rows for any member of the org); no refunds.* Former PM default (not taken): at settlement, tickets of a member deactivated since buying are refunded and
  never win. Alternative: they stay in and a prize is paid to the inactive member's ledger. *Blocks: the engine ticket.*
- **OQ-275 How near is near.** Default: within 2 tiles in both axes (Chebyshev distance ≤ 2, a 5 × 5 area around the
  kiosk) of the member's PRE-09 position, else their checked-in seat spot, in the kiosk's room, checked on the server
  from the in-memory position. Alternative: 1 tile (adjacent only), or the PRE-14 jukebox distance rule. *Blocks: the
  buy ticket.*
- **OQ-276 Cookie rules page.** Default: while SiLoteri is on, PTS-13 "What costs cookies" lists the SiLoteri ticket
  price and the interval. Alternative: leave PTS-13 unchanged. *Blocks: the results ticket.*
- **OQ-277 Value ranges.** **Accepted 2026-12-16 (Ming: "Còn lại mặc định").** Default: ticket price 1–1000 (never 0: free tickets plus a seed would hand out cookies for
  nothing); starting jackpot 0–100,000 (no cap setting, OQ-257). Out of range 422. Alternative: price 0 allowed. *Blocks: the
  settings ticket.*
- **OQ-278 Results shown.** Default: the panel shows the last 10 settled draws; My Portal shows the member's own tickets
  of the open draw and their last 10 draws; settled draws are kept indefinitely. Alternative: a paged full results
  history. *Blocks: the panel ticket.*
- **OQ-279 Audit.** Default: settings saves are audited with old and new values (one row); draws, tickets and prizes
  are not audited one by one (the draw rows and the ledger are the record, as PTS-04 and PTS-12). Alternative: one `lottery.draw_settled`
  audit row per draw. *Blocks: the settings and engine tickets.*

Lobby (PRE-16, D216; opened 2026-12-17). OQ-282 to OQ-285 were suggested in the brainstorm and accepted by Ming
("Ổn, chạy /idea với các phương án gợi ý"); OQ-280, OQ-281, OQ-286 to OQ-290 were accepted with their defaults by
Ming on 2026-12-17 ("Accept all defaults"). All lobby questions are closed.

- **OQ-280 Seats and lobbies.** **Accepted 2026-12-17 (Ming).** Default: a lobby has no seats in phase 1. Marking a room with any seat as lobby is
  409 `room_has_seats` (the Admin removes or moves the seats first); placing a seat in a lobby (layout save, SEA-01,
  ROO-04 import, LAY-08 output) is 422 `lobby_no_seats`; the editor hides seat sets for a lobby. Alternative: a room
  with seats may also be a lobby (seat holders sit, others stand).
- **OQ-281 Provider check-in without a seat.** **Accepted 2026-12-17 (Ming).** Default: a seatless member's provider check-in (PRE-04) goes to the
  org's default lobby, the first open lobby by room code; with no open lobby it is skipped as today. Alternative: an
  Admin-chosen default lobby (a new setting), or never check a seatless member in.
- **OQ-282 Lobby headcount cap.** **Accepted 2026-12-17 (Ming).** Default: no cap. Alternative: an Admin-set cap per
  lobby, 409 `lobby_full`.
- **OQ-283 Who is in the lobby.** **Accepted 2026-12-17 (Ming).** Default: no Manager or Admin list beyond the map
  and the Online tab (D78 stays). Alternative: a Manager list of lobby check-ins.
- **OQ-284 Members with a seat in a lobby.** **Accepted 2026-12-17 (Ming).** Default: a member who has a seat may
  check in to a lobby instead of their seat room. Alternative: lobbies only for seatless members.
- **OQ-285 Lobby art.** **Accepted 2026-12-17 (Ming).** Default: no new sprite; a lobby is a room flag and its look
  comes from the MapItem catalog (door, sofa, `chair.public`, plants). Alternative: a "Lobby" sign item.
- **OQ-286 Which moves.** **Accepted 2026-12-17 (Ming).** Default: *Move room* allows lobby → seat room, seat room → lobby and lobby → lobby; seat
  room → another seat room stays 409 `already_checked_in` (PRE-03 unchanged). Alternative: lobby ↔ seat room only.
 
- **OQ-287 Unmarking a lobby in use.** **Accepted 2026-12-17 (Ming).** Default: unmarking ends its active check-ins, checked out by `system`, audited,
  like ROO-03. Alternative: refuse with 409 `lobby_in_use` while anyone is checked in.
- **OQ-288 Dashboard count.** **Accepted 2026-12-17 (Ming).** Default: one "In lobbies now" number across the org's open lobbies, every tier that sees
  the Dashboard, computed at page load, no names, no per-lobby history, not in CSV (D78 kept: a live head count like
  the Online tab). Alternative: a small per-lobby list of counts.
- **OQ-289 Lobby with nowhere to stand.** **Accepted 2026-12-17 (Ming).** Default: check-in or move into a lobby with no door and no free walkable
  tile is 409 `lobby_no_space`; the layout editor warns (never blocks a save, as PRE-07) when a lobby has no door.
  Alternative: allow it and draw the character with a fade-in at the room centre.

- **OQ-290 Keeping `room` in step during the expand window.** **Accepted 2026-12-17 (Ming).** Default: the expand
  migration adds a `before insert or update of seat_id` trigger on Presence that sets `room` from the seat's room
  when a seat is given, so the previous image's inserts, reopens and moves keep `room` correct; the contract migration
  (one release after the lobby API) drops the trigger and makes `room` not null. Alternative: no trigger; the new
  image reads `coalesce(room, seat's room)` until contract.
- **OQ-291 Bulk grants in earned totals and the ranking (PTS-15, D217).** **Accepted 2026-12-17 (Ming: "Tạo 3 ticket").** Default: a bulk grant is an ordinary `grant`
  row and counts as earned (PTS-01), as single grants do: an org-wide gift raises every recipient by the same amount
  (ranking order unchanged among them) but puts members with 0 earned onto the monthly ranking. Alternative: a new
  ledger source `gift` kept out of earned and the ranking, like SiLoteri rows (needs an expand migration, R2).
  *Blocks: the bulk grant API ticket.*
- **OQ-292 Admins and Managers as recipients (PTS-15).** **Accepted 2026-12-17 (Ming: "Tạo 3 ticket").** Default: **Select all** includes every active member except
  the granting Admin, so other Admins and Managers get the gift too (Admins stay out of the ranking, D187; super-admin
  grant accounts have no member row and never receive). Alternative: Users only. *Blocks: the bulk grant API ticket.*
- **OQ-293 Size of a bulk grant (PTS-15).** **Accepted 2026-12-17 (Ming: "Tạo 3 ticket").** Default: ticked members at most 1,000 per action (as DEV-14, 422 above
  it); **Select all** has no count cap, is resolved on the server and runs in one transaction (orgs are far below
  1,000 members today). Alternative: the same 1,000 cap for Select all, refused above it. *Blocks: the bulk grant API
  ticket.*
- **OQ-294 Mission approvals and the system label (D217).** **Accepted 2026-12-17 (Ming: "Tạo 3 ticket").** Default: D217 covers manual grants only; a mission
  approval keeps "Mission approved +20" and the approver in the history, and kudos keep the sender's name (they are
  from a colleague by design, PTS-07). Alternative: mission approvals also read "From the system". *Blocks: the
  sender label ticket.*
- **OQ-295 Granter in the member's own history API (D217).** **Accepted 2026-12-17 (Ming: "Tạo 3 ticket").** Default: `GET /api/points/me/history` returns no granter
  name or id for `grant` rows, so the name is not readable in DevTools either; the Admin member-history and Manager
  own-grants reads keep the actor. Alternative: keep the field in the API and change only the labels. *Blocks: the
  sender label ticket.*

**SiLoteri rule change (GAM, D219; opened 2026-12-17 with PM and architect defaults).** Ming decided the rule itself
(any order, fixed Admin-set 2-digit prize paid by the system, multiset matching, one ticket per digit set, from the
next draws); these are the details left open.

- **OQ-296 2-digit prize range.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: a whole number 0–10,000 (0 = no 2-digit prize; tickets with 2 matches are
  then `lost` and the rule line drops the 2-digit part); out of range 422 `invalid_settings`. The bound keeps every
  prize row inside the 32-bit ledger `integer` (GAM-02). Trade-off: about 12.4% of tickets win it, so above about
  8 × the ticket price the game pays back more than it takes even before the jackpot (at the defaults 10 / 100 about
  12.4 per 10-cookie ticket, which Ming accepted). Alternative: cap the prize at 8 × the ticket price, or warn above
  it without a cap. *Blocks: the settings ticket.*
- **OQ-297 Ledger shape for the 2-digit prize.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default (architect): **one combined `lottery_prize` row per member
  per draw**, amount = jackpot share + the draw's 2-digit prize × that member's 2-digit tickets, ref = draw id as
  today. No ledger migration, no new source to add to the earned and ranking exclusions, unique (org, member, source,
  ref) holds, one history line and one celebration per draw; the split is rebuilt for labels from the ticket rows
  (`won` / `won_2`) and the draw's 2-digit prize. A suffixed ref (e.g. `<draw id>:2`) is ruled out: the history reads
  ref as a uuid. Alternative: a new source `lottery_prize_2` (one row per member per draw, ref = draw id): a separate
  history line and a self-describing row, but an expand migration on the ledger source and one more source every
  earned-total exclusion must list. Rejected shapes: one row per ticket (dozens of rows per draw for a big buyer);
  `lottery_prize` per 2-digit ticket with ref = draw id (collides). *Blocks: the engine ticket.*
- **OQ-298 The draw open at deploy.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: the match rule is fixed when a draw opens (like the price, OQ-268);
  existing rows get `exact`. Every draw opened before the deploy stays `exact`, including the one selling at deploy
  even if it has no tickets yet; tickets bought into it after the deploy follow the old rule, and the panel, Buy
  sheet and My Portal label it "This draw: exact order". The first draw opened after the deploy is `any_order`. With a
  4-hour interval the old rule lasts at most one more draw. Alternative: at deploy, switch a selling draw with no
  tickets to `any_order` (the migration then edits a live draw row). *Blocks: the schema and engine tickets.*
- **OQ-299 Payout hint on the Gaming page.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: under the 2-digit prize field the page shows "On average about
  N cookies per ticket go back to players as 2-digit prizes (price P). The jackpot is extra." (N = 0.12447 × prize,
  one decimal), so the Admin sees the minting Ming was told about. Alternative: no hint. *Blocks: the settings
  ticket.*
- **OQ-300 2-digit winners in public results.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: never named and no map effect, even with "show winner
  names" on; the kiosk bubble and the panel results show only a count ("8 tickets matched 2 digits"). At about 12%
  of tickets a named list would be close to a player list (GAM-07). Alternative: name them like jackpot winners when
  names are shown. *Blocks: the panel and results tickets.*
- **OQ-301 Random pick.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: **Random** draws each of the three digits on its own (uniform 0–9, as the draw
  does) and retries when the digit set is already held or on the slip, so pairs and triples come up as often as in
  the draw. Alternative: uniform over the 220 digit sets (more triples, which win least often). *Blocks: the Buy
  sheet ticket.*
- **OQ-302 Per-member limit on `any_order` draws.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** (Architect.) Under any order there are only 220 digit sets
  (C(12,3)); with the 500 limit (OQ-257) one member could buy all 220 for 2,200 cookies, win the jackpot every draw
  for sure and also collect 9 to 27 2-digit prizes. Default: at most **80** tickets per member per `any_order` draw
  (about 48% of the sets, close to today's 500 of 1,000), a fixed constant like the 500; 500 stays for `exact` draws.
  Ming's OQ-257 answer ("Tối đa 500 vé trên mỗi người") was given for 1,000 numbers; he confirmed 80 on 2026-12-17.
  Alternative: keep 500 (a sure jackpot can be bought), or an Admin setting. *Blocks: the buy ticket.*
- **OQ-303 Stored and shown order.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định"). Superseded 2026-12-18 (D228, Ming: "không đảo vị trí các số khi user đã chọn mua"): the alternative is taken.** (Architect.) Default: on `any_order` draws a ticket is stored canonically sorted
  ascending and shown that way (581 bought shows as 1 5 8 everywhere), which matches "the same ticket" (D219 decision
  17) and makes the unique index trivial. Alternative: keep and show the digits as entered, with the sorted digit set
  only for uniqueness. *Blocks: the schema and Buy sheet tickets.*
- **OQ-304 Odds copy.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** (Architect.) Odds differ by digit set: three different digits win the jackpot 6 in 1,000
  (2 digits 14.4%), a pair 3 in 1,000 (7.6%), three of a kind 1 in 1,000 (2.7%). Default: the Buy sheet shows one
  line with the three jackpot odds (GAM-05); the Cookie rules page links nothing more. Alternative: no odds in the UI,
  or the 2-digit odds too. *Blocks: the Buy sheet ticket.*

Joining without one-by-one invites (AUT-07 to AUT-09, D220; opened 2026-12-17). All open, PM defaults. OQ-305 to
OQ-309 block the AUT-07 ticket; OQ-310 to OQ-320 shape the org-admin-api request
(`docs/requests/org-admin-api-org-join.md`) and should be answered before Ming sends it.

- **OQ-305 Bulk invite role (AUT-07).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: `simap:user` only; Managers and Admins are still invited one by one.
  Alternative: the single form's picker (any role up to the inviter's own). *Blocks: the bulk invite ticket.*
- **OQ-306 Who bulk-invites (AUT-07).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: the same callers as the single form, Admin and Manager (both hold
  `simap:org:invite`). Alternative: Admin only. *Blocks: the bulk invite ticket.*
- **OQ-307 Batch size and pacing (AUT-07).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: at most 200 addresses per batch; one call at a time with at least
  500 ms between calls (a full batch takes about 2 minutes); a 429 pauses the batch for `Retry-After`, up to 3 retries
  per row. Identity's invitation rate limit is not documented; the request asks for it, and the pacing is tuned once
  known. Alternative: 50 per batch, or a server-side queue (not possible today: the invite call needs the inviter's
  Identity cookie). *Blocks: the bulk invite ticket.*
- **OQ-308 Existing members and pending invitations (AUT-07).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: rows matching an existing member (active or
  deactivated) or a pending simap invitation are skipped and shown as such; the single form still re-sends one.
  Alternative: re-send to pending invitations too (Identity replaces the old one and emails again).
  *Blocks: the bulk invite ticket.*
- **OQ-309 Bulk invite audit (AUT-07).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: one `invitation.create` row per sent invitation with meta
  `{role, batch}` (a random batch id from the browser); no batch summary row. Alternative: also one `invitation.batch`
  row with the counts. *Blocks: the bulk invite ticket.*
- **OQ-310 Who creates join links (AUT-08).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: Admin only. Alternative: Managers too (still `simap:user`
  only), which widens who can leak a link. *Shapes the request.*
- **OQ-311 Link and code form (AUT-08).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: one join link object carries both a long link token (at least 128
  bits, in the URL fragment) and a 10-character code (Crockford base32, about 50 bits, shown `XXXXX-XXXXX`).
  Alternative: separate link and code objects, or a link only. *Shapes the request.*
- **OQ-312 Join link limits (AUT-08).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: expiry required, default 7 days, at most 90; maximum uses required,
  default 50, 1 to 1,000; optional allowed email domains (up to 10); at most 20 active join links per org.
  Alternative: allow "never expires" and unlimited uses. *Shapes the request.*
- **OQ-313 Showing a link again (AUT-08).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: Admins can view and copy an active link and code again from the
  list (it is meant to be shared). Alternative: shown once at creation, like credentials (Identity keeps only a hash);
  a lost link is revoked and replaced. *Shapes the request.*
- **OQ-314 Approval and notice for link joins (AUT-08).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: no approval step and no notification; a join is
  immediate, and the per-link joined list is the record. Alternative: joins wait as pending until an Admin approves
  (an Identity feature), and/or Admins get an NTF-01 notice per join. *Shapes the request.*
- **OQ-315 Wrong codes and messages (AUT-08).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: Identity answers unknown, expired, revoked and used up with one
  generic refusal, and rate-limits preview and redeem to 10 failed attempts per 15 minutes per account and per IP
  (then 429 with `Retry-After`); a domain mismatch on a valid link names the accepted domains. Alternative: separate
  messages for expired and used up. *Shapes the request.*
- **OQ-316 Existing accounts and domains (AUT-09).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: an existing account in a newly verified domain also joins,
  at its next simap sign-in, with no click. Alternative: only accounts created after the domain is verified, or an
  explicit "Join <org>" button in the picker. *Shapes the request.*
- **OQ-317 Removed accounts (AUT-08, AUT-09).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: an account removed from the org (MEM-01, USR-30) is never
  re-added by its domain, but may come back by a valid join link (an explicit act) or an invitation. Alternative: a
  removed account is also refused by join links of that org. *Shapes the request.*
- **OQ-318 Domain verification (AUT-09).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: DNS TXT record only, verified and re-checked by Identity; public
  webmail and disposable domains refused; exact domain, no subdomains; one owner org per (domain, simap).
  Alternative: staff verify domains by hand in the admin portal. *Shapes the request.*
- **OQ-319 Who manages domains (AUT-09).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: an Admin in simap (Members → Join links → Email domains).
  Alternative: only Super Admin in the admin portal. *Shapes the request.*
- **OQ-320 How a member joined (AUT-08, AUT-09, SYS-03).** **Accepted 2026-12-17 (Ming: "Duyệt mặc định").** Default: Identity's members read (USR-29) gains
  `joined_via` (invitation, join link with id, email domain, staff); simap shows it on the Members page and in the
  `member.create` / `member.sync` audit meta. simap's own audit records link and domain changes made from simap.
  Alternative: simap shows only the per-link joined list and nothing per member. *Shapes the request.*

SiLoteri custom draw interval (GAM-01, GAM-02, GAM-04, GAM-05, D222; opened 2026-12-17). All accepted the same day with the PM defaults (Ming: "Duyệt mặc định D222").

- **OQ-321 Interval change and the open draw; anchor rounding.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định D222").** Default: as today (OQ-268, GAM-07) a change applies
  from the next draw: the open draw keeps its time and the new spacing counts from it, so "counted from the change"
  means from the end of the current draw. Trade-off: going from 24 hours to 1 minute waits up to 24 hours before the
  first 1-minute draw. Enabling (and re-enabling) rounds the anchor up to the next whole minute, so draw times always
  read as clean HH:MM and the first draw is at least one interval away; a pending draw that is still selling at
  re-enable keeps its time and becomes the anchor. Alternative: when the open draw has no tickets yet, a new interval
  moves it to the save moment + the new interval at once (only an empty draw ever moves, so nobody's ticket changes
  draw time). *Blocks: the engine ticket.*
- **OQ-322 Migration shape.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định D222").** Default: expand only in this round (GAM-02 *Migration*): new nullable
  `draw_interval_minutes` (1–1,440) and `schedule_anchor_at`, backfilled minutes = hours × 60; the old
  `draw_interval_hours` column and its check stay so the previous image keeps working during the rollout; a later
  contract ticket drops it. During the rollout an old image may open a draw on the old aligned slots; accepted (it
  lasts minutes). The public API adds `intervalMinutes` next to `intervalHours` until the contract. Alternative: one
  migration that widens the existing column to minutes (breaks the previous image; not allowed by R2).
  *Blocks: the schema ticket (High path).*
- **OQ-323 Kiosk at short intervals.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định D222").** Default: the LED keeps its countdown formats ("3:41:12", "41:12", "00:50"); the
  lights blink faster in the last 5 minutes, or the last fifth of the interval under 25 minutes (12 s at 1 minute);
  the draw moment (3–5 s roll plus bubble) never delays the next draw and the bubble ends when the next moment starts.
  Alternative: always blink fast under 5 minutes. *Blocks: the kiosk ticket.*
- **OQ-324 Screen-reader cues.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định D222").** Default: the "5 minutes" cue only when the interval is over 10 minutes, the "1
  minute" cue only at 10 minutes or more; the result is still announced once per draw. Alternative: keep both cues
  always (a 1-minute draw would then announce every minute). *Blocks: the panel ticket.*
- **OQ-325 Interval wording.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định D222").** Default: whole hours "every 4 hours" / "every hour"; under 2 hours and not whole "every
  90 minutes"; under an hour "every 5 minutes" / "every minute"; otherwise "every 2 h 30 min". Used on the Cookie rules
  page (PTS-13) and wherever the interval is shown to players. Alternative: always "every H h M min". *Blocks: the
  settings and copy ticket.*
- **OQ-326 Result notifications at short intervals.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định D222").** Default: unchanged (OQ-271, answered D210): one NTF-01 per
  ticket holder per draw, win or no win, so a member who buys into every 1-minute draw gets up to 60 an hour; the
  Gaming page hints at this under 10 minutes (GAM-01). Alternative: under a 10-minute interval only winners get an
  NTF-01 (no-win results shown in the panel and My Portal only); this changes Ming's OQ-271 answer, so it needs his
  go. *Blocks: the results part of the engine ticket.*
- **OQ-327 Draw history volume.** **Accepted 2026-12-17 (Ming: "Duyệt mặc định D222").** Default: draw rows are kept indefinitely as today; at 1 minute with steady play an
  org can add up to 1,440 rows a day (about 525,000 a year), small for Postgres; the panel shows the last 10 results as
  today. Alternative: a retention rule for settled draws with no tickets. *Blocks: nothing in P1.*

**Tết season (SHL-07, LAY-07 *Tết decor*; Ming's idea 2026-12-18).** *Answered 2026-12-18 (Ming: "Chốt mặc
định", D229): every default below; the alternatives are not taken.*
- **OQ-328 Season name.** Default: key `tet`, display name "Tết (Lunar New Year)" in the Theme dropdown. Alternative:
  "Tết" only, or "Lunar New Year" only (no diacritics). *Blocks: the season entry ticket.*
- **OQ-329 Switching on and off.** Default: manual only, as D146 (OQ-103 "bằng tay"): the Admin switches from Christmas
  to Tết on the Theme page and turns Tết off after the holiday. Alternative: an optional end date or a scheduled switch
  (a UTC+7 day checked when read; needs a schema change, so a migration). *Blocks: the season entry ticket.*
- **OQ-330 Palette.** Default: workspace (brand) tokens a warm lucky red (warmer than the Christmas crimson), pixel
  (accent) tokens a deep apricot gold (amber in light mode so white text passes 4.5:1, brighter gold in dark mode),
  focus gold in dark and deep red-orange in light; exact hex values set in the plan and fixed by the token test, Ming
  checks the Theme preview screenshots. Alternative: red brand with a pink peach-blossom accent. *Blocks: the season
  entry ticket.*
- **OQ-331 Falling blossoms as the Snowfall kind.** Default: reuse the `snowfall` effect kind (same engine, same stored
  key, no migration) with a Tết look and the switch label "Falling blossoms"; the season entry carries each effect's
  label, hint and look (SHL-06 amendment). Alternative: a new effect kind `petals` (new code, still no migration since
  effect keys are format-checked only, but a second canvas layer to keep in step). *Blocks: the season entry and
  blossoms tickets.*
- **OQ-332 Blossom look and motion.** Default: two sprites, a yellow five-petal mai blossom and a pink đào blossom, plus
  loose single petals; 12 to 22 CSS px, opacity 0.7 to 0.9; a slow side-to-side sway and a slow turn; about two thirds
  of the Christmas density (about 1 piece per 22,000 px², cap 80) because blossoms are larger and more colourful,
  fall speed as OQ-131. Alternative: mai only (southern style), or đào only (northern), or the Christmas density.
  *Blocks: the blossoms ticket.*
- **OQ-333 Tết cursor art.** Default: the Christmas arrow's shape in red with a gold rim and a small yellow mai blossom
  at its tail, hotspot at the tip (2, 2); arrow and hand, same rules as D154. Alternative: a tilted red envelope
  (lì xì) whose corner is the tip, or a small red lantern. *Blocks: the cursor ticket.*
  *Superseded by D232 (2026-12-21): firecrackers arrow and firework hand.*
- **OQ-334 Fireworks.** Default: out of scope (a new effect kind with a new layer, timing around Giao thừa and more
  WCAG 2.2.2 and flashing risk, WCAG 2.3.1); listed in §10. Alternative: a third Tết switch "Fireworks" with short
  bursts at the screen edges, never flashing more than 3 times a second. *Blocks: nothing.*
- **OQ-335 Decor item list.** Default: five items: mai tree, đào branch, bánh chưng, red lanterns, câu đối (LAY-07
  *Tết decor*). Alternative additions: a mâm ngũ quả (five-fruit tray), a kumquat tree (cây quất), a "Phúc" wall
  hanging, a firecracker string (dây pháo, decorative). Each extra item is about a sixth of the art work.
  *Blocks: the decor ticket.*
  *Amended by D238 (2026-12-23): the kumquat tree, a Goat mascot, a five-fruit tray and a firecracker string are added.*
- **OQ-336 Decor sizes and wall items.** Default: mai 2 × 2 footprint drawn 2 × 4 tall, fixed size (like the Christmas
  tree); đào and bánh chưng 1 × 1, resizable; lanterns and câu đối wall-mounted like `picture.wall` (four directions
  of art each). Alternative: lanterns and câu đối as 1 × 1 standing items (one direction of art, cheaper, less
  natural). *Blocks: the decor ticket.*
  *Amended by D238 (2026-12-23): đào is a 2 × 2 tree drawn 2 × 4 tall, fixed size, like the mai.*
- **OQ-337 Decor and the season switch.** Default: as Christmas (SIM-250): the decor stays until an Admin removes it;
  turning Tết on does not place or show anything and turning it off does not hide it; Christmas decor placed in rooms
  stays until the Admin removes it. Alternative: decor tagged with a season shows only while that season is on (new
  rule in the map renderer and the layout editor, and the Admin cannot pre-place decor before switching). *Blocks: the
  decor ticket.*
- **OQ-338 Lì xì.** Default: no new cookie mechanic; Admins use the PTS-15 bulk grant with a "Lì xì Tết" reason; the
  Tết season itself never changes points. Alternative (later, needs a separate /idea): a red-envelope moment, e.g. a
  red envelope on the map members pick up once a day during Tết for a random small cookie amount (new ledger kind,
  caps, anti-abuse; not small). *Blocks: nothing.*
- **OQ-339 Art review.** Default: one review sheet per art ticket in `.cache/` committed as a screenshot in the
  ticket, Ming approves the look before merge (as OQ-132 and SIM-250); original code-drawn pixel art (D138), the
  style-guide palette gets a "seasonal: Tết" row; no readable Hán or Nôm characters. Alternative: Ming supplies
  reference images first (as D154) and the art follows them. *Blocks: the blossoms, cursor and decor tickets.*
- **OQ-340 Priority and deadline.** Default: P1, all Tết tickets on `main` by about 22 January 2027 so Admins can switch
  before the last week of tháng Chạp; order: season entry, decor, blossoms, cursor. Alternative: P2, season and
  blossoms only, decor next year. *Blocks: ticket order only.*
- **OQ-341 Tết date.** Default: Mùng 1 Tết Đinh Mùi is Saturday 6 February 2027 (used only for the deadline, never in
  code). Ming confirms. *Blocks: nothing in code.*
- **OQ-342 Tết floors.** Default: two seasonal floors in the decor migration, `floor.tet.red` (red tiles with a small
  gold pattern) and `floor.tet.blossom` (cream with scattered mai petals), shown in the palette like the
  `floor.xmas.*` floors. Alternative: no Tết floors. *Blocks: the decor ticket.*

**Pet battles (GAM-08 to GAM-12, D236; opened 2026-12-23 with PM defaults; all accepted the same day (Ming: "Duyệt và tạo 8 ticket"))**

- **OQ-343 Counter and damage numbers.** (Damage amended by D247: every winning move takes 1.) Default: 3 HP; Attack beats Special (1 damage), Guard beats Attack (1), Special
  beats Guard (2); same move = nothing; 8 s to choose, 2 s to show, at most 10 rounds, then the higher HP wins and equal
  HP is a draw. The 2-damage Special makes the choice tactical, not even thirds; with balanced play a match takes about
  5 or 6 rounds, so about a minute when both use the full time, less when they choose fast (hard limit 105 s).
  Alternative: every hit 1 damage (simpler, closer to plain
  rock-paper-scissors), or 5 HP (longer). *Blocks: the engine ticket.*
- **OQ-344 Stake limits.** Default: both stake the same amount, at least 1 cookie; the Admin sets the highest stake
  (default 20, 1–1000) and the daily stake cap per member (default 50, 1–10,000). For scale, check-ins earn about 2–5
  cookies a day and a pet costs 500. The cap limits how much anyone can lose in a day. Alternative: no daily cap, as
  gifts (PTS-16); or allow a stake of 0 for friendly matches. *Blocks: the schema and settings tickets.*
- **OQ-345 Missed rounds.** Default: missing a round costs 1 HP when the opponent chose; two misses in a row forfeit the
  stake; if both miss two in a row, or the fighter who stopped never chose a move at all, the match is void and both
  stakes return (protects someone whose tab was closed). Alternative: the server picks a random move for the absent
  fighter. *Blocks: the engine ticket.*
- **OQ-346 Finding an opponent.** Default: an open challenge on the arena that any near member can accept, valid for 2
  minutes; no invitation to a chosen member. Alternative: challenge one chosen member in the room. *Blocks: the
  challenge and map tickets.*
- **OQ-347 How many arenas.** Default: at most one per room, in any number of rooms; one match at a time on each; 3 × 2
  tiles, blocking, fixed size. Alternative: one for the whole org, like the kiosk. *Blocks: the schema and layout
  ticket.*
- **OQ-348 Members with no pet.** Default: they cannot battle and get a link to the pet picker. Alternative: lend a basic
  pet for the match, so members who have not bought one can play. *Blocks: the challenge ticket.*
- **OQ-349 Leaving the arena.** Default: being near is checked when opening and accepting only; walking away, checking
  out or disconnecting later does not end the match by itself, the missed-round rule does. Positions live in server
  memory and are lost on a restart (PRE-09), so a constant check could make a fighter lose unfairly. After a long outage
  overdue rounds still resolve by the same rules. Alternative: walking away or checking out forfeits at once. *Blocks:
  the engine ticket.*
- **OQ-350 Switched off or arena removed during a match.** Default: no new challenge or acceptance; the running match
  finishes and pays (at most 105 s, as OQ-263). Alternative: cancel it and return both stakes. *Blocks: the engine
  ticket.*
- **OQ-351 What spectators see.** Default: everyone viewing the room sees names, pets, HP, resolved moves and the
  result; the stake only while the challenge is open. Alternative: show the pot during the match (more exciting, more
  betting feel), or hide names. *Blocks: the map ticket.*
- **OQ-352 Cookie boards.** Default: stakes, pots and refunds change the balance (Top đại gia) only; never earned, Top
  Hoa Hậu or Kẻ hủy diệt cookie. Differs from gifts (D233) and SiLoteri tickets, which count as spends, because a stake
  often comes straight back. Alternative: a lost stake counts in Kẻ hủy diệt cookie. *Blocks: the schema ticket.*
- **OQ-353 Playing the same person.** Default: no per-pair limit: cookies are only moved, never created, and gifts are
  already unlimited. Alternative: at most N matches a day between the same two members. *Blocks: the challenge ticket.*
- **OQ-354 Move effects.** Default: one shared set of code-drawn effects for the three moves, with a small variation
  (colour or particle) for some bundled pets and the standard one for every other pet, Admin-uploaded included.
  Alternative: the same effects for all pets at first. *Blocks: the map ticket.*
- **OQ-355 Notifications.** Default: no bell notification and no celebration pop-up for battles. Alternative: the PTS-14
  pop-up for a win. *Blocks: nothing.*
- **OQ-356 Who may battle.** Default: every active member of every tier, Admins included (as OQ-264); D86 super-admin
  accounts never. Alternative: Admins cannot, because they set the limits. *Blocks: the challenge ticket.*

**Xì dách (GAM-13 to GAM-17; opened 2026-12-28 and 2026-12-29 with PM defaults; OQ-357 and OQ-364 answered by D254, every
other default accepted 2026-12-29 (D255, Ming: "Duyệt & tạo 10 ticket"); the alternatives are not taken)**

- **OQ-357 Who is the banker (nhà cái)?** *Answered D254: the member who opens the round is its banker.*
- **OQ-358 Where is it played?** Default: a table the Admin places on the map, at most one per room, in any number of rooms;
  a member must be checked in and within 2 tiles to bet. Alternatives: one table per org, like the kiosk; or play from any
  page (easier to reach, no shared moment on the map). *Blocks: the schema, settings and map tickets.*
- **OQ-359 How many players and how fast?** *Number answered D254: at most 7 people, the banker included.* Pace, default:
  up to 60 s to join, 40 s for all players to draw at the same time, 30 s for the banker, 10 s to see the result.
  Alternative: turns one after another as at a real table (one absent player holds up everyone). *Blocks: the round tickets.*
- **OQ-360 What does an ace count?** House rules differ. Default: 1, 10 or 11 with 2 or 3 cards, and 1 with 4 or 5 cards.
  Alternatives: 1, 10 or 11 with 2 cards and only 1 or 10 with 3; or always the best value. *Blocks: the rules ticket.*
- **OQ-361 What do special hands pay?** *Answered in part D254: special hands pay more, ngũ linh pays double.* Xì dách
  and xì bàng, default: double as well, so 2 × the bet is the most anyone can lose per bet. Alternative: xì bàng triple, as
  some tables play; two aces come about once in 221 hands, but everyone would then need 3 × the bet held for every round.
  *Blocks: the rules and schema tickets.*
- **OQ-362 Minimum total to stand.** Default: 16 for players and for the banker; under it you must draw. Alternatives: the
  banker may stand from 15, as many tables allow; or a player may stand under 16 and loses (some tables charge double).
  *Blocks: the rules ticket.*
- **OQ-363 Ties.** Default: equal hands move no cookies, nor do two quắc or two ngũ linh. Alternatives: the banker wins when
  both are over 21, or the lower total wins between two ngũ linh. *Blocks: the rules ticket.*
- **OQ-364 Bet limits.** *Answered D254: no maximum bet; the banker sets the bet range of the round.* The Admin gets an on/off
  switch only (D255).
- **OQ-365 Timeouts and leaving, banker or player.** Default: at the deadline the server draws up to 16 for that hand and
  stands, also after a restart or during maintenance; nothing is returned for leaving. Alternatives: whoever is absent
  loses; or a round whose banker is absent is cancelled and every hold returned (a banker could then leave to escape a bad
  hand). *Blocks: the round tickets.*
- **OQ-366 What do others in the room see?** Default: names, the bet range, card backs, then all hands and who won; each bet
  only to its player and the banker; no list afterwards. Alternative: show every bet to the room. *Blocks: the map ticket.*
- **OQ-367 Cookie boards.** Default: as pet battles, only the balance changes, so only Top đại gia (event: OQ-371).
  Alternative: losses count in Kẻ hủy diệt cookie. *Blocks: the schema ticket.*
- **OQ-368 For whom?** *Building it is answered D254.* Default: off in every org until its Admin turns it on; every active
  member may play, Admins included. Alternative: Admins cannot play. *Blocks: the round tickets.*
- **OQ-369 Name and wording.** Default: "Xì dách" and the hand names stay Vietnamese in the English UI, and buttons are
  English (Draw, Stand). This needs an exception to D36, as D226 made for the boards. Alternative: "Blackjack" with
  English hand names. *Blocks: the sheet and settings tickets.*
- **OQ-370 Proof of a fair shuffle.** Default: the server shuffles with a cryptographic generator and shows no proof, in line with D213
  (no hashes in the UI). Alternative: also return a commitment to the deck at the deal and reveal it at the end, in the
  API only, as SiLoteri does (OQ-262). *Blocks: the round tickets.*
- **OQ-371 Cookies passed on by losing on purpose.** The main risk (see *Main risk* above GAM-13). Options, which can be combined:
  (a) no new round while the event ranking is on; (b) xì dách results do not count in the event Top đại gia, which then no
  longer equals the balance (amends D252); (c) an Admin-only list of large net results between two members, which needs an
  exception to the GAM rule that no screen lists who lost; (d) an optional Admin cap on what a member can lose per day, empty
  by default; (e) accept it, as gifts have no cap either. Default: (a), plus the other member's name in the history (GAM-17).
  (a) protects the event but not the normal Top đại gia. *Blocks: the schema and settings tickets.*
- **OQ-372 Does the double also work for the banker?** Default: yes, a banker who wins with ngũ linh takes double, so both sides
  risk the same. A player can then lose 2 × the bet and needs that many cookies to join. Alternative: only players win
  double; a player never loses more than the bet, but being the banker is a disadvantage. *Blocks: the rules and schema
  tickets.*
- **OQ-373 Can the banker always pay?** Default: the banker puts up a bank when opening, and a bet is refused when the bank does not
  cover 2 × all bets. Alternative: hold cookies from the banker's balance as each bet arrives (nothing to choose, but
  the banker does not know in advance how much is at risk). *Blocks: the schema and round tickets.*
- **OQ-374 "Xét bài": one by one or together?** Default: all hands are shown together. Alternative: the banker checks players one
  by one and may draw again between checks, as at a real table. It has more tactics, but takes longer and adds a step to
  the server, the sheet and the map. *Blocks: the round tickets.*
- **OQ-375 Opening, empty rounds and the next banker.** Default: the banker may deal once there is one bet; with no bet after 60 s the
  round is cancelled and the bank returned; the opener is banker for that round only, and anyone near may open the next.
  Alternative: the same member keeps the bank until they stop. *Blocks: the round tickets.*
- **OQ-376 Event hold during a round.** Default: an Admin cannot start a hold (D242) while a round is open or running.
  Alternative: as SiLoteri and battles, what returns during the hold is kept as event cookies; with no bet limit a member
  could then bring a whole balance into the event. *Blocks: the settings ticket.*

**Tug-of-war machine (GAM-18 to GAM-22; opened 2026-12-29 with PM defaults; every default accepted the same day, D257, Ming:
"Duyệt & tạo 8 ticket"; the alternatives are not taken; the decided points are D256)**

- **OQ-377 How often does a win pay?** Default: the first win over each opponent per member per week; a replay costs 50 and pays
  nothing. At most 1,150 a week, 900 after fees. Alternatives: once ever per opponent (900 in total, then only a cost); once a
  day (up to 6,300 a week after fees); every win (450 per 20 seconds, without end; not recommended). *Blocks: the schema and service tickets.*
- **OQ-378 What does one play buy?** Default: one match against one opponent; the next opponent opens when the one before it is
  beaten, and the ladder starts again on Monday. Alternatives: 50 cookies for a whole climb that ends at the first loss (up to 1,100 net for one
  fee); or opponents stay open for good, so a strong player goes straight to the dragon each week. *Blocks: the schema and service tickets.*
- **OQ-379 Playing while the event ranking is on.** The event Top đại gia ranks by balance (D252), and 900 cookies a week would
  decide it. Default: no new play while the event ranking is on, as for xì dách (OQ-371); the game then cannot be used until the event
  is switched off. Alternative: allow it and accept that the machine shapes the event ranking. *Blocks: the settings and service tickets.*
- **OQ-380 Cookie boards.** Default: never earned; the balance and so Top đại gia change; the fee counts in Kẻ hủy diệt
  cookie, the reward is not subtracted; nothing in Top Hoa Hậu. Alternative: neither row counts in Kẻ hủy diệt cookie, as for battles
  and xì dách. *Blocks: the schema ticket.*
- **OQ-381 Cheating.** Default: the server replays the input, counts at most 10 taps a second and pays each opponent once a week; no
  detection beyond that. A scripted account can still take 900 a week and gift it on (PTS-16). Alternatives: lower rewards; or a list of
  suspicious plays for Admins, which costs work and will accuse some honest members. *Blocks: the service ticket.*
- **OQ-382 Reload, lost connection, server restart.** Default: a reload or closed page loses the match and the fee; the result can
  still arrive up to 2 minutes late, so a restart normally costs nothing; no automatic refund (an Admin can grant 50 cookies).
  Alternative: refund unfinished plays, which lets a losing member reload for free tries. *Blocks: the service ticket.*
- **OQ-383 The five opponents and the feel.** Default: cat, buffalo, monkey, elephant, dragon; 3-2-1 then at most 15 s.
  Ming's five rewards need a fifth opponent; the elephant is the proposal. With no prototype, the speeds are first set by simulation and
  Ming tries them in the pull request of the sheet, before the switch is shown. *Blocks: the rules and art tickets.*
- **OQ-384 One player per machine?** Default: yes, a busy machine refuses others, so several machines are useful; others see who
  plays, against whom, and a win, but not the rope. Alternative: any number at once on one machine (one machine would be enough). *Blocks: the
  service and map tickets.*
- **OQ-385 Which rooms and how many.** Ming said several machines in the lobby. Default: any room, like the other game fixtures, at most
  10 per room, a technical limit for map performance. Alternative: lobbies only. *Blocks: the schema and settings tickets.*
- **OQ-386 Members who cannot tap fast.** Default: a "Hold to play" switch with the same rewards, open to everyone. It also makes
  playing easier to automate, which the weekly limit covers. Alternative: no switch. *Blocks: the rules and sheet tickets.*
- **OQ-387 Can the Admin change the fee and rewards?** Default: no, they are fixed in code, because Ming named the exact values and a
  mistake here creates cookies in bulk. Each play stores the amounts it used, so a later change is safe. Alternative: Admin settings with
  limits. *Blocks: the settings ticket.*
- **OQ-388 For whom, and the name.** Default: off in every org until its Admin turns it on; every active member may play, Admins included;
  the UI name is "Tug-of-war". Alternative: Admins cannot play. *Blocks: the service and settings tickets.*

**Scenes: the Tết corner (PRE-17, LAY-07 *Scene items*; opened 2026-12-29 with PM defaults; every default accepted the same day, D262, Ming:
"Duyệt & tạo ticket"; the alternatives are not taken)**

- **OQ-389 Who is in the picture, and are names shown?** Default: everyone standing in the scene at the flash, nobody else in the
  room; names off, with a switch that shows the names of everyone in the picture. Alternatives: no names at all; or only the
  taker's own name. *Blocks: the picture ticket.*
- **OQ-390 Is anything stored or rewarded?** Default: no. The picture exists only in the member's browser, others in it are not told,
  no cookies are earned, and simap cannot count how often the scene is used. Alternative: a room album or a cookie reward; both need
  server storage or a server record, and an album also needs rules for retention and removal. *Blocks: the picture ticket.*
- **OQ-391 Look and name of the Tết corner.** Default: 3 × 2 tiles; a tall backdrop with a tiled roof, mai and đào, lanterns and lì xì
  envelopes; three standing spots; default name "Tết corner", which an Admin can rename (e.g. "Góc Tết") and which prints on the
  picture. Original code-drawn art; Ming approves the review sheet before merge (as OQ-339). Alternative: a wider scene
  (4 × 2, four people), which is harder to fit in small rooms. *Blocks: the item ticket.*
- **OQ-392 Where, and how many?** Any room or lobby, several scenes per room, no limit per org (D274, Ming 2026-12-30: "Tạo ticket cho phép đặt cả nhiều cảnh"). The first default, at most one scene per room (D262), is replaced. *Closed.*
- **OQ-393 How long can someone keep a spot?** A position survives closing the page (D170), so three people who leave their computers
  could block the scene all day. Default: after 10 minutes a spot can be taken over when the scene is full. Alternative: no
  limit, as on a sofa. *Blocks: the standing spots ticket.*

**Bigger xì dách table with chairs (GAM-13, GAM-15, GAM-16; D269, opened 2026-12-29 with PM defaults; every default accepted the same day, Ming:
"Duyệt & tạo 3 ticket"; SIM-302 to SIM-304)**

- **OQ-394 A new item, or grow the old table?** All tables of an org share one size, so growing the old item changes every placed
  table at once; where there is no space, the table or furniture beside it can disappear from the room, for good at the next
  layout save. Default: a new item. Small tables stay playable without chairs until an Admin swaps them. Alternative:
  grow the old one after checking in production that no placed table lacks the space; one kind of table to maintain, but a
  missed room loses furniture. *Blocks: the table ticket.*
- **OQ-395 What do characters do when a round ends?** Default: they stay seated until they walk away or a later round gives their
  chair to someone else. So during the next round someone who is not playing may still sit on a chair nobody needs.
  Alternatives: everyone not in the new round stands up when it opens; or everyone stands up when the 10 s reveal is
  over, so regular players get up and sit down every round. *Blocks: the chair ownership ticket.*
- **OQ-396 From how far may one open or bet?** The rule stays "within 2 tiles of the table", but the table is bigger, so the area
  grows from 7 × 6 to 11 × 9 tiles. Default: accept it; the character walks to the chair anyway. Alternative: within 1
  tile (9 × 7). *Blocks: nothing; the default needs no change.*
- **OQ-397 A table with no room behind the banker.** Against a wall the banker's chair cannot be reached. Default: the layout
  editor warns and still saves; the game works, but the banker does not sit. Alternative: refuse the save, so every banker
  can sit, but fewer rooms can fit the table. *Blocks: the table ticket.*

- **OQ-398 Where the xì dách panel stands.** Default: lower right corner of the map area, at most 360 px wide, can be
  folded. Alternative: inside the chat column, above the messages; then the chat is shorter while playing.
- **OQ-399 Which quick lines.** Default: the six in GAM-16 *Quick lines*, the same for every org. Alternative: each org's
  Admin edits them (needs a setting and a migration).
- **OQ-400 Do quick lines stay in the chat?** Default: yes, they are ordinary messages, so people who are not playing can
  answer. Alternative: only a bubble over the character for a few seconds, never stored; that needs a new endpoint.
- **OQ-401 Waiting time between quick lines.** Default: 3 s for each member, in the browser; the server's chat limit
  (1 per second, 20 per minute) holds as for typed messages.

New questions get the next free number (OQ-402).

## 12. Change log

| Date | Change |
|---|---|
| 2026-12-30 | D277 (Ming: "thêm 1 nút từ chối mute", "3 từ chối thì hủy vote"; plan approved: "Duyệt plan SIM-311", with both defaults: the first choice counts, and those who agreed to a declined vote wait 10 minutes): a member can decline a mute vote; 3 declines end it. Known limit: three people, or one person with three accounts, can cancel every vote about someone by declining first. PRE-08 *Vote to mute*, SYS-03 and §4 (ChatMuteVote, new ChatMuteDecline) amended. Ticket SIM-311. |
| 2026-12-30 | D276 (Ming, after three mockups: "chọn B"; plan approved: "Duyệt plan SIM-310"): GAM-16 new *The look* (the card table on top of the waiting, play and result sheets); *Quick lines* takes two rows in the panel with a mouse. Ticket SIM-310. |
| 2026-12-30 | D275 (Ming: "thêm nút mute 15 phút trên kênh chat", "vote chỉ mở 60s", "không set tối đa", "B": after a failed vote only those who agreed to it wait): vote to mute in the room chat. PRE-08 new *Vote to mute* and amended *Channel and access*, SYS-03 and §4 (ChatMuteVote, ChatMuteAgreement, ChatMute) amended. Ticket SIM-309. |
| 2026-12-29 | D272 (Ming: "làm lớp 1", "Duyệt plan SIM-305"): every room chat post needs a Cloudflare Turnstile token once the server has its site key and secret. PRE-08 *Message body and rate limit* gains *Security check*; *Images* → *Post* amended. Ticket SIM-305. |
| 2026-12-30 | SIM-307 (plan approved by Ming: "Duyệt theo đề xuất"): GAM-16 *Quick lines*: the six buttons wrap with no sideways scroll; a folded panel and a page without the chat have none; a lost line may have arrived; a line waiting for a security check is sent once when it is answered. |
| 2026-12-30 | D274 (Ming: "Tạo ticket cho phép đặt cả nhiều cảnh"): several scenes per room. LAY-07 *Scene items*, §4 MapItem and OQ-392 amended, new PRE-17 *Several scenes in one room*; the code `scene_limit` is gone. Ticket SIM-308. |
| 2026-12-30 | SIM-306 (plan approved by Ming: "Duyệt plan, mặc định"): GAM-16 *Chatting while playing* says what the panel does with the lights off, on a low window, at the result when folded and with the focus at narrowing. |
| 2026-12-30 | D273 (Ming: "làm A và C"): GAM-16 new *Chatting while playing*: on wide screens the waiting, play and result sheets of xì dách are a panel that does not block the chat or the map, and a row of six quick lines posts to the room chat. OQ-398 to OQ-401 opened with defaults and accepted the same day (Ming: "Duyệt, mở PR & plan"); SIM-306, SIM-307. |
| 2026-12-29 | SIM-303 (plan approved by Ming): GAM-16 *One owner per chair*: a repeated position of the chair's sitter is accepted and changes nothing; "beside it" means one of the chair's four neighbours reachable from the sitter's own seat. |
| 2026-12-29 | D270 (Ming: "Duyệt plan SIM-299"): PRE-17 *Taking the picture* says the backdrop is plain cream, names sit under each person on up to two lines, and a hidden tab stops the countdown. Also: a floor strip, and a Butterfly drawn higher than on the map. |
| 2026-12-29 | SIM-302.1 (Ming: "Duyệt 2 plan, mặc định"): GAM-16 *Cards and names*: below zoom 0.5 the names are hidden on the map; the list beside it shows them. |
| 2026-12-29 | SIM-302 (Ming: "Duyệt 2 plan, mặc định"): LAY-07 *Xì dách table*: the 7 × 5 set takes no custom art. GAM-13 *Chairs*: rugs and wall decor are refused on the set's tiles, floor zones are allowed. |
| 2026-12-29 | SIM-304.1 (plan and defaults approved by Ming: "Duyệt plan SIM-304.1, mặc định, cho merge"): GAM-16 *Cards and names* gives each person at the table one name (place name, then their own tag), says where the tags of the seven chairs go, when the status pill shrinks or hides, what a wall changes and that tags and pills hide below zoom 0.5; PRE-09 points to it. GAM-13: the old-table hint adds "It cannot be placed again once removed."; the large set is now the one the palette offers. |
| 2026-12-29 | SIM-304 (plan defaults approved by Ming): GAM-16 *Sitting at the table* adds two texts, "That chair is another player's." for a participant who clicks another chair, and "A player in the new round has this chair, so you stood up." for a displaced sitter. *The walk never decides the game* now separates a lost write (the character stays; a click or **Back to my chair** sends again) from a `not_your_chair` refusal (beside the chair, or home without a free tile). |
| 2026-12-29 | D269 (Ming: "Theo đề xuất, viết spec"): a bigger xì dách table (7 × 5 with a 5 × 3 table top and 7 chairs) where the banker and players sit. GAM-13 *Fixture*, new *Chairs*, *Room behind the banker* and *Old 3 × 2 tables*; GAM-15 *Where*; GAM-16 new *Sitting at the table*; LAY-07 *Xì dách table*, *Sittable items* and the size limit; PRE-09; §4 MapItem, Room position and XidachHand amended. OQ-394 to OQ-397 opened with PM defaults and accepted the same day (Ming: "Duyệt & tạo 3 ticket"); SIM-302 to SIM-304. |
| 2026-12-29 | D268 (Ming: "Duyệt plan SIM-298"): PRE-17 gives the bamboo bench's texts and draws a big pet partly behind its owner. |
| 2026-12-29 | D264 (Ming: "Thêm cảnh chõng tre"): a second Tết scene, `scene.tet.bench`, with three sit spots. LAY-07 *Scene items*, PRE-17 and §10 amended. Ticket SIM-300. |
| 2026-12-29 | D262 (Ming: "Duyệt & tạo ticket"): every Tết corner default is accepted and OQ-389 to OQ-393 are closed. PRE-17 and LAY-07 *Scene items* are decided text; no rule changed. Tickets SIM-297 to SIM-299. |
| 2026-12-29 | Scenes from Ming's idea ("1 item dạng tiểu cảnh để user có thể vào chụp hình", then "Làm góc Tết trước"): new PRE-17 and LAY-07 *Scene items* (`scene.tet`, the Tết corner, with three standing spots and a picture made in the browser). LAY-01, §4 MapItem and Room position, VIS-08 *Resting*, PRE *Phasing* and §10 amended. Only the scene item and the Tết corner coming first are decided; the rest is a PM default: OQ-389 to OQ-393 opened. |
| 2026-12-29 | D260 (Ming: "Mặc định, chạy tiếp"): GAM-15: the highest bet the bank still covers goes only to a near member who is in no round, and at most 5 (was 10) opened rounds without a bet in 10 minutes. |
| 2026-12-29 | D257 (Ming: "Duyệt & tạo 8 ticket"): every tug-of-war default is accepted and OQ-377 to OQ-388 are closed. GAM-18 to GAM-22 are decided text; no rule changed. |
| 2026-12-29 | D256 (Ming): a tug-of-war machine for one member against the machine, the fourth game. Decided: no prototype, rewards 50 / 100 / 200 / 300 / 500, 50 cookies a play, several machines in a lobby. New GAM-18 to GAM-22, LAY-07 *Tug-of-war machine*, §4 TugSettings and TugPlay, ledger sources `tug_play` and `tug_reward`, map item `machine.tug`. PTS constraints, PTS-01, PTS-02, PTS-03, PTS-05, PTS-08, PTS-13, PTS-14, GAM-02 *Off* and §10 amended. Everything not decided is a PM default: OQ-377 to OQ-388 opened. |
| 2026-12-29 | D255 (Ming: "Duyệt & tạo 10 ticket"): every xì dách default is accepted and OQ-358 to OQ-376 are closed. GAM-13 to GAM-17 are decided text. New §4 XidachSettings, XidachRound and XidachHand, ledger sources `xidach_hold` and `xidach_return`, map item `table.xidach`; LAY-07 *Xì dách table*; PTS constraints, PTS-01, PTS-02 (no new round during the event ranking, no event hold during a round), PTS-03, PTS-05, PTS-08, PTS-13, PTS-14 and GAM-02 *Off* amended. |
| 2026-12-29 | D254 (Ming): xì dách is approved. The member who opens a round is its banker, at most 7 people with the banker, ngũ linh pays double, no maximum bet (the banker sets the range). GAM-13 to GAM-17 rewritten from a house banker to a member banker; the rule on cookies between members (D233, D236) gains a third way in PTS, GAM and §9. OQ-357 and OQ-364 closed, OQ-359, OQ-361 and OQ-368 answered in part, OQ-362, OQ-363 and OQ-365 to OQ-367 rewritten, OQ-371 to OQ-376 opened with PM defaults. |
| 2026-12-28 | Xì dách proposed from Ming's idea ("thêm idea làm game xì dách"); nothing decided. New proposal GAM-13 to GAM-17 (a table on the map, 1 to 4 players against the house, server-dealt cards, small capped bets); OQ-357 to OQ-370 opened with PM defaults. No other section changes until Ming decides; the section lists what would. |
| 2026-12-28 | D251 (Ming): Tết clothing (three áo dài outfits, khăn đóng and mấn) moves out of §10 into VIS-06, bundled in every org at 200 cookies each. SHL-07 *Out of scope* and §10 amended. |
| 2026-12-28 | D253 (Ming, SIM-278): an Admin can leave a member out of both Top Hoa Hậu boards. §4 Member, PTS-05 and PTS-08 amended. |
| 2026-12-28 | SIM-277 (Ming): on the Members page an Admin also opens a member's cookies by clicking their name. PTS-05 amended. |
| 2026-12-28 | D252 (Ming, SIM-276): the event Top đại gia shows the current balance instead of cookies earned since 2026-12-24. PTS-08 *Event boards* amended. |
| 2026-12-23 | D243 (Ming, SIM-271): maintenance mode per org, new SHL-08. While an Admin has it on, Managers and Users get 403 `org_maintenance` and a maintenance screen; Admins keep working. AUT-02, SHL-05 and §4 OrgSeason amended. The Admin page and notice are SIM-271.1. |
| 2026-12-23 | D242 (Ming, SIM-269): an Admin can hold every member's cookies for an event (balance to 0) and return them after it. §4 PointsLedger, PTS constraints, PTS-01, PTS-02 and PTS-03 amended. |
| 2026-12-23 | D241 (Ming, SIM-268): a temporary event ranking, switched on by an Admin, shows event versions of Top đại gia and Top Hoa Hậu counted from 2026-12-24 00:00 UTC+7 and hides the current boards until it is switched off. §4 PointsSettings, PTS-02 and PTS-08 amended. |
| 2026-12-23 | Pet battles shaped from Ming's idea ("tôi muốn làm 1 trò cho những con pet giao đấu"; D236): two members' pets fight at an arena on the map in tactical rock-paper-scissors, both stake cookies and the winner takes the pot; all pets equally strong. New GAM-08 to GAM-12, LAY-07 *Pet arena*, §4 PetBattleSettings, PetBattle and PetBattleRound, ledger sources `battle_stake`, `battle_payout`, `battle_refund`. The rule that a gift is the one transfer between members (D233) is amended in PTS, GAM and §9. PTS-01, PTS-03, PTS-05, PTS-08, PTS-13, PTS-14, VIS-08, GAM-02 (*Off* wording) and §10 amended; PTS-01 now also names `gift_sent` as not earned (already D233). OQ-343 to OQ-356 opened with PM defaults and accepted the same day. |
| 2026-12-21 | D233 (Ming): members may gift cookies from their own balance to another member of the same org (new PTS-16). The PTS constraint "never transferred between members" is amended; `gift_received` counts as earned and in Top Hoa Hậu, `gift_sent` as a spend in Kẻ hủy diệt cookie (PTS-08); new §4 CookieGift and ledger sources. |
| 2026-12-18 | Tết season proposed from Ming's idea ("bắt đầu plan làm theme mới cho Tết Holiday"): new SHL-07 (season `tet` on the SHL-04 / SHL-06 framework: red and gold palette, Falling blossoms on the `snowfall` effect kind, a Tết cursor; no migration) and LAY-07 *Tết decor* (mai, đào, bánh chưng, lanterns, câu đối, optional Tết floors; expand-only seed migration). SHL-04 season list, SHL-06 effect labels per season, §4 OrgSeason and §10 amended. OQ-328 to OQ-342 opened with PM defaults; Ming accepted every default the same day ("Chốt mặc định", D229). Tickets SIM-254 to SIM-257. |
| 2026-12-18 | D228 (Ming, SIM-253): on `any_order` draws a ticket's number is stored and shown as entered (581 stays 5 8 1); the sorted digit set stays the uniqueness and settlement key. §4 LotteryTicket, GAM-03, GAM-05 and OQ-303 amended; D219 unchanged. |
| 2026-12-17 | D226 (Ming): the monthly ranking is replaced by three cookie boards, none counting Admins: richest (current balance), top earners of the week (earned cookies, Mon-Sun UTC+7, current week only) and top spenders of the week (spends minus refunds). PTS-08, §2 *Member*, PTS-05, PTS-13 and OQ-151 amended. |
| 2026-12-17 | SiLoteri custom draw interval (D222, Ming: "cho phép config custome time cho mỗi kì quay, có thể cách nhau 1 phút"; answers "Giờ + phút", "Ngừng bán 10 giây trước", "Tính từ lúc bật"): the Admin sets the interval as hours + minutes, 1 minute to 24 hours (replaces 1, 2, 3, 4, 6, 8, 12, 24 h); sales close 10 s before the draw under a 10-minute interval, else 1 minute; draw times are counted from the enable moment (anchor rounded up to the minute) instead of 00:00 UTC+7. §4 LotterySettings and LotteryDraw rows; GAM status, decisions 2 and 19–21, GAM-01 (fields, hint, player wording, interval change), GAM-02 (*Schedule*, *Off*, *Short intervals*, *Migration*, *Tests*), GAM-04 (lights, draw moment), GAM-05 (cues), GAM-06, GAM-07, PTS-13 SiLoteri line, OQ-261, OQ-267 (superseded), OQ-268 amended. OQ-321 to OQ-327 opened with PM defaults and accepted the same day (Ming: "Duyệt mặc định D222"). |
| 2026-12-17 | SiLoteri open questions closed (D219, Ming: "Duyệt mặc định"): OQ-296 to OQ-304 accepted with their defaults, including the per-member limit of 80 tickets on `any_order` draws (OQ-302; 500 stays on `exact` draws). |
| 2026-12-17 | SiLoteri rule change (D219, Ming: "mỗi số là 1 lựa chọn riêng biệt chứ k phải 3 số gọp lại thành xyz", "nếu tôi đúng 2 số ... thì trúng 100 cookie"): the three digits are drawn one by one and match in any order (multiset, each digit counts once); a ticket matching exactly 2 digits wins a fixed Admin-set 2-digit prize (default 100, paid by the system, not from the jackpot); a 3-match gets only its jackpot share; a member holds a digit set once per draw (581 = 158); draws opened before the deploy keep the exact-order rule. §4 LotterySettings, LotteryDraw (match rule, 2-digit prize snapshot and totals), LotteryTicket (digit set, `won_2`, matches) and PointsLedger rows; GAM intro (decisions 14–18, odds), GAM-01 to GAM-07, NTF-01 SiLoteri result, PTS-01 earned rule, PTS-05 history labels, PTS-13 SiLoteri rule line, PTS-14 celebration amended. OQ-296 to OQ-304 opened with PM and architect defaults (prize range, ledger shape, draw open at deploy, payout hint, 2-digit winners unnamed, Random pick, 80-ticket limit on any-order draws, sorted storage, odds copy). |
| 2026-12-17 | Join-an-org open questions closed (D220, Ming: "Duyệt mặc định"): OQ-305 to OQ-320 accepted with their defaults. Tickets SIM-239 (AUT-07), SIM-240 and SIM-241 (AUT-08), SIM-242 (AUT-09); the org-admin-api request waits for Ming to send it (M-223). |
| 2026-12-17 | Ming's idea (join an org without one-by-one invites, D220: "làm sao để có link mời …", then "làm theo cả 3 hướng"): new AUT-07 **bulk email invite** (simap only, now: paste up to 200 addresses, role `simap:user`, one Identity invitation per row sent from the browser at a paced rate, per-row results, retry failed), AUT-08 **org join link and join code** (Admin; expiry, max uses, optional email domains, revoke, who-joined list; `/join` page) and AUT-09 **auto-join by verified email domain** (DNS-verified, `simap:user`); AUT-08 and AUT-09 wait for an org-admin-api feature, request drafted in `docs/requests/org-admin-api-org-join.md`. §2 (no self-signup line, invitation bullet, User row), AUT-03, AUT-06, MEM-01 and SYS-03 amended. OQ-305 to OQ-320 opened with PM defaults. |
| 2026-12-17 | Ming's idea (bulk cookie gift, "Hệ thống đã tặng"; D217): new PTS-15 Bulk grant (Admin only, incl. D86): on the Members page tick members (≤ 1,000) or Select all active members of the org; one amount within the Admin per-grant cap and one reason; the granting Admin, inactive and unknown members are skipped with a reason, the rest are granted (DEV-14 pattern); per recipient one `grant` ledger row, audit row and NTF-01 in one transaction, idempotent by request id. Every manual grant (single and bulk, Admin and Manager) now reads to its recipient as "The system gave you N cookies" with the reason and "From the system" in the history; audit, Admin and Manager views keep the real actor; Manager cap and weekly budget unchanged (D209). PTS intro and phases, PTS-03, PTS-05, PTS-14, NTF-01 points bullet, MEM-01 and §10 (seasonal gifts moved out) amended. OQ-291 to OQ-295 opened with PM defaults. |
| 2026-12-17 | Lobby open questions closed (D216, Ming: "Accept all defaults"): OQ-280, OQ-281 and OQ-286 to OQ-289 accepted with their defaults; OQ-290 (trigger keeps Presence `room` in step with the seat during the expand window, dropped at contract) opened and accepted. |
| 2026-12-17 | Ming's idea (brainstorm): **lobby (sảnh)**, a room where any org member checks in without a seat (D216, Ming: "Ổn, chạy /idea với các phương án gợi ý"). New PRE-16: Admin-set `lobby` flag on Room (many per org, may be a music lounge, no seats in phase 1); check-in for every tier with an active member record, no seat taken, spawn at the nearest door else a free tile, then PRE-09 free movement; *Move room* between a lobby and a seat room (or lobby to lobby) keeps the check-in and pays nothing again; first check-in of the day in a lobby earns points (PTS-04); provider check-in of a seatless member goes to the default lobby; disable, delete or unmark ends lobby check-ins by `system`. Presence gains `room` (expand migration, `seat` optional). §4 Room, Presence and Room position rows, ROO-01, ROO-03, LAY-02, DSH-01, PRE intro and "What it is not", PRE-01 to PRE-06 and PRE phasing amended. OQ-280 to OQ-289 opened (OQ-282 to OQ-285 accepted by Ming). |
| 2026-12-17 | SiLoteri kiosk as big as the whiteboard (D214, Ming: "nó phải to như Whiteboard để hiển thị số tiền jackpot và count down"): a 2 × 1 standing machine with a large LED showing jackpot and countdown together on two lines; placed kiosks widen to the right. LAY-07 and GAM-04 amended. Ticket SIM-224. |
| 2026-12-16 | SiLoteri kiosk panel drops the "Just for fun" line (D213, Ming: "bỏ 2 dòng text này"), and no SHA-256 hash, salt or "how to check" is shown anywhere in the UI (Ming: "ẩn tất cả SHA hash khỏi UI k để user thấy"); the disclaimer stays on the My Portal card; the API is unchanged. GAM-05 amended. Ticket SIM-223.1. |
| 2026-12-16 | SiLoteri buying moved to the map (D212, Ming after seeing the panel: "UI mua số quá xấu"): a **Buy** button on top of the kiosk for the near member only opens a Vietlott Max 3D-style Buy sheet (three rows of 0–9 balls, Random, ticket slip); the kiosk panel stays for everyone without a Buy area. GAM-04 (*Buy button*, *Buying pose*) and GAM-05 (*Buy sheet*) amended. Ticket SIM-223. |
| 2026-12-16 | SiLoteri batch approval (D210 amended): sales close **1 minute** before the draw (OQ-261); no Admin ticket cap and no limit per draw, a fixed **500 tickets per member per draw** (OQ-257); one selling draw with up to two unsettled draws (GAM-02); OQ-267, OQ-270, OQ-272, OQ-273 and OQ-277 accepted with their defaults (the cap removed from OQ-268 and OQ-277). §4 LotterySettings, LotteryDraw, LotteryTicket rows, GAM-01, GAM-02, GAM-03, GAM-05, GAM-07 amended. |
| 2026-12-16 | D210 amended with Ming's SiLoteri answers: OQ-258 "ok" (starting jackpot minted only through prize rows, default 1000, Admin 0–100,000); OQ-263 "chọn kiến trúc sư" (switching SiLoteri or points off only stops new purchases; a draw that already has tickets settles at its draw time and pays out normally, even with points off; no cancel, no refund); OQ-271 "ok" (every ticket holder gets the result notification); OQ-274 "kiến trúc sư" (a deactivated member's tickets still play and a win is paid; no refund). With no refund path left the `lottery_refund` ledger source is dropped (ledger sources: `lottery_ticket`, `lottery_prize`); the draw status `cancelled`, the ticket status `refunded` and the NTF-01 cancel notice are removed. New: jackpot ceiling 99,999,999 ("trần là 99999999"); at the ceiling ticket revenue no longer adds and the excess is not carried; every amount fits the ledger's `integer`. §4 Lottery rows and PointsLedger, NTF-01, PTS constraints, PTS-05, PTS-08, PTS-14, GAM status, constraints, GAM-01, GAM-02, GAM-03, GAM-04, GAM-05, GAM-06 and OQ-266, OQ-272, OQ-279 amended. Other SiLoteri OQs stay open with their defaults. |
| 2026-12-16 | Ming's idea (brainstorm): **SiLoteri**, a cookie lottery on the map (D210). New §6 **GAM — Games**: GAM-01 Configurations → Gaming (Admin; first section SiLoteri: on/off (default off), draw interval (default 4 h, aligned to 00:00 UTC+7), ticket price (default 10), starting jackpot (default 1000), ticket cap, show winner names; changes apply from the next draw), GAM-02 draws and jackpot (one open draw, sales close 5 min before, commit-reveal with crypto RNG, revenue rolls over, reset to the starting jackpot after a win, equal split with remainder carried, lazy settlement with no scheduler), GAM-03 buying 000–999 tickets only near the kiosk (≤ 2 tiles, active check-in in its room; new ledger sources `lottery_ticket` / `lottery_prize` / `lottery_refund`, spend balance only), GAM-04 one `kiosk.lottery` fixture per org with LED, rolling-digit draw and winner confetti, GAM-05 kiosk panel and read-only My Portal section, GAM-06 NTF-01 results and PTS-14 prize celebration, GAM-07 fairness and privacy. No money, no non-cookie prizes, no real lottery data. §4 (LotterySettings, LotteryDraw, LotteryTicket rows; MapItem and PointsLedger notes), LAY-07 (*SiLoteri kiosk*), SHL-05 (Gaming sub-entry after Cookies), NTF-01, PTS intro, constraints, PTS-01, PTS-03, PTS-05, PTS-08, PTS-13, PTS-14, §9 and §10 (phase 2: hand-held ticket, seller NPC, sounds) amended. OQ-257 to OQ-279 opened with PM defaults. |
| 2026-12-16 | Ming's idea (brainstorm): pets bought with cookies (D208, Ming: "thêm tính năng trang bị thú cưng dắt theo, mua bằng cookie"). New VIS-08 Pets: a pet is one fixed wardrobe item in a new optional slot `pet` (no species customisation, no clothes, never recolourable, name = item name set by the Admin); Claude draws the art in MetroCity style, Ming reviews every sheet (D138); 4 starter pets seeded per org by an expand-only migration at 500 cookies each (Admin may change or clear; free while points are off); bought through the PTS-09 Unlock flow, owned forever, hidden never deleted; one equipped pet under `pixel_look_v2.pet` (422 `item_locked` / `not_allowed` like other items). On the check-in map the pet follows its owner one tile behind along the PRE-07 / PRE-09 path, computed in the browser only (no sync, nothing stored, D78), rests beside the chair and sleeps with a code-drawn "zzz"; reduced motion = static sit frame. Also on room maps with presence and in the POR-06 picker; not on management screens (D52). Phase 2 approved for later tickets: hearts on click, Admin-uploaded pets (VIS-07-style template). §4 WardrobeItem, VIS-06, PTS-09, POR-06 and §10 amended. OQ-251 to OQ-256 opened with PM defaults (OQ-251 skipped). |
| 2026-12-14 | Ming's idea (LAY-08 phase 3, chosen over "finish phase 2 only" and "one floor plan → many rooms"): "New room from floor plan" on `/rooms`, approved at the defaults (D203, Ming: "cách a. mặc định"; option A, suggest before create, over the architect's create-first option). One dialog: pick a PNG/JPEG and a prefilled prompt; `POST /api/rooms/plan-suggest` runs the phase 2 step 0–1 call with the image against a server-reserved room id, and the AI also suggests code and name (cleaned by the ROO-01 validators, a taken code flagged). The Admin confirms code, name, floor, description and size; `POST /api/rooms/from-plan` creates the room, grid size and plan image in one transaction (image never stored before; sha256 must match the run). Then the editor's SIM-119.6e Generate dialog continues at step 2 with the same run (unsaved draft, D110). Once created the room is kept on failure or cancel; no new rate limit (suggest = size check, D201); no new audit actions (`room.create` meta gains `source`, `runId`, size, `kept`); no migration, env or host. LAY-08 header, ROO-01, §4 AiLayoutRun and Room plan image rows, SYS-03 and §8 Config amended. Depends on SIM-119.6d and SIM-119.6e. OQ-240 to OQ-250 opened with PM defaults. |
| 2026-12-13 | LAY-08 phase 2 (image input, D20, D121) scoped for SIM-119.6: one Admin-only plan image per room (static PNG/JPEG, browser downscale to ≤ 2,048 px, server ≤ 2 MB, metadata stripped), bytes in a Postgres `room_plan_image` table (D192 precedent), background in the layout editor only ("contain" on the grid, above the floor layer, per-room opacity default 40 %), optional AI input to steps 0–2 loaded server-side by version (409 `plan_image_changed`), Claude image blocks and Gemini `inlineData` through the existing adapters (new 422 `ai_image_unsupported`), runs record the image sha256 and size but never the bytes, set/remove audited. LAY-08 header, §4 AiLayoutRun and new Room plan image row, §8 Config amended. OQ-228 to OQ-239 opened with PM defaults and answered at their defaults by Ming the same day (D200). |
| 2026-12-11 | D193 (Ming: seated wave ticket, SIM-090.3): PRE-11 `wave` also plays at front seats with seated frames; back and side seats show the emote only. PRE-11 AC 2 and VIS-02 amended. |
| 2026-12-11 | D192 (Ming: "theo architect, giữ mặc định, tạo ticket và mở PR"): OQ-216 to OQ-227 answered. Architect's view for OQ-218 to OQ-222: static PNG and JPEG only (server ≤ 1 MB and ≤ 2,048 px per side, browser long edge ≤ 1,600 px), header checks and metadata strip in pure code reusing the photo parsers (no `sharp`), no thumbnail (CSS-scaled ≤ 240 px, full size in a dialog), bytes in a Postgres `chat_image` table deleted in the same transaction as unsend, expiry, room disable and room delete (departs from D61 for chat images only; no Drive, no orphans, no `images_unavailable`), one raw-body `POST /api/rooms/[id]/chat/images?requestId=` and `GET /api/rooms/[id]/chat/images/[messageId]`. An image message has no caption in v1: composer text goes as a separate text message right after the image. PM defaults for the rest. PRE-08 *Message body* and *Images*, the push bullet and the image bubble, §4 Chat message row (and a new Chat image row), ROO-01, ROO-03, SYS-03 and NTF-01 chat mention rewritten accordingly. Tickets SIM-202 to SIM-204. |
| 2026-12-11 | Ming's idea (chat images by paste or drag and drop, not upload; D-number to be assigned): PRE-08 gains *Images* (one pasted or dropped image per message with an optional caption, browser re-encode and thumbnail, server header and metadata checks, org-scoped serving behind the bearer, 7-day retention with the message, abuse limits, image bubbles as icon + "Image"); §4 Chat message row, ROO-01 delete, ROO-03 disable, SYS-03, NTF-01 chat mention, PRE-08 push and §9 amended. OQ-216 to OQ-227 added. Same day, Ming: "cho kéo thả, k có nút upload": dragging an image file onto the chat panel is allowed as well as pasting (dashed "Drop image to attach" hint, same one-image rule, re-encode and limits; non-image or multi-file drops refused); still no upload button, file picker or camera button; drag-and-drop part of OQ-216 answered; §9 amended. |
| 2026-12-11 | D190 (Ming, M-127): OQ-90 answered; D112 (REST `fetch` to the Claude and Gemini APIs) and D111 (encrypted per-org AI keys in the DB) approved; LAY-08 unblocked. |
| 2026-12-11 | D187 (Ming, solo): PTS-08 leaves Admins out of the monthly ranking, read from the `members.tier` snapshot (extends D127; never authorization); an Admin viewer has no own-rank row. §2 *Member* and PTS-08 amended. |
| 2026-12-11 | Cookie celebration added from Ming's idea; Ming chose design B and browser storage ("chọn B, lưu trên trình duyệt, tạo ticket và mở PR"; mockup `docs/art/mockups/cookie-celebration.html`): new PTS-14, a centred pixel pop-up in the NTF-02 style with cookie rain, a total title ("+7 cookies!") and grouped reason lines, closed by "Yay!", × or Esc. UI only: built from the own balance, own history and public settings reads; no new API, no migration. Marker in localStorage per account and org, set without a pop-up on first use; positive credits only (never debits or reversals); points on only; never stacked; reduced motion and dialog semantics; never over a dialog or a focused field; What's new first. Check-in rows show the work date only (D180). PTS status and phases, PTS-05, SHL-01 (header balance and pop-up bullets) and NTF-02 *Shell placement* amended. OQ-212 to OQ-215 opened with PM defaults, taken for the first build since Ming asked for the ticket and PR now. |
| 2026-12-11 | Cookie rules entry points changed (D188, Ming after the SIM-200 design review): the header cookie balance keeps linking to My Portal → Cookies (OQ-208 back from alternative (b)); "Monthly ranking" and "Cookie rules" become a pair of shortcut cards under the cookie card and on the Missions page (mockup `docs/art/mockups/cookie-entry-points.html`). SHL-01, PTS-05, PTS-13 and OQ-208 amended. |
| 2026-12-11 | Cookie rules page added from Ming's idea ("tôi muốn có page dành cho các rule cookie đang được set. có nút truy cập rule trên cookie"): new PTS-13, a member page listing what earns cookies (first and early check-in, on-time return, profile complete, Send a cookie, missions, grants) and what costs cookies (lounge queue, upload and skip with the refund rules, wardrobe shop), built from the existing member-readable reads (public settings, missions, wardrobe items); no new API, no migration; grant limits stay hidden. PTS status and phases, PTS-05 cookie card and SHL-01 header balance amended. OQ-205 to OQ-211 opened with PM defaults and answered the same day (Ming: "theo mặc định hết", D185); OQ-208 then changed to alternative (b): the header balance links straight to the rules page (Ming: "b"). SHL-01 amended. |
| 2026-12-10 | BUG-023 rework (Ming chose design A): NTF-02 Presentation describes the office-scene card (scene band, tile strip, version chip, serif accent, square list markers, footer hint, pixel "Got it"); the Admin publish form gets placeholders and a body helper line. Behaviour unchanged. |
| 2026-12-10 | BUG-023 (Ming: popup, not banner): OQ-170 answered with alternative (1). NTF-02 and SHL-01: the announcement opens as a modal "What's new" popup on page load (provider mount only, never over work in an open tab; a cross-tab close or withdraw closes it) instead of a top strip; full body in a scroll region, "×", "Got it" and Esc store the close, a backdrop click does nothing; no "Show more". Publish confirmation and Admin preview wording follow. The help-button entry, API and close/reset rules are unchanged. |
| 2026-12-10 | D179 (Ming: "ok đồng ý"): the points currency is shown as Cookie / Cookies with a pixel cookie icon; kudos becomes "Send a cookie"; the My Portal tab becomes "Cookies". Display only: code, API, error codes, URLs, DB and ledger sources keep `points`, no migration. New PTS-11; PTS title and constraints, PTS-02, PTS-05 to PTS-10, POR-01, SHL-05, NTF-01, VIS-06, §4 PointsLedger and §10 (per-org currency name stays out) amended. OQ-186 to OQ-189 opened with PM defaults. Runs after SIM-176 / SIM-177. |
| 2026-12-10 | D180 (Ming: "tách 2 rule riêng để biết có checkin là được và sớm thì được thêm cookie"): PTS-04 gains a first check-in rule (`checkin`, any time) beside the early check-in rule, which becomes the bonus on top. Needs an expand migration (ledger source, settings columns). PRE intro and PRE check-in bullet, VIS constraints, §4 PointsSettings and PointsLedger, PTS-02, PTS-05 and PTS-10 amended. OQ-190 to OQ-193 opened with PM defaults (OQ-193 touches D78 / PTS-10 and needs Ming's explicit answer). |
| 2026-12-10 | D181 (Ming: "theo mặc định hết"): OQ-186 to OQ-193 answered with their defaults (Cookies wording everywhere a person reads it, kudos value unchanged, browser-cookie note on the card, 16×16 icon on member screens, `checkin` rule off by default and 2 points, two ledger rows, first check-in only with no back-fill, attendance trade-off accepted within the D164 limits). Tickets SIM-189 to SIM-192. |
| 2026-12-10 | D183 (Ming: "theo mặc định hết"): OQ-194 answered with option (a) from the architect consult (it had no PM default); OQ-195 to OQ-204 answered with their defaults. A restart loses paid pending items with no refund (OQ-196 default; the architect's persisted-charges alternative was not taken). |
| 2026-12-10 | Music costs cookies (Ming, cookies x music brainstorm; D182): new PTS-12. The PRE-15 "no member skip" rule is dropped: a member checked in to the lounge skips another member's playing item for a flat skip price (default 2, no cap), their own for free; the skipped owner gets 50% of what they paid back; skips are anonymous. Charged on add: library pick = queue price (1), lounge upload = upload + queue price (2); 422 `not_enough_points`, checked before any Drive or DB write. Free while points are off. Admin sets the three prices (0–1000, 0 = free) on Configurations → Cookies. Admin remove stays free; jukebox unchanged. Music spend and refund rows are excluded from earned totals and the ranking. PRE-15 (Add, Member upload, Order, new Member skip, Remove, Queue panel, Queue storage, day end), §4 Music playback, PointsSettings and PointsLedger, PTS constraints and phases, PTS-01, PTS-02, PTS-03, PTS-05, PTS-08 amended. OQ-194 to OQ-204 opened (OQ-194, ledger versus in-memory queue ordering, has no PM default). |
| 2026-12-09 | D177 (Ming, music follow-up): OQ-155 answered with its alternative, lounge members of every tier upload MP3 from the queue panel (PRE-15 *Member upload*); no server-side YouTube download (§9), YouTube embed deferred (§10); uploader and upload time shown on the Music page and in the lounge; Music page gets Delete (PRE-13; amends OQ-154 / D174 "hide, never delete"); MusicTrack gains `deleted at` / `deleted by`; OQ-178 to OQ-185 answered with their defaults; per-file limit raised to 15 MB (OQ-152). |
| 2026-12-09 | NTF-02 org announcement banner added from Ming's idea (2026-12-09): an Admin of the org (D86 grant included) publishes a plain-text banner to every member of that org (R6); at most one current announcement; it shows at the top of the content area on every signed-in page until the member closes it (closed state per org, `sub` and announcement, on the server); a new announcement resets it; no backlog; withdraw, no edit, no expiry; idempotent publish (request id, as D168); audit on publish and withdraw; live via a data-free `announcement` signal on the member streams (D93). SHL-01, SHL-05 (sixth sub-entry), §4 Announcement and AnnouncementDismissal rows, §9 notification line and §10 (seasonal banners clarified as unrelated; announcement extras) amended. OQ-166 to OQ-176 opened with PM defaults. No decision recorded yet. Same day, after Ming's framing ("What's new" / release notes shown on opening the app after each version update): NTF-02 renamed "Announcement banner (What's new)", Problem quotes Ming; title + optional version label + body up to 2,000 code points with "Show more" (OQ-170); first shown on the next app open, until closed (OQ-166); no realtime push (OQ-168 default changed); "What's new" label (OQ-171); re-read from the help button's "What's new" entry (OQ-174 default changed); OQ-172 default kept; OQ-177 opened on sender level (org Admin / platform-wide / both / shipped with the build). Same day, OQ-177 answered (Ming: "chọn (a) Admin mỗi org tự đăng cho org mình."; D182): each org's Admin publishes for their own org (R6, D86 unchanged); the "shipped with the build" branching is removed from NTF-02 and the §4 Announcement row; closes stay keyed by (org, `sub`, announcement id), a new announcement has a new id (the reset); OQ-167, OQ-169, OQ-173, OQ-175 and the SHL-05 Announcements sub-entry apply; a platform-wide write stays in §10, not built. |
| 2026-12-08 | D173 (Ming, music room brainstorm): new PRE-13 music library and listening, PRE-14 phase B jukebox fixture (Admin-run, distance falloff, built first) and PRE-15 phase C music lounge (shared FIFO queue for every checked-in tier). LAY-07 adds the `jukebox` library key; ROO-03 stops a disabled room's music; data model adds MusicTrack, JukeboxPlaylistEntry, the Room music lounge mark and the not-stored Music playback row; PRE-11 / D157 "no sounds" amended for music only; §9 and §10 music lines; OQ-152 to OQ-165 open with defaults. |
| 2026-12-08 | D174 (Ming, music answers): MP3 and MP4 uploads, 1 GB per org, tracks hidden never deleted, 10 pending lounge items per member, only Admins remove queue items, lounge queue in memory (restart loss accepted), walls ignored by falloff, a lounge heard only by members checked in there, a hidden tab keeps playing, a mute button in the top-right corner of the map, music ahead of the points tickets. |
| 2026-12-08 | D170 (BUG-022, Ming: "Keep until check-out"): PRE-09 positions are no longer cleared by a reload, a new page load or 60 s without an open room stream; OQ-120 and OQ-126 re-answered; a sit spot stays held while its sitter's position lives. Amends D152's OQ-120/OQ-126 defaults. |
| 2026-12-08 | D160–D166 (Ming, points brainstorm): new §6 PTS points feature moves out of §10. PTS-01 append-only ledger (unique (org, member, source, ref), no balance column), PTS-02 Admin switch (default off) and settings on Configurations → Points, PTS-03 Manager+ grants within Admin limits and Admin reversals, PTS-04 auto rules (early first check-in before the org cutoff, on-time device return, profile complete), PTS-05 My Portal → Points tab, PTS-06 missions with external links and bulk approval, PTS-07 kudos with weekly budget and pair limit, PTS-08 monthly earned ranking per org plus the account's own cross-org total built in the browser, PTS-09 wardrobe shop (priced items, permanent unlocks), PTS-10 privacy and fairness. D78 amended for early check-in only (D164); points rule next to R6 (D161). §4 (WardrobeItem price; PointsSettings, PointsLedger, Mission, MissionClaim, Kudos, WardrobeUnlock; Presence note), MEM-01, POR-01, DSH-01, SYS-01, SYS-03, SHL-05, NTF-01, PRE intro and PRE-03, VIS intro, constraints and VIS-06, §8, §9, §10 amended. OQ-70 flagged as linked; OQ-136 to OQ-151 opened with PM defaults. |
| 2026-12-08 | D156–D159 (Ming, M-108 to M-111): PRE-10 presence status (four fixed statuses, icon only, on the presence row), PRE-11 emote reactions (five emotes, `wave` animation, in-memory, data-free signal) and PRE-12 find a colleague (seat-based) move from §10 into scope, P3; SIM-092 dropped as a duplicate of PRE-08 history paging; hand props for statuses stay in §10. |
| 2026-12-07 | D153: OQ-127 to OQ-135 answered with their defaults (Ming: "dùng mặc định"): `effects text[]` column on `org_settings`; picking a season turns its effects on in the form; snow above content and the map, below dialogs and menus; square pixel flakes; about 1 flake per 15,000 px², cap 120, 30 fps; stocking toe hotspot; the stocking also shows over plain page text (I-beam only in text fields); forced colours: no snow, normal arrow; no "Pause snow" (reduced motion is the only stop). |
| 2026-12-07 | SHL-06 seasonal effects added (Ming, 2026-12-07; P1): a season may define effects; Christmas defines Snowfall and a stocking Season cursor, each a separate Admin switch under the chosen season on Configurations → Theme, stored per org with the season (`org_settings`, R6), one audit row per change, no member opt-out; snow over every page including the room map and the pre-org screens (OQ-104 rule), never blocks input, capped, paused when the tab is hidden, hidden with reduced motion, meets the VIS-05 bar; the stocking replaces only the default arrow, touch unaffected; changes reach members as in SHL-04 (OQ-105). SHL-04 *Out of scope*, SHL-05 Theme, §4 OrgSeason row, §8 accessibility and §10 seasonal decorations amended. OQ-127 to OQ-135 opened with PM defaults. No decision recorded yet. |
| 2026-12-07 | D152: OQ-118 to OQ-126 answered with their defaults (owner: "dùng mặc định"); positions reach viewers as a data-free `positions` room signal plus a re-read (D93 kept), not a payload stream; item key `chair.public`. |
| 2026-12-07 | PRE-09 free movement on the room map added (owner, 2026-12-07: run /idea with defaults, phases A and B together): a checked-in member walks their character tile by tile (4 directions, PRE-07 grid and pathfinding) in the room of today's check-in, sits on their own seat spot (visual only, no PRE-03 move) or on a free public chair or sofa spot; shared ephemeral positions over the room SSE stream (memory only, org-scoped, rate limited, server-arbitrated sit spots); depth-sorted characters; Esc replaces click/any-key walk skip. PRE intro, PRE-06, PRE-07, Phasing, LAY-01, LAY-03, LAY-07 (*Sittable items*: new `chair.public` fixture, sofa sit spots), §4 MapItem note and Room position row, §9, §10 amended. OQ-118 to OQ-126 opened with PM defaults. No decision recorded yet. |
| 2026-12-06 | New map item kinds proposed from Ming's idea (the Admin creates new items on the Map items page: name, group, size, art per direction by PNG upload or package sprite, placeable in rooms). New LAY-07 "Phase 3: New item kinds", approved the same day with OQ-109 to OQ-117 at their defaults (D151); LAY-07 phase 1 note and §4 MapItem row amended. OQ-109 to OQ-117 opened with PM defaults and answered at those defaults (D151). No decision recorded. |
| 2026-12-06 | D146–D147: SHL-04 seasonal colour themes (Admin turns one season on/off per org in the DB, manual only, no member opt-out, 7 brand/accent tokens only, a general season list with Christmas first, sign-in screens show the device's last org season; P1) and SHL-05 Configurations nav group (Device types, Map items, Characters, Theme). §4 OrgSeason row; §10 seasonal decorations; OQ-101 to OQ-106 answered, OQ-107 and OQ-108 opened with PM defaults. |
| 2026-12-06 | D145: holder bulk device actions (return, transfer, place / move / unplace) on My devices; POR-03 amended, DEV-14 cross-reference. |
| 2026-12-03 | D134–D141: visual overhaul shaped from `docs/visual-overhaul/README.md` (phases 1–5; owner answered its 18 questions in the brainstorm). New §6 VIS: VIS-01 character renderer (head/body split with head anchors, three-tone palette remap, mirroring with override, slot layer order, item fallback, headwear hair mode), VIS-02 animation set (P1 `stand`/`walk`/`sit`/`type`/`blink`; P2 `sit↔stand`; `wave` with SIM-090), VIS-03 character art (MetroCity CC0 base, Claude draws missing frames, Ming reviews, ≥ 6 hair styles, own pants layer, template sheet), VIS-04 furniture palette pass, VIS-05 living office (environment animation, UTC+7 light, camera easing), VIS-06 Admin character options and wardrobe (`members.pixel_look` moves to catalog references by expand migration), VIS-07 Admin-uploaded wardrobe items. §4 Member amended, CharacterOption and WardrobeItem rows added; LAY-06, PRE-06 (desk-only seat stands with blink), PRE-07 and POR-06 amended; §9 VIS non-goals; §10 points feature handoff and remaining furniture placeholders. OQ-96 to OQ-100 opened with PM defaults. |
| 2026-12-03 | D142–D143: VIS is built on `feature/change-game-ui` with `GAME` tickets (D142); OQ-96 to OQ-100 answered with their defaults, the reference look moves to a new `pixel_look_v2` column, desk-only seats stand and blink, ticket priorities P2 (phases 1–2) and P3 (phases 3–5) (D143). |
| 2026-12-03 | D133: check-in side panel resizable on desktop (drag handle, min 300 px, max 50% of the viewport), *Check-in view: side panel* bullet added. |
| 2026-12-03 | D132: NTF-01 gains a chat-mention event (bell notification for a mentioned member, SIM-130); PRE-08 and the tab total (c) amended so a mention counts once; §4 Notification row notes a room entity ref. |
| 2026-12-03 | D130: DEV-14 Bulk actions on the Devices list added (Admin, P2): select many devices, then Assign to one member, Take back, Delete or Export selected; invalid devices are skipped with a reason, the rest apply; per-device audit; one NTF-01 per receiving member per bulk assign. |
| 2026-12-03 | D129: OQ-94 and OQ-95 answered (Ming). A duplicate MAC or serial in a device import is stored as null with a warning (DEV-13); a manual assign from the org inventory notifies the member (DEV-07, NTF-01 Devices bullet amended). |
| 2026-12-03 | D128: DEV-13 Bulk import of devices from CSV added (Admin, P1): template (UTF-8 BOM, CRLF), create-only, at most 1,000 rows / 1 MB, row errors for name/type/inventory number, invalid optional values stored as null with a warning, owner by active-member email (DEV-07 assign) else org inventory, dry run then all-or-nothing confirm, `device.create`/`device.assign` audit, one NTF-01 notification per member per import. NTF-01 Devices bullet and §9 import non-goal amended. OQ-94 (duplicate MAC/serial) and OQ-95 (notify on manual assign) opened. |
| 2026-12-03 | D127 (M-135): Manager+ work-waiting recipients come from a role snapshot `members.tier`, stamped on `GET /api/me` and refreshed on member sync; recipient choice only, never authorization. §2 *Member*, §4 Member row and NTF-01 amended (SIM-093.6). |
| 2026-12-03 | D124–D126: OQ-91 to OQ-93 answered (Ming). Per-seat `seat.*` audit rows on every seat-changing path from now on; disabled rooms left out of DSH-03 history; room disable, forced room delete and member deactivation notify affected members (ROO-03 amended); waiting device returns notify every Manager and Admin. |
| 2026-12-03 | D118–D123: idea round SIM-093–099 (Ming 2026-12-03, M-112 to M-117). New NTF-01 in-app notification centre (bell, list, mark read; D93 signal with polling fallback; request decided, seat changed by someone else, device events, work waiting for Manager+; kept 30 days, deleted on write; no email/push/preferences) and §4 Notification row (D118). New ROO-04 CSV create-only import of rooms and seats, dry run then all-or-nothing confirm (D119). No `.xlsx` export, CSV only; DSH-02 amended (D120). Floor-plan background image merged into the LAY-08 image-input later phase (D121). MEM-01: only an Admin deactivates or reactivates an Admin (D122, answers M-23). New DSH-03 seat-usage history for Manager+ rebuilt from the audit log (D123; numbered DSH-03 because DSH-02 is Search and filter). §9 and §10 amended; ROO-03 notes OQ-92. OQ-91 to OQ-93 opened. Playwright e2e (SIM-099) stays parked in §10. |
| 2026-12-03 | D110–D117: LAY-08 AI layout generation (Admin) added: per-org BYOK AI setting (Claude / Gemini, key encrypted with a rotatable keyring `SIMAP_AI_KEYRING`), text prompt → prompt check → room size (saved at once) → semantic plan compiled into an unsaved draft, existing seats reused, one run per room, every run recorded. OrgAiSetting and AiLayoutRun entities, §8 Config and Availability touched; OQ-90 (D112 stack change, pending Ming's OK) added. Image input is a later phase. |
| 2026-12-03 | D109: OQ-89 answered (the welcome card still shows before a `?room=`/`?seat=` link; the linked room and seat open after check-in). A member with no seat sees a Request-a-seat card (room dropdown, "Choose a seat" → browse view) in place of the welcome card. PRE-02 amended. |
| 2026-12-03 | D108: role split between the check-in view and the Rooms pages (Ming: "đồng ý tất cả"). Users: nav Home, Search, My Portal (no Rooms); the check-in view is their only room map; room switcher lists every open room; seat panel requests / cancels in place; Check in only in seat rooms; PRE-02 "Request a seat" opens a browse view; `/rooms*` redirect to `/checkin?room=&seat=` (D74 pattern; UX only). Manager: Rooms list and room detail (assign, tags). Admin: also room and layout management. Room detail Map tab removed; check-in seat panel gets "Manage seat" for Manager+. ROO-03, new ROO "Rooms page and room detail per tier", SEA-05, LAY visual style and "Room view", REG-01, POR-02, DSH-02, SHL-01, PRE-01, PRE-02 amended. OQ-89 opened. |
| 2026-12-02 | D107: seat sets approved (Ming accepted every default of OQ-79 to OQ-88). LAY-07 phase 2 written as requirements; LAY-02, LAY-06, PRE-06, PRE-07 and the §4 SeatSet row updated. Tickets SIM-104 to SIM-112. |
| 2026-12-02 | Seat sets proposed from Ming's idea (customize the seat set in Map items: choose the desk and chair items, allow desk only or chair only). New LAY-07 "Phase 2: Seat sets" (proposed, not approved); notes in LAY-02, LAY-06, PRE-06, PRE-07; proposed SeatSet row in §4. OQ-79 to OQ-88 opened with PM defaults. No decision recorded. |
| 2026-12-02 | D106: PRE-08 'Mentions and push' added: @mentions of any active member (max 5 per message, stored as ids) and the Web Push rules (opt-in in Profile, suppress when the room's chat is visible, subscription retention). SIM-101, SIM-102.1, SIM-102.2. |
| 2026-12-02 | D105: real Web Push (service worker, VAPID, `web-push` library) for a member mentioned in room chat; §9 and PRE-08 amended with this single exception. Mention and push details are specced when SIM-101/SIM-102 are refined. |
| 2026-12-02 | D104: the unread chat count of the shown room also prefixes the browser tab title on every page, e.g. "(1) simap"; it refreshes every 60 s off the check-in view and while the tab is hidden. PRE-08 'Read state and unread count' amended; D74 amended for the title only (SIM-103). |
| 2026-12-02 | D101: chat polish. Map bubbles become thought clouds and also show over the viewer's own character after a successful post (PRE-08 bubbles amended). UI only: smaller Unsend icon beside the message with a hover tooltip, 14 px message text, Online list label "Checked-in". |
| 2026-12-02 | D100: room chat posting opens to every org member (no check-in or seat needed); a sender with no seat in the room shows a dimmed avatar. PRE-08 access, super-admin, message and composer bullets amended; D92 (2) amended. |
| 2026-12-02 | D99: PRE-02 popup replaced by a welcome card in place of the room view (pixel character, "Ready, <name>?", one dropdown of seat rooms by name, "Check in & enter room"). Dropped: per-room thumbnail, count and last check-in, the locked rooms list and "Just look". |
| 2026-12-02 | D98: room chat grouping and photo avatars (SIM-088). PRE-08 amended: consecutive same-author messages form a group with one avatar, name and time (the first message's); the avatar is the profile photo (D71) with the pixel head as fallback; Unsend is an icon-only button. |
| 2026-12-02 | D97: sidebar fixes. The User nav drops the Dashboard and Members entries (nav only; pages and API stay open; amends SHL-01 and the OQ-58 answer). SHL-03: the collapse toggle moves to the bottom of the sidebar, the rail shows the short logo, and rail tooltips show above page content. |
| 2026-12-01 | D96: new ROO-03, an Admin temporarily disables a room (SIM-087). Disabling releases every seat (DEV-06), returns placed devices to owners' inventory, rejects pending requests ("Room disabled"), ends active check-ins (D82) and deletes the room's chat; the room is hidden from Users (404), shown read-only to Manager+, closed to assign/request/placement/check-in/chat (422 `room_disabled`) and not counted on the Dashboard or in CSV; re-enable brings seats back empty. No reason, no end date. §4 Room entity, ROO-01, DEV-06, PRE-05 and DSH-01 amended. OQ-72 to OQ-78 opened and answered the same day. |
| 2026-12-01 | D95: collapsible nav sidebar (SIM-086), new SHL-03. Icons-only rail with tooltips; default by viewport width (collapsed below 1280 px), the member's choice kept on the device. |
| 2026-12-01 | D93: realtime room signals over SSE (SIM-084). PRE-06 and PRE-08 *Polling* (now *Updates*) amended: check-ins, moves, check-outs and chat show within about a second via `GET /api/rooms/[id]/events` (Postgres LISTEN/NOTIFY, no new service); 3-min safety-net poll while the stream is up, D76 (30–60 s) and D92 (3–5 s) cadences as fallback while it is down. PRE intro, "next refresh" and "poll or stream signal" wording follow. |
| 2026-12-01 | Ming: a floating help button (bottom right, every signed-in page) holds "Report a problem", the Credits link and the release version; the header no longer shows the report button, the version or the Credits link. SYS-05 amended. |
| 2026-12-01 | D92: room chat on the check-in view (PRE-08), the first PRE P3 social extra. One channel per room; every member reads, only a member checked in to that room posts (422 `not_checked_in_here`); Chat (default) and Who's here tabs; 3–5 s polling while Chat is open (amends D24/D76 cadence for chat only); 7-day history with `after`/`before` cursors and cleanup on POST; server read state and unread count; author/Admin delete (audited, body cleared); 1–500 code points, emoji incl. ZWJ; 1/s and 20/min → 429 `too_many_messages`; speech bubbles on the map. PRE intro, PRE-01, PRE-06, phasing, §4 (Chat message, Chat read state), SYS-03, §10 and OQ-70 note updated. No new open question. |
| 2026-12-01 | D91: check-in view opens each room at a per-map "fit to screen" zoom (whole map, may go below 1.0×, recomputed on room switch, not on resize; same at 390 px; check-in only). PRE-01 bullet and LAY "Visual style" note added; OQ-71 asked and answered the same day (removed). |
| 2026-11-30 | SYS-05: "request id" dropped (simap has none; error code only), Ming in batch 2026-11-30-5. |
| 2026-11-30 | D90 (amends D89): SYS-05 now matches the shipped org-admin-api contract (ADM-028/030): the browser sends reports straight to org-admin-api with the session cookie (no simap route, no app key); up to 5 images; the sign-in-screen entry is on hold until anonymous reports exist. |
| 2026-11-30 | D89: SYS-05 Report a problem added (in-app and on the sign-in screens; forwarded to org-admin-api, nothing stored in simap; SIM-079.1, SIM-079.2). |
| 2026-11-30 | D88 (SIM-078): room map zoom in 0.1 steps, 1.0–4.0 capped by the canvas budget, stepper on every map (the 1x–4x buttons go), nearest-neighbour with uneven pixel widths at non-integer zoom. LAY "Visual style" and LAY-05 amended. |
| 2026-11-30 | PRE-01 amended (Ming, SIM-072): the check-in view's nav entry is labelled "Home" for every tier (was "Check in"); icon unchanged. |
| 2026-11-27 | SIM-043 (D75, D86): Super Admin access in simap. §2 Organizations and Roles, AUT-02 and AUT-04 amended: a token with `org_access == "super_admin"` and the `simap:super-admin` role in `roles` gets Admin in the token's org only, no member row, every write audited as `access.super_admin`; off when `SIMAP_SUPER_ADMIN_ROLE` is unset. |
| 2026-11-26 | D76–D83 (Ming's answers to OQ-62 to OQ-69): PRE approved and in scope (D76; §9 non-goal changed, OQ-54 answer amended, polling amends D24 for the presence view); several seats in one room: lowest seat code plus open desk tags to move seat (D77, new move-seat call); presence display-only (D78); D35 kept, UTC+7 for every org, Org settings entity and per-org time zone removed (D79); name tags always visible in the presence view (D80, amends D50 there); same-day re-check-in reopens the row (D81); losing the seat ends the check-in (D82); provider is a pulled REST API, no webhook (D83). "Proposed" markers removed from §4, LAY-06, SHL-01, PRE, §10 and "v1 done means"; §8 and §9 updated. OQ-62 to OQ-68 answered, OQ-69 narrowed, OQ-70 (retention) added. |
| 2026-11-26 | PRE — presence and check-in room view drafted from a brainstorm on 2026-11-26 and an approved mockup (User home = check-in room view, "Check in" nav entry for Manager/Admin; pixel check-in popup; self check-in/out, idempotent, one active per member; third-party source behind a provider interface with a mock; end-of-day check-out; present/away on the map, "Who's here", polling; walk-in/out on the tile grid with skip, reduced-motion and fade fallbacks). Presence entity, LAY-06, SHL-01, §9, §10 touched; OQ-62 to OQ-69 opened. |
| 2026-11-26 | D74: "My requests" leaves the nav for every tier; own requests live only in My Portal → My seat, `/requests` redirects client-side to `/portal?tab=seat`, the request-decision badge joins the My Portal badge (incoming transfers + overdue devices + unseen decisions) and opening My seat marks decisions seen. Approvals unchanged, no new API. REG-02, POR-01, POR-02, SHL-01 and OQ-59 amended. |
| 2026-11-26 | D69–D71: Users see only the devices they hold (API-enforced on the device list, detail, history and search; a "my devices" endpoint for every tier); new My Portal page for every tier with My seat, My devices and Profile tabs; profile photo upload and a customisable pixel character stored on the member. Roles table, Member entity, SEA-05, DEV intro, DEV-02/08/10/11, MEM-02, LAY-06, DSH-01/02, SHL-01 amended; DEV-12 and POR-01 to POR-06 added; OQ-54 to OQ-61 open. |
| 2026-11-25 | D68 (SIM-040): device type images may be square PNGs from 24 × 24 to 100 × 100 px, at most 100 KB; the map scales them to the slot. |
| 2026-11-25 | D66: map item catalog, phase 1. Per-org rows for the existing library items (keyed by library key, seeded per org; placed fixtures keep `sprite_key`) drive the editor palette: Admins rename, regroup, reorder, hide/show, resize (1–4 × 1–4 tiles, refused while placed) and set art per direction (package sprite or custom PNG, fallback chain). Desk (one look per org), chair (art only), walls, windows and floors included; device types can pick a package sprite; the licensed atlas is committed. Art-per-item paragraph, LAY-01/03/06 amended, LAY-07 added, DEV-01 amended, MapItem entity; OQ-46 to OQ-51 answered; OQ-52, OQ-53 open. |
| 2026-11-25 | D63: device lifecycle. Devices start unowned in the org inventory (Admin creates); Admin/Manager assigns with note and optional expiry; owners transfer to a member who confirms (device lands unplaced in their inventory); owners return to the org inventory and an Admin confirms; unowned devices are never placed; overdue, in-app reminder and extension request; optional serial, manufacturer, brand; device detail page with history (DEV-01 to DEV-03, DEV-07 to DEV-11; OQ-41 to OQ-45). |
| 2026-11-24 | SIM-036.2 (D61): per-org device type catalog (name, desk slot, optional image) replaces the fixed suggested list; devices match a type by name; unknown types draw as a placeholder. |
| 2026-11-20 | First draft from Ming's `/idea` brief: seatMGT rebuild on Next.js + mmlabs Identity + shared Postgres, deployed like tudocuatui. |
| 2026-11-20 | v0.8 (D45–D51): asset rules; style 2 + UI A; seats managed without the map, logic/API first; 32 px tiles; per-room map in v1, floor map v2; name tags on hover/focus; 32 px layered avatars. |
| 2026-11-20 | v0.7 (D41–D44): pixel-art tile-grid room view and editor (supersedes D20), avatars; OQ-40 assets open. |
| 2026-11-20 | v0.6 (D35–D40; D39 SIM-022 English copy follow-up, D40 English only in v1): UTC+7 for all orgs; English UI copy by default in copy files; suggested device types; audit kept indefinitely. |
| 2026-11-20 | v0.5 from Ming's answers (D25–D34): no Viewer; cannot-seat flag blocks; CSV export + layout PNG if feasible; audit screen for Admins; room code editable (unique in org, seat codes follow); seat numbers never reused; placed device must go to inventory before delete; seat takes occupant's group; Identity sign-in links + account picker; members are deactivated or removed from the org, never deleted. No open questions left. |
| 2026-11-20 | v0.4 from Ming's answers (D16–D24): member directory now + Identity members endpoint later; display name; confirm-replace on assign; Manager moves any device; free-form editor; requests in any room, self only, cancellable, in-app status; self-release in v1. |
| 2026-11-20 | v0.3 from Ming's answers (D9–D15): Super Admin creates orgs; invitations from simap; every member is an Identity org account; several orgs per account; no plan limits; role keys; highest tier wins. Added OQ-38, OQ-39. |
| 2026-11-20 | v0.2 from Ming's answers (D1–D8): multi-org service with Identity orgs (`org_mode = required`), admins appointed by mmlabs Super Admin; token in browser + route handlers; tudocuatui tooling (pg, SQL forward-only migrations, Vitest light unit tests); no data migration; `simap.mmlabs.online`. Added AUT-06, OQ-32–37; closed OQ-1/2/3/5/6/7/24/31. |
