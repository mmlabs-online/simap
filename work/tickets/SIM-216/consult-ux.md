# SIM-216 UX consult

SIM-216 consult (ArchitectUX, read-only). Findings are from the spec and code, not from running anything.

## Findings (patterns to copy)
- The Cookies page is the closest model. It lives in `src/ui/points/` as PointsSettingsPage.tsx (client wrapper), PointsSettingsView.tsx (pure view), points-state.ts (form, validate, dirty, startSave/settleSave) and points-api.ts. The route is `src/app/(app)/configurations/points/page.tsx` (one line, imports from `@/ui`).
  - The Page does `canManagePoints(session?.tier)`. Below Admin it renders the view with `access="forbidden"` and mounts no data hook.
  - It then does `useLoaded(api.get)`, then `<FormPanel key={JSON.stringify(data)}>`, and Save runs through a `busy` ref and a `mounted` ref.
  - The view has `Group` (fieldset+legend), `NumberField` (text input with inputMode numeric, hint, error, aria-describedby, `aria-invalid`), `Switch` (checkbox with role=switch and a hint) and a `<select>` with the classes at PointsSettingsView.tsx:179. It also has a footer with `role="alert"` for errors, `role="status"` for "saved", and a Save button disabled when `!dirty || invalid || saving`.
  - Re-export the page from `src/ui/index.ts` (see line 41 for AnnouncementsPage).
- Where to put the files: the ticket says `src/ui/configurations/`, but that folder holds only the index cards (ConfigurationsView/Page). Every other settings page has its own folder (`points/`, `announcements/`). Recommend `src/ui/gaming/` (GamingSettingsPage, GamingSettingsView, gaming-state.ts, gaming-api.ts). Alternatively keep the files in `src/ui/configurations/gaming/`. The planner should pick one and note the deviation from the ticket text.
- Nav in `src/lib/nav.ts`:
  - Add `"gaming"` to `NavId` (line 5) and to `ConfigChildId` (line 29, after `"points"`).
  - Add `GAMING_PATH = "/configurations/gaming"` next to `POINTS_PATH`.
  - Add a child after points in `CONFIGURATION_CHILDREN` (line 76): `{ id: "gaming", href: GAMING_PATH, icon: <new>, minTier: "admin", placement: "rail" }`.
  - `src/lib/icons.ts` only allows names in `ICON_NAMES`, alphabetical, and it feeds a Google Fonts subset. Add one, for example `"sports_esports"` or `"casino"`, in alphabetical position. Check where the font subset URL is built, in case it needs updating too.
  - Do not set `needsPoints` on the child. That flag is only read for top-level items, and the Admin must still reach the page to see the "Turn cookies on first" state.
  - Copy: add `gaming: "Gaming"` to `shellCopy.nav` (`src/ui/copy/shell.ts:73`, a `satisfies Record<NavId,string>`, so a missing entry is a compile error). Add `gaming: "..."` to `configurationsCopy.descriptions` (`src/ui/copy/configurations.ts`, a `satisfies Record<ConfigChildId,string>`). The mobile cards in ConfigurationsView and the rail group use these, so no other view code changes.
  - Tests to update: `src/lib/nav.test.ts` (lines ~63, 74, 90, 112, 167, 190), `src/ui/configurations/ConfigurationsView.test.tsx` (lines 20, 36), `src/ui/NavGroup.test.tsx:43`, `src/ui/AppShellView.test.tsx:469`, and `src/ui/copy/copy.test.ts:54`. The expected order is Device types, Map items, Characters, Theme, Music, Cookies, Gaming, Announcements, AI.
- Points-off state: `usePointsGate()` from `src/ui/points/points-gate` gives `.on`. Use it, or better the `pointsEnabled` the GET returns, so the page does not depend on the shell provider. The Cookies link uses `POINTS_PATH`.
- Layers (R1): the validator goes in `src/lib/validate/lottery-settings.ts` (pure). The shared range constants and types go in `src/lib/` (for example `src/lib/gaming/settings.ts`), used by both the UI form validation and the server.

## Recommendations
**Page structure** (`page-content flex flex-col gap-6`, h1 `text-display`, lead `text-body text-text-secondary`; cards `max-w-3xl`, like Cookies):
1. h1 Gaming plus lead.
2. Card "SiLoteri" with a `<h2>` and two parts:
   - Status block (read-only `<dl>`, a heading or a region labelled "Current draw"): draw #, closes at (UTC+7), jackpot, tickets sold, and the kiosk line. Put the status first when it exists and the settings form below it.
   - Settings `<form noValidate>` with Groups: Switch (master); Draw (interval select, ticket price, ticket cap); Jackpot (starting jackpot); Display (show winner names switch). Then the footer: status or alert text on the left, Save on the right, and a note under Save.
