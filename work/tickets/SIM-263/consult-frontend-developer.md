# SIM-263 frontend consult (read-only)

## Findings
- **Blocked by SIM-260.** SIM-260 is BACKLOG. `arena.pet`, the settings table and the sprite registry entry do not exist in `src/` yet (grep for `arena` finds nothing).
- **The closest precedent for `arena_limit` is the jukebox, not the kiosk the ticket names.** The jukebox limit is per room (`src/lib/validate/layout.ts:172-173`, copy `src/ui/copy/roomlayout.ts:120`). The kiosk limit is per org and needs a DB index mapping (`src/server/layout/save.ts:46`, `pg-error.ts:3-8`), which the arena does not.
- **The Gaming view is SiLoteri-only.** `GamingSettingsView.tsx:42-65` renders `SiLoteriSection` from a single `GamingForm`. `GamingSettingsPage.tsx:42-45` loads one view and remounts on `key={JSON.stringify(data)}`.
- **Reusable UI:** `Group`, `NumberField` and `Switch` in `src/ui/points/PointsSettingsView.tsx:238-322` already provide labels, `aria-invalid`, `aria-describedby` and numeric input mode.
- **Points-off pattern:** `switchState` (`gaming-state.ts:137-141`) shows off and disabled. `settingsFromForm` (`:80-88`) resends the stored `enabled`. The hint and link are at `SiLoteriSection.tsx:89-99`, and the copy "Turn cookies on first" is at `copy/gaming.ts:24`.
- **API pattern:** `src/app/api/lottery/settings/route.ts:37-52` returns 400 for a bad body, 422 `invalid_settings` with `field`, and 409 `points_off`. Its GET is Admin-only (`:33`), but GAM-08 lets any member read.
- **Audit pattern:** `src/server/lottery/admin-settings.ts:104-151` writes `meta.changed` with old and new values, and writes no row when nothing changed (`:107`).

## Recommendations
**Component and state reuse (AC1, AC6)**
- Add a self-contained `PetBattleSection` (pure), plus `pet-battle-state.ts`, `pet-battle-api.ts` and a small container with its own `useLoaded`. Do not widen `GamingForm` or `createGamingApi`: they are typed to the lottery, and a shared remount key would let saving one section discard the other's draft.
- Give `GamingSettingsView` a slot (for example `petBattles?: ReactNode`) outside `Body`, so a lottery load error does not hide the section. Do not render the slot when `access === "forbidden"`, so nothing is fetched below Admin.
- Use one `Card` with `h2`, `form aria-labelledby`, `noValidate` and its own Save button and `role="status"`. Do not reuse `gamingCopy.applyNote` ("from the next draw"). Put copy in `src/ui/copy/pet-battle.ts` (D36).
- Keep types, defaults and ranges in `src/lib/pet-battle/settings.ts` and the validator in `src/lib/validate/` (R1), shared by UI and route.

**Points off (AC3)**
- Same as SiLoteri: switch unchecked and disabled, `aria-describedby` pointing at the hint, link to `POINTS_PATH`, stored `enabled` resent. The two limits stay editable. The server refuses only the change from off to on, with 409 `points_off`.

**Validation (AC1, AC2)**
- Fields: `maxStake` 1-1000 and `dailyCap` 1-10,000 (names should follow SIM-260). Parse whole numbers as `parseNumber` does (`gaming-state.ts:49-56`).
- Attach "cap below highest stake" to `dailyCap`. Show it when **either** field differs from the saved value. Copying the "touched" filter at `SiLoteriSection.tsx:49-55` unchanged would hide the error when only the highest stake is raised, leaving Save disabled with no explanation.
- Map a server `field` to the same inline error.
- GET uses `withAuth` with no tier, PUT uses `{ tier: "admin" }`. Scope by `ctx.scope` (R6, R7).

