## Attempt 1 — 2026-12-05

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261205090000_members_pixel_look_copy.sql` (new) | copy migration (sorts after `20261204200000` and after main's latest `20261204120000`); no drop/delete/truncate |
| `db/migrations/README.md` | bullet for the copy; "untouched until GAME-020.1" |
| `scripts/schema-check.mjs` | stage 3 (looks before character options) and section 23 |
| `src/server/members/look.ts` | `withLookLock`, `getOwnLook`, `resetOwnLook` use `pixel_look_v2` only |
| `src/server/members/pixel-look.ts`, `src/app/api/me/pixel-look/route.ts`, `src/lib/validate/pixel-look.ts` (deleted) | legacy writer, route and validator |
| `src/server/layout/layout.ts`, `src/lib/sprites/seat-view.ts` | layout off `pixel_look`; `SeatView.look` always null |
| `src/server/chat/{sql,chat,mentionable}.ts`, `src/lib/chat/types.ts` | chat and @ list read `pixel_look_v2`, send `character` |
| `src/lib/character-look/resolve.ts` | `characterOfWire` |
| `src/lib/presence/whos-here.ts` | row carries `character` |
| `src/ui/portal/pixel-look-preview.ts` | `headOpsOf` ignores top and pants |
| `src/ui/checkin/{PixelHead,ChatAvatar,RoomChat,MentionList,WhosHere,useMyCharacter,CheckinPage,RequestSeatCardContainer}.tsx/.ts`, `src/ui/portal/{LookPreview.tsx,pixel-look-api.ts}` | readers on `CharacterLook`; `getIndexLook` removed |
| tests (see below) | per plan |

### Tests added / changed
- New `src/server/members/look-copy.db.test.ts`: 10 tests (v1Refs equality over 7 looks, v2 kept, null rows, hidden colour, two orgs, deactivated, copy table, updated_at/audit, idempotent re-run, abort on unconvertible row).
- `scripts/schema-check.mjs`: `1 stage 3: ...`, `1 later run applies character_options, wardrobe_items, members_pixel_look_copy`, `23 ...` (6 checks).
- Modified: `look.db.test.ts` (index look no longer worn, reset leaves `pixel_look`, getOwnLook v2 only), `layout.db.test.ts`, `chat.db.test.ts`, `mentionable.db.test.ts`, `seat-view.test.ts`, `whos-here.test.ts`, `resolve.test.ts` (characterOfWire), `pixel-look-preview.test.ts` (headOpsOf without pants/top frame), `pixel-look-api.test.ts`, `ChatAvatar/WhosHere` tests; `pixelLook` -> `character` fixtures in the chat route, `lib/chat` and UI tests.
- Deleted: `pixel-look.db.test.ts`, `api/me/pixel-look/route.test.ts`, `validate/pixel-look.test.ts`.
- Not added: the planned `RoomChat` "message without character draws the seed fallback" test (`characterOfWire` fallback is covered in `resolve.test.ts`).

### Checks (actual output summary)
- format:check / typecheck / check:layers: exit 0 (`check-layers: 1414 files, no violations`).
- test: `Tests 1 failed | 5532 passed | 7 skipped`; the one failure is the known `scripts/sprites/contact-sheet.test.ts` CLI timeout flake (fails on base too).
- build: exit 0.
- schema:check (host Postgres 16, throwaway role/db, dropped after): `schema check ok`; stages 13 and 21 still pass after the new migration.
- test:db: `Test Files 37 passed (37)`, `Tests 573 passed (573)`.
- Greps: `rg "pixel_look([^_]|$)" src --glob '!**/*.test.*'` returns only a doc comment in `src/lib/character-options/seed.ts:63`; `rg "pixelLook" src` non-test returns only the audit `fields: ["pixelLook"]` in `look.ts`; no `getIndexLook` or `/api/me/pixel-look` left; `rg -i "drop|delete|truncate|set pixel_look "` on the migration returns nothing; `rg "on members" db/migrations | rg -i update` returns nothing.

### Out-of-plan files
None. (`resolve.ts` imports `CharacterLook` from `@/lib/sprites/character`, where it is defined.)

### Follow-ups (noticed, not done)
- GAME-020.1 drops the column (Needs Ming gate). Later cleanup: `v1Refs`, `indexLookKeys`, `headOps`, `previewOps` and the `v1` parameter of `characterOfStored`; drop `members_pixel_look_copy`.
- `src/lib/sprites/map-view.ts` still calls `parsePixelLook` on `SeatView.look` (now always null); harmless.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat origin/feature/change-game-ui`.
