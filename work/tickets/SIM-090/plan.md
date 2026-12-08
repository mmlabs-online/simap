Status: READY

# Plan — SIM-090: Emote reactions over characters on the room map

This plan covers **slice 1 of 2**. Slice 1 is the emote palette, the API, the in-memory store, the `emotes` signal and the emote badge over characters. Slice 2 (`SIM-090.2`, see `## Split proposal`) is the `wave` art and the wave animation.

## Scope summary
`docs/spec-v1.md` l.1644-1660, **PRE-11 Emote reactions** (D157; Ming, 2026-12-08, M-109):
- "While checked in to the shown room, a member sends one emote from a fixed palette of five: **wave**, **thumbs up**, **heart**, **laugh**, **coffee**. Not checked in there: the palette is hidden and the server refuses (409 `not_checked_in` / 422 `not_checked_in_here`, as PRE-09). An unknown emote is 422."
- "The emote shows over the sender's own character for about 5 s for everyone viewing that room, then disappears; a newer emote from the same member replaces it. It sits above the name tag and does not hide a chat bubble (PRE-08) (layout: plan choice). `wave` also plays the 2-frame front-facing `wave` character animation (D135; drawn with this ticket, original art, D45). Reduced motion: the emote appears and disappears without animation and `wave` shows a static frame." (the wave part is slice 2)
- "Delivery: a data-free room signal (D93, new kind beside `presence`, `chat`, `positions`) followed by one read of the room's live emotes, as PRE-09 positions do. Live emotes are kept in server memory only for their ~5 s: no DB table, no migration, no audit row, never in exports, search, the Dashboard or logs."
- "Rate limit per member: at most 1 emote per 2 s and 10 per minute; above that 429 `too_many_emotes` and nothing is shown."
- "No emotes aimed at another member, no reactions on chat messages (PRE-08 stays reaction-free), no sounds, no history or unread count. Org-scoped (R6); another org's room is 404 (SYS-01)."

`work/decisions.md` D157: "Not stored in the DB (server memory, like PRE-09 positions); delivered as a data-free room signal plus a re-read (D93). No history, no audit, no aiming at another member, no sounds." D135: "`wave` ships with emote reactions (SIM-090)". D80: name tags stay readable at every zoom. D36: UI copy in `src/ui/copy/`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A checked-in member can send one emote from the palette; everyone viewing that room sees it over the sender's character for about 5 s; a newer one replaces it. | `src/server/realtime/emotes.test.ts` › "an entry lives 5 s, then list drops it" and "a newer emote replaces the member's entry"; `src/server/emotes/emotes.unit.test.ts` › "sends: stores and signals `emotes` once"; `src/lib/realtime/emotes.test.ts` › `emoteSeats` / `liveEmotes` cases; `src/ui/roomlayout/SeatOverlay.test.tsx` › "draws an emote badge for a seat with a live emote"; `src/ui/checkin/EmotePalette.test.tsx`. Local run: two browsers (two members) checked in to one room, send each of the five emotes, the badge shows over the sender in both browsers and goes away after about 5 s. |
| 2 | (slice 1 part) Reduced motion: the emote appears and disappears without animation. The `wave` animation and its static frame belong to slice 2. | The badge's pop is the `.emote-pop` class in `src/app/globals.css`, defined only inside `@media (prefers-reduced-motion: no-preference)` (the existing global reduced-motion rule at l.233 also removes it); the badge is removed with no exit transition. Local run with OS reduced motion on: no pop. |
| 3 | Not checked in to that room: the palette is hidden and the API refuses (409 `not_checked_in` / 422 `not_checked_in_here`); an unknown emote is 422. No 401/403 after the auth wrapper (R7). | `src/app/api/rooms/[id]/emote/route.test.ts` › "maps service refusals to 404/409/422, never 401/403" and "unknown emote is 422 invalid_emote without a service call"; `src/server/emotes/emotes.unit.test.ts` › "super_admin, no member row, no active check-in → 409", "checked in elsewhere → 422"; `src/ui/checkin/CheckinPage` wiring: the palette renders only when `steer` (`canSteer`) is true (reviewer reads the diff; `canSteer` already has tests in `src/lib/sprites/move-input.test.ts`). |
| 4 | Rate limit: at most 1 per 2 s and 10 per minute per member; above that 429 `too_many_emotes`, nothing shown. | `src/lib/realtime/emote-rate.test.ts` (gap and per-minute cases, `retryAfterS`); `src/app/api/rooms/[id]/emote/route.test.ts` › "a second emote within 2 s is 429 too_many_emotes with Retry-After; the service is not called"; `src/server/realtime/emotes.test.ts` › "the limiter records only accepted attempts". |
| 5 | No DB table, no migration, no audit row, nothing in exports, search, the Dashboard or logs. Org-scoped (R6); another org's room is 404. | `git diff --stat` shows nothing under `db/`; the new server files have no `insert`/`update`, no audit call and no `console`/logger call (grep); `src/server/realtime/emotes.test.ts` › "entries of one org are not listed for another org with the same room id"; `src/server/emotes/emotes.unit.test.ts` › "room not visible in the token's org → 404" (the room query is `orgQuery` with `r.org_id = $1`). |
| 6 | The emote does not hide a chat bubble or the name tag (layout: plan choice) and stays readable at every zoom. | `src/lib/sprites/emote-layout.test.ts` (badge never overlaps its own tag or bubble rect; falls back to beside the tag when a bubble is above; stays inside the area); badge size is fixed screen px (not scaled by zoom), like tags (D80); z-index is below name tags and bubbles (reviewer reads the class). Local run at the smallest and largest check-in zoom. |

