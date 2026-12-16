Status: READY

# Plan — SIM-216: Configurations → Gaming page with the SiLoteri section (GAM-01)

> **Amended 2026-12-16 after the approval round** (batch 2026-12-16-2; ticket.md Notes; spec GAM-01, §4 Lottery rows,
> OQ-257, OQ-261, OQ-277, changelog 2026-12-16; `work/decisions.md` D210 (g)–(k)):
> - **No ticket-cap setting** (OQ-257, D210 (i)): the "tickets per member per draw" field is gone from the page, validator,
>   settings types/defaults/ranges, route body, audit values and tests. SIM-214 drops `ticket_cap` from
>   `lottery_settings` and `lottery_draws`. The page shows the fixed limit as a rules line built from SIM-215's
>   `LOTTERY_MAX_TICKETS_PER_MEMBER` (500) in `src/lib/lottery/types.ts`. The PUT body is now exactly **five** keys.
> - **Sales close 1 minute before the draw** (OQ-261, D210 (g)), was 5: enable/re-enable opens the first slot more than
>   1 minute away (SIM-215); A7 and the enable db test say 1 minute.
> - OQ-267 intervals and OQ-277 ranges (without cap) accepted (D210 (j)); `price_changed` kept (D210 (k), SIM-217, no
>   effect here). Everything else is unchanged.

## Scope summary
Sources: `docs/spec-v1.md` GAM-01 (3130-3154), GAM-02 *Schedule*, *Settlement* and *Off* (3157-3160, 3178-3192), GAM
constraints (3109-3124), SHL-05 (1390-1393), OQ-257, OQ-261, OQ-263, OQ-265, OQ-267, OQ-268, OQ-277, OQ-279
(4477-4575), changelog 2026-12-16 (4589); `work/decisions.md` D210 (12), amendment (b) and (g)–(k). The spec wins over the
ticket and the consults (CLAUDE.md); deviations are under Specialist input and Assumptions.

- SHL-05 (1390-1393): "Game settings are one Admin sub-entry **Gaming** (`/configurations/gaming`), placed right after
  **Cookies** … The shipped order is then Device types, Map items, Characters, Theme, Music, Cookies, Gaming,
  Announcements, AI."
- GAM-01 (3131-3132): "An Admin page (clean UI kit) at Configurations → **Gaming** … Managers and Users do not see the
  entry; the API refuses their writes (403 from the auth wrapper, R7) and their reads of Admin-only fields."
- GAM-01 (3133-3136): "Section **SiLoteri** with: an on/off switch (default **off**, no row = off; OQ-263), **draw
  interval** (1, 2, 3, 4, 6, 8, 12 or 24 hours, default 4 …), **ticket price** (default 10), **starting jackpot**
  (default 1000) and **show winner names** (default on, OQ-265). There is no ticket-cap setting: the only limit is a
  fixed 500 tickets per member per draw (OQ-257). Ranges per OQ-277; anything else 422 `invalid_settings` with the
  field."
- GAM-01 (3137-3138): "While points are off (PTS-02) the switch is disabled with "Turn cookies on first" and a link to
  Configurations → Cookies."
- GAM-01 (3139-3143): "**Changes apply from the next draw** (OQ-268): each draw copies the price when it opens … The page
  says "Changes apply from the next draw" under the Save button."
- GAM-01 (3144-3147): "**Status block** (read-only): current draw no., draw time (UTC+7), current jackpot, number of
  tickets sold in the open draw (a count only, no names or numbers), and where the kiosk is ("Kiosk in C302") or the hint
  **"No SiLoteri kiosk is placed. Members cannot buy tickets until you place one in a room's layout"** with a link to the
  Rooms list (D210 decision 11)."
- GAM-01 (3148-3151): "Turning SiLoteri **off** only stops new purchases … Every draw that already has tickets still
  settles at its draw time and pays out normally (GAM-02); no new draw opens after it. The carried jackpot is kept for a
  later re-enable. Turning points off does the same for SiLoteri. The page then shows "SiLoteri is off. Draw #12 still
  settles at 16:00" while such a draw is pending."
- GAM-01 (3152-3154): "Every save writes one audit row (SYS-03) with old and new values (OQ-279). Any member may read
  the public values … Keyboard-operable, screen-reader labelled, works at 390 px."
- GAM-02 (3158-3160): "On enable the first draw time is the first slot more than 1 minute away (OQ-261). Sales close
  **1 minute** before the draw time (OQ-261)."
- GAM-02 (3180-3181): a draw settles lazily on "any SiLoteri read or write, **the Gaming page**, and the own balance
  read".
- GAM-02 (3190-3191): "re-enabling opens a draw at the first slot more than 1 minute away, with the carried jackpot and
  no new seed unless the last draw was won."
- OQ-277 (4573-4574): "ticket price 1–1000 …; starting jackpot 0–100,000 (no cap setting, OQ-257). Out of range 422."
  Accepted 2026-12-16 (D210 (j)).
- OQ-257 (4482-4484): "no limit on the tickets a draw sells and no Admin cap setting; a fixed limit of 500 tickets per
  member per draw".
- GAM constraints (3112-3113, 3123-3124): "The UI says "Just for fun. Cookies have no cash value."" "Words in
  `src/ui/copy/gaming.ts` … cookie wording and icon per PTS-11."
- D210 (12): "A new Configurations sub-entry **Gaming** (Admin; future games add sections) with a first section SiLoteri:
  enable switch, draw interval, ticket price, default jackpot; org-scoped (R6), audited, changes apply from the next draw".
