Status: READY

# Plan — SIM-151: Check-in map action row: emote and status dropdowns

## Scope summary
Ticket Scope (D171, Ming 2026-12-08): "Row order under the map: Capture · Back to my seat (when shown) · Status dropdown · Emote dropdown." Status dropdown shows the current status (icon + label, or "Set status"), menu Busy, In a meeting, At lunch, Focus, Clear; shown only when `showStatusPicker` is true; removed from Who's here. Emote dropdown ("Emote" + icon) opens the five emotes, picking sends and closes; shown only while steering; the "Send an emote" row is removed. "Same rules, API calls, error messages and rate limits as today." Out of scope: statuses/emotes set, API, map drawing, wave animation. Spec refs: PRE-11 (D157), PRE-10 (D156), PRE-09 / OQ-122 (D169).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | One row: Capture, Back to my seat, Status, Emote; wraps at 390 px; no "Send an emote" row; no picker in Who's here | CheckinPage/WhosHere tests (static markup: no `Send an emote`, no `Your status` fieldset in whosHere); screenshots at desktop and 390 px |
| 2 | Status dropdown shows icon + text or "Set status"; pick sets, Clear clears; visibility = `showStatusPicker` | `PresenceStatusMenu.test.tsx`; `showStatusPicker` test unchanged; screenshot |
| 3 | Emote dropdown only while checked in to shown room; pick sends and closes; busy/error incl. `too_many_emotes` shown | `EmoteMenu.test.tsx` (items, onSend, closes, error text via `emotesCopy.error`) |
| 4 | Menu-button pattern: `aria-haspopup`, `aria-expanded`, arrows, Enter/Space, Escape returns focus, outside click closes, 44 px targets | `ActionMenu.test.tsx` (attributes in markup; key handler logic as pure function tests); manual keyboard run in scratch browser; `min-h-control` class on trigger and items |
| 5 | Copy in `src/ui/copy/`; tests updated | grep: no literals in components; `pnpm test` green |

## Ming verification after merge
Screenshots go with the PR (see test plan); visual check on a real phone is Ming's.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/checkin/ActionMenu.tsx` | New generic menu-button: trigger (`aria-haspopup="menu"`, `aria-expanded`, `aria-controls`), `role="menu"` list of `role="menuitem"` buttons, roving focus, ArrowUp/Down/Home/End, Enter/Space, Escape closes + refocuses trigger, `pointerdown` outside closes (pattern from `NavGroup.tsx:77-95`), Tab closes | No existing menu has arrow keys | no |
| `src/ui/checkin/ActionMenu.test.tsx` | New | Menu behaviour and attributes | no |
| `src/ui/checkin/EmotePalette.tsx` | Rewrite as emote dropdown on `ActionMenu` (same props `busy`, `errorCode`, `onSend`); keep error `<p role="alert">`; drop fieldset/legend | Replace the row | no |
| `src/ui/checkin/EmotePalette.test.tsx` | Update for trigger/menu/error | Moved control | no |
| `src/ui/checkin/PresenceStatusPicker.tsx` | Rewrite as status dropdown on `ActionMenu` (same props); trigger shows `StatusIcon` + label or "Set status"; items four statuses (`aria-checked`/current mark with text) + Clear (only when current set); error `<p role="alert">` | Replace the panel picker | no |
| `src/ui/checkin/PresenceStatusPicker.test.tsx` | Update | Moved control | no |
| `src/ui/checkin/CheckinPage.tsx` (~579-617, ~665-690) | `mapActions` becomes a fragment: Back to my seat (when shown), status picker (when `showStatusPicker`), emote menu (when `steer`); remove `EmotePalette` from `notice` (keep mover error) and the picker from `whosHere` (render `<WhosHere>` alone, drop fragment) | Layout move | no |
| `src/ui/roomlayout/RoomMap.tsx` (~622) | Only if needed for 390 px: make the action row `flex flex-row flex-wrap` so items wrap side by side instead of stacking full width | "wrap cleanly" | no |
| `src/ui/copy/emotes.ts` | `legend` -> `trigger: "Emote"`, `menuLabel` | Copy rule | no |
| `src/ui/copy/presence.ts` | Add `status.trigger: "Set status"`, `menuLabel`; keep `clear`; remove unused `legend`/`hint` if unreferenced | Copy rule | no |
| `src/ui/checkin/WhosHere.test.tsx`, `src/ui/checkin/CheckinView.test.tsx`, `src/ui/roomlayout/RoomMap.test.tsx` | Adjust only if they reference moved controls or the row class | Tests follow moved controls | no |