## Ming verification after merge
- Two real devices in one room on the deployed server: emotes arrive within about a second and vanish after about 5 s (the hosted single instance and the signal stream path).
- Slice 2 (wave animation) after it merges.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/realtime/signal.ts` | Add `"emotes"` to `ROOM_SIGNAL_KINDS` (l.4). | New data-free signal kind (PRE-11, D93). | no |
| `src/lib/realtime/emotes.ts` (new) | `EMOTES = ["wave","thumbs_up","heart","laugh","coffee"] as const`, `Emote`, `isEmote`, `EMOTE_MS = 5000`, DTO types (`EmoteDto`, `RoomEmotesResponse`), and client helpers `fromSnapshot`, `mergeEmote`, `liveEmotes`, `nextEmoteExpiry`, `emoteSeats` (mirror `src/lib/chat/bubbles.ts`). | Pure logic first; shared by server, route and UI. | no |
| `src/lib/realtime/emote-rate.ts` (new) | `EMOTE_LIMITS = { gapMs: 2000, perMinute: 10 }`, `decideEmoteRate(recent, now)` → `{ok:true} \| {ok:false, retryAfterS}` (shape of `decideMoveRate`, `src/lib/realtime/position-rate.ts`). | Rate rule is pure and unit-tested. | no |
| `src/lib/validate/emote.ts` (new) | `parseEmoteSend(json)` → `{ok:true, value:Emote} \| {ok:false, code:"invalid_request" \| "invalid_emote"}`: non-object, array or keys other than `emote` → `invalid_request`; `emote` missing, not a string or not in `EMOTES` → `invalid_emote`. | Validators live in `src/lib/validate/` (R1). | no |
| `src/lib/api/error.ts` | Register `"invalid_emote"` and `"too_many_emotes"` (next to `too_many_moves`, l.88). | `apiError` codes are a closed list. | no |
| `src/ui/copy/api.ts` | Messages for `invalid_emote` and `too_many_emotes` (next to l.98). | One error shape; copy in copy files (D36). | no |
| `src/server/realtime/emotes.ts` (new) | `import "server-only"`; `createEmoteStore({now})` (`org:room` → memberId → `{emote, seq, at}`; `set`, `list` with `remainingMs`, drop at `now - at >= EMOTE_MS`, `sweepAll`, `size`), `createEmoteLimiter({now})` (keyed `org:sub`, 60 s window, records only passing attempts, `prune`), `getEmotes()` singleton on `globalThis.__simapEmotes` with one unref'd 60 s sweep timer. | In-memory store, mirror of `src/server/realtime/positions.ts` l.119-191. | no |
| `src/server/emotes/emotes.ts` (new) | `import "server-only"`; `sendEmote(db, scope, sub, access, tier, roomId, emote, deps = getEmotes())` and `listRoomEmotes(db, scope, tier, roomId, deps)`. Gate order as `setOwnPosition` (`src/server/positions/positions.ts` l.127-155): visible room in the token's org (404) → `super_admin` 409 → active member row 409 → active presence today 409 → presence in this room else 422 → `store.set` + `signalRoomLocal(scope.orgId, roomId, "emotes")`. | Domain service; org-scoped queries via `orgQuery` (R6). | no |
| `src/app/api/rooms/[id]/emote/route.ts` (new) | `POST`, `withAuth` tier `"user"`, `no-store`. | Send endpoint. | no |
| `src/app/api/rooms/[id]/emotes/route.ts` (new) | `GET`, `withAuth` tier `"user"`, `no-store`. | Re-read endpoint after the signal. | no |
| `src/ui/checkin/useRoomEvents.ts` | Add `onEmotes` to `Handlers`; make `dispatchSignal` (l.28-32) an explicit branch per kind (`positions` → `onPositions`, `emotes` → `onEmotes`) so `emotes` never falls into the `else`. | Trap named by both consults: today any non-presence/chat kind calls `onPositions`. | no |
| `src/ui/checkin/emotes-api.ts` (new) | `createEmotesApi(fetcher)`: `read(roomId)` and `send(roomId, emote)`, never throw, 429 carries `retryAfterS` (mirror `src/ui/checkin/positions-api.ts`). | Client calls. | no |
| `src/ui/checkin/useEmotes.ts` (new) | Live emotes by member id; `refresh()` (GET, ignores a stale answer for another room or an older request), `send(emote)` (POST, merges the own answer at once), `busy`, `errorCode`; cleared on room change; one timeout to the next expiry (as `useChatBubbles`, l.48-56). | Client state for the badge and the palette. | no |
| `src/ui/checkin/EmotePalette.tsx` (new) | Five native `<button>`s (glyph + `aria-label` from copy, `min-h-control`, like `PresenceStatusPicker`), disabled while `busy`; error line `role="alert"`. Pure: props only. | The palette (PRE-11). | no |
| `src/ui/copy/emotes.ts` (new) | Palette legend, per-emote label and glyph (`wave` 👋, `thumbs_up` 👍, `heart` ❤️, `laugh` 😂, `coffee` ☕), badge label `(name, emote)`, error text. | Copy in `src/ui/copy/` (D36). | no |
| `src/ui/checkin/CheckinPage.tsx` | `useEmotes`; `onEmotes` and `onReady` in `useRoomEvents` (l.163-173, l.209-215); `emotes` in `presenceView` (l.340-369) via `emoteSeats`; palette rendered in the map's `notice` slot (l.511-517) only when `steer`. | Wiring. | no |
| `src/ui/roomlayout/RoomMap.tsx` | `PresenceMapProps.emotes?` (l.100-120); pass to `SeatOverlay` (l.567-584) and `FollowTags` (l.585-597). | Draw the badge. | no |
| `src/ui/roomlayout/EmoteBadge.tsx` (new) | `<span role="img" aria-label=…>` with the glyph, fixed 28 px screen box, class `emote-pop`; React `key` includes `seq` so a replacement pops again. | One badge element for seat and follower. | no |
| `src/lib/sprites/emote-layout.ts` (new) | `EMOTE_BOX = 28`; `emoteRect({ anchor, tag, bubble, obstacles, area })` → `Rect` (see Approach step 6). | Pure layout, unit-tested. | no |
| `src/ui/roomlayout/SeatOverlay.tsx` | New `emotes` prop; extract `bubbleRect(text, box, area)` from `Bubble` (l.106-136, same numbers) so the emote layout can avoid it; render `EmoteBadge` per present, non-vacant seat at `emoteRect`. | Seated characters. | no |
| `src/lib/sprites/follow.ts` | `FollowEls` gains `emote?: FollowEl \| null` and `tagW: number`; `applyFollow` (l.50-70) places the emote via `emoteRect`, hides it without a point. | Off-seat characters (PRE-09) carry the badge. | no |
| `src/ui/roomlayout/FollowTags.tsx` | `seats[].emote?`; render the badge element and register it in the store; pass `tagW` from `tagWidth(name).width`. | Same. | no |
| `src/app/globals.css` | `@media (prefers-reduced-motion: no-preference) { @keyframes emote-pop …; .emote-pop { animation: emote-pop 200ms ease-out; } }`. | Pop only when motion is allowed. | no |
| Tests (see `## Tests to write`) | New and updated test files. | R5. | no |

