# Backlog

States: BACKLOG → PLANNING → IN_PROGRESS → REVIEW → DONE → MERGED · plus REWORK, BLOCKED, ESCALATED.
**Row order is run order.** `/run` with no ID picks the first runnable row: every `Depends on` ticket is `MERGED`,
every `Needs Ming` item is ticked in `work/ming-todo.md`, and nobody holds a claim (S1 bugs first).
Gate `plan-approval` = the loop stops after PLAN until Ming approves (see `.claude/loop.config.md`).
This board is changed only on `main`; each ticket's `ticket.md` is the source of truth for its state.

| ID | Title | State | Priority | Size | Areas | Depends on | Gate | Attempts | Updated |
|---|---|---|---|---|---|---|---|---|---|
| SIM-001 | Scaffold the Next.js app, tooling and CI | MERGED | P0 | M | architecture, security | — | plan-approval | 1 | 2026-11-20 |
| SIM-002 | Database client, tudocuatui migrator and readiness | MERGED | P0 | M | db, security | SIM-001 | plan-approval | 0 | 2026-11-20 |
| SIM-003 | App shell and UI kit ported from seatMGT | MERGED | P1 | M | ui, ux | SIM-001 | none | 1 | 2026-11-20 |
| SIM-004 | Production image and tudocuatui-style deploy | MERGED | P1 | M | architecture, security | SIM-002 | plan-approval | 0 | 2026-11-20 |
| SIM-005 | Verify Identity tokens on the server and guard /api routes | MERGED | P0 | M | security, api, architecture | SIM-001 | plan-approval | 0 | 2026-11-20 |
| SIM-008 | v1 database schema | MERGED | P0 | M | db, security | SIM-002 | plan-approval | 0 | 2026-11-20 |
| SIM-023 | Harden org scope, guarded-routes test and dev-seed guard | MERGED | P0 | S | security | SIM-005, SIM-008 | plan-approval | 0 | 2026-11-20 |
| SIM-022 | Switch UI copy to English by default | MERGED | P1 | S | ui | SIM-003 | none | 1 | 2026-11-20 |
| SIM-006 | Browser sign-in with mmlabs Identity | MERGED | P0 | M | security, ui | SIM-003, SIM-005 | plan-approval | 0 | 2026-11-20 |
| SIM-010 | Rooms: CRUD, seat codes and room list | MERGED | P1 | M | api, ui, db | SIM-003, SIM-005, SIM-008 | none | 0 | 2026-11-20 |
| SIM-025 | Fix rooms API security findings (streamed body cap, delete lock order) | MERGED | P1 | S | security, api | SIM-010 | none | 0 | 2026-11-20 |
| SIM-026 | Run service SQL against Postgres in CI (DB integration tests) | MERGED | P1 | M | db, security | SIM-010 | none | 0 | 2026-11-20 |
| SIM-006.2 | Sign-in gate UI (AuthGate, sign-in screen, /sign-in) | MERGED | P0 | M | security, ui | SIM-006, SIM-022 | none | 0 | 2026-11-20 |
| SIM-010.2 | Rooms page UI: cards, occupancy ring, create/edit/delete dialogs | MERGED | P1 | M | ui | SIM-010, SIM-006.2, SIM-022 | none | 0 | 2026-11-20 |
| SIM-006.3 | Account pages: sign-up, verify email, forgot and reset password | MERGED | P1 | M | security, ui | SIM-006.2 | none | 0 | 2026-11-20 |
| SIM-007 | Org picker, org switcher and first-visit member profile | MERGED | P0 | M | api, ui, security | SIM-006.2, SIM-008 | plan-approval | 1 | 2026-11-20 |
| SIM-007.2 | Org entry: org list, picker, switcher and org_access_denied | MERGED | P0 | M | ui, security | SIM-006.2, SIM-006.3 | none | 0 | 2026-11-20 |
| SIM-007.3 | First-visit profile screen | MERGED | P0 | S | ui | SIM-007, SIM-007.2 | none | 0 | 2026-11-20 |
| SIM-028 | Signed-in local dev with a server-side dev token | MERGED | P1 | M | architecture, ui, security | SIM-006.2, SIM-007.2 | plan-approval | 0 | 2026-11-21 |
| SIM-028.1 | Browser dev-token mode (AuthGate skips Identity under pnpm dev) | MERGED | P1 | M | ui, security | SIM-028 | plan-approval | 3 | 2026-11-21 |
| SIM-029 | Guard dev scripts against the production DB and add dev:prod | MERGED | P1 | M | db, security | SIM-028 | plan-approval | 2 | 2026-11-21 |
| SIM-030 | Pin the dev:prod org for the running server | MERGED | P1 | S | security | SIM-029 | plan-approval | 1 | 2026-11-21 |
| SIM-031 | Pin the Identity issuer for pnpm dev:prod | MERGED | P1 | S | security | SIM-028.1 | none | 1 | 2026-11-21 |
| SIM-032 | One-command local start on production data | MERGED | P1 | M | security | SIM-031 | none | 4 | 2026-11-22 |
| SIM-009 | Invite people to an org | MERGED | P1 | M | security, ui, api | SIM-007 | none | 1 | 2026-11-22 |
| SIM-009.2 | Accept-invitation page | MERGED | P1 | M | security, ui | SIM-009 | none | 1 | 2026-11-22 |
| BUG-001 | `pnpm test:db` red on main after SIM-037.2 (devices uniqueness, CSV export columns) | MERGED | P0 | XS | db | — | none | 1 | 2026-11-25 |
| BUG-002 | Starting a transfer, return or extension always fails (orgQuery guard rejects the insert) | MERGED | P0 | XS | api, db | — | none | 0 | 2026-11-25 |
| SIM-034 | Run simap's GitHub Actions on the Mac self-hosted runner | MERGED | P1 | S | security, architecture | — | plan-approval | 2 | 2026-11-23 |
| SIM-011 | Members page, profile fields and deactivation | MERGED | P1 | M | api, ui, security | SIM-007 | plan-approval | 1 | 2026-11-22 |
| SIM-024 | Sprite atlas, manifest, placeholder art and map renderer | MERGED | P1 | M | ui, architecture | SIM-003 | none | 1 | 2026-11-21 |
| SIM-024.1 | Room map renderer, avatars, name tags and dev demo | MERGED | P1 | M | ui, architecture | SIM-024 | none | 2 | 2026-11-22 |
| SIM-012 | Seat list, add/delete seats, seat detail and occupancy | MERGED | P1 | L | api, ui | SIM-010, SIM-011 | none | 3 | 2026-11-22 |
| SIM-012.2 | Room detail page, seat table and seat panel | MERGED | P1 | M | ui | SIM-012 | none | 2 | 2026-11-22 |
| SIM-012.3 | Add and delete seats, release and role gating | MERGED | P1 | M | ui | SIM-012.2 | none | 3 | 2026-11-22 |
| SIM-012.5 | Room switcher in the app shell | MERGED | P1 | S | ui | SIM-012.2 | none | 1 | 2026-11-22 |
| SIM-012.4 | Member picker, assign, replace, remove and cannot-seat | MERGED | P1 | M | ui | SIM-012.3 | none | 1 | 2026-11-22 |
| SIM-012.6 | Remove occupant and set or clear cannot-seat | MERGED | P1 | S | ui | SIM-012.4 | none | 0 | 2026-11-22 |
| SIM-015.1 | Room layout tile-grid schema and validator | MERGED | P1 | M | db, api, security | SIM-010, SIM-012, SIM-024.1 | plan-approval | 1 | 2026-11-22 |
| SIM-015.4 | Default room layout and stored-layout resolver | MERGED | P1 | M | api, security | SIM-015.1 | none | 0 | 2026-11-22 |
| SIM-015.6 | Room layout read API | MERGED | P1 | M | api, security | SIM-015.4 | none | 1 | 2026-11-23 |
| SIM-015.3 | Read-only pixel room map on the room page | MERGED | P1 | M | ui, ux | SIM-015.6 | plan-approval | 0 | 2026-11-23 |
| SIM-015.5 | Save a room layout through the API | MERGED | P1 | M | api, security | SIM-015.6 | plan-approval | 0 | 2026-11-23 |
| SIM-015.2 | Tile-based layout editor (slice 1: editor core) | MERGED | P1 | M | ui, ux | SIM-015.3, SIM-015.5 | plan-approval | 0 | 2026-11-23 |
| SIM-015.7 | Layout editor UI and save of placement | MERGED | P1 | M | ui, ux | SIM-015.2 | plan-approval | 0 | 2026-11-23 |
| SIM-015.9 | Layout editor palette, tray placement and room resize | MERGED | P1 | M | ui, ux | SIM-015.7 | plan-approval | 0 | 2026-11-23 |
| SIM-015.10 | Layout editor drag, marquee and keyboard shortcuts | MERGED | P1 | M | ui, ux | SIM-015.7 | plan-approval | 0 | 2026-11-23 |
| SIM-015.8 | Layout editor desk add and delete | MERGED | P1 | S | ui | SIM-015.7, SIM-015.9 | plan-approval | 0 | 2026-11-23 |
| SIM-033 | Ship the bundled art package and the in-app Credits page | MERGED | P1 | S | ui, architecture | SIM-015.3 | plan-approval | 0 | 2026-11-25 |
| SIM-039.1 | Map item catalog: schema, per-org seed and read API | MERGED | P1 | M | db, api, security | — | plan-approval | 0 | 2026-11-25 |
| SIM-039.2 | Map item catalog admin API | MERGED | P1 | M | api, security | SIM-039.1 | plan-approval | 0 | 2026-11-25 |
| SIM-039.3 | Catalog footprints in the layout validator, resolver and save | MERGED | P1 | M | api, architecture | SIM-039.1 | plan-approval | 0 | 2026-11-25 |
| SIM-039.4 | Custom map item images per direction: upload, remove, serve | MERGED | P1 | M | api, security | SIM-039.1 | plan-approval | 1 | 2026-11-25 |
| SIM-039.5 | Editor palette and map rendering from the catalog | MERGED | P1 | M | ui | SIM-039.3, SIM-039.4 | plan-approval | 0 | 2026-11-25 |
| SIM-039.8 | Map rendering from the catalog: per-direction art and custom images | MERGED | P1 | M | ui | SIM-039.5 | plan-approval | 0 | 2026-11-25 |
| SIM-039.6 | "Map items" admin page | MERGED | P1 | M | ui, ux | SIM-039.2, SIM-039.4 | plan-approval | 0 | 2026-11-25 |
| SIM-039.9 | Map items page: art per direction | MERGED | P1 | M | ui, ux | SIM-039.6, SIM-039.8 | plan-approval | 1 | 2026-11-25 |
| SIM-039.10 | Map items art: atlas previews | MERGED | P2 | S | ui | SIM-039.9 | none | 0 | 2026-11-25 |
| SIM-039.7 | Device types: pick a bundled package sprite | MERGED | P2 | S | db, api, ui | SIM-039.9 | plan-approval | 1 | 2026-11-25 |
| SIM-040 | Show the release version in the UI and allow device type images up to 100 × 100 px | MERGED | P2 | M | ui, api, architecture | — | plan-approval | 1 | 2026-11-25 |
| SIM-041 | Add the 2dPig "Pixel Office" (CC0) pack as a second bundled art source | MERGED | P2 | S | ui | SIM-033 | none | 0 | 2026-11-26 |
| SIM-042 | New built-in map items from the unused Imersa props | MERGED | P2 | M | db, ui | SIM-041 | plan-approval | 1 | 2026-11-26 |
| SIM-049 | Wall clock and projector screen face only north or south | MERGED | P2 | S | ui, api | SIM-042 | none | 0 | 2026-11-26 |
| SIM-011.2 | Members page UI: list, edit and deactivate dialogs | MERGED | P1 | M | ui | SIM-011 | plan-approval | 1 | 2026-11-24 |
| SIM-013 | Devices: placement rules, read and placement API | MERGED | P1 | M | api | SIM-012 | plan-approval | 0 | 2026-11-23 |
| SIM-013.1 | Device create, edit and delete API | MERGED | P1 | S | api | SIM-013 | plan-approval | 0 | 2026-11-24 |
| SIM-013.2 | Devices page (read-only list and filter) | MERGED | P1 | M | ui, ux | SIM-013.1 | plan-approval | 0 | 2026-11-24 |
| SIM-013.3 | Device place, move and return dialog | MERGED | P1 | S | ui | SIM-013.2 | plan-approval | 0 | 2026-11-24 |
| SIM-013.4 | Device create and edit dialog | MERGED | P1 | S | ui | SIM-013.2 | plan-approval | 0 | 2026-11-24 |
| SIM-013.5 | Device delete dialog with Move to inventory | MERGED | P1 | S | ui | SIM-013.2 | plan-approval | 0 | 2026-11-24 |
| SIM-035 | Draw a seat's devices on its desk and keep other items off desks | MERGED | P1 | M | ui, api, security | SIM-015.8, SIM-013 | plan-approval | 0 | 2026-11-24 |
| SIM-036.1 | Google Drive image storage client (tudocuatui pattern) | MERGED | P2 | M | architecture, security | — | plan-approval | 0 | 2026-11-24 |
| SIM-036.2 | Device type catalog: schema and API | MERGED | P2 | M | db, api, security | SIM-035, SIM-036.1 | plan-approval | 0 | 2026-11-24 |
| SIM-036.5 | Device type image upload, remove and serve | MERGED | P2 | M | api, security | SIM-036.2, SIM-036.1 | plan-approval | 1 | 2026-11-25 |
| SIM-036.3 | Device types admin page | MERGED | P2 | M | ui, ux | SIM-036.2, SIM-036.5 | none | 0 | 2026-11-25 |
| SIM-036.6 | Device type images in the admin page | MERGED | P2 | M | ui, ux | SIM-036.3 | none | 0 | 2026-11-25 |
| SIM-036.4 | Draw catalog device images and slots on the map | MERGED | P2 | S | ui | SIM-036.2, SIM-036.5 | none | 0 | 2026-11-25 |
| SIM-037.1 | Device lifecycle schema and unowned devices | MERGED | P1 | M | db, api, security | — | plan-approval | 1 | 2026-11-25 |
| SIM-037.2 | Assign from org inventory and new device fields | MERGED | P1 | M | api, ui | SIM-037.1 | plan-approval | 0 | 2026-11-25 |
| SIM-037.7 | Devices UI: assign dialog, note/expiry edit and new device fields | MERGED | P1 | M | ui, ux | SIM-037.2 | plan-approval | 0 | 2026-11-25 |
| SIM-037.3 | Transfer a device with recipient confirmation | MERGED | P1 | M | api, ui, security | SIM-037.2 | plan-approval | 0 | 2026-11-25 |
| SIM-037.8 | Devices UI: transfer dialog and pending transfer (sender side) | MERGED | P1 | M | ui, ux | SIM-037.3 | plan-approval | 0 | 2026-11-25 |
| SIM-037.9 | Devices UI: incoming transfers and nav badge | MERGED | P1 | M | ui, ux | SIM-037.8 | plan-approval | 0 | 2026-11-25 |
| SIM-037.4 | Return a device to the org inventory with Admin confirmation | MERGED | P1 | M | api, ui, security | SIM-037.3 | plan-approval | 0 | 2026-11-25 |
| SIM-037.10 | Devices UI: return dialog, pending returns and Admin take-back | MERGED | P1 | M | ui, ux | SIM-037.4 | plan-approval | 0 | 2026-11-25 |
| SIM-037.5 | Overdue badge, reminder and extension request | MERGED | P2 | S | api, ui | SIM-037.2, SIM-037.3 | none | 1 | 2026-11-25 |
| SIM-037.11 | Devices UI: overdue chip and filter, owner banner, extension requests | MERGED | P2 | M | ui, ux | SIM-037.5 | none | 1 | 2026-11-25 |
| SIM-037.12 | Devices UI: pending extensions for Manager+ | MERGED | P2 | S | ui | SIM-037.11 | none | 0 | 2026-11-25 |
| SIM-037.6 | Device detail page with history | MERGED | P2 | M | ui, api, ux | SIM-037.4, SIM-037.5 | none | 0 | 2026-11-25 |
| SIM-037.13 | Device detail page: viewer actions | MERGED | P2 | M | ui, ux | SIM-037.6 | none | 0 | 2026-11-25 |
| SIM-014 | Seat requests: state machine and write API | MERGED | P1 | M | api | SIM-012 | plan-approval | 1 | 2026-11-24 |
| SIM-014.1 | Requests read API and decided badge | MERGED | P1 | S | api | SIM-014 | plan-approval | 0 | 2026-11-24 |
| SIM-014.2 | Approvals page UI | MERGED | P1 | M | ui, ux | SIM-014.1 | plan-approval | 0 | 2026-11-24 |
| SIM-014.4 | Approvals: Approve and Reject dialogs | MERGED | P1 | M | ui, ux | SIM-014.2 | plan-approval | 0 | 2026-11-24 |
| SIM-014.3 | Request a seat, My requests and nav badge | MERGED | P1 | M | ui, ux | SIM-014.1 | plan-approval | 0 | 2026-11-24 |
| SIM-016 | Groups, projects and seat tags | MERGED | P2 | S | api, ui | SIM-012 | none | 0 | 2026-11-24 |
| SIM-016.2 | Groups and Projects management page | MERGED | P2 | M | ui | SIM-016 | none | 0 | 2026-11-24 |
| SIM-016.3 | Tag and untag a seat from the seat detail | MERGED | P2 | S | ui, api | SIM-016 | none | 0 | 2026-11-24 |
| SIM-019 | Audit-log screen for org admins | MERGED | P2 | S | api, ui | SIM-010 | none | 0 | 2026-11-20 |
| SIM-019.2 | Audit-log page UI for org admins | MERGED | P2 | S | ui | SIM-019, SIM-006.2, SIM-022 | none | 0 | 2026-11-20 |
| SIM-017 | Dashboard and search | MERGED | P2 | M | api, ui | SIM-013, SIM-014 | none | 0 | 2026-11-24 |
| SIM-017.2 | Search API, diacritics-insensitive | MERGED | P2 | M | api | SIM-017 | none | 0 | 2026-11-24 |
| SIM-017.3 | Search page UI | MERGED | P2 | M | ui | SIM-017.2 | none | 0 | 2026-11-24 |
| SIM-018 | CSV export | MERGED | P2 | S | api, ui | SIM-017 | none | 0 | 2026-11-24 |
| SIM-027 | Security headers, CSP and apiFetch hardening before go-live | MERGED | P1 | M | security, architecture | SIM-006.2 | plan-approval | 0 | 2026-11-20 |
| SIM-038 | Sync the deploy-simap draft with the deployment repo (Drive secrets) | MERGED | P2 | XS | security | — | plan-approval | 0 | 2026-11-25 |
| SIM-021 | Go-live checklist and first production deploy | MERGED | P1 | S | architecture, security | SIM-004, SIM-009, SIM-015.2, SIM-016, SIM-017, SIM-018, SIM-019.2, SIM-027 | plan-approval | 2 | 2026-11-26 |
| SIM-021.1 | Record the production flow run and file bugs | MERGED | P1 | XS | architecture | SIM-021 | none | 0 | 2026-11-26 |
| SIM-020 | Sync members from Identity and remove from org | MERGED | P3 | M | api, security | SIM-011 | plan-approval | 0 | 2026-12-01 |
| SIM-020.1 | Remove a member from the org (Admin) with the D34 release | MERGED | P3 | M | api, security, ui | SIM-020 | plan-approval | 0 | 2026-12-02 |
| BUG-003 | devices.db test violates device_handoffs_decided_check (return flags test) | MERGED | P1 | XS | db | — | none | 0 | 2026-11-26 |
| BUG-004 | manage.db deactivate test expects the old audit meta (no cancelledHandoffs) | MERGED | P1 | XS | db | — | none | 0 | 2026-11-26 |
| BUG-005 | map-items list order differs between Postgres collation and the test's JS sort | MERGED | P1 | XS | db, api | — | none | 0 | 2026-11-26 |
| BUG-006 | CI `image` job always fails at `compose config` on the self-hosted runner (false positive on /Users/mingming) | MERGED | P1 | XS | security | — | none | 0 | 2026-11-26 |
| SIM-043 | Let an app-wide simap admin access every org | MERGED | P2 | M | security, api, architecture | — | plan-approval | 1 | 2026-11-26 |
| SIM-043.1 | Super-admin org picker badge and 429 Retry-After (D86 client contract) | MERGED | P2 | S | ui, api | SIM-043 | none | 0 | 2026-11-27 |
| SIM-044 | Restrict User device visibility and add a "my devices" API | MERGED | P1 | M | api, architecture, security | — | plan-approval | 1 | 2026-11-26 |
| SIM-044.1 | Limit device data in seat, member and layout responses for Users | MERGED | P1 | M | api, architecture, security | SIM-044 | plan-approval | 0 | 2026-11-26 |
| SIM-045 | My Portal part 1: My seat, My devices, display name | MERGED | P2 | M | ui, ux | SIM-044 | none | 1 | 2026-11-26 |
| SIM-045.1 | My Portal: My seat tab | MERGED | P2 | S | ui | SIM-045 | none | 0 | 2026-11-26 |
| SIM-046 | Profile photo upload | MERGED | P3 | M | api, db, ui, security | SIM-045 | plan-approval | 0 | 2026-11-26 |
| SIM-046.1 | Profile photo in the Profile tab and the shell avatar | MERGED | P3 | M | ui | SIM-046, SIM-045.1 | none | 0 | 2026-11-26 |
| SIM-046.2 | Profile photos in member lists, member card and seat panel | MERGED | P3 | M | ui, api | SIM-046, SIM-044.1 | none | 0 | 2026-11-26 |
| SIM-047 | Pixel character customisation | MERGED | P3 | M | db, api, ui, ux | SIM-045 | plan-approval | 0 | 2026-11-26 |
| SIM-047.1 | Pixel character picker in the Profile tab | MERGED | P3 | M | ui | SIM-047, SIM-045.1 | none | 0 | 2026-11-26 |
| SIM-048 | A User places devices only on seats they occupy | MERGED | P2 | S | api, security | — | none | 0 | 2026-11-26 |
| SIM-050 | Hide other members' email from Users | MERGED | P2 | S | api, security | — | none | 0 | 2026-11-26 |
| SIM-051 | Answer 404 for write actions on a device a User does not hold | MERGED | P2 | S | api, security | — | none | 0 | 2026-11-26 |
| SIM-052 | Send only the catalog device type to Users on the room map | MERGED | P2 | S | api, ui, security | — | none | 0 | 2026-11-26 |
| SIM-053 | My Portal and device dialog polish (SIM-045, SIM-045.1, SIM-048 follow-ups) | MERGED | P3 | S | ui | — | none | 0 | 2026-11-26 |
| SIM-054 | Move "My requests" into My Portal → My seat | MERGED | P2 | S | ui, ux | SIM-045.1 | none | 0 | 2026-11-26 |
| SIM-055 | Give the sign-in screens a game-style look | MERGED | P2 | M | ui, ux | — | none | 0 | 2026-11-26 |
| SIM-056 | Crop and resize the profile photo in the browser before upload | MERGED | P2 | M | ui, ux | SIM-046.1 | none | 1 | 2026-11-26 |
| SIM-057 | Check-in room view and home page per role | MERGED | P0 | M | ui, ux | — | none | 0 | 2026-11-26 |
| SIM-058 | Presence record and check-in, check-out and move-seat API | MERGED | P1 | M | db, api, architecture, security | — | plan-approval | 0 | 2026-11-26 |
| SIM-059 | Pixel check-in popup | MERGED | P1 | M | ui, ux | SIM-057, SIM-058 | plan-approval | 0 | 2026-11-26 |
| SIM-060 | Present and away on the map, name tags, open desk tags, "Who's here" and polling | MERGED | P1 | M | ui, api | SIM-057, SIM-058 | plan-approval | 0 | 2026-11-26 |
| SIM-061 | Simple walk-in and walk-out | MERGED | P1 | M | ui | SIM-060 | plan-approval | 1 | 2026-11-26 |
| SIM-061.1 | Typing idle animation for present characters | MERGED | P1 | S | ui | SIM-061 | plan-approval | 0 | 2026-11-27 |
| SIM-062 | Multi-direction walking avatar frames | MERGED | P2 | M | ui | SIM-061 | none | 0 | 2026-11-26 |
| SIM-063 | Third-party check-in provider: REST pull adapter and mock | MERGED | P2 | M | architecture, api, security | SIM-058 | plan-approval | 1 | 2026-11-27 |
| SIM-064 | Layout editor warning for unreachable chairs | MERGED | P2 | S | ui, ux | SIM-061 | none | 0 | 2026-11-27 |
| SIM-065 | Choose GitHub-hosted or macbook runner for simap workflows | MERGED | P2 | S | architecture, security | — | plan-approval | 1 | 2026-11-26 |
| SIM-066 | Redesign My Portal → Profile layout and the portal tab bar | MERGED | P2 | M | ui, ux | — | none | 0 | 2026-11-26 |
| SIM-066.1 | Pixel character card polish (stage, Front/Back toggle, hairstyle cards) | MERGED | P2 | S | ui, ux | SIM-066 | none | 0 | 2026-11-27 |
| SIM-067 | Redesign My Portal → My seat layout (seat cards and My requests list) | MERGED | P2 | M | ui, ux | SIM-066 | none | 0 | 2026-11-26 |
| SIM-068 | Redesign the sign-in page as a "small world" landing (Ming's mockup) | MERGED | P2 | M | ui, ux, security | — | none | 0 | 2026-11-26 |
| SIM-068.1 | Four pixel rooms, paths and notes around the sign-in card | MERGED | P2 | M | ui, ux | SIM-068 | none | 0 | 2026-11-26 |
| SIM-069 | Redesign My Portal → My devices layout (summary tiles and device table) | MERGED | P2 | M | ui, ux | SIM-066 | none | 0 | 2026-11-26 |
| SIM-070 | Redesign the Map items page and merge item edit and art into one Item editor | MERGED | P2 | M | ui, ux | — | none | 0 | 2026-11-27 |
| SIM-070.1 | Map items page header, stats bar, group tabs, search and card grid | MERGED | P2 | M | ui, ux | SIM-070 | none | 0 | 2026-11-27 |
| SIM-071 | Restyle the whole app to the Simap design tokens | MERGED | P2 | L | ui, ux, architecture | — | plan-approval | 2 | 2026-11-29 |
| SIM-072 | Check-in page: sidebar layout, stepper zoom defaulting to 1x, slower walk, "Home" nav label | MERGED | P2 | M | ui, ux | — | none | 1 | 2026-11-30 |
| SIM-073 | Room detail: "Seats" and "Map" tabs, map loads only when its tab opens | MERGED | P2 | S | ui, ux | — | none | 1 | 2026-11-30 |
| SIM-074 | Search the "Add items" palette in the room layout editor | MERGED | P2 | S | ui, ux | — | none | 0 | 2026-11-30 |
| SIM-075 | Choose a room's floor in the layout editor | MERGED | P2 | S | ui, ux | — | none | 0 | 2026-11-30 |
| SIM-076 | Ctrl + mouse wheel (and trackpad pinch) zooms the room maps | MERGED | P2 | S | ui, ux | SIM-072, SIM-073, SIM-075 | none | 0 | 2026-11-30 |
| SIM-077 | Drag with the mouse to pan the room maps | MERGED | P2 | S | ui, ux | SIM-076 | none | 1 | 2026-11-30 |
| SIM-078 | Zoom the room maps in 0.1 steps instead of fixed 1x–4x levels | MERGED | P2 | M | ui, ux, architecture | SIM-077 | none | 0 | 2026-11-30 |
| SIM-080 | Check-in map opens at per-map fit-to-screen zoom (D91) | MERGED | P2 | M | ui, ux | SIM-078 | none | 0 | 2026-12-01 |
| SIM-081 | Room chat DB and API: migration, post and list (rate limit, retention) | MERGED | P2 | L | db, api, security | — | plan-approval | 0 | 2026-12-01 |
| SIM-081.2 | Room chat API: delete, deletion reporting, mark read, unread count | MERGED | P2 | M | api, security | SIM-081 | none | 1 | 2026-12-01 |
| SIM-082 | Room chat panel on the check-in view (tabs, list, polling, unread) | MERGED | P2 | M | ui, ux | SIM-081.2 | none | 1 | 2026-12-01 |
| SIM-082.1 | Room chat composer and delete on the check-in view | MERGED | P2 | M | ui, ux | SIM-082 | none | 0 | 2026-12-01 |
| SIM-085 | Chat panel UI refresh: one-row composer, Unsend on hover, "Online" tab | MERGED | P2 | M | ui, ux | SIM-082.1 | none | 0 | 2026-12-01 |
| SIM-086 | Collapsible app nav sidebar (icons-only rail) | MERGED | P2 | S | ui, ux | — | none | 2 | 2026-12-01 |
| SIM-084 | Realtime room updates over SSE with Postgres LISTEN/NOTIFY | MERGED | P2 | L | architecture, api, db, ui, security | SIM-082 | plan-approval | 0 | 2026-12-01 |
| SIM-083 | Chat speech bubbles on the room map | MERGED | P3 | S | ui, ux | SIM-082 | none | 0 | 2026-12-01 |
| SIM-079.1 | Report a problem from inside the app | MERGED | P2 | M | ui, ux, api, security | — | none | 1 | 2026-11-30 |
| SIM-079.3 | Attach images to a problem report | MERGED | P2 | S | ui, ux, api | SIM-079.1 | none | 0 | 2026-11-30 |
| BUG-009 | Sending a problem report always fails with 422 (request body does not match org-admin-api) | MERGED | P0 | S | ui, api | — | plan-approval | 0 | 2026-12-01 |
| SIM-079.4 | "Report this problem" on error screens | MERGED | P2 | S | ui, ux | SIM-079.1 | none | 0 | 2026-12-01 |
| BUG-007 | Collapsed nav rail pushes the icons out of the rail (state-layer overrides absolute / sr-only) | MERGED | P1 | XS | ui | — | plan-approval | 0 | 2026-12-01 |
| BUG-008 | Tab bar shows its own vertical scrollbar (1 px overflow from the tabs' -mb-px) | MERGED | P2 | XS | ui | — | none | 0 | 2026-12-01 |
| SIM-087 | Admin temporarily disables a room (hide from Users, release all seats) | MERGED | P2 | L | architecture, db, api, ui, security | — | plan-approval | 2 | 2026-12-02 |
| SIM-088 | Group room chat messages by author and show member photos as chat avatars | MERGED | P2 | M | ui, ux, api | SIM-085 | none | 0 | 2026-12-02 |
| SIM-100 | Emoji picker in the room chat composer | MERGED | P3 | S | ui, ux | — | none | 1 | 2026-12-02 |
| SIM-101 | Mention members in room chat with @name | MERGED | P3 | M | ui, ux, api, db | — | plan-approval | 1 | 2026-12-02 |
| SIM-101.2 | @ autocomplete in the room chat composer | MERGED | P3 | M | ui, ux, api | SIM-101 | none | 0 | 2026-12-02 |
| SIM-102.1 | Web Push for chat mentions: subscriptions, VAPID config and sending | MERGED | P3 | M | db, api, security | SIM-101 | plan-approval | 0 | 2026-12-02 |
| SIM-102.2 | Web Push for chat mentions: service worker, opt-in and click to open the room | MERGED | P3 | M | ui, ux, security | SIM-102.1 | plan-approval | 1 | 2026-12-03 |
| SIM-102.3 | Web Push for chat mentions: suppress when the room's chat is visible, one-time chat hint | MERGED | P3 | M | ui, ux | SIM-102.2 | none | 1 | 2026-12-03 |
| SIM-103 | Show the unread chat count in the browser tab title | MERGED | P3 | S | ui, ux | — | none | 1 | 2026-12-02 |
| SIM-129 | Red dot badge on the favicon when something is unread (Messenger-style tab) | MERGED | P3 | M | api, ui, ux | SIM-103 | none | 0 | 2026-12-03 |
| BUG-010 | `pnpm test:db` red on main: two chat.db tests still assume the pre-D100 chat rules | MERGED | P1 | XS | db | — | plan-approval | 0 | 2026-12-02 |
| BUG-011 | Map item card's edit button is not pinned to the art's bottom-right corner (state-layer overrides absolute) | MERGED | P2 | XS | ui | — | none | 0 | 2026-12-02 |
| SIM-104 | Seat set model and default "Standard" set per org | MERGED | P2 | M | architecture, db, security | — | plan-approval | 1 | 2026-12-03 |
| SIM-113 | Hide Rooms from the User nav and redirect User room links to check-in | MERGED | P2 | S | ui | — | none | 1 | 2026-12-03 |
| SIM-114 | Check-in view: `?room=`/`?seat=` links, every open room, Check in only where the member has a seat | MERGED | P2 | S | ui, ux | — | none | 1 | 2026-12-03 |
| SIM-115 | Check-in seat panel: request and cancel in place, "Manage seat" for Manager+ | MERGED | P2 | M | ui, ux | SIM-114 | none | 1 | 2026-12-03 |
| SIM-116 | Request-a-seat card and browse view for members with no seat; My Portal and search links to the check-in map | MERGED | P2 | S | ui, ux | SIM-114 | none | 2 | 2026-12-03 |
| SIM-117 | Remove the Map tab from the room detail; Manager room pages hide Admin controls | MERGED | P2 | S | ui | SIM-115, SIM-116 | none | 2 | 2026-12-03 |
| SIM-118 | Deep link to a room and seat for a member who has not checked in today | MERGED | P2 | S | ui, ux | SIM-114 | none | 1 | 2026-12-03 |
| SIM-093 | Notifications: table, API and seat events (in-app notification centre, part 1) | MERGED | P2 | M | architecture, db, api, security | — | plan-approval | 0 | 2026-12-03 |
| SIM-093.4 | Notifications: member SSE stream (`GET /api/me/events`) | MERGED | P2 | M | api, security | SIM-093 | none | 0 | 2026-12-03 |
| SIM-093.2 | Notifications bell in the app shell: unread count, list, mark read | MERGED | P2 | M | ui, ux | SIM-093, SIM-093.4 | none | 0 | 2026-12-03 |
| SIM-130 | Bell notification when a member is mentioned in room chat | MERGED | P2 | M | db, api, ui, security | SIM-101, SIM-093.2, SIM-129 | plan-approval | 1 | 2026-12-03 |
| SIM-093.3 | Notifications for device handoffs and Manager+ pending work | MERGED | P2 | M | api, security | SIM-093 | none | 0 | 2026-12-03 |
| SIM-093.6 | Notifications: Manager+ work waiting (members.tier snapshot, D126/D127) | MERGED | P2 | M | db, api, security | SIM-093.3 | plan-approval | 0 | 2026-12-03 |
| SIM-093.5 | Notifications bell: live updates over the member SSE stream | MERGED | P2 | M | ui, api | SIM-093.2 | none | 1 | 2026-12-03 |
| SIM-122 | Realtime streams: per-caller stream cap and backpressure | MERGED | P2 | S | api, security | SIM-093.4 | none | 0 | 2026-12-03 |
| SIM-123 | Seat deletion: tell requesters when their pending request is dropped | MERGED | P3 | S | api, security | SIM-093 | none | 1 | 2026-12-03 |
| SIM-124 | Room deletion: lock the pending requests it drops (race with reject/cancel) | MERGED | P3 | XS | api, security | SIM-123 | none | 0 | 2026-12-03 |
| SIM-105 | Layout rules and placement take desk and chair from the seat's set | MERGED | P2 | M | architecture, api | SIM-104 | none | 1 | 2026-12-03 |
| SIM-106 | Seat sets API for Admins | MERGED | P2 | M | api, security | SIM-104 | none | 1 | 2026-12-03 |
| SIM-107 | Seat sets section on the Map items page | MERGED | P2 | M | ui, ux | SIM-106 | none | 1 | 2026-12-03 |
| SIM-108 | Place seats by seat set in the layout editor | MERGED | P2 | M | ui, api | SIM-105, SIM-106 | none | 1 | 2026-12-03 |
| SIM-109 | Draw desk-only and chair-only seats on the room map | MERGED | P2 | S | ui | SIM-105 | none | 1 | 2026-12-03 |
| SIM-126 | Bulk import devices from CSV: template, parse, dry run and apply API | MERGED | P1 | M | api, db, security | — | plan-approval | 0 | 2026-12-03 |
| SIM-126.1 | Confirm device CSV import: transaction, audit, notification | MERGED | P1 | M | api, db, security | SIM-126 | plan-approval | 0 | 2026-12-03 |
| SIM-126.2 | Import devices UI: template download, upload, preview with errors and warnings, confirm | MERGED | P1 | M | ui, ux | SIM-126.1 | plan-approval | 0 | 2026-12-03 |
| SIM-127 | Notify the member on a manual device assign (DEV-07) | MERGED | P2 | S | api | SIM-126.1 | none | 0 | 2026-12-03 |
| SIM-128 | Bulk device actions API: assign, take back, delete, export selected | MERGED | P2 | M | api, security | SIM-127 | none | 0 | 2026-12-03 |
| SIM-128.1 | Devices page: select many devices and run bulk actions | MERGED | P2 | M | ui, ux | SIM-128 | none | 0 | 2026-12-03 |
| SIM-134 | Bulk device actions API for the holder: return, transfer, place / move / unplace | MERGED | P2 | M | api, security | SIM-128 | none | 1 | 2026-12-06 |
| SIM-134.1 | My Portal → My devices: select many devices and run bulk actions | MERGED | P2 | M | ui, ux | SIM-134 | none | 1 | 2026-12-06 |
| SIM-131 | Check-in view: drag to resize the side panel against the map | MERGED | P2 | S | ui, ux | — | none | 0 | 2026-12-03 |
| GAME-025 | Walk grid: free tiles and sit targets | MERGED | P1 | S | architecture | — | none | 1 | 2026-12-07 |
| GAME-026 | Sittable `chair.public` catalog item and sofa sit spots | MERGED | P1 | M | db, ui, architecture | GAME-025 | plan-approval | 1 | 2026-12-07 |
| GAME-027 | Check-in map input model for free movement | MERGED | P1 | M | ui, ux | GAME-025 | none | 1 | 2026-12-07 |
| GAME-028 | Own character movement controller | MERGED | P1 | M | ui, architecture | GAME-025, GAME-027 | none | 2 | 2026-12-07 |
| GAME-029 | Depth-sorted character drawing with furniture | MERGED | P1 | M | ui, architecture | GAME-028 | none | 1 | 2026-12-07 |
| GAME-030 | Ephemeral room position API | MERGED | P1 | M | api, security, architecture | GAME-025 | none | 2 | 2026-12-07 |
| GAME-031 | `positions` room signal | MERGED | P1 | S | api, architecture, security | GAME-030 | none | 0 | 2026-12-07 |
| GAME-032 | Other members' characters: drawing and sync | MERGED | P1 | M | ui, architecture | GAME-029, GAME-031 | none | 2 | 2026-12-07 |
| GAME-033 | Sit spot occupancy: one sitter per spot | MERGED | P1 | S | api, ui | GAME-026, GAME-030, GAME-032 | none | 0 | 2026-12-07 |
| GAME-034 | Away-from-seat look: empty chair with monitor on; tag and bubble follow the character | MERGED | P1 | M | ui, ux | GAME-029, GAME-032 | none | 0 | 2026-12-08 |
| GAME-035 | Positions re-sync hardening: multi-tab own position and walk-out from the current position | MERGED | P1 | M | ui, architecture | GAME-032, GAME-033 | none | 1 | 2026-12-08 |
| SIM-121 | Seat sets DB hardening: the default set cannot be deleted or un-defaulted, and the seed never re-creates it | MERGED | P2 | S | db, security | SIM-106 | plan-approval | 0 | 2026-12-08 |
| SIM-150 | Seat sets seed: concurrent first members of a new org must not fail | MERGED | P2 | S | db, security | SIM-121 | plan-approval | 2 | 2026-12-08 |
| SIM-110 | Presence at desk-only and chair-only seats | MERGED | P2 | M | ui, ux | SIM-109 | none | 1 | 2026-12-03 |
| SIM-111 | Per-set art per direction for a seat set's desk and chair (slice 1: storage, image API, DTO) | MERGED | P3 | M | ui, api, db, security | SIM-107 | plan-approval | 1 | 2026-12-03 |
| SIM-112 | Switch a placed seat to another seat set in the editor | MERGED | P3 | M | ui, api | SIM-108 | none | 1 | 2026-12-03 |
| SIM-111.2 | Seat set Art dialog on the Map items page | MERGED | P3 | M | ui | SIM-111 | none | 0 | 2026-12-08 |
| SIM-111.3 | Maps draw a seat set's own art before the item's art | MERGED | P3 | M | ui, api | SIM-111, SIM-110 | none | 0 | 2026-12-08 |
| SIM-097 | Only Admins can deactivate or reactivate an Admin | MERGED | P2 | S | api, security | — | none | 1 | 2026-12-08 |
| SIM-119.1 | AI settings: encrypted per-org provider key, keyring rotation and Settings → AI page | MERGED | P3 | M | db, api, ui, security | — | plan-approval | 0 | 2026-12-03 |
| SIM-119.2 | AI provider adapters for Claude and Gemini, model listing and test connection | MERGED | P3 | M | architecture, api, security | SIM-119.1 | plan-approval | 0 | 2026-12-03 |
| SIM-119.2b | AI settings routes for model listing and test connection, plus the Settings → AI model picker | MERGED | P3 | M | api, ui, security | SIM-119.1, SIM-119.2 | plan-approval | 0 | 2026-12-11 |
| SIM-119.3 | AI layout plan schema, compiler and repair loop (pure lib) | MERGED | P3 | M | architecture | SIM-105 | plan-approval | 0 | 2026-12-03 |
| SIM-119.3b | AI layout compiler and repair step (pure lib) | MERGED | P3 | M | architecture | SIM-119.3 | plan-approval | 0 | 2026-12-11 |
| SIM-119.4 | AI layout runs: prompt check, size suggestion and layout generation route handlers | MERGED | P3 | M | db, api, security | SIM-119.1, SIM-119.2, SIM-119.3 | plan-approval | 0 | 2026-12-03 |
| SIM-119.4c | AI layout size confirm route (PUT size, D116) | MERGED | P3 | S | api, security | SIM-119.4 | plan-approval | 0 | 2026-12-11 |
| SIM-119.4b | AI layout generate route with repair loop, deadline and degrade-to-last-compile | MERGED | P3 | M | api, security | SIM-119.4, SIM-119.3b | plan-approval | 0 | 2026-12-11 |
| SIM-119.5 | Layout editor: "Generate with AI" two-step dialog with draft and "Another option" | MERGED | P3 | M | ui, ux | SIM-119.4b, SIM-119.4c | none | 0 | 2026-12-03 |
| SIM-119.5b | Layout editor "Generate with AI" dialog UI, run hook and toolbar wiring | MERGED | P3 | M | ui, ux | SIM-119.5 | none | 0 | 2026-12-11 |
| SIM-205 | Per-org limits on AI calls (models, test, size, generate) | MERGED | P2 | M | api, security | SIM-119.5b | plan-approval | 1 | 2026-12-13 |
| SIM-206 | Record `lease_lost` when an AI generate run loses its lease | MERGED | P3 | S | api | SIM-119.4b | none | 0 | 2026-12-11 |
| SIM-207 | Record `lease_lost` when the round-0 fallback renew fails | MERGED | P3 | S | api | SIM-206 | none | 0 | 2026-12-11 |
| SIM-208 | AI dialog says "size saved, could not refresh" when the room reload fails | MERGED | P3 | S | ui, ux | BUG-028 | none | 0 | 2026-12-11 |
| SIM-209 | DB test fixture emails that cannot match search terms by chance | MERGED | P3 | S | db | BUG-029 | none | 0 | 2026-12-11 |
| SIM-210 | `pnpm test:db` accepts test file arguments | MERGED | P3 | S | db | — | none | 0 | 2026-12-11 |
| SIM-211 | AI dialog reload after a saved size: own test for the token check, and a manual "Reload room" that fails | MERGED | P3 | S | ui | SIM-208 | none | 0 | 2026-12-12 |
| SIM-212 | Own test for the token check in the AI dialog's manual reload (runReload) | MERGED | P3 | XS | ui | SIM-211 | none | 1 | 2026-12-12 |
| BUG-028 | AI dialog stays stuck on "Saving size" when the room reload after a saved size fails | MERGED | P3 | S | ui, ux | — | none | 0 | 2026-12-11 |
| SIM-119.6 | Room plan image storage and API (LAY-08 phase 2) | MERGED | P3 | M | db, api, security | SIM-119.5b | plan-approval | 1 | 2026-12-13 |
| SIM-119.6b | Plan image background in the layout editor | MERGED | P3 | M | ui, ux | SIM-119.6 | none | 1 | 2026-12-14 |
| SIM-119.6c | Image input in the AI provider adapters | MERGED | P3 | S | api, security | SIM-119.5b | none | 1 | 2026-12-13 |
| SIM-119.6d | Plan image in AI layout steps 0–2 (server) | MERGED | P3 | M | db, api, security | SIM-119.6, SIM-119.6c | plan-approval | 1 | 2026-12-14 |
| SIM-119.6e | Plan image option in the Generate with AI dialog | MERGED | P3 | S | ui | SIM-119.6b, SIM-119.6d | none | 2 | 2026-12-13 |
| SIM-119.7 | New-room suggestion from a floor plan (server) | MERGED | P3 | M | api, security, architecture | SIM-119.6d | plan-approval | 2 | 2026-12-14 |
| SIM-119.7b | Create a room from a floor plan in one transaction (server) | MERGED | P3 | M | api, security | SIM-119.7, SIM-119.6 | plan-approval | 1 | 2026-12-14 |
| SIM-119.7c | "New room from floor plan" dialog on Rooms | MERGED | P3 | M | ui, ux | SIM-119.7b, SIM-119.6e | none | 1 | 2026-12-14 |
| SIM-140.4 | Map items: create and duplicate API for new item kinds | BACKLOG | P2 | M | api, security | SIM-140.3 | none | 0 | 2026-12-06 |
| SIM-140.5 | Map items page: New item and Duplicate | BACKLOG | P2 | M | ui, ux | SIM-140.4 | none | 0 | 2026-12-06 |
| SIM-140.6 | AI layout (LAY-08) offers Admin-created items | MERGED | P3 | S | architecture | SIM-140.3, SIM-119.3, SIM-119.4 | none | 1 | 2026-12-13 |
| SIM-079.2 | Report a problem from the sign-in screens | BACKLOG | P2 | S | ui, ux, api, security | SIM-079.1 | plan-approval | 0 | 2026-11-30 |
| SIM-116b | Export a room's layout as a PNG from the check-in map | MERGED | P3 | S | ui | SIM-116 | none | 2 | 2026-12-07 |
| SIM-089 | Presence status on the map (busy, in a meeting, at lunch) | MERGED | P3 | M | ui, ux, api, db | — | plan-approval | 0 | 2026-12-08 |
| SIM-090 | Emote reactions over characters on the room map | MERGED | P3 | M | ui, ux, api | — | none | 1 | 2026-12-08 |
| SIM-151 | Check-in map action row: emote and status dropdowns | MERGED | P2 | S | ui, ux | — | none | 2 | 2026-12-08 |
| SIM-152 | New presence statuses with a coloured status pill on the name tag | MERGED | P2 | M | ui, ux, db, api | SIM-151 | plan-approval | 1 | 2026-12-08 |
| SIM-090.2 | Wave animation for the `wave` emote | MERGED | P3 | M | ui, ux | SIM-090 | none | 1 | 2026-12-11 |
| SIM-090.3 | Wave animation for seated characters | MERGED | P3 | M | ui, ux | SIM-090.2 | none | 1 | 2026-12-12 |
| SIM-091 | Find a colleague on the room map | MERGED | P3 | S | ui, ux | — | none | 2 | 2026-12-08 |
| SIM-099 | Playwright end-to-end smoke suite in CI | BACKLOG | P3 | M | architecture | — | none | 0 | 2026-12-02 |
| SIM-094 | Bulk import rooms and seats from CSV: parse, dry run and apply API | MERGED | P3 | M | api, security | — | none | 1 | 2026-12-13 |
| SIM-094.2 | Import rooms page: template download, upload, preview with row errors, confirm | MERGED | P3 | M | ui, ux | SIM-094 | none | 1 | 2026-12-03 |
| SIM-120 | Write per-seat `seat.*` audit rows on every seat-changing path | MERGED | P3 | M | api, security | — | none | 1 | 2026-12-13 |
| SIM-098 | Seat-usage history API rebuilt from the audit log | MERGED | P3 | M | architecture, api, db | SIM-120 | none | 1 | 2026-12-03 |
| SIM-098.2 | Dashboard seat-usage trend chart for Manager+ | MERGED | P3 | M | ui, ux | SIM-098 | none | 2 | 2026-12-03 |
| BUG-012 | A long display name of very wide glyphs breaks the Members list row and avatar | MERGED | P2 | S | ui, ux | — | none | 0 | 2026-12-03 |
| SIM-132 | Simplify the chat emoji picker to one emoji grid (no search, no tabs) | MERGED | P3 | S | ui, ux | SIM-100 | none | 1 | 2026-12-04 |
| GAME-001 | Character renderer core: layers, head anchors, palette remap, mirroring, fallback | MERGED | P2 | M | architecture, ui | — | none | 1 | 2026-12-03 |
| GAME-002 | Animation states on the map: stand, sit in 4 directions, 4-frame walk, type, blink | MERGED | P2 | M | ui, ux | GAME-001 | none | 1 | 2026-12-03 |
| GAME-003 | Character template sheets and art tooling (derive, palette, contact sheet) | MERGED | P2 | M | architecture | GAME-001 | none | 1 | 2026-12-03 |
| GAME-004 | Furniture palette pass | MERGED | P2 | M | ui | — | none | 2 | 2026-12-03 |
| GAME-005 | Import the MetroCity base: body, head recut, hair, outfits, shadow | MERGED | P2 | M | ui | GAME-003 | none | 1 | 2026-12-03 |
| GAME-006 | Draw sit and type frames | MERGED | P2 | M | ui, ux | GAME-005, GAME-002 | none | 2 | 2026-12-03 |
| GAME-007 | Draw heads, blink and hair styles | MERGED | P2 | M | ui, ux | GAME-005 | none | 1 | 2026-12-03 |
| GAME-008 | New character head off the map | MERGED | P2 | S | ui | GAME-007 | none | 2 | 2026-12-03 |
| GAME-009 | Furniture states and ambient animation | MERGED | P3 | M | architecture, ui | GAME-004 | none | 1 | 2026-12-03 |
| GAME-010 | UTC+7 time-of-day light tint | MERGED | P3 | S | ui, ux | GAME-009 | none | 1 | 2026-12-03 |
| GAME-011 | sit↔stand transition | MERGED | P3 | S | ui | GAME-006 | none | 1 | 2026-12-04 |
| GAME-012 | Camera easing | MERGED | P3 | S | ui, ux | — | none | 1 | 2026-12-04 |
| GAME-013 | Character options model and seed | MERGED | P3 | M | db, security | GAME-007 | plan-approval | 1 | 2026-12-04 |
| GAME-014 | Character options API | MERGED | P3 | M | api, security | GAME-013 | none | 1 | 2026-12-04 |
| GAME-015 | Characters page: Colours and Hair styles | MERGED | P3 | M | ui, ux | GAME-014 | none | 2 | 2026-12-04 |
| GAME-016 | Starter wardrobe art | MERGED | P3 | M | ui | GAME-007 | none | 1 | 2026-12-04 |
| GAME-017 | Wardrobe items model and API | MERGED | P3 | M | db, api, security | GAME-013, GAME-016 | plan-approval | 1 | 2026-12-04 |
| GAME-018 | Member look from org options | MERGED | P3 | M | api, ui, ux | GAME-014, GAME-017 | none | 1 | 2026-12-04 |
| GAME-019 | Characters page: Items section | MERGED | P3 | S | ui | GAME-015, GAME-017 | none | 2 | 2026-12-04 |
| GAME-020 | Contract migration: drop the index look (slice 1: copy + stop using pixel_look) | MERGED | P3 | M | db | GAME-018 | plan-approval | 1 | 2026-12-05 |
| GAME-020.1 | Drop members.pixel_look | BACKLOG | P3 | S | db | GAME-020, M-G5 | plan-approval | 0 | 2026-12-05 |
| GAME-036 | Tolerate unknown wardrobe slots and look keys | MERGED | P2 | S | api, architecture | — | none | 1 | 2026-12-16 |
| GAME-037 | Pet slot: widen the wardrobe slot check and seed 4 starter pets | MERGED | P2 | M | db, security, architecture | GAME-036, M-G7 | plan-approval | 1 | 2026-12-16 |
| GAME-038 | Draw the 4 starter pets | MERGED | P2 | M | ui | — | none | 2 | 2026-12-16 |
| GAME-039 | Equip a pet: look key, shop unlock and picker Pet section | MERGED | P2 | M | api, ui, ux, security | GAME-037, GAME-038 | none | 1 | 2026-12-16 |
| GAME-040 | Pets at rest on the room maps: beside the chair, sleep and zzz | MERGED | P2 | M | ui, ux, architecture | GAME-039 | none | 0 | 2026-12-16 |
| GAME-041 | Pets follow their owner on the check-in map | MERGED | P2 | M | ui, architecture | GAME-040 | none | 0 | 2026-12-16 |
| GAME-041.1 | Pets at rest away from the seat | MERGED | P2 | M | ui, architecture | GAME-041 | none | 0 | 2026-12-17 |
| GAME-042 | Hearts when someone clicks a pet | MERGED | P3 | S | ui, ux | GAME-041 | none | 2 | 2026-12-16 |
| GAME-043 | Admin-uploaded pets | MERGED | P3 | M | api, ui, ux, security | GAME-038, GAME-039 | none | 0 | 2026-12-16 |
| GAME-044 | Draw the Butterfly, Snake and Snowman pets | MERGED | P2 | M | ui | — | none | 0 | 2026-12-17 |
| GAME-045 | Seed the Butterfly, Snake and Snowman pets for every org | MERGED | P2 | M | db, security | GAME-044 | plan-approval | 0 | 2026-12-17 |
| GAME-046 | Make the Butterfly pet fly in circles above its owner's head | MERGED | P2 | M | ui, ux | GAME-044, GAME-045 | none | 0 | 2026-12-17 |
| GAME-047 | Draw the Chibi boy pet | MERGED | P2 | M | ui | — | none | 1 | 2026-12-17 |
| GAME-049 | Draw the Coat boy pet | MERGED | P2 | M | ui | GAME-047 | none | 0 | 2026-12-17 |
| GAME-048 | Seed the Chibi boy and Coat boy pets for every org | MERGED | P2 | S | db, security | GAME-047, GAME-049 | plan-approval | 0 | 2026-12-17 |
| GAME-050 | Draw the White snake pet | MERGED | P2 | S | ui | — | none | 0 | 2026-12-18 |
| GAME-051 | Seed the White snake pet for every org | MERGED | P2 | S | db, security | GAME-050 | plan-approval | 0 | 2026-12-18 |
| GAME-052 | Draw the Chibi girl pet | MERGED | P2 | M | ui | — | none | 0 | 2026-12-23 |
| GAME-053 | Seed the Chibi girl, Dress girl and Suit boy pets for every org | MERGED | P2 | S | db, security | GAME-052, GAME-054 | plan-approval | 0 | 2026-12-23 |
| GAME-054 | Draw the Dress girl and Suit boy pets | MERGED | P2 | M | ui | GAME-052 | none | 0 | 2026-12-23 |
| GAME-055 | Draw six new pets (three critters, three humans) | MERGED | P2 | M | ui | GAME-054 | none | 0 | 2026-12-23 |
| GAME-056 | Seed the Dino, Bell cat, Bear kid, Kung fu kid, Detective kid and Magician pets for every org | MERGED | P2 | S | db, security | GAME-055 | plan-approval | 0 | 2026-12-23 |
| GAME-021 | Wardrobe slot templates and sheet validator | MERGED | P3 | S | architecture, ui | GAME-003, GAME-017 | none | 2 | 2026-12-05 |
| GAME-022 | Wardrobe upload API | MERGED | P3 | M | db, api, security | GAME-021 | plan-approval | 1 | 2026-12-05 |
| GAME-022.1 | Wardrobe sheet replace API | MERGED | P3 | S | api, security | GAME-022 | none | 1 | 2026-12-05 |
| GAME-023 | Admin wardrobe upload UI | MERGED | P3 | M | ui, ux | GAME-022 | none | 2 | 2026-12-05 |
| GAME-023.1 | Wardrobe upload: worn preview | MERGED | P3 | M | ui | GAME-023 | none | 1 | 2026-12-06 |
| GAME-023.2 | Wardrobe upload: preview uploaded items in the Items list | MERGED | P3 | M | ui | GAME-023.1 | none | 0 | 2026-12-06 |
| GAME-024 | Draw uploaded wardrobe items on maps and in the member picker | MERGED | P3 | M | ui, architecture | GAME-023.2 | none | 0 | 2026-12-06 |
| BUG-013 | /checkin on desktop scrolls the whole page (chat sr-only spans stretch `main`) | MERGED | P1 | S | ui, ux | — | plan-approval | 1 | 2026-12-07 |
| BUG-014 | "My seat" tint shows as separate teal boxes, one per desk tile | MERGED | P2 | S | ui | — | none | 0 | 2026-12-06 |
| BUG-015 | Check-in map: some names fall back to a dot (hover only); tags not above the character's head | MERGED | P1 | M | ui, ux | — | plan-approval | 1 | 2026-12-06 |
| BUG-016 | Devices on a desk spill off the tabletop and overlap (n/e/w desks, non-standard desk art) | MERGED | P2 | M | ui, architecture | — | none | 2 | 2026-12-06 |
| BUG-017 | Uploaded device type images are drawn at a fixed 24 px and overflow small slots | MERGED | P2 | S | ui | BUG-016 | none | 0 | 2026-12-06 |
| SIM-135 | More built-in floors: pastel colours and Christmas / New Year 2027 themes | MERGED | P2 | M | db, ui | — | plan-approval | 0 | 2026-12-06 |
| BUG-018 | Check-in map: away seats show always-visible grey name tags; only present characters should | MERGED | P2 | S | ui, ux | BUG-015 | none | 0 | 2026-12-06 |
| BUG-019 | "My seat" teal fill should be a faint teal outline (~20 % opacity), no fill | MERGED | P2 | XS | ui | — | none | 0 | 2026-12-06 |
| SIM-136 | Store the org season and serve it through the API | MERGED | P1 | M | db, api, security | — | plan-approval | 0 | 2026-12-06 |
| SIM-137 | Season colour framework and the Christmas palette | MERGED | P1 | M | architecture, ui | SIM-136 | plan-approval | 0 | 2026-12-07 |
| SIM-138 | Configurations nav group for Admin settings pages | MERGED | P1 | M | ui, ux | — | plan-approval | 0 | 2026-12-07 |
| SIM-139 | Configurations → Theme page to set the org season | MERGED | P1 | S | ui, ux | SIM-136, SIM-137, SIM-138 | plan-approval | 0 | 2026-12-07 |
| BUG-020 | release.yml `release-log` job runs on `ubuntu-latest`, not the D84 runner expression (CI red on main) | MERGED | P0 | XS | architecture | — | plan-approval | 0 | 2026-12-07 |
| SIM-140.1 | Catalog-driven item spec for the validator, layout read and walk grid (no behaviour change) | MERGED | P2 | M | architecture | — | none | 0 | 2026-12-07 |
| SIM-141 | Store the season effects per org and serve them via the API | MERGED | P1 | M | db, api, security | — | plan-approval | 0 | 2026-12-07 |
| SIM-142 | Season effects on the device and the Theme page switches | MERGED | P1 | M | ui, ux, architecture | SIM-141 | none | 1 | 2026-12-07 |
| SIM-143 | Snowfall overlay | MERGED | P1 | M | ui, ux, architecture | SIM-142 | none | 2 | 2026-12-07 |
| SIM-144 | Christmas stocking cursor | MERGED | P1 | S | ui, ux | SIM-142 | none | 1 | 2026-12-07 |
| SIM-140.2 | Catalog-driven item spec for the renderer and the layout editor (no behaviour change) | MERGED | P2 | M | architecture, ui | SIM-140.1 | none | 0 | 2026-12-07 |
| SIM-140.3 | Map items: expand migration and read/render support for Admin-created rows | MERGED | P2 | M | db, architecture | SIM-140.2 | plan-approval | 1 | 2026-12-07 |
| SIM-153 | Music schema: tracks, jukebox playlists, lounge mark and the jukebox catalog row | MERGED | P3 | M | db, security, architecture | — | plan-approval | 1 | 2026-12-08 |
| SIM-154 | Music library API: upload, list, rename, hide and serve audio | MERGED | P3 | M | api, security | SIM-153 | none | 1 | 2026-12-08 |
| SIM-162 | Music audio GET: streaming Drive path with ETag | MERGED | P3 | M | api, security | SIM-154 | none | 1 | 2026-12-08 |
| SIM-155 | Configurations → Music library page | MERGED | P3 | M | ui, ux | SIM-154 | none | 1 | 2026-12-08 |
| SIM-163 | Music library page: rename, hide and show tracks | MERGED | P3 | S | ui, ux | SIM-155 | none | 1 | 2026-12-08 |
| SIM-156 | Jukebox fixture on the map and in the layout editor | MERGED | P3 | S | ui, architecture | SIM-153 | none | 1 | 2026-12-08 |
| SIM-157 | Jukebox playback state, playlist API and the music room signal | MERGED | P3 | M | api, architecture, security | SIM-153, SIM-154, SIM-162 | none | 1 | 2026-12-08 |
| SIM-164 | Jukebox playlist edit API: add, remove, reorder (audited) | MERGED | P3 | M | api, security | SIM-157 | none | 1 | 2026-12-08 |
| SIM-158 | Listening client: map mute button, opt-in, synced offset and distance falloff | MERGED | P3 | M | ui, architecture | SIM-157, SIM-162 | none | 2 | 2026-12-08 |
| SIM-165 | Listening: distance falloff from the jukebox (Web Audio gain) | MERGED | P3 | M | ui, architecture | SIM-158 | none | 1 | 2026-12-09 |
| SIM-167 | Listening: volume slider replaces the mute button (0 = off) | MERGED | P3 | M | ui, ux | SIM-165 | none | 1 | 2026-12-09 |
| SIM-159 | Music panel: now playing, Admin controls and playlist editor | MERGED | P3 | M | ui, ux | SIM-157, SIM-158, SIM-164 | none | 1 | 2026-12-08 |
| SIM-160 | Music lounge: room setting and FIFO queue API | MERGED | P3 | M | api, security, architecture | SIM-157 | none | 1 | 2026-12-08 |
| SIM-161 | Lounge queue panel and check-in-only listening | MERGED | P3 | M | ui, ux | SIM-160, SIM-158 | none | 1 | 2026-12-08 |
| SIM-166 | Music lounge: Admin toggle in the room edit dialog | MERGED | P3 | S | api, ui, security | SIM-160 | none | 2 | 2026-12-08 |
| SIM-145 | Points ledger and settings schema | MERGED | P2 | M | db, security, architecture | — | plan-approval | 0 | 2026-12-09 |
| SIM-146 | Points core API: switch, settings, balance, history, grants and reversals | MERGED | P2 | M | api, security | SIM-145 | plan-approval | 0 | 2026-12-09 |
| SIM-147 | Points auto rules: early check-in, on-time return, profile complete | MERGED | P2 | M | api, db | SIM-146 | none | 0 | 2026-12-09 |
| SIM-148 | Configurations → Points settings page | MERGED | P2 | S | ui, ux | SIM-146 | none | 0 | 2026-12-09 |
| SIM-149 | My Portal Points tab and grant dialog | MERGED | P2 | M | ui, ux | SIM-146 | none | 1 | 2026-12-09 |
| SIM-168 | Missions schema: missions and mission claims | MERGED | P2 | S | db, security | SIM-145 | plan-approval | 1 | 2026-12-10 |
| SIM-169 | Missions API: create, edit, close, claim, withdraw and bulk decide | MERGED | P2 | M | api, security | SIM-168, SIM-146 | none | 1 | 2026-12-10 |
| SIM-170 | Missions page: list, Done and withdraw, create and edit, bulk claim decisions | MERGED | P2 | M | ui, ux | SIM-169, SIM-149 | none | 2 | 2026-12-10 |
| SIM-188 | Notify the claimant when their mission claim is approved or rejected | MERGED | P2 | S | db, api, security | SIM-169, SIM-170 | plan-approval | 0 | 2026-12-10 |
| SIM-171 | Kudos schema and API: send Thanks with budget and pair limit | MERGED | P3 | M | db, api, security | SIM-146 | plan-approval | 0 | 2026-12-09 |
| SIM-172 | Thanks dialog from member card, Online card, seat detail and chat | MERGED | P3 | M | ui, ux | SIM-171, SIM-149 | none | 0 | 2026-12-09 |
| SIM-173 | Monthly ranking: top 10 earned this month and own rank | MERGED | P3 | M | api, ui, security | SIM-146, SIM-149, SIM-170 | none | 0 | 2026-12-09 |
| SIM-174 | Points tab: own total across all my orgs (browser-side) | MERGED | P3 | S | ui, architecture, security | SIM-149 | none | 1 | 2026-12-09 |
| SIM-175 | Wardrobe shop schema and Admin price API | MERGED | P3 | M | db, api, security | SIM-145 | plan-approval | 0 | 2026-12-09 |
| SIM-176 | Wardrobe unlock API and priced-item enforcement on looks | MERGED | P3 | M | api, security | SIM-175, SIM-146 | none | 1 | 2026-12-10 |
| SIM-177 | Wardrobe shop UI: Admin price field and Unlock in the character picker | MERGED | P3 | M | ui, ux | SIM-176, SIM-149 | none | 2 | 2026-12-10 |
| SIM-193 | Unlock expected-price guard (409 price_changed) | MERGED | P3 | S | api, ui, security | SIM-176, SIM-177 | none | 2 | 2026-12-13 |
| SIM-182 | Raise the per-file music upload limit to 15 MB | MERGED | P3 | XS | api | — | none | 0 | 2026-12-10 |
| SIM-183 | Music schema: track delete tombstone | MERGED | P3 | S | db, security | SIM-153 | plan-approval | 0 | 2026-12-10 |
| SIM-184 | Music track delete API (Admin and own upload) | MERGED | P3 | M | api, security, architecture | SIM-183 | none | 0 | 2026-12-10 |
| SIM-185 | Lounge member MP3 upload API | MERGED | P3 | M | api, security | SIM-183, SIM-182 | none | 0 | 2026-12-10 |
| SIM-186 | Music page: Delete, uploader column and member-upload filter | MERGED | P3 | S | ui, ux | SIM-184, SIM-185 | none | 0 | 2026-12-10 |
| SIM-187 | Lounge panel: Upload MP3, uploader and time, Delete my upload | MERGED | P3 | M | ui, ux | SIM-184, SIM-185 | none | 1 | 2026-12-10 |
| SIM-187.1 | Lounge panel: Upload MP3 form | MERGED | P3 | M | ui, ux | SIM-187 | none | 0 | 2026-12-10 |
| SIM-189 | Pixel cookie icon | MERGED | P3 | S | ui | — | none | 0 | 2026-12-10 |
| SIM-190 | Rename Points to Cookies in UI copy and notifications | MERGED | P3 | M | ui, ux | SIM-177, SIM-189 | none | 1 | 2026-12-10 |
| SIM-191 | First check-in rule: schema and API | MERGED | P3 | M | db, api, security | — | plan-approval | 0 | 2026-12-10 |
| SIM-192 | First check-in rule: settings and history UI | MERGED | P3 | S | ui | SIM-191, SIM-190 | none | 1 | 2026-12-10 |
| SIM-194 | Music costs schema: ledger sources, price settings and earned filters | MERGED | P3 | M | db, security, architecture | SIM-191 | plan-approval | 0 | 2026-12-10 |
| SIM-195 | Lounge charge on add and upload | MERGED | P3 | M | api, security, architecture | SIM-194 | none | 0 | 2026-12-10 |
| SIM-196 | Lounge member skip and refunds | MERGED | P3 | M | api, security, architecture | SIM-195 | none | 0 | 2026-12-10 |
| SIM-196.1 | Lounge refunds on drop paths and day end | MERGED | P3 | M | api, architecture | SIM-196 | none | 2 | 2026-12-11 |
| SIM-197 | Configurations → Cookies: music prices | MERGED | P3 | S | api, ui, security | SIM-194 | none | 0 | 2026-12-10 |
| SIM-198 | Lounge panel: prices, balance and Skip | MERGED | P3 | M | ui, ux | SIM-196, SIM-197 | none | 0 | 2026-12-10 |
| BUG-021 | "Back to my seat" sits under the chat beside Check out; "Export PNG" should be "Capture" | MERGED | P2 | S | ui, ux | — | none | 0 | 2026-12-08 |
| BUG-022 | Character position resets to the seat on reload and when the tab is hidden | MERGED | P2 | M | ui, architecture | — | none | 1 | 2026-12-08 |
| SIM-178 | Decor items: rug, wall picture, new plants and a coffee machine | MERGED | P2 | M | db, security | — | plan-approval | 1 | 2026-12-09 |
| SIM-179 | Announcements schema and API: publish, withdraw, read current, close | MERGED | P2 | M | db, api, security | — | plan-approval | 1 | 2026-12-09 |
| SIM-179.1 | Announcements routes and the `/api/me` announcement field | MERGED | P2 | M | api, security | SIM-179 | none | 1 | 2026-12-10 |
| SIM-180 | What's new banner in the shell and help-button entry | MERGED | P2 | M | ui, ux | SIM-179.1 | none | 1 | 2026-12-10 |
| SIM-181 | Configurations → Announcements page | MERGED | P2 | M | ui, ux | SIM-179.1 | none | 1 | 2026-12-10 |
| BUG-023 | Admin announcement shows as a top banner strip, not a popup dialog | MERGED | P2 | M | ui, ux | — | none | 2 | 2026-12-10 |
| BUG-024 | Header does not show the member's cookie balance | MERGED | P2 | S | ui, ux | — | none | 2 | 2026-12-10 |
| BUG-025 | Check-in "Online" list rows look cluttered: uneven widths, wrapping seat codes, redundant status | MERGED | P2 | S | ui, ux | — | none | 1 | 2026-12-10 |
| SIM-199 | Cookie rules page | MERGED | P3 | M | ui, ux | SIM-196.1 | none | 1 | 2026-12-11 |
| SIM-200 | Cookie rules entry points | MERGED | P3 | S | ui, ux | SIM-199 | none | 1 | 2026-12-11 |
| SIM-201 | Cookie celebration pop-up | MERGED | P3 | M | ui, ux | SIM-190, BUG-023, BUG-024 | none | 1 | 2026-12-11 |
| BUG-026 | Cookie celebration pop-up does not open when a cookie notification arrives | MERGED | P1 | S | ui, ux | SIM-201 | plan-approval | 0 | 2026-12-11 |
| SIM-202 | Chat images: schema migration | MERGED | P3 | S | db | — | plan-approval | 1 | 2026-12-11 |
| SIM-203 | Chat images: validation, post and serve API | MERGED | P3 | M | api, security | SIM-202 | none | 1 | 2026-12-11 |
| SIM-204 | Chat images: paste and drag-and-drop in the composer, image messages in chat | MERGED | P3 | M | ui, ux | SIM-203 | none | 1 | 2026-12-11 |
| BUG-027 | Chat image message overflows the chat column and covers the avatar time | MERGED | P1 | S | ui, ux | SIM-204 | none | 0 | 2026-12-11 |
| BUG-029 | Two DB tests fail intermittently (layout audit order, members visibility) | MERGED | P2 | S | db | — | none | 0 | 2026-12-11 |
| BUG-030 | seat-set-art DB test can time out and hang the pool under load | MERGED | P2 | S | db | — | none | 0 | 2026-12-12 |
| BUG-031 | EXPLAIN test in ranking.db.test.ts fails when Postgres picks another plan | MERGED | P2 | S | db | — | none | 2 | 2026-12-12 |
| BUG-032 | Music lounge modal too narrow (rows wrap to 5–6 lines), no queue search | MERGED | P2 | S | ui, ux | — | none | 0 | 2026-12-16 |
| BUG-033 | Map name-tag presence dot colours wrong (online should be green, away grey) | MERGED | P1 | XS | ui | — | plan-approval | 0 | 2026-12-16 |
| BUG-034 | Layout editor palette: decoration items have no preview image (only seats do) | MERGED | P2 | XS | ui | — | none | 0 | 2026-12-16 |
| BUG-035 | SiLoteri kiosk: Buy area can stay hidden after check-in near the kiosk; buying pose skipped after a walk | MERGED | P2 | S | ui | — | none | 1 | 2026-12-16 |
| SIM-213 | Cookie limits per week (pair limit, Manager budget) and no min/max on limit settings | MERGED | P2 | M | db, api, ui | — | plan-approval | 1 | 2026-12-16 |
| SIM-214 | SiLoteri schema: settings, draws, tickets, ledger sources, kiosk seed | MERGED | P2 | M | db, architecture, security | SIM-213 | plan-approval | 3 | 2026-12-16 |
| SIM-215 | SiLoteri draw engine: settle on request, split, ceiling, commit-reveal | MERGED | P2 | M | architecture, api, security | SIM-214 | none | 1 | 2026-12-16 |
| SIM-216 | Configurations → Gaming page with the SiLoteri section (GAM-01) | MERGED | P2 | M | api, ui, ux | SIM-215 | none | 1 | 2026-12-16 |
| SIM-217 | Buy SiLoteri tickets at the kiosk (GAM-03) | MERGED | P2 | M | api, security | SIM-215 | none | 2 | 2026-12-16 |
| SIM-218 | Layout: one SiLoteri kiosk per org (LAY-07) | MERGED | P2 | S | api, ui | SIM-214 | none | 1 | 2026-12-16 |
| SIM-219 | SiLoteri panel at the kiosk and read-only section in My Portal (GAM-05) | MERGED | P2 | M | ui, ux | SIM-217, SIM-218 | none | 1 | 2026-12-16 |
| SIM-219.2 | SiLoteri read-only card in My Portal → Cookies (GAM-05) | MERGED | P2 | S | ui, ux | SIM-219 | none | 1 | 2026-12-16 |
| SIM-220 | SiLoteri kiosk art and the draw moment on the map (GAM-04) | MERGED | P3 | M | ui, ux | SIM-219 | none | 1 | 2026-12-16 |
| SIM-220.2 | SiLoteri winner moment on the map and the buying pose (GAM-04) | MERGED | P3 | S | ui, ux | SIM-220 | none | 1 | 2026-12-16 |
| SIM-221 | SiLoteri results: notifications, celebration, history labels, rules row (GAM-06) | MERGED | P2 | S | ui, api | SIM-215 | none | 1 | 2026-12-16 |
| SIM-222 | Lightbulb button on the check-in map: lights off shows an animated fake package-install terminal | MERGED | P2 | S | ui, ux | — | none | 1 | 2026-12-16 |
| SIM-223 | SiLoteri Buy button on top of the kiosk and a Vietlott-style Buy sheet (GAM-04, GAM-05) | MERGED | P2 | M | ui, ux | SIM-219, SIM-220.2, BUG-035 | none | 1 | 2026-12-16 |
| SIM-223.1 | Tidy the SiLoteri kiosk info panel layout (GAM-05) | MERGED | P2 | S | ui, ux | SIM-223 | none | 1 | 2026-12-16 |
| SIM-224 | SiLoteri kiosk as big as the whiteboard, jackpot and countdown on a large LED (GAM-04) | MERGED | P2 | M | ui, ux, db, art | SIM-223.1 | plan-approval | 1 | 2026-12-17 |
| BUG-036 | "What's new" office scene loads office.png without the atlas version (stale props after a repack) | MERGED | P3 | XS | ui | — | none | 1 | 2026-12-17 |
| SIM-225 | Redesign the My Portal Profile tab to match Ming's mockup (POR-04–06, PTS-09, SHL-05) | MERGED | P2 | L | ui, ux, architecture | — | none | 3 | 2026-12-17 |
| SIM-226 | Lobby expand migration: rooms.lobby and presence.room_id (PRE-16) | MERGED | P1 | S | db, security | — | plan-approval | 1 | 2026-12-17 |
| SIM-227 | Presence reads the room from presence.room_id (PRE-16) | MERGED | P1 | M | db, architecture | SIM-226 | plan-approval | 1 | 2026-12-17 |
| SIM-228 | Lobby API: check in without a seat, move room, lobby flag (PRE-16) | MERGED | P1 | M | api, db, security | SIM-227 | plan-approval | 1 | 2026-12-17 |
| SIM-228.2 | Lobby API part 2: move room, provider lobby fallback, kiosk spawn fallback (PRE-16) | MERGED | P1 | M | api, db, security | SIM-228 | plan-approval | 1 | 2026-12-17 |
| SIM-229.1 | Lobby on the map: characters keyed by member, Online and find a colleague (PRE-16) | MERGED | P1 | M | ui, architecture | SIM-228.2 | plan-approval | 0 | 2026-12-17 |
| SIM-229.3 | Lobby on the map: door spawn, walk-in/out, lobby controls (PRE-16) | MERGED | P1 | M | ui, architecture | SIM-229.1 | plan-approval | 1 | 2026-12-17 |
| SIM-229.2 | Lobby entry points: cards, switcher, room edit, editor, dashboard (PRE-16) | MERGED | P1 | M | ui, ux | SIM-229.1 | plan-approval | 0 | 2026-12-17 |
| SIM-230 | Lobby contract migration: presence.room_id not null, drop the trigger (PRE-16) | MERGED | P2 | S | db | SIM-228 | plan-approval | 0 | 2026-12-17 |
| SIM-248 | Pets follow lobby members on the map (PRE-16) | MERGED | P2 | M | ui, architecture | — | none | 1 | 2026-12-17 |
| SIM-249 | Draw the wave pose for lobby characters (PRE-16, PRE-11) | MERGED | P2 | S | ui | — | none | 0 | 2026-12-30 |
| SIM-248.1 | Lobby door walks carry the pet to and from its rest tile (FU-1 of SIM-248) | MERGED | P2 | S | ui | SIM-248 | none | 0 | 2026-12-17 |
| BUG-039 | A character's name tag is clipped at the map's left or right edge | MERGED | P2 | S | ui | — | none | 0 | 2026-12-23 |
| BUG-040 | /dev/roommap returns 500: RoomMap needs an ApiFetchProvider | MERGED | P2 | XS | ui | — | none | 0 | 2026-12-29 |
| BUG-041 | Find a colleague shows only an error when one room or lobby read fails | MERGED | P2 | XS | ui | — | none | 0 | 2026-12-29 |
| SIM-231 | Show manual grants to their recipient as given by the system (D217) | MERGED | P2 | S | ui, api, security | — | none | 2 | 2026-12-17 |
| SIM-232 | Bulk cookie grant API for Admins (PTS-15) | MERGED | P2 | M | api, db, security | SIM-231 | none | 1 | 2026-12-17 |
| SIM-233 | Members page selection and bulk grant dialog (PTS-15) | MERGED | P2 | M | ui, ux | SIM-232 | none | 1 | 2026-12-17 |
| SIM-234 | SiLoteri any-order schema: draw match rule, 2-digit prize, ticket digit set (GAM-01–03) | MERGED | P2 | M | db, architecture, security | — | plan-approval | 0 | 2026-12-17 |
| SIM-235 | SiLoteri buy rules for digit sets: one ticket per set, 80 per member (GAM-03) | MERGED | P2 | S | api, db, security | SIM-234 | none | 0 | 2026-12-17 |
| SIM-236 | SiLoteri any-order settlement and 2-digit prize; new draws open as any-order (GAM-02, GAM-06) | MERGED | P2 | M | api, architecture, security | SIM-234, SIM-235 | none | 0 | 2026-12-17 |
| SIM-237 | Gaming settings: SiLoteri 2-digit prize with payout hint (GAM-01) | MERGED | P2 | S | api, ui | SIM-234 | none | 0 | 2026-12-17 |
| SIM-238 | SiLoteri UI for any-order matching and the 2-digit prize (GAM-04–06) | MERGED | P2 | M | ui, ux | SIM-236, SIM-237 | none | 0 | 2026-12-17 |
| SIM-243 | SiLoteri interval in minutes and schedule anchor: expand migration (GAM-01, GAM-02) | MERGED | P2 | S | db, security | — | plan-approval | 0 | 2026-12-17 |
| SIM-244 | SiLoteri schedule counted from enabling; 10 s sales close under 10 minutes (GAM-02) | MERGED | P2 | M | api, architecture, security | SIM-243 | none | 0 | 2026-12-17 |
| SIM-245 | Gaming settings: SiLoteri draw interval as hours + minutes (GAM-01, PTS-13) | MERGED | P2 | S | api, ui | SIM-244 | none | 0 | 2026-12-17 |
| SIM-246 | SiLoteri kiosk and panel at short intervals (GAM-04, GAM-05) | MERGED | P3 | S | ui, ux | SIM-244 | none | 0 | 2026-12-17 |
| SIM-247 | Drop lottery_settings.draw_interval_hours: contract migration (GAM-02) | MERGED | P3 | S | db, api | SIM-245 | plan-approval | 0 | 2026-12-17 |
| SIM-239 | Bulk email invite on the Members page | MERGED | P1 | M | ui, api, security | — | plan-approval | 1 | 2026-12-17 |
| SIM-240 | Join links admin: create, list, revoke and see who joined | BACKLOG | P1 | M | ui, api, security | M-223 | plan-approval | 0 | 2026-12-17 |
| SIM-241 | /join page: join an org with a link or a code | BACKLOG | P1 | M | ui, ux, security | SIM-240, M-223 | plan-approval | 0 | 2026-12-17 |
| SIM-242 | Verified email domains and auto-join as User | BACKLOG | P2 | M | ui, api, security | SIM-240, M-223 | none | 0 | 2026-12-17 |
| BUG-037 | Bulk invite drops a bare address that shares a chunk with an `<address>` | MERGED | P1 | XS | ui | — | none | 1 | 2026-12-17 |
| BUG-038 | Bulk invite can wait up to a day on one Identity 429 | MERGED | P1 | XS | ui | — | none | 1 | 2026-12-17 |
| BUG-042 | Chat retention DB tests fail now and then | MERGED | P2 | XS | db | — | none | 0 | 2026-12-29 |
| SIM-250 | Christmas decor items: big tree, snowman, Santa and Snow Queen | MERGED | P2 | M | db, ui, security | M-249 | plan-approval | 1 | 2026-12-17 |
| BUG-043 | Hair styles 2, 3 and 5 face east while the avatar walks west | MERGED | P2 | S | ui | — | none | 1 | 2026-12-17 |
| BUG-044 | A lobby member can spawn in a closed pocket and then cannot walk anywhere | MERGED | P1 | S | ui | — | plan-approval | 0 | 2026-12-23 |
| SIM-251 | Replace the monthly ranking with three boards: richest, top earners and top spenders of the week | MERGED | P2 | M | api, db, ui | — | none | 2 | 2026-12-18 |
| SIM-252 | Vertical sofa on the room map (LAY-07, PRE-09) | MERGED | P2 | M | ui | M-250 | plan-approval | 1 | 2026-12-18 |
| BUG-045 | A member sitting on the top tile of a vertical sofa is hidden behind the sofa | MERGED | P2 | S | ui | SIM-252 | none | 1 | 2026-12-18 |
| SIM-253 | Keep SiLoteri ticket digits in the order the member picked (GAM-03, OQ-303) | MERGED | P2 | M | db, api, ui, security | — | plan-approval | 1 | 2026-12-18 |
| SIM-254 | Tết season entry and palette (SHL-07) | MERGED | P1 | S | ui | — | plan-approval | 1 | 2026-12-18 |
| SIM-255 | Tết decor items and floors for the room map (LAY-07 Tết decor) | MERGED | P1 | M | db, ui, security | — | plan-approval | 0 | 2026-12-23 |
| SIM-256 | Falling blossoms effect for the Tết season (SHL-07) | MERGED | P1 | M | ui | SIM-254 | plan-approval | 1 | 2026-12-18 |
| SIM-257 | Tết season cursor (SHL-07) | MERGED | P1 | S | ui | SIM-254 | plan-approval | 2 | 2026-12-21 |
| SIM-258 | Cookie gifts: schema, service, API and boards (PTS-16) | MERGED | P2 | M | db, api, security | — | plan-approval | 1 | 2026-12-21 |
| SIM-259 | Gift cookies dialog and entry points (PTS-16) | MERGED | P2 | M | ui, ux | SIM-258 | none | 1 | 2026-12-21 |
| SIM-260 | Pet battle schema, ledger sources and arena item (GAM-08, GAM-12) | MERGED | P2 | M | db, security, architecture | SIM-255 | plan-approval | 0 | 2026-12-23 |
| SIM-255.1 | Tết decor, second set: bánh chưng, lanterns, câu đối and floors (LAY-07 Tết decor) | MERGED | P1 | M | db, ui, security | SIM-255, SIM-260 | plan-approval | 0 | 2026-12-23 |
| SIM-261 | Pet battle rules library (GAM-10) | MERGED | P2 | S | architecture | — | none | 0 | 2026-12-23 |
| SIM-262 | Draw the pet arena (LAY-07) | MERGED | P2 | S | ui | SIM-260 | none | 0 | 2026-12-23 |
| SIM-263 | Pet battle settings and arena placement (GAM-08) | MERGED | P2 | M | api, ui, ux, security | SIM-260 | none | 1 | 2026-12-23 |
| SIM-264 | Pet battle service and API: challenge, stakes, rounds, payout (GAM-09, GAM-10) | MERGED | P2 | L | api, db, security, architecture | SIM-260, SIM-261, SIM-263 | plan-approval | 0 | 2026-12-23 |
| SIM-270 | Limit how often a member opens a pet battle challenge, and index recent results by room (GAM-09) | MERGED | P2 | S | db, api, security | SIM-264 | plan-approval | 0 | 2026-12-23 |
| BUG-047 | After a lost answer and a cancel, the next Challenge does nothing | MERGED | P2 | XS | ui | — | none | 0 | 2026-12-23 |
| SIM-265 | Battle sheet for the two fighters (GAM-09, GAM-11) | MERGED | P2 | M | ui, ux | SIM-264 | none | 1 | 2026-12-23 |
| SIM-265.1 | Match and result sheet for the two fighters (GAM-10, GAM-11) | MERGED | P2 | M | ui, ux | SIM-265 | none | 1 | 2026-12-23 |
| SIM-266 | Pet battle on the room map (GAM-11) | MERGED | P2 | M | ui, ux | SIM-262, SIM-264, SIM-265.1 | none | 2 | 2026-12-23 |
| SIM-267 | Pet battle history labels and Cookie rules (GAM-12, PTS-13) | MERGED | P2 | S | ui | SIM-263, SIM-264, SIM-265, SIM-265.1, SIM-266 | none | 0 | 2026-12-23 |
| SIM-272 | Accept a pet battle from across the room by walking to the arena (GAM-09) | MERGED | P2 | S | ui, ux | SIM-266, SIM-270 | none | 1 | 2026-12-23 |
| SIM-273 | Animate the two pets fighting and show hearts above them (GAM-11) | MERGED | P2 | M | ui, ux | SIM-266 | none | 1 | 2026-12-23 |
| SIM-274 | Keep floods of pet battle requests from slowing the server (GAM-09, GAM-10) | MERGED | P2 | S | api, security, db | SIM-270 | none | 0 | 2026-12-23 |
| SIM-275 | Varied pet battle attacks that touch the other pet (GAM-11) | MERGED | P2 | M | ui, ux | SIM-273 | none | 0 | 2026-12-23 |
| SIM-271 | Maintenance mode per org: only Admins can enter while it is on | MERGED | P2 | M | db, api, ui, security | — | plan-approval | 1 | 2026-12-23 |
| SIM-271.1 | Maintenance page and Admin notice (SHL-08) | MERGED | P2 | M | ui, api | SIM-271 | none | 0 | 2026-12-23 |
| BUG-046 | A seated character behind a tall item is painted over it | MERGED | P2 | S | ui | — | none | 3 | 2026-12-29 |
| BUG-049 | A projector screen can hide a person sitting on its own row (idle animation off) | MERGED | P3 | XS | ui | BUG-046 | none | 0 | 2026-12-29 |
| BUG-050 | Tug-of-war fuzz test runs past its 5 s limit and turns CI red | MERGED | P2 | XS | — | — | none | 0 | 2026-12-29 |
| SIM-268 | Event cookie ranking counted from 2026-12-24, switched on by an Admin (PTS-02, PTS-08) | MERGED | P1 | M | db, ui, security | — | plan-approval | 0 | 2026-12-23 |
| SIM-269 | Hold every member's cookies for an event and return them after it (PTS-02) | MERGED | P1 | M | db, api, ui, security | SIM-268 | plan-approval | 0 | 2026-12-23 |
| SIM-279 | Xì dách rules library and banker simulation (GAM-14) | MERGED | P2 | S | architecture | — | none | 0 | 2026-12-29 |
| SIM-280 | Xì dách schema, ledger sources and table item (GAM-13, GAM-15, GAM-17) | MERGED | P2 | M | db, security, architecture | — | plan-approval | 0 | 2026-12-29 |
| SIM-281 | Draw the xì dách table and cards (GAM-13, GAM-16) | MERGED | P2 | S | ui | SIM-279, SIM-280 | none | 0 | 2026-12-29 |
| SIM-282 | Xì dách settings and table placement (GAM-13) | MERGED | P2 | M | api, ui, ux, security | SIM-280, SIM-281 | none | 0 | 2026-12-29 |
| SIM-283 | Open a xì dách round and bet: service and API (GAM-15) | MERGED | P2 | M | api, db, security, architecture | SIM-279, SIM-280, SIM-282 | plan-approval | 0 | 2026-12-29 |
| SIM-284 | Deal, draw and settle a xì dách round: service and API (GAM-15, GAM-17) | MERGED | P2 | M | api, db, security, architecture | SIM-283 | plan-approval | 0 | 2026-12-29 |
| SIM-285 | Open and bet sheets for xì dách (GAM-16) | MERGED | P2 | M | ui, ux | SIM-283, SIM-284 | none | 2 | 2026-12-29 |
| SIM-286 | Play sheet and reveal for xì dách (GAM-16) | MERGED | P2 | M | ui, ux | SIM-281, SIM-284, SIM-285 | none | 1 | 2026-12-29 |
| SIM-287 | Xì dách on the room map (GAM-16) | MERGED | P2 | M | ui, ux | SIM-281, SIM-282, SIM-284, SIM-286 | none | 2 | 2026-12-29 |
| SIM-288 | Xì dách history, Cookie rules and showing the switch (GAM-17, PTS-05, PTS-13) | MERGED | P2 | S | ui, api, security | SIM-282, SIM-284, SIM-286, SIM-287 | none | 0 | 2026-12-29 |
| SIM-289 | Tug-of-war match rules and simulation (GAM-19) | MERGED | P2 | S | architecture | — | none | 0 | 2026-12-29 |
| SIM-290 | Tug-of-war schema, ledger sources and machine item (GAM-18, GAM-20, GAM-22) | MERGED | P2 | M | db, security, architecture | SIM-280 | plan-approval | 0 | 2026-12-29 |
| SIM-291 | Draw the tug-of-war machine and five opponents (GAM-19, GAM-21) | MERGED | P2 | M | ui | SIM-290 | none | 0 | 2026-12-29 |
| SIM-292 | Tug-of-war settings and placing several machines (GAM-18) | MERGED | P2 | S | api, ui, ux, security | SIM-290, SIM-291 | none | 0 | 2026-12-29 |
| SIM-293 | Start a tug-of-war play and settle it: service and API (GAM-20) | MERGED | P2 | M | api, db, security, architecture | SIM-289, SIM-290, SIM-292 | plan-approval | 0 | 2026-12-29 |
| SIM-294 | Tug-of-war play sheet and match (GAM-19, GAM-21) | MERGED | P2 | M | ui, ux | SIM-289, SIM-291, SIM-293 | none | 1 | 2026-12-29 |
| SIM-294.1 | Tug-of-war sheet on the real server: re-send, leaving and refusals (GAM-20, GAM-21) | MERGED | P2 | S | ui, ux | SIM-294 | none | 1 | 2026-12-29 |
| SIM-295 | The tug-of-war machine on the room map (GAM-21) | MERGED | P2 | S | ui, ux | SIM-291, SIM-293, SIM-294.1 | none | 1 | 2026-12-29 |
| SIM-295.1 | Play the tug-of-war machine from the room map (GAM-21) | MERGED | P2 | S | ui, ux | SIM-295 | none | 1 | 2026-12-29 |
| SIM-301 | Lay the slack rope on the floor when a tug-of-war match ends (GAM-19, GAM-21) | MERGED | P2 | S | ui | SIM-294 | none | 0 | 2026-12-29 |
| SIM-296 | Tug-of-war history, Cookie rules and showing the switch (GAM-22, PTS-05, PTS-13) | MERGED | P2 | S | ui | SIM-292, SIM-293, SIM-294.1, SIM-295.1, SIM-301 | none | 0 | 2026-12-29 |
| SIM-297 | Tết corner scene item for the room map (LAY-07) | MERGED | P1 | M | db, ui, security | — | plan-approval | 0 | 2026-12-29 |
| SIM-298 | Standing spots: step into the Tết corner (PRE-17) | MERGED | P1 | M | api, ui, ux, security | SIM-297 | plan-approval | 1 | 2026-12-29 |
| SIM-299 | Take a picture in the Tết corner (PRE-17) | MERGED | P1 | M | ui, ux | SIM-298 | plan-approval | 0 | 2026-12-29 |
| SIM-300 | Tết bamboo bench scene for the room map (LAY-07) | MERGED | P1 | M | db, ui, security | SIM-297 | plan-approval | 1 | 2026-12-29 |
| SIM-308 | Allow several scenes in one room (LAY-07, PRE-17) | DONE | P1 | M | ui, ux, api, security | SIM-298, SIM-299, SIM-300 | plan-approval | 0 | 2026-12-30 |
| SIM-302 | Bigger xì dách table with chairs: item, art and placement (GAM-13, LAY-07) | MERGED | P2 | M | db, ui, ux, security | SIM-288, SIM-300 | plan-approval | 0 | 2026-12-29 |
| SIM-302.1 | Draw the bigger xì dách table, its chairs and seven places for cards and names (GAM-13, GAM-16) | MERGED | P2 | M | ui, ux | SIM-302 | none | 0 | 2026-12-29 |
| SIM-303 | Xì dách chairs belong to the people in the round (GAM-16, PRE-09) | MERGED | P2 | S | api, security, architecture | SIM-302, SIM-298 | plan-approval | 1 | 2026-12-29 |
| SIM-304 | Walk to the chair and sit at the xì dách table (GAM-16) | MERGED | P2 | M | ui, ux | SIM-302.1, SIM-303 | none | 2 | 2026-12-29 |
| SIM-304.1 | Seated people, names and cards at the xì dách table; offer the table to Admins (GAM-13, GAM-16) | MERGED | P2 | M | ui, ux | SIM-304 | none | 1 | 2026-12-30 |
| SIM-306 | Play xì dách in a panel that leaves the chat usable (GAM-16) | MERGED | P2 | M | ui, ux | SIM-304.1 | none | 1 | 2026-12-30 |
| SIM-307 | Quick lines in the xì dách sheets (GAM-16) | IN_PROGRESS | P2 | S | ui, ux | SIM-306, SIM-305 | none | 0 | 2026-12-30 |
| SIM-310 | Make win, loss and the state of a xì dách round stand out (GAM-16) | BACKLOG | P2 | M | ui, ux | SIM-306, SIM-307 | none | 0 | 2026-12-30 |

SIM-179, SIM-179.1, SIM-180 and SIM-181 are the NTF-02 "What's new" announcement banner (D176).

D47 is lifted for the room map tickets (D58). SIM-033 is re-scoped to D66 (ship the bundled package + Credits); per-item art is SIM-039.x.

SIM-033 waits for M-63 (Ming packs the real atlas from a PC; deferred 2026-11-25).

SIM-095 dropped (D120, CSV stays the only export). SIM-092 dropped (D159, duplicate of PRE-08 chat history). SIM-089, SIM-090, SIM-091 unparked (D156–D158, spec PRE-10–PRE-12). SIM-096 merged into SIM-119.6 (D121). SIM-099 parked (M-118).

SIM-153…SIM-161 are the music room (spec PRE-13 to PRE-15, D173, D174); SIM-182…SIM-187 add member uploads, delete and the 15 MB limit (D177); Ming put them ahead of the points tickets SIM-145…SIM-149 (2026-12-08).

GAME-001…GAME-023 are the visual overhaul track (spec VIS, D134–D143): they ran on `feature/change-game-ui` (D142) until the track merged into `main` (#289); from GAME-020.1 on they branch from and PR into `main` (D144).

GAME-036…GAME-043 are pets (spec VIS-08, D208): GAME-036 (tolerance) must be live in production before GAME-037 (M-G7); GAME-042/043 are phase 2.

SIM-214…SIM-221 are SiLoteri, the lottery game paid in cookies (spec §6 GAM, D210).

SIM-226…SIM-230 are the lobby (spec PRE-16, D216): expand migration, room_id reads, API, map and entry-point UI, then the contract migration one release after SIM-228.

SIM-234…SIM-238 are the SiLoteri rule change (spec GAM, D219): any-order matching and a 2-digit prize; merge SIM-238 soon after SIM-236, which opens new draws as any-order.

SIM-254…SIM-257 are the Tết season (spec SHL-07, LAY-07 *Tết decor*, D229): season and palette first, then decor, falling blossoms and the cursor; all on `main` by about 2027-01-22 (Mùng 1 = 2027-02-06).

SIM-243…SIM-247 are the SiLoteri custom draw interval (spec GAM, D222): hours + minutes from 1 minute to 24 hours, counted from enabling, 10 s sales close under 10 minutes; SIM-247 (contract) runs only after SIM-243…SIM-245 are live.

SIM-258 and SIM-259 are cookie gifts between members (spec PTS-16, D233): server and boards first, then the UI.

SIM-260…SIM-267 are pet battles (spec GAM-08 to GAM-12, D236), after SIM-255: SIM-260 must be live in production one release before SIM-264, and battles stay off in every org until SIM-265, SIM-266 and SIM-267 are live.

SIM-279…SIM-288 are xì dách (spec GAM-13 to GAM-17, D254, D255): SIM-280 and SIM-284 must be live in production one release before SIM-288, which lets Admins switch the game on.

SIM-289…SIM-296 are the tug-of-war machine (spec GAM-18 to GAM-22, D256 to D258): SIM-290 and SIM-293 must be live in production one release before SIM-296, and until then the server refuses to switch the game on; Ming tries the match in the SIM-294 PR, and the Admin switch stays hidden until SIM-296.

SIM-297…SIM-299 are the Tết corner (spec PRE-17, LAY-07 *Scene items*, D262): item, then standing spots, then the picture; all on `main` by about 2027-01-22. SIM-298 and SIM-299 edit the same map code as SIM-287 and SIM-295: never build them at once. SIM-300 is a second Tết scene (D264), after SIM-297.

SIM-302…SIM-304 are the bigger xì dách table with chairs (spec GAM-13, GAM-16, D269): item, then who may sit, then the walk. Best released together, before an Admin turns the game on. SIM-303 and SIM-304 come after SIM-298; one map ticket at a time.