Note: row items must be direct flex children of the `RoomMap` row, hence the fragment (the menu popup is `absolute` under a `relative` wrapper; at 390 px keep it within the viewport, e.g. `left-0`/`right-0` choice by wrapper, `max-w-[calc(100vw-2rem)]`).

## Data model / migration
None.

## API contract
None (same `emotes.send`, `statusSetter.setStatus` calls).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `ActionMenu.test.tsx › closed trigger has aria-haspopup=menu, aria-expanded=false` | attributes |
| `› open renders role=menu with menuitems` | items |
| `› key helper: ArrowDown/Up wrap, Home/End, Escape` (pure `nextIndex`/`keyAction` exported) | keyboard |
| `EmotePalette.test.tsx › lists five emotes with labels; pick calls onSend; shows too_many_emotes error; busy disables trigger` | PRE-11 |
| `PresenceStatusPicker.test.tsx › trigger shows "Set status" / icon+label; items; Clear only when set; error` | PRE-10 |
| `CheckinPage`/`WhosHere` markup assertion | no picker in panel, no "Send an emote" |
| Existing `status.test.ts › showStatusPicker` | unchanged visibility rule |

Scratch-browser screenshot step (outside the repo, not committed): in `/tmp/claude-0/s/530852725506/scratchpad/sim151/` write a small entry (`entry.tsx`) that renders the `RoomMap` action row stand-in (Capture `Button`, Back to my seat, `PresenceStatusPicker`, `EmotePalette` with a fixed `open` via click) with the repo's Tailwind CSS (`src/app/globals.css` or equivalent); bundle with the repo's Vite (from vitest's dependency) or esbuild (`pnpm exec esbuild`/`npx esbuild`, alias `@/` -> `src/`), serve static HTML, and drive headless Chromium (Playwright/Chrome if installed in the sandbox; else `chromium --headless --screenshot --window-size=...`). Capture: desktop (1280 wide) and 390 px, each with menus closed, status menu open, emote menu open -> `desktop-closed.png`, `desktop-status-open.png`, `desktop-emote-open.png`, `m390-*.png`, saved under `/tmp/claude-0/s/530852725506/scratchpad/sim151/`. Also drive keyboard only (Tab, Enter, ArrowDown, Escape) and record the observed focus. Mention paths in impl-log for the PR.

## Approach
1. Add `ActionMenu` (generic, props: `label`, `trigger` node, `items: {key,label,icon?,current?,onSelect}[]`, `disabled`); close on select, Escape, outside pointerdown, Tab; focus first/current item on open (ArrowDown opens too).
2. Rebuild `EmotePalette` and `PresenceStatusPicker` on it, keeping prop contracts, so hooks (`useEmotes`, `usePresenceStatus`) are untouched.
3. Move into `mapActions` in `CheckinPage`; clear the old slots.
4. Tune row wrapping; 44 px (`min-h-control`) targets.
5. Update copy and tests; run `pnpm format`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; take screenshots.
Rules: R1 (all in `src/ui`, imports via `@/`), R4 (no API change), R5 (tests).

## Specialist input used
None (fast lane).

## Assumptions
- A new `ActionMenu` is needed since `NavGroup` / `ChatComposer` have no arrow-key menu pattern; kept in `src/ui/checkin/`.
- Menu popup opens downward below the trigger; the status trigger error and emote error text render under the row (non-modal `role="alert"`).
- "Clear" item is shown only when a status is set (as today's Clear button).
- Hotspot: `CheckinPage.tsx` may also be edited by other open tickets; expect a rebase.
- Size ~300 changed lines, one cycle.

## Blocking questions
None

## Split proposal
None
