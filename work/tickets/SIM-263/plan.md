Status: READY

# Plan — SIM-263: Pet battle settings and arena placement (GAM-08)

**For Ming to confirm (not blocking; the default is used unless Ming says otherwise).**
How do battles stay off until SIM-265, SIM-266 and SIM-267 are live?
- **Default: hide the section in production.** The Gaming page shows **Pet battles** only in development. The last pet
  battle ticket (SIM-267) deletes that one condition. The API, the validation and the arena limit ship complete.
- **What it does not do:** it is not a server lock. An org's own Admin could still turn battles on with a hand-made API
  request (audited). Nothing reads the setting before SIM-264, so that has no effect until then.
- **Alternatives:** (a) show the section now and rely on "default off" (delete the condition here); any Admin could then
  turn on a game that has no screens. (b) Refuse turning on in the server, or an env switch: a refusal or a config the
  spec does not have (R3, R4). (c) Hold the merge: blocks SIM-264, which depends on this ticket.

## Scope summary
`docs/spec-v1.md`:
- GAM-08 *Settings* (3873): "Configurations → Gaming gets a second section **Pet battles**: an on/off switch (default **off**, no row = off), **highest stake per match** (default 20, range 1–1000) and **daily stake cap per member** (default 50, range 1–10,000, not below the highest stake) (OQ-344). Anything else is 422 `invalid_settings` with the field. ... Only an Admin changes them; any member may read them. Every save writes one audit row with old and new values (SYS-03)."
- GAM-08 (3878): "The section says where arenas are ("Arenas in C302, C401") or that none is placed and nobody can battle. While points are off the switch is disabled with "Turn cookies on first", as GAM-01."
- GAM-08 (3880, OQ-350): "disabling or deleting its room stops new challenges and acceptances at once" (so an arena in a disabled room does not count as usable).
- GAM-08 (3883): "Keyboard-operable, screen-reader labelled, works at 390 px."
- LAY-07 *Pet arena* (880): "At most **one per room**: a layout save that places a second is refused (422 `arena_limit`, OQ-347). The LAY-08 AI generator never places it."

Ticket: "Keep battles off in every org until SIM-265, SIM-266 and SIM-267 are live." D236; rules R1, R4–R7, D36.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Switch (off), highest stake (20, 1–1000), cap (50, 1–10,000, not below the stake); anything else 422 `invalid_settings` + field | `pet-battle-settings.test.ts`; `route.test.ts` › 422 cases; `/dev/gaming` |
| 2 | Only an Admin of the token's org changes them; any member reads; every save writes one audit row, old and new | `route.test.ts` › member GET 200, Manager and User PUT 403; `settings.db.test.ts` › audit, org scope |
| 3 | Points off: switch disabled with "Turn cookies on first" | `PetBattleSection.test.tsx` › points off; `/dev/gaming?points=off`; `settings.db.test.ts` › points off |
| 4 | Lists rooms with an arena, or says none is placed and nobody can battle | `PetBattleSection.test.tsx` › arena states; `settings.db.test.ts` › arenas; `/dev/gaming?arenas=none` |
| 5 | Second arena in one room 422 `arena_limit`; other rooms may each have one; the generator never places one | `layout.db.test.ts`, `layout.test.ts`, layout `route.test.ts`, `place-tool.test.ts`; `brief.test.ts` (from SIM-260) and `compile.test.ts` |
| 6 | Keyboard, labels, 390 px | `PetBattleSection.test.tsx` › labels; tab through `/dev/gaming` (switch, link, two fields, Save; Enter submits); 390 px screenshots without horizontal scroll |
| 7 | Hidden in production until released | `GamingSettingsPage.test.tsx` › the section shows in development only |

Local run (ticket test plan, `pnpm dev` with a local DB and sign-in): place arenas in two rooms, see both room codes in
the section, change the settings, reload, check the audit page. If no sign-in is available, `impl-log.md` says so and the
DB tests and dev pages stand in.