**Arena list (AC4)**
- Return `arenas: [{ roomCode, roomName, roomDisabled }]` in the GET, ordered by room code.
- Show "Arenas in C302, C401", marking disabled rooms. With none usable, say nobody can battle and link to `/rooms`, as at `SiLoteriSection.tsx:289-296`. Long lists must wrap at 390 px.

**`arena_limit` (AC5)** The editor needs no new component, only registration of the code:
- `validate/layout.ts:44-45` (union) and `:172-174` (rule, next to the jukebox check). This sits in the shared check, so it covers both the client and the route.
- `lib/api/error.ts:31-32`.
- `ui/copy/roomlayout.ts:120-121`, under `refused`. A second placement is then refused in the editor through `tryPlace` and the `refused` notice (`editor-state.ts:282`).
- `ui/copy/api.ts:33-35`, so a server refusal reads well in `SaveErrorBanner` (`EditorViews.tsx:92`).
- `lib/layout-editor/save-errors.ts:9-15` (`INVALID`). Without this the banner offers "Try again".
- `lib/layout-ai/compile-gate.ts:69-70` (`"limit"`).
- `lib/layout-ai/brief.ts:28`: return null for the arena key (the generator never places one).
- No DB index: the limit is per room, as for the jukebox. The planner should confirm the save replaces that room's fixtures under its lock.

**Tests (R5)**
- Validator: defaults, each bound, non-integers, cap below stake.
- State: points off keeps the stored `enabled`; the cross-field error shows after changing only the stake; a failed save keeps the draft.
- Render (`renderToStaticMarkup`, as in `GamingSettingsPage.test.tsx`): on, off, points off, no arena, arenas listed, disabled room, manager makes no fetch.
- API client and route: status and field mapping, GET for a member, PUT refused for a manager.
- DB: save, audit old/new, org scope; `arena_limit` with no write, and a second room allowed (beside `layout.db.test.ts:839`).
- Editor: `place-tool.test.ts` (beside `:252`), `save-errors.test.ts`, `validate/layout.test.ts`, the AI `itemRole` test and `ruleCode` mapping.

**Screenshots without sign-in**
- Extend `src/app/dev/gaming/GamingDemo.tsx` to pass a `PetBattleSection` with fixtures into the slot. Add `?points=off` and `?arenas=none` in `page.tsx`, which is already gated to development. Capture at desktop and 390 px.
- For the refusal, add a `/dev/arena-editor` page. `LayoutEditor` receives its APIs and catalog as props (`LayoutEditor.tsx:66-91`), so stubs and a fixture `MapView` with one arena should work; place a second one with Playwright. I did not verify that every child component runs without providers. The fallback is rendering the editor's notice and `SaveErrorBanner` with the code.

## Risks
- Merging lets an Admin switch battles on before SIM-264 to SIM-267 are live, but the ticket says to keep them off in every org. Default off does not enforce that.
- The palette shows a placeholder until SIM-262.
- I did not check what applying an AI draft does to an arena already in the room. "Never places one" could still mean "removes the existing one", so the planner should check this.

## Open questions
1. How should "keep battles off until SIM-265/266/267" be enforced: a server or env gate, a disabled switch with a note, or holding the merge? Recommendation: decide this at planning. An env gate would need to be in the ticket plan (R3, R4).
2. AC2 and GAM-08 say "every save writes one audit row", while the lottery pattern writes none when nothing changed. Recommendation: follow the pattern (Save is disabled when the form is clean) and record that reading. If taken literally, the server must write a row on every PUT.
3. "Any member can read": should the arena room list be in the member-readable GET too? Recommendation: yes, one shape, since room codes are already visible to members.

Files are under `/home/user/simap/`: `src/ui/gaming/`, `src/lib/validate/layout.ts`, `src/app/dev/gaming/`, `work/tickets/SIM-263/ticket.md`, `work/tickets/SIM-260/ticket.md`, `docs/spec-v1.md` (lines 878-882 and 3869-3883).