3. Layout of the fields: `grid grid-cols-1 gap-4 sm:grid-cols-3` for price, starting jackpot and cap. Check that it works at 390 px.
4. Future games add more Cards on the same page (spec SHL-05), so make the SiLoteri section its own component.

**Save model:** one Save for the whole section, as on Cookies (dirty, invalid and saving states). PUT sends the full settings object. Enable and disable go through the same Save and are not applied on toggle, because the switch is part of the form. On a successful save re-read the status, for example by reloading GET or taking the status from the PUT response, because enable opens a draw. The key `JSON.stringify(data)` pattern resets the form after a reload. Do not use per-field saves. Under Save: "Changes apply from the next draw."

**Status block states:**
- Never enabled, no row: show "No draw is open." and the defaults in the form.
- Enabled: Draw #N, "Closes 16:00 (UTC+7)" (the spec says "draw time"; sales close 5 min earlier per GAM-02, so say "Draws at 16:00"), jackpot with the cookie icon and wording per PTS-11 (reuse `cookieNumber`/`cookies` from `src/ui/copy/cookies.ts`), tickets sold as a count only.
- Off but a draw is pending: "SiLoteri is off. Draw #12 still settles at 16:00."
- Kiosk: "Kiosk in C302" or the no-kiosk hint with a link to `/rooms`. The hint is a `role="status"` Card line, not an error.
- Format times with the app's existing UTC+7 helper (D35). Find it with grep in `src/lib` for UTC+7 or Intl and do not write a new one.

**Points off:** the switch is `disabled`, with the hint "Turn cookies on first" and a link to `POINTS_PATH` (a real `<Link>`, outside the label, so a click does not toggle the switch). The other fields stay editable, because the settings are still stored. The status block still shows a pending draw. Save stays enabled when other fields are dirty. If the stored switch is on while points are off, show it as off and disabled. The server should also reject enabling while points are off with a domain refusal 409/422 (for example `points_off`), not 401/403 (R7).

**Switch-off copy:** a hint under the switch: "Turning this off stops new ticket sales only. A draw that already has tickets still settles and pays out at its draw time. Nothing is cancelled or refunded." The carried jackpot is kept for a later re-enable. Show this hint always, not only when toggling.

**Validation** (client mirrors server; 422 `invalid_settings` with the field):
- Price 1–1000 integer, starting jackpot 0–100,000 integer, cap 1–100 integer, interval one of {1,2,3,4,6,8,12,24}. The ceiling 99,999,999 is a code constant, not a setting, and no field for it. Do not accept 1e3, -5 or empty. Digits only after trim. A leading "+" or decimals give the "whole number" message.
- Show an error under the field only after the field is touched or dirty. Cookies shows them as soon as the value is invalid. Follow Cookies for consistency, but the defaults are valid, so the form does not start with errors.
- The server 422 field messages map to the same fields, so the API client should return `{code:"invalid_settings", field}` and the view show it under that field. Check `apiErrorMessage` in `src/ui/copy/api.ts` for an `invalid_settings` entry and add one if missing.

**API:**
- `GET /api/gaming/lottery` (public values for any member per spec; status and the kiosk location, Admin only fields hidden from others) and `PUT` Admin only.
- Order in the handler: auth wrapper first (401/403 before any write), then validate (422), then write plus audit row in one transaction (R6 `org_id`, R7).
- Audit with old and new values (OQ-279).
- Interval change moves the next draw's opening, per OQ-268 (server logic, SIM-215's engine).
- Page reads should also trigger lazy settlement. GAM-02 says the Gaming page settles a draw past its time, so GET status must call the settle path.

**Accessibility:** one `<h1>`, `<h2>` for the section, `<fieldset><legend>` groups, every input labelled, `aria-describedby` for hints and errors, `aria-invalid`, `role="switch"` on the checkbox (the Cookies markup already works), the saved message in `role="status"`, API errors in `role="alert"`, the disabled switch explained by text linked via `aria-describedby`, the status block as a `<dl>`, the Save button `aria-busy`. Target size is `min-h-control`. The countdown or draw time is static text, with no live ticking, so there is nothing to announce. No colour-only state.