- Ticket AC: Admin only, refusal before any write (R7); 422 with field messages; saves audited; off stops new purchases
  only; no kiosk → hint. (The ticket summary still lists "ticket cap"; the spec and Ming's answer win, see ticket Notes
  2026-12-16.)

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Nav: `gaming` sub-entry after Cookies (`/configurations/gaming`, icon `sports_esports`, Admin only) in the rail group, the icons-only menu and the mobile Configurations cards; hidden for Manager/User. Order: Device types, Map items, Characters, Theme, Music, Cookies, Gaming, Announcements, AI. | `nav.test.ts` (updated lists), `ConfigurationsView.test.tsx`, `NavGroup.test.tsx`, `AppShellView.test.tsx`, `icons.test.ts` (unchanged, covers the new icon). |
| 2 | `GET` and `PUT /api/lottery/settings` are `withAuth({tier: "admin"})`; a Manager or User gets 403 `forbidden`, no token 401, from the wrapper before any service call (no write, no settle) (R7, ticket AC 1). | `src/app/api/lottery/settings/route.test.ts › Manager and User get 403 on GET and PUT before any service mock is called`, `› no token: 401`; `routes-guarded.test.ts` (automatic). |
| 3 | PUT validates the exact **five-key** body (`enabled`, `intervalHours`, `ticketPrice`, `startingJackpot`, `showWinnerNames`): wrong shape/type or any other key (including `ticketCap` and `carriedJackpot`) → 400 `invalid_request`; interval not in {1,2,3,4,6,8,12,24}, price outside 1–1000, starting jackpot outside 0–100,000, or a non-integer number → 422 `{error:{code:"invalid_settings", field}}`; nothing is written (ticket AC 2, OQ-257, OQ-277). | `lottery-settings.test.ts` (boundaries, `ticketCap` refused as an extra key); `route.test.ts › 422 invalid_settings with field … save not called`. |
| 4 | Each save that changes something writes one `lottery.settings_update` audit row with `{changed: {key: {old, new}}}` (keys only from the five settings) in the save transaction; no change → no update, no audit row (ticket AC 2, OQ-279). | `admin-settings.db.test.ts › audit (db)`. |
| 5 | The save takes the `simap.lottery:<org>` advisory lock (`lockLottery(c, scope, "wait")`) before reading/updating `lottery_settings`, and never writes `carried_jackpot` (SIM-215 A5). | `admin-settings.db.test.ts › lock (db) › a save waits while another transaction holds the lottery lock`; `› carried_jackpot unchanged by saves (insert and update paths)`; reading the SQL (no `carried_jackpot` in the upsert). |
| 6 | Enabling (stored off → on) while points are off is refused 409 `points_off` before any write; a save that keeps the stored `enabled` value is accepted while points are off (other fields stay editable). | `admin-settings.db.test.ts › points off (db)`; `route.test.ts › 409 points_off`. |
| 7 | Turning off stops sales only: saving `enabled: false` leaves the open draw, its tickets, the ledger and `carried_jackpot` untouched; a due draw with tickets still settles and pays; no new draw opens (ticket AC 3, D210 (b)). | `admin-settings.db.test.ts › off (db)` (2 tests). |
| 8 | After a committed save the route runs `settleDue` (errors logged as `{event:"lottery_settle_failed", code}`, never fail the response), so a first enable or re-enable opens a draw at once (first slot more than 1 minute away, OQ-261) and the PUT response shows it; GET also settles first (GAM-02 "the Gaming page"). | `admin-settings.db.test.ts › enable opens a draw (db)` (2 tests); `route.test.ts › GET calls settleDue then readLotteryAdmin`, `› PUT: save then settleDue then readLotteryAdmin`, `› settleDue throws: still 200`. |
| 9 | Admin view: settings (no row = defaults off/4/10/1000/on), `pointsOn`, the earliest unsettled draw (draw no., draw time, jackpot = `drawJackpot(carry, seed, revenue)`, tickets sold as a count) and the kiosk (room code/name, room disabled); never number, salt, ticket numbers or members; R6: another org's data never appears. | `admin-settings.db.test.ts › read (db)`. |
| 10 | Page: Admin sees h1 Gaming, SiLoteri section with status block and form (switch, interval select, price, starting jackpot, show names; **no cap field**), the fixed-limit rules line "Each member can buy up to 500 tickets per draw." (from `LOTTERY_MAX_TICKETS_PER_MEMBER`), one Save, "Changes apply from the next draw." under it; Manager/User see the no-access text and no API call. | `GamingSettingsPage.test.tsx`, `GamingSettingsView.test.tsx`. |
| 11 | Points off: the switch is disabled and unchecked, with "Turn cookies on first" (linked by `aria-describedby`) and a link to `/configurations/points` outside the label; the other fields stay editable. | `GamingSettingsView.test.tsx › points off …`; `gaming-state.test.ts › switchState`. |
| 12 | Status block states: no draw; open draw (Draw #N, "Draws at HH:MM (UTC+7)", jackpot in cookies, tickets sold); off with a pending draw ("SiLoteri is off. Draw #N still settles at HH:MM."); kiosk "Kiosk in C302"; kiosk room disabled; no kiosk → the spec hint with a link to `/rooms` (ticket AC 4). No copy mentions a 5-minute sales close. | `GamingSettingsView.test.tsx` (one test per state); `gaming-state.test.ts › statusKind`. |
| 13 | Client validation mirrors the server (digits only after trim; per-field messages); a server 422 shows the message under its field with `aria-invalid`; a 409/other code shows in `role="alert"`; success shows "Gaming settings saved." in `role="status"` and replaces form and status with the PUT response. | `gaming-state.test.ts`, `gaming-api.test.ts`, `GamingSettingsView.test.tsx`. |
| 14 | Copy only in `src/ui/copy/gaming.ts` (plus shell/configurations/api entries); no "points" wording; no literals in components. | `copy.test.ts`, `no-literals.test.ts` (automatic). |
| 15 | R1: route → `@/server/lottery/*`, `@/lib/*`; UI imports only `@/lib` and `@/ui`; new server file starts with `import "server-only"`. | `pnpm check:layers`. |
| 16 | All checks green: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`. | Run them; paste results in impl-log. |

## Ming verification after merge
- On a deployed org with cookies on: open Configurations → Gaming at 390 px and on desktop; turn SiLoteri on, Save, see
  "Draw #1 … Draws at HH:MM (UTC+7)" and the kiosk hint (no kiosk yet, SIM-218 places it).
- Change interval and ticket price, Save: the open draw keeps its time and price; the next draw opened after it uses the
  new values (ticket Test plan "Manual"; needs waiting for a draw time).
- Turn SiLoteri off with a draw holding tickets: the page shows "SiLoteri is off. Draw #N still settles at HH:MM.", and the
  draw still pays at its time (needs SIM-217 to buy tickets).
- Audit log shows one `lottery.settings_update` row per Save with old and new values.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/settings.ts` | **New.** `LotterySettings` type (`enabled`, `intervalHours`, `ticketPrice`, `startingJackpot`, `showWinnerNames`; no cap); `LOTTERY_SETTINGS_COLUMNS` (API key → SIM-214 column: `enabled`, `draw_interval_hours`, `ticket_price`, `starting_jackpot`, `show_winner_names`; **no** `carried_jackpot`, no `ticket_cap`); `LOTTERY_SETTINGS_DEFAULTS` (false, 4, 10, 1000, true); `LOTTERY_RANGES` (`ticketPrice: [1, 1000]`, `startingJackpot: [0, 100_000]`); `lotterySettingsFromRow(row \| undefined)`; `LotterySettingsField` (`"intervalHours" \| "ticketPrice" \| "startingJackpot"`); `LotteryAdminView` DTO (API contract). Imports `LOTTERY_INTERVALS` from SIM-215's `types.ts`. | One source for ranges/shape used by validator, server and UI (UX consult, R1). | No |
| `src/lib/validate/lottery-settings.ts` | **New.** `validateLotterySettingsPut(input)` → `{ok:true, value: LotterySettings} \| {ok:false, kind:"body"} \| {ok:false, kind:"field", field}`. | GAM-01 ranges, OQ-277, CLAUDE.md validators in `src/lib/validate/`. | No |
| `src/lib/validate/lottery-settings.test.ts` | **New.** | R5. | No |
| `src/lib/api/error.ts` | Add `"invalid_settings"` to `API_ERROR_CODES` (after `"invalid_points"`, line 136); extend the `field` doc comment (188) to "invalid_mission / invalid_settings". | Spec code `invalid_settings` with the field. | No |
| `src/ui/copy/api.ts` | `invalid_settings: "Check the highlighted settings."` next to `invalid_points` (149). | Forced by `satisfies Record<ApiErrorCode, string>` (189). | No |
| `src/server/lottery/admin-settings.ts` | **New.** `import "server-only"`; `readLotteryAdmin(db, scope)` and `saveLotterySettings(pool, scope, actorSub, put)` (Approach 3). | Ticket scope; SIM-215 A5. | No |
| `src/server/lottery/admin-settings.db.test.ts` | **New.** DB tests below. | R5; AC 4-9. | No |
| `src/app/api/lottery/settings/route.ts` | **New.** `GET`, `PUT` (contract below). | Ticket scope; path chosen to sit in SIM-215's `src/app/api/lottery/**` group without colliding with `GET /api/lottery`. | No |
| `src/app/api/lottery/settings/route.test.ts` | **New** (fake auth as `admin-points-routes.test.ts:30-60`; mocks `@/server/db/pool`, `@/server/lottery/admin-settings`, `@/server/lottery/settle`). | R5, R7. | No |
| `src/lib/nav.ts` | `NavId` (5-26) and `ConfigChildId` (29-37) get `"gaming"` after `"points"`; `export const GAMING_PATH = "/configurations/gaming";` after `POINTS_PATH` (57); child `{ id: "gaming", href: GAMING_PATH, icon: "sports_esports", minTier: "admin", placement: "rail" }` after the `points` child (76). No `needsPoints` (UX consult). | SHL-05 order. | No |
| `src/lib/nav.test.ts` | Insert `"gaming"` after `"points"` at 62, 73, 89, 189 and `"/configurations/gaming"` after `/configurations/points` in the href lists near 112 and 167. | Order test. | No |
| `src/lib/icons.ts` | Add `"sports_esports"` between `"space_dashboard"` and `"star"` (59-60). `iconFontHref` builds the subset from the list, nothing else to update. | `Icon` only accepts listed names; `icons.test.ts` checks sort + nav coverage. | No |
| `src/ui/copy/shell.ts` | `nav.gaming: "Gaming"` after `points` (73). | `satisfies Record<NavId, string>` (77). | No |
| `src/ui/copy/configurations.ts` | `descriptions.gaming: "Set up SiLoteri and other games played with cookies."` after `points` (12). | `satisfies Record<ConfigChildId, string>` (15). | No |
| `src/ui/configurations/ConfigurationsView.test.tsx` | Add `"/configurations/gaming"` after line 19 and `"gaming"` after line 35. | Order test. | No |
| `src/ui/NavGroup.test.tsx` | Add `"/configurations/gaming"` after line 42. | Order test. | No |
| `src/ui/AppShellView.test.tsx` | Add `"/configurations/gaming"` after line 468. | Order test. | No |
| `src/ui/copy/gaming.ts` | **New.** `gamingCopy` (Approach 6). | D36. | No |
| `src/ui/gaming/gaming-api.ts` | **New.** `createGamingApi(fetcher)` → `get()`, `put(settings)`; path `/api/lottery/settings`; result `{ok:true, value: LotteryAdminView} \| {ok:false, code, field?}`; never throws (pattern `src/ui/points/points-api.ts`). | Client. | No |
| `src/ui/gaming/gaming-api.test.ts` | **New.** | R5. | No |
| `src/ui/gaming/gaming-state.ts` | **New.** `canManageGaming`, draft/form types, `formFromSettings`, `validateForm`, `settingsFromForm`, `initialForm`, `setField`, `isDirty`, `startSave`, `settleSave`, `switchState`, `statusKind`, `intervalOptions` (pattern `src/ui/points/points-state.ts`). | Page state (ticket Test plan "page state"). | No |
| `src/ui/gaming/gaming-state.test.ts` | **New.** | R5. | No |
| `src/ui/gaming/GamingSettingsPage.tsx` | **New.** `"use client"`; tier gate, `useLoaded(api.get)`, `GamingFormPanel key={JSON.stringify(view)}` with `busy`/`mounted` refs (copy of `PointsSettingsPage.tsx:23-103`). | Page. | No |
| `src/ui/gaming/GamingSettingsPage.test.tsx` | **New** (pattern `PointsSettingsPage.test.tsx`). | R5. | No |
| `src/ui/gaming/GamingSettingsView.tsx` | **New.** Pure view: h1 + lead, loading/error/forbidden states, renders `SiLoteriSection`. | Page shell; future games add sections (SHL-05). | No |
| `src/ui/gaming/SiLoteriSection.tsx` | **New.** The SiLoteri `Card`: `<h2>`, status `<dl>`, `<form noValidate>` with groups and footer. | GAM-01; UX consult "own component". | No |
| `src/ui/gaming/GamingSettingsView.test.tsx` | **New.** | R5. | No |
| `src/ui/points/PointsSettingsView.tsx` | Add `export` to `Group` (238), `NumberField` (247), `Switch` (293); `Switch` gets optional `describedBy?: string` appended to `aria-describedby` (308). No behaviour change for Cookies. | Reuse the existing accessible field markup instead of copying it. | No |
| `src/ui/index.ts` | `export { GamingSettingsPage } from "./gaming/GamingSettingsPage";` after line 40. | Pages import from `@/ui`. | No |
| `src/app/(app)/configurations/gaming/page.tsx` | **New.** Same three lines as `configurations/points/page.tsx` with `GamingSettingsPage`. | Route `/configurations/gaming`. | No |

No High path (`src/server/http/**`, `src/server/identity/**`, migrations, config untouched). No other file. Not touched:
`db/migrations/**` (SIM-214), `src/lib/lottery/types.ts` (SIM-215; `LOTTERY_INTERVALS` and
`LOTTERY_MAX_TICKETS_PER_MEMBER` imported as is), `settle.ts`, `kiosk.ts`, `src/test/db/lottery.ts` (SIM-215; used as
is), `src/app/api/lottery/route.ts` (SIM-215's public read), `src/ui/copy/copy.test.ts` (its nav loop covers `gaming`
with no edit).

## Data model / migration
None. SIM-214 owns `lottery_settings` (see Assumptions A1; no `ticket_cap` column after the approval round). This ticket
reads `lottery_settings`, `lottery_draws` (explicit non-secret columns only), `lottery_tickets` (count and price sum
only), `points_settings.enabled`, and through SIM-215's `findKiosk` `layout_fixtures`/`rooms`; it writes only
`lottery_settings` (five setting columns + `updated_by`, `updated_at`) and `audit_log`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/lottery/settings` | none | 200 `LotteryAdminView`, `Cache-Control: no-store` | 200; 503 `unavailable`; 401/403 only from `withAuth` | `withAuth({tier: "admin"})` (Admin from `org_roles` or the D86 grant) |
| PUT | `/api/lottery/settings` | `{enabled: boolean, intervalHours: number, ticketPrice: number, startingJackpot: number, showWinnerNames: boolean}` (exactly these five keys) | 200 `LotteryAdminView` (after save and settle), `Cache-Control: no-store` | 200; 400 `invalid_request` (not JSON, not an object, missing/extra key such as `ticketCap`, wrong JSON type); 422 `{error:{code:"invalid_settings", field}}` (`field` ∈ `intervalHours`, `ticketPrice`, `startingJackpot`); 409 `points_off` (enabling while points are off); 503 `unavailable`; 401/403 only from `withAuth` | `withAuth({tier: "admin"})`; D86 super-admin writes get the wrapper's `access.super_admin` audit |

```ts
LotteryAdminView = {
  settings: LotterySettings;          // no row = LOTTERY_SETTINGS_DEFAULTS; five keys, no cap
  pointsOn: boolean;                  // points_settings.enabled (no row = false)
  draw: {                             // earliest unsettled draw (lowest draw_no), null if none
    drawNo: number; drawAt: string;   // ISO UTC
    jackpot: number;                  // drawJackpot({carryIn, seedAdded, revenue})
    ticketsSold: number;              // count of active tickets, Admin only (PTS-10: a count, never who/which)
  } | null;
  kiosk: { roomCode: string; roomName: string; roomDisabled: boolean } | null;
}
```
The validator checks the order: shape and JSON types (400), then `intervalHours`, `ticketPrice`, `startingJackpot`
(first failing field, 422). A number that is not an integer (1.5) is a 422 for its field.

## Tests to write
Unit (`pnpm test`):
| Test (file › name) | Covers |
|---|---|
| `lottery-settings.test.ts › accepts the defaults and every boundary: price 1/1000, starting jackpot 0/100000, each interval 1,2,3,4,6,8,12,24` | OQ-277, OQ-267. |
| `› 422 field: intervalHours 0,5,7,25; ticketPrice 0,1001,1.5; startingJackpot -1,100001,0.5` | Ranges, integers. |
| `› first failing field wins (interval before price)` | Deterministic field. |
| `› 400 body: null, array, string, missing key, extra key (carriedJackpot), extra key (ticketCap: 10), enabled "true", ticketPrice "10", showWinnerNames 1` | Shape; `carriedJackpot` and a cap can never be sent (OQ-257). |
| `› the value has exactly the five keys` | No passthrough. |
| `route.test.ts (lottery settings) › every export goes through withAuth` | R7. |
| `› Manager and User get 403 forbidden on GET and PUT; no service or settle mock called` | Ticket AC 1, R7. |
| `› no bearer: 401 unauthenticated; no mock called` | R7. |
| `› PUT 400 invalid_request for invalid JSON and a bad shape; save not called` | Contract. |
| `› PUT 422 {code: invalid_settings, field: "ticketPrice"} for 1001; save not called` | Ticket AC 2. |
| `› PUT 409 points_off when the service refuses; settleDue not called` | Points gate. |
| `› PUT success: saveLotterySettings(pool, scope, sub, value) then settleDue then readLotteryAdmin; 200 with the view, no-store` | AC 8. |
| `› PUT: settleDue throws after the save → logs {event:"lottery_settle_failed", code} only, still 200 with the view` | Never 401/403 or 500 after a write (R7). |
| `› GET: settleDue then readLotteryAdmin; settleDue throws → still 200` | GAM-02 "the Gaming page". |
| `› 503 unavailable without a pool (GET and PUT, PUT after validation)` | Contract. |
| `gaming-state.test.ts › canManageGaming: admin true; manager, user, null false` | Gate. |
| `› validateForm: "1","1000"," 10 " ok; "0","1001","+5","1.5","1e3","", "-5" → price message; jackpot "0","100000" ok, "100001" error` | Mirrors server. |
| `› isDirty / startSave: clean → null; invalid → null; saving → null; dirty valid → saving` | Save model. |
| `› settleSave: ok → saved view replaces form, status saved; 422 with field → status error, errorField set; 409 points_off → status error, code kept, draft kept` | Save results. |
| `› settingsFromForm sends the stored enabled while points are off (switch cannot change it); the result has exactly the five keys` | Points-off save; no cap. |
| `› switchState: points on → {checked: draft.enabled, disabled: saving}; points off → {checked: false, disabled: true} even when stored enabled` | GAM-01 points off. |
| `› statusKind: no draw → "none"; draw + enabled + pointsOn → "open"; draw + (off or points off) → "offPending"` | Status states. |
| `› intervalOptions: 8 options in LOTTERY_INTERVALS order with "1 hour" / "4 hours" labels` | Select. |
| `gaming-api.test.ts › get: 200 with a full view → ok; missing or mistyped key → internal; error body → its code; ApiAccessError signed_out → unauthenticated; fetch throws → unavailable` | Client. |
| `› put: PUT /api/lottery/settings with exactly the five keys; 422 → {code: "invalid_settings", field}; unknown field value (e.g. "ticketCap") dropped; 2xx with unreadable body → internal-safe fallback (re-get)` | Client. |
| `GamingSettingsPage.test.tsx › manager and user see gamingCopy.noAccess and the API is never called` | Ticket AC 1. |
| `› admin starts in the loading state (aria-busy) with no form` | Loading. |
| `GamingSettingsView.test.tsx › one h1 Gaming, lead, h2 SiLoteri, "Just for fun. Cookies have no cash value."` | Structure, constraint copy. |
| `› ready form: switch role=switch, interval select with 8 options (selected 4), price/jackpot inputs labelled, no "Tickets per member" input, rules line "Each member can buy up to 500 tickets per draw.", show names switch, fieldsets with legends, Save disabled when clean, applyNote under Save` | GAM-01 fields, OQ-257, a11y. |
| `› points off: switch disabled and unchecked, aria-describedby contains the pointsOff hint id, link href /configurations/points outside the label; price input still enabled` | AC 11. |
| `› status none: "No draw is open." (and the enable hint while off)` | AC 12. |
| `› status open: Draw #12, "Draws at 16:00 (UTC+7)" for 09:00Z, jackpot "1,234 cookies", tickets sold 7` | AC 12. |
| `› status offPending: "SiLoteri is off. Draw #12 still settles at 16:00."` | GAM-01 off. |
| `› kiosk placed: "Kiosk in C302"; room disabled: the closed-room line; none: the spec hint in role=status with a link to /rooms` | Ticket AC 4. |
| `› field error from 422: message under Ticket price, input aria-invalid=true` | AC 13. |
| `› error status shows apiErrorMessage in role=alert; saved shows "Gaming settings saved." in role=status; saving → button aria-busy` | AC 13. |
| `› error state (load failed) shows the message and a Try again button` | Load error. |
| Updated: `nav.test.ts`, `ConfigurationsView.test.tsx` (+ `descriptions.gaming` toBe the copy), `NavGroup.test.tsx`, `AppShellView.test.tsx` | AC 1. |
| Existing: `PointsSettingsView.test.tsx`, `PointsSettingsPage.test.tsx` unchanged and green | Export-only change. |

DB (`pnpm test:db`), new `src/server/lottery/admin-settings.db.test.ts` (fixtures `testPool`, `assertTestDb`, `newOrg`,
`addMember`, `addRoom`, `waitForLockWait` from `@/test/db/fixtures`; `enablePoints`, `lotterySettings`, `insertDraw`,
`buyTicket`, `placeKiosk` from SIM-215's `@/test/db/lottery`; `settleDue` from `@/server/lottery/settle` to mimic the route):
| Test (file › name) | Covers |
|---|---|
| `read (db) › no settings row: defaults, pointsOn false, draw null, kiosk null` | No row = off. |
| `› open draw with carry 500, seed 0 and 3 tickets of 10: draw {drawNo, drawAt, jackpot 530, ticketsSold 3}; two unsettled draws → the lower draw_no` | Status block. |
| `› JSON.stringify(view) contains neither the draw's salt hex nor a "number" key; no member id or display name` | GAM-07, PTS-10. |
| `› kiosk placed → {roomCode, roomName, roomDisabled false}; room disabled → roomDisabled true` | Kiosk line. |
| `› R6: org B's settings, draw and kiosk never appear in org A's view` | R6. |
| `save (db) › first save inserts the row with the five values, updated_by = actor, updated_at set` | Insert path. |
| `› second save updates only changed values; the returned admin view (readLotteryAdmin) shows them` | Update path. |
| `› carried_jackpot unchanged by saves: 777 before → 777 after an update; a new row gets the column default` | SIM-215 A5. |
| `audit (db) › one lottery.settings_update row, entity lottery_settings, entity_id null, meta.changed = {ticketPrice:{old:10,new:20}, intervalHours:{old:4,new:2}}` | OQ-279. |
| `› a save with no change writes no update and no audit row (updated_at unchanged)` | No-op. |
| `› first save against no row records old = defaults` | Old values. |
| `lock (db) › a save waits while another transaction holds the lottery lock (waitForLockWait sees the advisory wait); after release it commits` | SIM-215 A5 lock. |
| `points off (db) › stored off + points off + enabled true → {ok:false, code:"points_off"}; no row, no audit, no draw` | Refusal before write. |
| `› stored on + points off + same enabled with a new price → saved and audited` | Points-off editing. |
| `off (db) › enabled true → false with an open draw holding tickets: draw row, ticket rows, ledger rows and carried_jackpot unchanged` | Ticket AC 3. |
| `› off with a due draw holding a winning ticket: settleDue after the save settles it, writes the lottery_prize row, opens no new draw` | GAM-01 / D210 (b). |
| `enable opens a draw (db) › first enable (points on, no draws) + settleDue: draw 1 at the first aligned slot more than 1 min away, jackpot = starting jackpot, readLotteryAdmin shows it` | Re-enable at once; OQ-261. |
| `› re-enable after a not-won settled draw with carried_jackpot 500: next draw_no, jackpot 500 (no seed)` | GAM-02 *Off*. |
| `› price change with a selling draw: the draw keeps its ticket_price` | OQ-268 (snapshot). |
| `› boundary values (price 1000, starting jackpot 100000, interval 24) are accepted by the SIM-214 checks` | Lib ranges = DB checks. |

## Approach
1. **Lib** `src/lib/lottery/settings.ts` (pure, imports only `@/lib/lottery/types`), then the validator and its tests.
   Validator: `isRecord` + exact five keys (pattern `src/lib/validate/points.ts:26-32`); booleans `typeof === "boolean"`,
   numbers `typeof === "number"` else `kind: "body"`; then `LOTTERY_INTERVALS.includes`, `Number.isInteger` + range per
   `LOTTERY_RANGES` → `kind: "field"`.
2. **Error code** `invalid_settings` in `error.ts` and `api.ts`.
3. **Server** `src/server/lottery/admin-settings.ts` (`import "server-only"`, every query through `orgQuery`):
   - `readLotteryAdmin(db, scope)`: settings `select <LOTTERY_SETTINGS_COLUMNS> from lottery_settings where org_id = $1`
     → `lotterySettingsFromRow`; `pointsOn = (await readPointsSettings(db, scope)).enabled`
     (`src/server/points/settings.ts:12`); draw: `select d.draw_no, to_char(d.draw_at at time zone 'UTC', ${ISO}) as
     draw_at, d.carry_in, d.seed_added, (select coalesce(sum(t.price_paid), 0)::int from lottery_tickets t where
     t.org_id = d.org_id and t.draw_id = d.id and t.status = 'active') as revenue, (select count(*)::int …same…) as sold
     from lottery_draws d where d.org_id = $1 and d.status = 'open' order by d.draw_no limit 1` (explicit columns; never
     `number`, `salt`, `select *`; `ISO` from `src/server/requests/requests.ts` as `settings-write.ts:6`); jackpot via
     `drawJackpot` (SIM-215 `src/lib/lottery/jackpot.ts`); kiosk via `findKiosk(db, scope)` mapped to `{roomCode,
     roomName, roomDisabled}`.
   - `saveLotterySettings(pool, scope, actorSub, put) → {ok: true} | {ok: false, code: "points_off"}` in `withTx`
     (`src/server/db/tx.ts:10`):
     1. `lockLottery(c, scope, "wait")` (SIM-215 A5: before touching `lottery_settings`, same order as settle).
     2. `pointsOn` via `readPointsSettings(c, scope)`; `old = lotterySettingsFromRow(select … from lottery_settings
        where org_id = $1 for update)`.
     3. `put.enabled && !old.enabled && !pointsOn` → return `{ok:false, code:"points_off"}` (no write happened; the empty
        transaction commits).
     4. `changed` = keys whose value differs (as `settings-write.ts:72-75`); none → return `{ok:true}`.
     5. Upsert: `insert into lottery_settings (org_id, enabled, draw_interval_hours, ticket_price, starting_jackpot,
        show_winner_names, updated_by, updated_at) select o.org_id, $2, $3, $4, $5, $6, $7::uuid, now()
        from (select $1::uuid as org_id) o where o.org_id = $1::uuid on conflict (org_id) do update set enabled =
        excluded.enabled, draw_interval_hours = …, ticket_price = …, starting_jackpot = …, show_winner_names = …,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at` — `carried_jackpot` appears in neither list
        (and there is no `ticket_cap` column, SIM-214).
     6. `writeAudit(c, scope, {actorSub, action: "lottery.settings_update", entity: "lottery_settings", entityId: null,
        meta: {changed}})` (`src/server/audit/write.ts:7`).
4. **Route** `src/app/api/lottery/settings/route.ts` (`dynamic = "force-dynamic"`, `NO_STORE`), pattern
   `src/app/api/admin/points/settings/route.ts` + `src/app/api/missions/respond.ts:22-27` for the field body:
   - `GET`: pool or 503; `try { await settleDue(pool, ctx.scope) } catch (e) { logSettleFailure(e) }`; return
     `readLotteryAdmin`.
   - `PUT`: `readJson` → 400; validate → 400 / 422 `{error:{code:"invalid_settings", field}}`; pool or 503; `r = await
     saveLotterySettings(...)`; refused → `apiError(409, "points_off")`; then guarded `settleDue` (as GET); return
     `readLotteryAdmin`. `logSettleFailure` writes `console.error(JSON.stringify({event: "lottery_settle_failed",
     code}))` with the SQLSTATE or `"error"` only, as SIM-215 (a pg error `detail` can contain a draw's salt; R3).
   - No 401/403 anywhere in the handler; after the save nothing returns an auth code (R7).
5. **Nav + copy wiring**: `nav.ts`, `icons.ts`, `shell.ts`, `configurations.ts`, `index.ts`, page file, the four test
   list updates.
6. **Copy** `src/ui/copy/gaming.ts` (`export const gamingCopy`), from the UX consult with these keys: `title`, `lead`,
   `noAccess`, `loading`, `retry`, `save`, `saving`, `saved`, `applyNote`; `siloteri.{title, lead, fun}` (`fun: "Just
   for fun. Cookies have no cash value."`); `enabled.{label, hint}` (hint: "Turning this off stops new ticket sales
   only. A draw that already has tickets still settles and pays out at its draw time. Nothing is cancelled or
   refunded."); `pointsOff.{hint: "Turn cookies on first", link: "Go to Cookies settings"}`; `sections.{draw, jackpot,
   display}`; `interval.{label, hint, option: (h) => h === 1 ? "1 hour" : \`${h} hours\`}`; `price`, `jackpot`,
   `showNames` `{label, hint}`; `limit: (n) => \`Each member can buy up to ${n} tickets per draw.\`` (rendered with
   `LOTTERY_MAX_TICKETS_PER_MEMBER`, formatted with `toLocaleString("en-US")`; no cap field, no cap copy);
   `status.{heading: "Current draw", draw: (n) => \`Draw #${n}\`, drawsAt: (t) => \`Draws at ${t} (UTC+7)\`, jackpot:
   "Jackpot", ticketsSold: "Tickets sold", none: "No draw is open.", noneOff: "A draw opens when you turn SiLoteri on and
   save.", offPending: (n, t) => \`SiLoteri is off. Draw #${n} still settles at ${t}.\`, kiosk: (room) => \`Kiosk in
   ${room}\`, kioskClosed: "The kiosk's room is disabled, so members cannot buy tickets.", noKiosk: "No SiLoteri kiosk is
   placed. Members cannot buy tickets until you place one in a room's layout.", roomsLink: "Go to Rooms"}`;
   `errors.{intervalHours, ticketPrice, startingJackpot}` (UX consult wording). No copy names a sales-close minute count
   (the status block lists only the draw time). No "points" word anywhere (`copy.test.ts:60-71`). Amounts via
   `cookies(n)` from `src/ui/copy/cookies.ts:13`; times via the existing UTC+7 `HH:mm` formatter `checkinTime(iso)` in
   `src/lib/presence/whos-here.ts:30` (no new helper).
7. **UI** (`src/ui/gaming/*`), modelled on `src/ui/points/*`:
   - `gaming-state.ts`: draft = `{enabled, intervalHours: number, ticketPrice: string, startingJackpot: string,
     showWinnerNames}`; form = `{saved: LotteryAdminView, draft, status: idle|saving|saved|error, errorCode,
     errorField}`; text parsing `/^[0-9]+$/` after trim (as `points-state.ts:106-113`) with `LOTTERY_RANGES`;
     `settleSave` on success → `{...initialForm(view), status: "saved"}`; on 422 keeps the draft and sets `errorField`;
     `switchState(form)` and `statusKind(view)` as in the tests.
   - `GamingSettingsPage.tsx`: `canManageGaming(session?.tier)` else forbidden view with no hook; `useLoaded(api.get)`
     (`src/ui/characters/useLoaded.ts:13`); `GamingFormPanel key={JSON.stringify(view)}`; Save through `busy` and
     `mounted` refs. The PUT response replaces both form and status (enable shows the new draw at once).
   - `GamingSettingsView.tsx`: `page-content flex flex-col gap-6`, `<h1 className="text-display">`, lead
     `text-body text-text-secondary`; forbidden / loading (`aria-busy`) / error + retry / ready → `SiLoteriSection`.
   - `SiLoteriSection.tsx`: `Card` `max-w-3xl`, `<h2>` SiLoteri + lead + fun line; status first: `<section
     aria-labelledby>` with heading "Current draw" and a `<dl>` (draw, draws at, jackpot, tickets sold) or the none /
     offPending lines, then the kiosk line or the no-kiosk hint (`role="status"`, `<Link href="/rooms">`); then
     `<form noValidate>` with `Group`s: SiLoteri switch (`Switch` with `describedBy` = points-off hint id when points are
     off; the hint and a `<Link href={POINTS_PATH}>` rendered after the label, outside it); Draw (interval `<select>` with
     the classes of `PointsSettingsView.tsx:179` and price in `grid grid-cols-1 gap-4 sm:grid-cols-2`, then the `limit`
     rules line as `<p className="text-caption text-text-secondary">`); Jackpot (starting jackpot); Display (show names
     switch); footer as `PointsSettingsView.tsx:219-232` (error `role="alert"`, saved `role="status"`, Save `aria-busy`,
     disabled when `!dirty || invalid || saving`), then `<p>` applyNote under Save. Field errors: client errors once the
     field differs from saved (Cookies behaviour), the server 422 message under `errorField`.
   - `PointsSettingsView.tsx`: add `export` to `Group`, `NumberField`, `Switch`; optional `describedBy` on `Switch`.
8. Format, checks, `pnpm test:db` against local Postgres with SIM-214's migration applied.

Rules: **R1** route → `@/server/lottery/*`, `@/server/points/settings`, `@/server/audit/write`, `@/lib/*`; UI and page
only `@/lib` / `@/ui`; the new server file starts with `import "server-only"`. **R6** every query via `orgQuery`
(`org_id = $1`); the lock key contains the org (SIM-215); roles only via `withAuth` (`org_roles` or the D86 grant);
`members.tier` never read. **R7** 401/403 only from `withAuth`, before any read/write/settle; domain refusals 409
`points_off` and 422 `invalid_settings` decided before any write; the post-save settle can only log. **R3** no env, no
secrets; the settle failure log carries only the SQLSTATE; draw number/salt never selected here. **R4** only the listed
files. **R5** tests above. **R2** not applicable (no migration). **D36** copy in `src/ui/copy/gaming.ts`.

## Specialist input used
- `consult-ux.md` folder `src/ui/gaming/`: **adopted** (deviation from the ticket's `src/ui/configurations/`, which holds
  only the index cards; every other settings page has its own folder).
- UX nav changes (`NavId`, `ConfigChildId`, `GAMING_PATH`, new icon, no `needsPoints`, copy maps, test lists): **adopted**;
  icon `sports_esports` chosen. "Update `copy.test.ts:54`": **not needed** (its loop covers new nav items).
- UX one Save, full-object PUT, status refreshed from the PUT response, "Changes apply from the next draw." under Save:
  **adopted**.
- UX points-off: switch disabled with hint and a real link outside the label, other fields editable, stored-on shown
  as off, server refusal as a domain code: **adopted** (409 `points_off`, the existing code; only for an off → on change,
  so saving other fields while points are off keeps working).
- UX status block states, `<dl>`, kiosk line, no-kiosk hint linking `/rooms` (spec wins over the ticket's
  "Map/layout"): **adopted**; added a "kiosk room disabled" line (OQ-270 says nobody can buy then). "Sales close at"
  line (UX open question 4): **rejected** (spec status block lists only the draw time; R4).
- UX validation rules and copy: **adopted**, except the cap field and its copy/error, **dropped** after OQ-257 (no Admin
  cap; the fixed 500 is shown as a rules line). Copy reworded where a string would read wrongly while enabled; "Just
  for fun. Cookies have no cash value." added per the GAM constraint.
- UX API path `GET /api/gaming/lottery` (public + Admin fields in one): **rejected**. SIM-215 already serves the public
  values to any member at `GET /api/lottery`; this ticket adds an Admin-only `GET/PUT /api/lottery/settings` in the same
  route group (consult-architecture §3 "one route group under `src/app/api/lottery/**`"), so the role check is a plain
  `withAuth({tier:"admin"})` and no per-field hiding is needed.
- UX "page reads also trigger lazy settlement": **adopted** (GET and post-save `settleDue`).
- `consult-architecture.md` §1 separate `lottery_settings` table, Admin guard plus audit, "disable only stops buys":
  **adopted** (schema from SIM-214). Its column names (`interval_hours`, `default_jackpot`, `per_draw_cap`): **rejected**
  (SIM-214 names win; `per_draw_cap` is moot after OQ-257).

## Assumptions
- **A1 Builds on SIM-214** (`/home/user/wt-SIM-214/work/tickets/SIM-214/plan.md`, as amended after the approval round):
  `lottery_settings (org_id pk, enabled default false, draw_interval_hours default 4 check in (1,2,3,4,6,8,12,24),
  ticket_price default 10 check 1..1000, starting_jackpot default 1000 check 0..100000, show_winner_names default true,
  carried_jackpot default 0 check 0..99999999, updated_by uuid null, updated_at)`, **no `ticket_cap`** in
  `lottery_settings` or `lottery_draws` (D210 (i)); `lottery_draws` / `lottery_tickets` columns as listed there. **No
  migration in SIM-216.** If SIM-214 lands with a different range, the constants in `src/lib/lottery/settings.ts` change
  with it (the boundary db test catches a mismatch).
- **A2 Builds on SIM-215** (`/home/user/wt-SIM-215/work/tickets/SIM-215/plan.md`, as amended): `src/lib/lottery/types.ts`
  (`LOTTERY_INTERVALS`, `JACKPOT_CEILING`, `LOTTERY_MAX_TICKETS_PER_MEMBER = 500`, sales close 1 minute),
  `src/lib/lottery/jackpot.ts` (`drawJackpot`), `src/server/lottery/settle.ts` (`lockLottery(c, scope, "wait" | "try")`,
  `settleLocked`, `settleDue(pool, scope) → {settling}`), `src/server/lottery/kiosk.ts` (`findKiosk`),
  `src/test/db/lottery.ts` fixtures, and `GET /api/lottery` (public values for every member, GAM-01 3152-3153). Merged
  before this branch is rebased (Depends on). If SIM-215 names the 500 constant differently, the implementer imports
  that name and records it in impl-log (no literal 500 in SIM-216 code).
- **A3 SIM-215 A5 rule, repeated:** the settings save takes the lottery advisory lock (`lockLottery(c, scope, "wait")`)
  **before** updating `lottery_settings`, **never writes `carried_jackpot`**, and may settle after saving so a re-enable
  opens a draw at once. This plan settles with `settleDue` right **after** the save commits (not `settleLocked` inside the
  save transaction), so an engine error can never block an Admin from saving, in particular from switching SiLoteri
  off; the PUT response then already shows the new draw (or `draw: null` if the lock was busy, picked up on the next read).
- **A4 OQ-263 (answered D210 (b)):** switching off only stops sales; open draws still settle and pay; no refunds, no
  cancel; the carried jackpot is kept. **OQ-268:** the price is snapshotted on the draw row when it opens (SIM-214
  `lottery_draws.ticket_price`, SIM-215 opening), so a save never touches an open draw; a new interval applies after the
  current draw time and a new starting jackpot at the next reset (engine, SIM-215). This ticket only stores the values
  and shows "Changes apply from the next draw."
- **A5 Points off:** the switch shows off and disabled; the form keeps and re-sends the stored `enabled`, so the stored
  value survives and the engine resumes when cookies are turned back on (SIM-215 opens only when both are on). The
  server refuses only an off → on change while points are off (409 `points_off`).
- **A6 Audit:** a save that changes nothing writes nothing (same as Cookies, `settings-write.ts:75`); "every save writes
  one audit row" is read as every save that changes settings. Audit `meta` holds field names and numbers only (PTS-10).
  `updated_by` is the actor sub (D86 grant accounts have no member row; no FK).
- **A7 Status draw:** the block shows the earliest unsettled draw (the next to be drawn). In the 1-minute sales-close
  window (OQ-261) that is the closing draw, whose jackpot is final; the newly selling draw (provisional carry, SIM-215
  A3) is not shown. Draw time is shown as `HH:mm` UTC+7 only.
- **A8 Lazy settle on the Gaming page** uses SIM-215's try-lock path; if busy, the page shows the pre-settle state.
- **A9 Hotspots:** `src/lib/api/error.ts` and `src/ui/copy/api.ts` are also edited by SIM-218 (`kiosk_limit`) and
  likely SIM-217 (buy refusals, `ticket_cap` / `price_changed`); `src/app/api/lottery/**`, `src/server/lottery/**` and
  `src/lib/lottery/**` are created by SIM-215 and extended by SIM-217. Expect rebases; changes are additive list entries
  and new files. No other open ticket edits `nav.ts`, `icons.ts`, `shell.ts`, `configurations.ts` or
  `PointsSettingsView.tsx`.
- **A10** PM defaults: OQ-267 intervals and OQ-277 ranges (without cap) accepted at the approval round (D210 (j));
  OQ-257 and OQ-261 answered (D210 (i), (g)). OQ-265 (names default on), OQ-268 and OQ-279 stay open with their PM
  defaults (D210 (k)); used as written, not re-asked here.
- **A11 Rules line:** the page shows the fixed limit "Each member can buy up to 500 tickets per draw." from the shared
  constant; the 422 `ticket_cap` refusal for buys is SIM-217's, not this ticket's.

## Blocking questions
None.

## Split proposal
None required. Estimate ~1,450 changed lines, about 55 % tests. If the reviewer wants smaller diffs, a safe split is:
(a) API slice: `src/lib/lottery/settings.ts`, validator, error code + copy, `admin-settings.ts`, route, and their tests;
(b) UI slice: nav/icon/copy wiring with the four test lists, `src/ui/gaming/*`, `gaming.ts`, page file, the
`PointsSettingsView.tsx` exports. This plan covers both.