No file matches a High path in `.claude/loop.config.md` (`src/server/http/**` is not touched; the routes only import `withAuth`/`apiError`).

## Data model / migration
None. Emotes live in process memory only (`globalThis.__simapEmotes`), as PRE-09 positions (spec §8, single instance). No table, no migration, no audit row.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/{id}/emote` | JSON `{"emote": "wave" \| "thumbs_up" \| "heart" \| "laugh" \| "coffee"}`, body at most 256 bytes (`readJson(req, 256)`) | 200 `{ memberId, emote, seq, remainingMs }`, `Cache-Control: no-store` | 400 `invalid_request` (malformed JSON, non-object, extra keys); 404 `not_found` (non-uuid id, room not visible in the token's org); 409 `not_checked_in` (super_admin access, no active member row, no active check-in); 422 `not_checked_in_here`; 422 `invalid_emote`; 429 `too_many_emotes` + `Retry-After` (whole seconds ≥ 1); 503 `unavailable` (no pool). 401/403 only from `withAuth`, before any side effect (R7). | `withAuth` tier `"user"`: any active org member; the sender is always the token's `sub` (no member id in the body). |
| GET | `/api/rooms/{id}/emotes` | — | 200 `{ roomId, emotes: [{ memberId, emote, seq, remainingMs }] }` (live only, sorted by `memberId`), `no-store` | 404 `not_found`; 503 `unavailable` | `withAuth` tier `"user"`; no check-in needed (every viewer of the room, as `GET …/positions`). |

POST check order: uuid → body (400) → `parseEmoteSend` (400 / 422 `invalid_emote`) → limiter (429; before any DB work, as `position/route.ts` l.22-28) → pool (503) → `sendEmote` gate (404/409/422) → store + signal → 200. `remainingMs` lets each client time the hide on its own clock (no clock skew). `seq` is a per-process counter so a repeated identical emote is seen as new.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/emote.test.ts` › accepts each of the five emotes | validator happy path |
| `src/lib/validate/emote.test.ts` › unknown, missing, non-string, wrong-case (`"Wave"`), `"thumbs up"` → `invalid_emote` | unknown emote → 422 |
| `src/lib/validate/emote.test.ts` › null, array, string, extra key (`memberId`) → `invalid_request` | shape → 400; no aiming at another member |
| `src/lib/realtime/emote-rate.test.ts` › first emote ok; second at +1999 ms refused with `retryAfterS` 1; at +2000 ok | 1 per 2 s, boundary |
| `src/lib/realtime/emote-rate.test.ts` › 10 accepted within 60 s (2 s apart) → 11th refused, `retryAfterS` until the oldest leaves the window; at +60 000 from the oldest ok | 10 per minute, boundary |
| `src/lib/realtime/emote-rate.test.ts` › times older than 60 s and in the future are ignored | edge cases |
| `src/lib/realtime/emotes.test.ts` › `fromSnapshot` sets `expiresAt = receivedAt + remainingMs`; `liveEmotes` drops at exactly `expiresAt`; `nextEmoteExpiry` null when empty | client expiry |
| `src/lib/realtime/emotes.test.ts` › `mergeEmote` replaces the member's entry; `emoteSeats` maps only present members at a seat of the room | replacement; seat mapping |
| `src/lib/realtime/signal.test.ts` › accepts emotes: exactly `{org, room, kind}` | new kind |
| `src/lib/validate/room-signal.test.ts` › parses an `emotes` payload | allowlist |
| `src/ui/checkin/useRoomEvents.test.ts` › `kindOf` accepts emotes; `dispatchSignal` table gains `["emotes","onEmotes"]` and the total-call check includes `onEmotes` | routing trap |
| `src/server/realtime/emotes.test.ts` › an entry lives 5 s, then `list` drops it (`now` injected; 4999 ms listed, 5000 ms gone) | ~5 s life |
| `src/server/realtime/emotes.test.ts` › a newer emote replaces the member's entry and gets a higher `seq` | replacement |
| `src/server/realtime/emotes.test.ts` › entries of one org are not listed for another org with the same room id | R6 isolation |
| `src/server/realtime/emotes.test.ts` › `sweepAll` empties expired rooms; `size` back to 0 | memory bound |
| `src/server/realtime/emotes.test.ts` › the limiter records only accepted attempts; keys are per `org:sub`; `prune` drops idle keys | limiter |
| `src/server/emotes/emotes.unit.test.ts` › room not visible in the token's org → 404, nothing stored, no signal | 404 other org |
| `src/server/emotes/emotes.unit.test.ts` › super_admin, no member row, no active check-in → 409 `not_checked_in`, nothing stored | gate |
| `src/server/emotes/emotes.unit.test.ts` › checked in to another room → 422 `not_checked_in_here`, nothing stored | gate |
| `src/server/emotes/emotes.unit.test.ts` › sends: stores and signals `emotes` once with `(orgId, roomId, "emotes")`; every query passes the scope org as `$1` | happy path, R6 |
| `src/server/emotes/emotes.unit.test.ts` › `listRoomEmotes` returns live entries sorted by member id; 404 for an invisible room | read |
| `src/app/api/rooms/[id]/emote/route.test.ts` › non-uuid id 404; malformed JSON / extra key 400; no service call | route codes |
| `src/app/api/rooms/[id]/emote/route.test.ts` › unknown emote is 422 `invalid_emote` without a service call and without using the rate budget | route codes |
| `src/app/api/rooms/[id]/emote/route.test.ts` › 200 `no-store`; the service gets the token org, sub, access, tier, id and emote | auth context |
| `src/app/api/rooms/[id]/emote/route.test.ts` › maps service refusals to 404/409/422, never 401/403 | R7 |
| `src/app/api/rooms/[id]/emote/route.test.ts` › a second emote within 2 s is 429 `too_many_emotes` with `Retry-After`; the service is not called | rate limit, nothing shown |
| `src/app/api/rooms/[id]/emote/route.test.ts` › 503 without a pool | availability |
| `src/app/api/rooms/[id]/emotes/route.test.ts` › 404 non-uuid; 200 `no-store` with the service value; 404 from the service; 503 | read route |
| `src/lib/sprites/emote-layout.test.ts` › no bubble: centred above the tag, bottom `GAP` above the tag top, no overlap with the tag | layout |
| `src/lib/sprites/emote-layout.test.ts` › with a bubble over the tag: beside the tag (right, else left at the area edge), overlaps neither tag nor bubble | does not hide bubble |
| `src/lib/sprites/emote-layout.test.ts` › no tag: centred above the head anchor; always clamped inside the area; avoids obstacles when a free candidate exists | edge cases |
| `src/lib/sprites/follow.test.ts` › `applyFollow` places the emote element and hides it without a point | followers |
| `src/ui/roomlayout/SeatOverlay.test.tsx` › draws an emote badge (`role="img"`, accessible name with member and emote) for a present seat with a live emote; none for a vacant seat | seated badge |
| `src/ui/roomlayout/FollowTags.test.tsx` › renders the emote element for a follower with an emote | follower badge |
| `src/ui/checkin/EmotePalette.test.tsx` › five buttons with accessible names; click calls `onSend` with the key; disabled while busy; error shown as alert | palette |
| `src/ui/checkin/emotes-api.test.ts` › read parses the body (bad body → `internal`); send posts `{emote}`; 429 gives `retryAfterS`; network error → `unavailable`, never throws | client |

