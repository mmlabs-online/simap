# SIM-263 consult: API platform (settings API, arena list, `arena_limit`)

All paths are under `/home/user/simap/`. Read-only; no tests or DB were run. SIM-260 (table, `arena.pet`) is not in the code yet, so table and column names below are assumptions.

## Findings
- **Spec.** GAM-08 is at `docs/spec-v1.md:3869-3883`, LAY-07 *Pet arena* at `:878-882`, and the data row at `:182` (no row = off, not used for authorization).
- **Settings API pattern.** `src/app/api/lottery/settings/route.ts:26-55`:
  - A bad body is 400 `invalid_request`.
  - A bad value is 422 `{error:{code:"invalid_settings",field}}`.
  - A service refusal is 409 `points_off`.
  - The response is `no-store`.
- **Validator pattern.** `src/lib/validate/lottery-settings.ts:20-64` requires exactly the known keys. Wrong types are a body error; bad values name their field.
- **Save pattern.** `src/server/lottery/admin-settings.ts:84-153`:
  - It takes a lock, reads the old values and refuses enabling while points are off.
  - It writes one audit row with `meta.changed`.
  - No change means no write and no audit row (`:107`).
- **Read access differs.** Both lottery GET and PUT are `tier: "admin"`. SIM-263 needs member GET; `src/app/api/points/settings/route.ts:12-20` is the `tier: "user"` example.
- **Auth wrapper.** It already returns 403 `forbidden` before the handler (`src/server/http/with-auth.ts:81`) and audits super-admin writes (`:101-112`). R7 is covered.
- **Kiosk limit, two layers.** The pure rule is `src/lib/validate/layout.ts:172-174`. The DB partial unique index is mapped at `src/server/layout/pg-error.ts:3-9` and `save.ts:46`. The index exists because the kiosk limit spans rooms.
- **Arena limit needs only the pure rule.** It is per room, and the save locks the room row `for update` (`src/server/layout/save.ts:67-76`), then replaces all of that room's sprite fixtures (`:217-241`). This is how `jukebox_limit` works.
- **AI generator.** `src/lib/layout-ai/brief.ts:26-37` excludes the kiosk by key. Without the same line, `arena.pet` would be offered as furniture.
- **Gaming page.** `src/ui/gaming/GamingSettingsView.tsx:65` renders only `SiLoteriSection`, and its load and form state are lottery-only (`GamingSettingsPage.tsx:39-97`).

## Recommendations

### Endpoints (AC1-4)
Add `/api/pet-battles/settings`:

| Method | Tier | Response |
|---|---|---|
| GET | `user` | 200 `{ settings: {enabled, maxStake, dailyStakeCap}, pointsOn, arenas: [{roomCode, roomName, roomDisabled}] }` |
| PUT | `admin` | Body is exactly `{enabled, maxStake, dailyStakeCap}`; 200 returns the same view as GET |

| Case | Answer |
|---|---|
| Bad JSON, missing or extra key, wrong type | 400 `invalid_request` |
| `maxStake` not an integer in 1-1000 | 422 `invalid_settings`, `field: "maxStake"` |
| `dailyStakeCap` not an integer in 1-10000, or below `maxStake` | 422 `invalid_settings`, `field: "dailyStakeCap"` |
| Turning on while points are off | 409 `points_off` |
| Non-Admin PUT | 403 `forbidden` (wrapper) |
| No DB pool | 503 `unavailable` |

- Check `maxStake` first, then the cap range, then cap >= max, so the named field is predictable.
- No new error code is needed for settings.
- GET stays 200 while points are off or no row exists, returning the defaults (off, 20, 50).
- Do not return `updated_by`.

### Reads and writes
- **Who.** Any member reads through GET, which SIM-265 will also need. Only an Admin of the token's org writes. Use `orgQuery` with `ctx.scope` everywhere; never take an org id from the request (R6).
- **Lock.** With no row yet, `select ... for update` locks nothing, so two first saves could audit wrong old values. In one transaction, run `insert (org_id) ... on conflict do nothing` with the defaults, then `select ... for update`. An org advisory lock, as SiLoteri uses, also works.
- **Audit (AC2).** Action `pet_battle.settings_update`, entity `pet_battle_settings`, `meta: { changed: { key: {old, new} } }`. Skip it when nothing changed (see open question 2).
- **Points off (AC3).** Refuse only the off-to-on change. A stored `enabled = true` must still allow limit edits. In the UI, mirror `switchState` and `settingsFromForm` (`src/ui/gaming/gaming-state.ts:81-96,138-141`): show the switch off and disabled, and send the stored value back.

