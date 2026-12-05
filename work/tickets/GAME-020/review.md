## Attempt 1 — 2026-12-05
Verdict: PASS

Diff base `origin/feature/change-game-ui...HEAD` (61 files, +1540/-614; over the ~400-line guide, flagged in the plan
and accepted by Ming). Implementation commit 44c4a0e7.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1511 files).
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "check-layers: 1414 files, no violations".
- `pnpm test`: exit 0, `Test Files 554 passed | 1 skipped (555)`, `Tests 5533 passed | 7 skipped (5540)`. The known
  `contact-sheet.test.ts` CLI flake did not fail on this run.
- `pnpm build`: exit 0.
- DB checks on host Postgres 16 with a throwaway superuser role and database (both dropped afterwards):
  - `pnpm schema:check`: exit 0, "schema check ok". New lines `1 stage 3 applies map_items_new_builtin`, `1 stage 3:
    looks stored before character options exist`, `1 later run applies character_options, wardrobe_items,
    members_pixel_look_copy` and all six `23 …` checks pass. Stage 13 (index-form write/read and the 23514
    `members_pixel_look_check` refusals) and stage 21 (`pixel_look_v2 null/object accepted …; members_pixel_look_check
    unchanged`) still pass after the new migration. Section 2's catalogue rules (org_id not null, FKs and unique keys
    with org_id) pass with the new table.
  - `pnpm test:db`: exit 0, `Test Files 37 passed (37)`, `Tests 573 passed (573)`.
- These results match impl-log.

### Acceptance criteria
- [x] AC1: runs only after GAME-018 is in production; slice 1 drops nothing and the drop is GAME-020.1, gated on
  Ming. Evidence:
  - `rg -n -i "drop|delete|truncate|set pixel_look " db/migrations/20261205090000_members_pixel_look_copy.sql`
    returns nothing.
  - `rg -n -i "on members" db/migrations | rg -i update` returns nothing, so no update triggers fire on the copy.
  - The R2 prefix check passes: schema-check stages 13 and 21 still pass after the migration (see Checks).
  - `work/tickets/GAME-020.1/ticket.md` exists. ticket.md `## Handoff` (IN_PROGRESS entry) names GAME-020.1 and
    Needs Ming M-G5, and `work/ming-todo.md` has M-G5 open.
  - The migration timestamp `20261205090000` sorts after the track's latest migration (`20261204200000`) and after
    `origin/main`'s latest (`20261204120000`) at review time.
- [x] AC2: no look is lost; every index look is copied with the `v1Refs` ids, existing v2 is kept, and an
  unconvertible row aborts; product code reads only `pixel_look_v2`. Evidence:
  - `src/server/members/look-copy.db.test.ts` (10 tests, green in `pnpm test:db`) runs the real migration file and
    covers:
    - v1Refs equality over 7 looks, which together use every skin, hair, style and shirt value, with pants.0;
    - v2 kept and `pixel_look` untouched;
    - null rows stay null and get no copy row;
    - a hidden seeded colour still maps;
    - two orgs, every id from the member's own org;
    - deactivated members are converted;
    - copy table before/after values;
    - `updated_at` and audit unchanged;
    - an idempotent re-run;
    - abort with P0001 naming GAME-020.
  - schema-check stage 3 and section 23 cover the production path (looks stored before GAME-013 are converted in the
    same run that seeds the catalogs).
  - Readers: `rg -n "pixel_look([^_]|$)" src --glob '!**/*.test.*'` returns only a doc comment at
    `src/lib/character-options/seed.ts:63`, which is not code. `rg "/api/me/pixel-look|getIndexLook" src` returns
    nothing.
  - Server reads and writes now use only v2: `look.ts` (`withLookLock`, `getOwnLook`, `resetOwnLook`),
    `layout.ts:88`, `chat/sql.ts:8` and `mentionable.ts:35`.
  - Writers: the legacy `pixel-look.ts` service, its route and its validator are deleted.
- [x] AC3: `pnpm schema:check` passes and stages 13 and 21 still pass after the new migration (see Checks).