## Ming verification after merge
In production the section is not visible until SIM-267, so only this can be checked: place an arena in two rooms; a
second one in the same room is refused with "A room can have only one pet arena."

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/pet-battle/settings.ts` | Create: types, defaults, ranges, view type, row mapper | Shared by UI and server (R1) | No |
| `src/lib/validate/pet-battle-settings.ts` + `.test.ts` | Create | AC 1 | No |
| `src/server/pet-battle/settings.ts` | Create: read view, `listArenas`, save | AC 1–4; SIM-264 reuses the reads | No |
| `src/server/pet-battle/settings.db.test.ts` | Create | AC 2–4 | No |
| `src/app/api/pet-battles/settings/route.ts` + `route.test.ts` | Create GET, PUT | AC 1–4 | No |
| `src/lib/api/error.ts` | `arena_limit` after `kiosk_limit` (32) | New code | No |
| `src/lib/validate/layout.ts` | `LayoutRuleCode` (45); count check next to 172–174 | AC 5 | No |
| `src/lib/layout-editor/save-errors.ts` | `arena_limit` in `INVALID` (11) | Otherwise the banner offers "Try again"; no type check catches it | No |
| `src/lib/layout-ai/compile-gate.ts` | `arena_limit: "limit"` in `RULE_CODE` (70) | Otherwise undefined; no type check catches it | No |
| `src/ui/copy/api.ts` | Message after `kiosk_limit` (34) | AC 5 | No |
| `src/ui/copy/roomlayout.ts` | `refused.arena_limit` (121) | AC 5, editor notice | No |
| `src/ui/copy/pet-battle.ts` | Create | D36 | No |
| `src/ui/gaming/pet-battle-state.ts` + `.test.ts` | Create: draft, errors, dirty, save steps | AC 1, 3 | No |
| `src/ui/gaming/pet-battle-api.ts` + `.test.ts` | Create | AC 1, 2 | No |
| `src/ui/gaming/PetBattleSection.tsx` + `.test.tsx` | Create: pure card | AC 1, 3, 4, 6 | No |
| `src/ui/gaming/PetBattleSettings.tsx` | Create: container (load, form, save) | Own load and form state | No |
| `src/ui/gaming/GamingSettingsView.tsx` | Export `GamingPageFrame` (heading and lead) and `GamingBody`; `GamingSettingsView` composes both, output unchanged | A second section that does not depend on the lottery load | No |
| `src/ui/gaming/GamingSettingsPage.tsx` | Render the frame once with both sections; the development-only condition | AC 1, 7 | No |
| `src/ui/gaming/GamingSettingsPage.test.tsx` | Extend | AC 7 | No |
| `src/app/dev/gaming/GamingDemo.tsx`, `page.tsx` | Add the section with fixtures and query parameters | Screenshots | No |
| `src/app/dev/arena-limit/page.tsx` | Create: development only, `EditorStatusLine` and `SaveErrorBanner` with `arena_limit` | Screenshot of the refusal | No |
| `src/lib/validate/layout.test.ts`, `src/lib/layout-editor/{place-tool,save-errors}.test.ts`, `src/lib/layout-ai/compile.test.ts`, `src/app/api/rooms/[id]/layout/route.test.ts`, `src/server/layout/layout.db.test.ts` | Add arena cases | AC 5 | No |
| `work/tickets/SIM-263/screenshots/*.png` | Create | PR rule for UI changes | No |

**Not touched:** `db/**`, `src/lib/layout-ai/brief.ts` (done in SIM-260), `src/server/layout/save.ts` and `pg-error.ts`
(they already pass on any `LayoutRuleCode`), the lottery section, state and API.

## Data model / migration
None. Uses `pet_battle_settings` from SIM-260: `org_id`, `enabled`, `max_stake`, `daily_stake_cap`, `updated_by`, `updated_at`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/pet-battles/settings` | — | 200 `{ settings: { enabled, maxStake, dailyStakeCap }, pointsOn, arenas: [{ roomCode, roomName, roomDisabled }] }`, `no-store`. No row = off, 20, 50. Also 200 while points are off. No `updated_by` | 503 `unavailable` | `{ tier: "user" }` |
| PUT | `/api/pet-battles/settings` | Exactly `{ enabled, maxStake, dailyStakeCap }` | 200, same view | 400 `invalid_request` (not JSON, not an object, missing or extra key); 422 `invalid_settings` + `field`; 409 `points_off`; 503 | `{ tier: "admin" }` |
| PUT | `/api/rooms/[id]/layout` (existing) | unchanged | unchanged | new 422 `arena_limit` | unchanged |

Validation order, so the named field is predictable: `enabled` is a boolean; `maxStake` is an integer 1–1000;
`dailyStakeCap` is an integer 1–10,000 and at least `maxStake` (field `dailyStakeCap`). A wrong type in a known key is
also 422 with its field, because the criterion says "anything else is 422 with the field". This differs from the lottery
validator, which answers 400.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `pet-battle-settings.test.ts` | `maxStake` 0, 1, 1000, 1001, 1.5, "20", null; cap 0, 10000, 10001; cap = stake ok, cap = stake − 1 names `dailyStakeCap`; `enabled: "yes"`; both numbers bad names `maxStake`; missing key, extra key, array and null are body errors |
| `pet-battles/settings/route.test.ts` | Every export goes through `withAuth`; User GET 200; Manager and User PUT 403 before any service call; 401; 400 and 422 shapes; 409 `points_off`; 503; the PUT passes `ctx.scope` and `ctx.sub` |
| `settings.db.test.ts` › read | No row = defaults, `pointsOn` false, no arenas |
| › save and audit | First save audits old = defaults; the second only the changed fields; one row per save; no change writes no row and no audit |
| › points off | Off → on refused, nothing written; stored on + new limit saved, `enabled` stays true; on → off allowed |
| › two first saves in parallel | The second waits (`waitForLockWait`) and audits the first one's values as old |
| › arenas | Two rooms ordered by code; a disabled room has `roomDisabled: true`; a room with only a kiosk is absent |
| › org scope | Another org's settings and arenas never appear and are not changed |
| `layout.db.test.ts` › two arenas (beside 839) | 422 `arena_limit`, version, fixtures and audit unchanged; one arena in each of two rooms saves |
| `layout.test.ts` (beside 925); layout `route.test.ts` (beside 209) | Two give `arena_limit` in the rules and the save; arena + kiosk + jukebox is ok; 422 and `saveRoomLayout` not called |
| `place-tool.test.ts` (beside 252) | Second placement refused; allowed after removing the first; deleting works in a draft that already has two |
| `save-errors.test.ts`; `compile.test.ts` (beside 393, 401) | `arena_limit` is `invalid`; `ruleCode` gives `limit`; a plan naming `arena.pet` places none |
| `pet-battle-state.test.ts` | Bounds; raising only the stake above the cap shows the cap error; points off resends the stored `enabled`; a failed save keeps the draft; a success takes the server view |
| `pet-battle-api.test.ts` | Reads the view, rejects a malformed one, maps code and field, network failure, 2xx with an unreadable body re-reads |
| `PetBattleSection.test.tsx` | Heading names the form; labels; field error linked by `aria-describedby`; points off = unchecked, disabled, hint and link; arenas: one, several, a disabled one, only disabled, none; saving, saved, error |
| `GamingSettingsPage.test.tsx` | `vi.stubEnv` development: Admin sees the Pet battles card (loading); production and test: not; Manager and User make no request in any mode |

## Approach
1. **Start only after SIM-260 is merged.** Check that `src/lib/sprites/arena.ts` exports `ARENA_KEY`, that `itemRole` returns null for it, and the settings column names.
2. **Arena limit.** In `checkGridSpritesRotations`, add the count check after the kiosk line. This one place covers the route, the save under the room lock and the editor. No index: a save replaces all fixtures of the locked room (`src/server/layout/save.ts:74,220`). Then the other code lists. Copy in both files: "A room can have only one pet arena."
3. **Settings library and validator** (pure, R1).
4. **Server.** `readPetBattleSettings(db, scope)` returns the three values (SIM-264 reuses it). `listArenas(db, scope)` follows `src/server/lottery/kiosk.ts:32-38` without `limit 1`, with only room code, name and disabled, ordered by `r.code`. `readPetBattleView` combines them with `readPointsSettings`.
   - `savePetBattleSettings` in one `withTx`: advisory lock `simap.pet_battle_settings:<org>` (form of `src/server/ai/settings.ts:103-108`; a row lock would lock nothing before the first save); read points and old values; off → on with points off returns `points_off`; no change returns ok; upsert; `writeAudit` with action `pet_battle.settings_update`, entity `pet_battle_settings`, `entityId: null`, `meta: { changed: { key: { old, new } } }`.
   - Every query through `orgQuery` with `ctx.scope` (R6). 401 and 403 come only from `withAuth` (R7).
5. **Route**, after `src/app/api/lottery/settings/route.ts` without the settle calls.
6. **UI.** Do not widen `GamingForm` or `createGamingApi`.
   - `GamingSettingsPage`, Admin branch: one `GamingPageFrame` around the lottery part (which now renders `GamingBody`) and `<PetBattleSettings />`. The second section must be a sibling: inside the lottery view it would remount and load twice when the lottery data arrives, and a lottery error would hide it.
   - Condition, read inside the component so tests can stub it and Next can inline it: `process.env.NODE_ENV === "development"`, with the comment "SIM-267 removes this: battles stay off until SIM-265 to SIM-267 are live".
   - `PetBattleSettings`: `useLoaded`, a form panel with the busy and mounted guards of `GamingSettingsPage.tsx:62-86`, and its own loading and error cards.
   - `PetBattleSection`: `Card`, `h2`, arena status block, then `form aria-labelledby noValidate` with `Group`, `Switch` and `NumberField` from `PointsSettingsView`, a `role="status"` line and Save. One column at 390 px, two from `sm`. Room codes wrap.
   - The cap error shows when **either** number differs from its saved value; a stake error only when the stake differs. When the stake itself is invalid, do not compare the cap with it.
   - Points off: switch unchecked and disabled, described by the hint, link to `POINTS_PATH`, stored `enabled` sent back, the numbers stay editable.
7. **Copy** (`petBattleCopy`):
   - Title "Pet battles"; lead "Two members' pets fight at an arena on the map. Both stake the same number of cookies and the winner takes them all."
   - Switch "Turn pet battles on"; hint "Turning this off stops new battles. A battle that is already running finishes and pays out."
   - "Highest stake", "Cookies each member can stake in one battle, from 1 to 1,000."; "Daily stake cap", "Cookies one member can stake in a day, from 1 to 10,000. Not below the highest stake."
   - Errors "Enter a whole number from 1 to 1,000.", "Enter a whole number from 1 to 10,000.", "The daily cap can't be below the highest stake."
   - "Arena in C302" / "Arenas in C302, C401"; "Closed, room disabled: C210"; "No pet arena is placed. Nobody can battle until you place one in a room's layout."; "Every room with an arena is disabled, so nobody can battle."; link "Go to Rooms". Reuse the wording "Turn cookies on first" and "Go to Cookies settings".
8. **Dev pages and screenshots.** `/dev/gaming` gets `points=off`, `arenas=none|closed`, and `stake` and `cap` to type into the draft. Capture with Playwright at 1280 px and 390 px: `on`, `points-off`, `no-arena`, `cap-error` (`stake=60`). `/dev/arena-limit`: 1280 px and 390 px. The PR says that the editor itself opens only on a wide screen and that the section is hidden in production until SIM-267.
9. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`.

## Specialist input used
`consult-api-platform-engineer.md`
- **Adopted:** endpoints, tiers and view shape; validation order; advisory lock; audit shape; `points_off` only for off → on; disabled rooms listed but not usable; no index; every place that lists the limit code; separate load state.
- **Changed:** a wrong type in a known key is 422 with the field, not 400 (closer to the criterion).
- **Already done in SIM-260:** AI exclusion, `ARENA_KEY`, fixed size.

`consult-frontend-developer.md`
- **Adopted:** separate section, state and API files; cross-field error rule; points-off behaviour; no request below Admin; dev page parameters.
- **Changed:** a shared page frame instead of a slot in `GamingSettingsView` (approach 6). GET passes `{ tier: "user" }`, because `withAuth` requires a tier (`with-auth.ts:51`). Field name `dailyStakeCap`, after the SIM-260 column, not `dailyCap`.
- **Rejected:** a `/dev/arena-editor` page with the full editor. It needs stubs for four APIs and was not verified; the fallback the consult names shows the same two messages.

Both asked how battles stay off: see the top of this plan.

## Assumptions
- **Follows `work/tickets/SIM-260/plan.md`** and needs it merged: table and column names, `ARENA_KEY` (`arena.pet`), the AI exclusion and the decision for no one-arena index. If the merged code differs, take the names from the code.
- **SIM-267 must remove the development-only condition and merge last**, after SIM-265 and SIM-266. Its ticket does not say so yet and depends only on SIM-263 and SIM-264. The orchestrator should add both points to its ticket and board row.
- "Every save writes one audit row" means a save that changes something, as SiLoteri. Save is disabled while nothing changed.
- The arena list is in the member-readable GET: members can already see room codes and names.
- A room that got two arenas between SIM-260 and this ticket still opens. Its next save, and the AI step that changes the room size, are refused until one is removed.
- Applying an AI draft replaces the draft's fixtures, so it can drop a placed arena, as it does the kiosk today. Nothing is saved until the Admin saves, and Undo restores it. Not changed here.
- SIM-264 decides whether this GET counts as a battle request that resolves overdue rounds; here it only reads.
- **Hotspots:** no open ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. SIM-264 will also edit `src/lib/api/error.ts` and `src/ui/copy/api.ts`, and will add files in `src/server/pet-battle/`. SIM-260 edits `brief.ts` and several layout test files and merges first. SIM-261 adds other files in `src/lib/pet-battle/`.

## Blocking questions
None.

## Split proposal
None required. The estimate is about 650 production lines and 600 test lines, above the ~400 guide. It stays one cycle
because nearly all of it mirrors existing SiLoteri and jukebox code, with no migration; SIM-216, the same shape, was
planned as one ticket. If the reviewer or Ming wants smaller diffs:
- **(a) Server:** steps 2–5 with their tests, including the `arena_limit` copy and `/dev/arena-limit`. This alone unblocks SIM-264.
- **(b) UI:** steps 6–8, needed before SIM-267.