**Tests (R5):** validator unit tests (boundaries 0/1/1000/1001, 100,000/100,001, each interval, non-integers), gaming-state (dirty, validate, settle), view tests for the forbidden, loading, error, points-off, no-kiosk, pending-while-off and saved states, the API route (Admin vs Manager vs User, 422, audit row, 401/403 before write), the nav tests above, and the copy tests (`no-literals.test.ts` means no inline strings in components).

## Suggested copy (`src/ui/copy/gaming.ts`, `export const gamingCopy`)
- title: "Gaming"
- lead: "Set up games your members play with cookies."
- noAccess: "Only admins can change Gaming settings."
- loading: "Loading Gaming settings…"
- retry: "Try again"
- save: "Save", saving: "Saving…", saved: "Gaming settings saved.", applyNote: "Changes apply from the next draw."
- siloteri.title: "SiLoteri"
- siloteri.lead: "Members buy tickets with cookies. Each draw picks one number from 000 to 999, and the winners share the jackpot."
- switch.label: "Turn SiLoteri on", switch.hint: "Turning this off stops new ticket sales only. A draw that already has tickets still settles and pays out at its draw time. Nothing is cancelled or refunded."
- switch.pointsOff: "Turn cookies on first", pointsLink: "Go to Cookies settings"
- interval.label: "Draw every", option(h): `${h} hour` / `${h} hours`, hint: "Draws happen at fixed times counted from 00:00 UTC+7, for example 00:00, 04:00, 08:00 for every 4 hours."
- price.label: "Ticket price (cookies)", hint: "Whole number from 1 to 1,000."
- jackpot.label: "Starting jackpot (cookies)", hint: "Added for the first draw after turning SiLoteri on and for the draw after a win. 0 to 100,000."
- cap.label: "Tickets per member per draw", hint: "Whole number from 1 to 100."
- showNames.label: "Show winner names", showNames.hint: "Winners' names appear on the kiosk and in results. When off, results show only the number of winners. Applies at once."
- status.heading: "Current draw", draw: "Draw #{n}", closes: "Draws at {time} (UTC+7)", jackpot: "Jackpot", ticketsSold: "Tickets sold", none: "No draw is open. A draw opens when you turn SiLoteri on.", offPending: "SiLoteri is off. Draw #{n} still settles at {time}.", kiosk: "Kiosk in {room}", noKiosk: "No SiLoteri kiosk is placed. Members cannot buy tickets until you place one in a room's layout.", roomsLink: "Go to Rooms"
- errors: price "Enter a whole number from 1 to 1,000.", jackpot "Enter a whole number from 0 to 100,000.", cap "Enter a whole number from 1 to 100.", interval "Choose one of the listed intervals."
- Nav: shell `gaming: "Gaming"`; configurations description "Set up SiLoteri and other games played with cookies."

## Risks
- Both `Record<...>` `satisfies` maps and the nav tests break at compile time until every list is updated (this is good, but it widens the diff).
- A new icon needs the icon-subset update. Check how `ICON_NAMES` feeds the font (a test may compare them).
- Spec wording conflicts with the ticket: the spec says the hint links to the Rooms list while the ticket says "Map/layout". Follow the spec (`/rooms`), as the spec wins. Also the spec says "Kiosk in C302", which needs a read of LAY-07 placement. If SIM-215 does not expose the kiosk room, the status API must add it.
- The `/api` path name is not fixed in the spec I read. Check SIM-215's plan so the path is not invented twice.
- Saving a dirty form while the draw changed under it (stale tab) is not handled in Cookies beyond the `keepCheckin` trick. Status fields are read-only and not sent in the PUT, which avoids the problem.

## Open questions
1. Folder: `src/ui/gaming/` (recommended) or `src/ui/configurations/gaming/`?
2. Does SIM-215 already ship the settings table and the settle function, and what are its route names and types, so this ticket reuses them?
3. Should enabling with points off be a 409 or a 422 error code, and should the switch show as off when the stored value is on?
4. Should the status block carry "Sales close at HH:MM" (draw time minus 5 minutes) in addition to the draw time? The spec status block lists only the draw time.

Key files: /home/user/wt-SIM-216/src/ui/points/PointsSettingsView.tsx, /home/user/wt-SIM-216/src/ui/points/PointsSettingsPage.tsx, /home/user/wt-SIM-216/src/lib/nav.ts, /home/user/wt-SIM-216/src/ui/copy/shell.ts, /home/user/wt-SIM-216/src/ui/copy/configurations.ts, /home/user/wt-SIM-216/src/lib/icons.ts, /home/user/wt-SIM-216/docs/spec-v1.md (GAM-01 at line 3129).