Not reviewer-verified. These are `Ming verification after merge` items and the PR should carry them:
- Before the release (optional): restore the pre-release backup locally, run `pnpm migrate`, confirm that
  `members_pixel_look_copy` applied and that `select count(*) from members where pixel_look is not null and
  pixel_look_v2 is null` returns 0.
- After the release with GAME-018 and GAME-020 is live: check the room map, room chat (members without a photo), the @
  list, Who's here and the check-in welcome card in a real org. Then record the date and image tag in GAME-020.1
  (M-G5).

### Issues
None.

### Scope
- Every changed source file is in the plan's file list. `src/ui/checkin/WhosHere.test.tsx` is not named in the plan,
  but it is only the fixture change that follows the `PixelHead`/`WhosHere` prop rename, which is fine.
- The `work/` files are orchestrator files: consult, plan, impl-log, ticket, the GAME-020.1 ticket and ming-todo
  M-G4/M-G5.
- High paths changed: only `db/migrations/20261205090000_members_pixel_look_copy.sql` and `db/migrations/README.md`.
  The plan names both.

### Code review notes
- The migration matches the approved plan's SQL exactly:
  - `lock_timeout`/`statement_timeout`, then a share row exclusive lock on `members`.
  - Every join carries `org_id` and an explicit `kind` (R6). The joins hit the unique keys
    `character_colours_org_builtin_key` and `character_hair_styles_org_style_key`, so each member matches at most one
    row per key.
  - The update only touches rows where `pixel_look_v2 is null`.
  - The final `do` block raises if any row is left unconverted.
- Chat: `listMessages` reads the look options only when the page has messages. `postMessage` and `deleteMessage` read
  them once inside their transaction. `deleteMessage`'s options read comes before the 422 refusal, but it is a plain
  read with no side effect (R7 is fine).
- `useMyCharacter` uses `/api/character-options` and `/api/wardrobe-items`. Both are `withAuth(..., { tier: "user" })`,
  so ordinary Users get their resolved look and not only the derived fallback.
- `headOpsOf` blanks `top`/`pants` before resolving, so a v2 look with pants still draws a head. A test covers this in
  `pixel-look-preview.test.ts`.
- Every touched server file still starts with `import "server-only"`.

### Rules (CLAUDE.md)
No violations found.
- R1: layers clean. Chat and layout reach `readLookOptions` through server → server imports, and the UI imports only
  lib and relative ui modules.
- R2: the migration is expand-only and forward-only. No applied migration is edited, and the README has its bullet.
- R6: org-scoped joins; the new table has `org_id not null` and pk `(org_id, member_id)`.
- R7: no new 401/403 path.
- R3: no config.
- R4: in plan.
- R5: green checks and new tests.

### Blockers from review agents
None.

### Nits (do not block)
- The planned `RoomChat.test.tsx › a message without character draws the seed fallback` test was not added (disclosed
  in impl-log). The fallback logic lives in `characterOfWire`, which `resolve.test.ts` covers, so the gap is only the
  one-line wiring in `RoomChat.tsx:108,116`.
- `src/lib/character-options/seed.ts:63` doc comment still mentions `members.pixel_look`. It is harmless until
  GAME-020.1, and that ticket's zero-reference grep should reword or ignore it.
- `src/lib/sprites/map-view.ts:7` still calls `parsePixelLook` on `SeatView.look`, which is now always null. This is
  already listed as a follow-up.

### Follow-ups (out of scope)
- GAME-020.1 (column drop, Needs Ming M-G5).
- Later cleanup after GAME-020.1: `v1Refs`, `indexLookKeys`, `headOps`, `previewOps`, the `v1` parameter of
  `characterOfStored`, the `SeatView.look` wire field and `map-view.ts`'s `parsePixelLook`, and drop
  `members_pixel_look_copy` when Ming no longer needs the restore path.
- At PR time, re-check that `20261205090000` still sorts after every migration on `origin/main` (SIM-093.6 may add
  one).