### Rooms with an arena (AC4)
- Query `layout_fixtures` joined to `rooms` on `org_id` and room id, with `f.sprite_key = 'arena.pet'`, ordered by room code. `src/server/lottery/kiosk.ts:32-38` is the model, without `limit 1`.
- Include disabled rooms with `roomDisabled: true`, and show them as closed.
- Show "nobody can battle" when no arena is in an enabled room, not only when the list is empty.
- Put the query in the pet-battle server module so SIM-264 can reuse it.

### `arena_limit` in the layout save (AC5)
No migration and no `pg-error.ts` change. Touch these:
- A key constant (for example `src/lib/sprites/arena.ts`), shared with SIM-260 if it already adds one.
- `src/lib/validate/layout.ts`: add to `LayoutRuleCode` (`:44-45`) and the count check next to `:172`. This covers the route, the service and the editor's place tool.
- `src/lib/api/error.ts` (next to `:31-32`).
- `src/lib/layout-editor/save-errors.ts:10-11`.
- `src/lib/layout-ai/compile-gate.ts:69-70`: `arena_limit: "limit"`.
- `src/ui/copy/api.ts:33` and `src/ui/copy/roomlayout.ts:120`.
- `src/lib/layout-ai/brief.ts:28`: return `null` for the arena key.

The answer is 422 `{error:{code:"arena_limit"}}` with no partial write.

### UI (AC6)
- Give the Pet battles section its own API client, load and form state, so a failure in one section does not blank the other.
- Reuse `Switch`, `NumberField` and `Group` from `src/ui/points/PointsSettingsView`.
- Label the form with its heading, show field errors under their inputs and use one column at 390 px.

### Tests
- Validator boundaries: 0, 1, 1000, 1001, 1.5, cap 10000 and 10001, cap = max and cap below max.
- Route: user GET 200, user PUT 403, 400 and 422 shapes.
- DB: two orgs, audit old and new values, no-change save, `points_off`.
- Layout: two arenas in one room refused with version and fixtures unchanged; one arena in each of two rooms saves.
- AI: the brief never offers `arena.pet`.

## Risks
1. **The switch can be turned on before battles are ready.** The ticket says to keep battles off until SIM-265 to SIM-267 are live, but this ticket ships a working switch and nothing enforces that note. Once SIM-264 is deployed, an enabled org would accept battle calls.
2. **Gap after SIM-260.** Until SIM-263 ships, the arena can be placed twice in a room and may be offered to the AI generator. A room that already has two would then refuse every save with `arena_limit` until one is removed. Release the two close together, or move the `brief.ts` exclusion into SIM-260.
3. **Fixed size is SIM-260's job.** It needs `arena.pet` in `FIXED_SIZE_FIXTURES` (`src/lib/map-items/library.ts:19`); check this before building on it.
4. **Older images.** A rollback past SIM-260 drops placed arenas at that room's next save, as documented for the kiosk (`db/migrations/README.md:422-424`).
5. **Later tickets.** SIM-264 must read these settings on the server at challenge and accept (OQ-350). GAM-10 also says any battle read or write resolves overdue rounds, so SIM-264 should decide whether this GET counts.

## Open questions
1. **For Ming:** how should battles stay off until SIM-267? Default: merge or deploy the settings section only when the later tickets are ready, or keep the section unrendered until the last one. A server-side refusal would be a new behaviour the spec does not have.
2. AC2 says "every save writes one audit row". Should an unchanged save write one? Default: no, as SiLoteri does; record that "save" means a change.
3. AC1 says "anything else is 422". Is 400 for a malformed body acceptable? Default: yes, matching the lottery API.
4. Should the list include disabled rooms? Default: yes, marked closed.