## Approach
1. **Lib** (R1: `src/lib/**` pure): add `"emotes"` to `ROOM_SIGNAL_KINDS`; write `src/lib/realtime/emotes.ts`, `emote-rate.ts`, `src/lib/validate/emote.ts`, `src/lib/sprites/emote-layout.ts` with their tests. Register the two error codes and their copy.
2. **Server store** `src/server/realtime/emotes.ts` (starts with `import "server-only"`): copy the shape of `createMoveLimiter` / `getPositions` (`positions.ts` l.119-191). Store key `` `${org}:${room}` ``, entry `{ emote, seq, at }`, expiry computed on read from injected `now`; `seq` from a store counter. Never logged.
3. **Server service** `src/server/emotes/emotes.ts`: own gate with `orgQuery` (org is `$1`), `visibleRoomSql("r", tier)`, `PRESENCE_FROM`, `activeWhere`, `workDateUtc7(now)` — same SQL and order as `setOwnPosition` l.127-155 but without `roomVersion`'s stamp (a plain `select 1 from rooms r where r.org_id = $1 and r.id = $2 and …`). Then `store.set` and `signalRoomLocal(scope.orgId, roomId, "emotes")` (process-local, fits the single-instance store). No audit, no DB write.
4. **Routes** under `src/app/api/rooms/[id]/emote` and `…/emotes`, mirroring `position/route.ts` and `positions/route.ts`. Rate check before any DB work, after validation. R7: the routes return no 401/403 themselves; every domain refusal is 404/409/422/429.
5. **Client data**: `emotes-api.ts`, `useEmotes.ts`; in `CheckinPage` add `emotes: () => emotes.refresh()` to `refetch.current`, call it from `onEmotes` and `onReady` (covers missed signals after reconnect). No poll: a ~5 s signal is not worth a fallback poll (see Assumptions). Map live emotes to seats with `emoteSeats(emotes, members, seatIds, Date.now())`, keyed by value like `bubbleText` so the map does not redraw needlessly.
6. **Layout (plan choice)**: the badge is a fixed 28 × 28 px screen box (glyph ~20 px), so it is the same size at every zoom (D80). `emoteRect` candidates in order: (a) centred above the name tag, bottom 2 px above the tag top (or above the head anchor when no tag is drawn); (b) right of the tag, vertically centred on it; (c) left of the tag. When the member has a chat bubble, (a) is skipped (the bubble sits above the tag). First candidate that overlaps neither the own tag, the own bubble nor any obstacle (other placed tags, open tags) wins; else the first one that overlaps neither the own tag nor bubble; all clamped inside the area. The badge draws at `z-[5]`, **below** name tags (`z-10`), hover tags (`z-20`) and bubbles (`z-30`), so in a dense layout it can be partly covered but never hides a tag or bubble. Followers use the same function in `applyFollow` (bubble rect from `tagY - TAG_H - FOLLOW_GAP` and `bubbleW`; tag rect from `tagW`).
7. **Palette**: `EmotePalette` inside the `notice` slot of `RoomMapSection`, rendered only when `steer` (checked in to the shown room) is true, so it is hidden otherwise; the server still refuses on its own. A 429 shows the copy message (no automatic retry). Buttons are not disabled for a client-side cooldown (the server is the source of truth).
8. **Motion**: `.emote-pop` (scale 0.6 → 1, 200 ms) exists only under `prefers-reduced-motion: no-preference`; the badge disappears with no exit animation for everyone. Slice 2 adds the wave frames.
9. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (lib pure, server files start with `import "server-only"`, UI imports only lib/ui), R3 (no config added), R5 (tests above), R6 (store keys and every query start with the token org; GET of another org's room is 404), R7 (route order above).

## Specialist input used
- frontend-developer 1 (lib: `emotes` kind, `EMOTES` tuple, 422 unknown, 400 malformed): adopted; the `EMOTES` tuple lives in `src/lib/realtime/emotes.ts` (shared with the UI), the parser in `src/lib/validate/emote.ts`.
- frontend-developer 2 / ux-architect 2 (pure rate + limiter recording only accepted attempts): adopted.
- frontend-developer 3 / ux-architect 2 (store `org:room` → memberId, expiry on read, sweep): adopted; separate `__simapEmotes` singleton and own timer rather than the positions timer, so the two stores stay independent.
- frontend-developer 4 order "gate before rate limit": rejected; the limiter runs before any DB work (ux-architect 2, PRE-09 `position/route.ts` pattern), so spam never reaches the DB. Only the validator runs first, so an invalid emote does not use budget.
- frontend-developer 4 `{memberId, emote, remainingMs}`: adopted, plus `seq`.
- ux-architect 2 "extract the check-in gate from `setOwnPosition` into a shared helper": rejected for this ticket; `setOwnPosition` couples the gate with `roomVersion` (stamp query), and refactoring PRE-09 is outside SIM-090. The emote service repeats ~20 lines of the same SQL with the same shared fragments (`PRESENCE_FROM`, `activeWhere`, `visibleRoomSql`). Follow-up candidate.
- Both: `dispatchSignal` else-branch trap: adopted (explicit branch + test).
- frontend-developer 5 / ux-architect 3-4 (palette only while checked in, 44 px buttons, client expiry timer, above tag / beside bubble, screen-sized): adopted, layout in Approach 6. ux-architect "aria-live text alternative": replaced with a `role="img"` badge with an accessible name (an aria-live region for every emote from every member would be noisy); see Assumptions.
- frontend-developer 6 / ux-architect 5 (wave art via `scripts/sprites/`, wardrobe fallback): moved to slice 2.
- Open question "clear on check-out": not cleared on the server; the client draws a badge only for members in the room's presence list, so a checked-out member's emote disappears with their character, and the server entry expires within 5 s. A seat move keeps it.

## Assumptions
- Wire ids: `wave`, `thumbs_up`, `heart`, `laugh`, `coffee`.
- Glyphs are OS emoji characters (as the chat picker, D103), not new pixel art; no licence issue (D45).
- No fallback poll for emotes: while the signal stream is down, other members' emotes are not seen (they last only ~5 s); `onReady` re-reads after reconnect. Own emotes always show from the POST answer.
- Not cleared on check-out or seat move on the server (see above).
- A refused gate call (409/422) uses one unit of the rate budget, as with positions; the palette is hidden in that state, so this only affects stale clients.
- The badge sits below tags and bubbles (`z-[5]`); in a very dense layout it may be partly covered rather than covering anything.
- Hotspots: `src/ui/checkin/CheckinPage.tsx` and `src/ui/roomlayout/RoomMap.tsx` are likely also edited by SIM-091 (Find a colleague, PLANNING, not yet in IN_PROGRESS/REVIEW/DONE); expect a rebase if it lands first.
- Size: slice 1 is roughly 550-650 changed non-test lines (lib ~170, server ~180, routes ~70, UI ~230), above the ~400-line guide but a single feature that is only checkable end to end; if the implementer passes ~700, stop after the server + lib part and record it in impl-log.

## Blocking questions
None.

## Split proposal
The full ticket (badge + API + `wave` art + wave animation in the canvas character pipeline) is well above one implement/review cycle.

- **Slice 1 — SIM-090 (this plan)**: palette, `POST …/emote`, `GET …/emotes`, in-memory store and limiter, `emotes` signal, emote badge over seated and off-seat characters, reduced motion for the badge. Covers ACs 1, 3, 4, 5, 6 and the badge part of AC 2.
- **Slice 2 — SIM-090.2 (new ticket)**: the 2-frame front-facing `wave` animation (D135, AC 2). Expected work: `WAVE_GRIDS` for body and shirt `s` in `scripts/sprites/metrocity.mjs` (paint steps on the stand cell, like `TYPE_GRIDS`, so the art is original, D45); keys `avatar.{body,shirt}.wave.s.{0,1}`; `pnpm sprites:derive` + `pnpm sprites:pack` (`assets/art/derived/*`, `assets/art/sprite-map.json`, `public/sprites/office.*`, `src/lib/sprites/keys.json`); `Anim` gains `"wave"` in `src/lib/sprites/character.ts` (falls back to `stand` keys via `candidateKeys`); an idle/remote pose override while a `wave` emote is live (~1.2 s of alternating frames, then the normal pose); reduced motion → frame 0 static; wardrobe tops without wave art → no wave (badge only). Open question for that ticket (default in brackets): which characters wave — [only characters drawn standing (desk-only seats and off-seat idle); seated or walking characters show the badge only].
