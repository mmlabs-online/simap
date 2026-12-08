# Consult — ux-architect (SIM-090, 2026-12-08)

**Findings**
- PRE-09 positions is the template: store/limiter/`getPositions()` in `src/server/realtime/positions.ts` (in-memory globals on `globalThis.__simapPositions`, 60 s unref'd sweep); route + domain in `src/app/api/rooms/[id]/position/route.ts` and `src/server/positions/positions.ts`. `setOwnPosition` already has PRE-11's gate: 404 other org's room, 409 `not_checked_in` (no member row, super_admin, no active presence), 422 `not_checked_in_here`.
- Positions route runs the limiter before DB work → 429 + `Retry-After`; 401/403 only from `withAuth` (R7 holds).
- Signal: `signalRoomLocal(org, room, kind)` (`src/server/realtime/index.ts`), process-local, no `pg_notify` — fits the single-instance store.
- `ROOM_SIGNAL_KINDS` (`src/lib/realtime/signal.ts`) = `["presence","chat","positions"]`. **Trap:** `dispatchSignal` (`src/ui/checkin/useRoomEvents.ts:28-32`) routes any kind not `presence`/`chat` to `onPositions` — a new `emotes` kind would silently trigger a positions re-read unless an explicit branch + `onEmotes` is added. Check `src/lib/validate/room-signal.ts`, the `Handlers` type and tests.
- No `wave` frames in sprite code (only in `src/lib/chat/emoji-data.ts`). Tooling `scripts/sprites/*.mjs`; `pnpm sprites:pack` builds `public/sprites/office.png/json`; frame logic in `src/lib/sprites/character.ts`, `avatar.ts`, `keys.json`.

**Recommendations**
1. Lib: `src/lib/realtime/emote.ts` with `EMOTES = ["wave","thumbs_up","heart","laugh","coffee"]`, parser in `src/lib/validate/` (unknown → 422), rate decision; add `emotes` to `ROOM_SIGNAL_KINDS`.
2. Server: `src/server/emotes/` (`import "server-only"`): store `org:room` → memberId → `{emote, at}`, expiry 5 s + margin, newer replaces, sweep; limiter 1/2 s + 10/60 s, record only passing attempts (as `createMoveLimiter`); `POST /api/rooms/[id]/emote`, `GET /api/rooms/[id]/emotes` (org-scoped, `visibleRoomSql`, 404 foreign room, unexpired only). POST order: parse → limiter → gate → store + signal; extract the check-in gate from `setOwnPosition` into a shared helper. No audit, no log, no DB write.
3. UI: palette local state in `CheckinPage`, only while checked in to the shown room; re-read on `emotes` signal; client-side expiry per emote on its own timer; copy in `src/ui/copy/`.
4. Layout: above name tag and chat bubble (or offset beside the bubble); see `src/lib/sprites/tag-layout.ts`, `FollowTags.tsx`; screen-sized like name tags (D80); aria-live text alternative; reduced motion → static frame, no pop.
5. Wave art: 2 front-facing frames in sprite templates + derive/pack scripts, original (D45); fallback for wardrobe/recolour characters lacking frames.
6. Tests: validator, store expiry/replacement, limiter, route codes (401/403 only from `withAuth`), signal kind + `dispatchSignal`; run `check:layers`, `typecheck`, `test`, `format:check`.

**Risks**
- `dispatchSignal` else-branch (above).
- Per-process store; restart drops live emotes (fine at 5 s).
- Key limiter on `org:sub`, store on memberId, as positions.
- Wave frames may break sprite frame-count tests or atlas keys (`keys.json`).
- Flood growth bounded by limiter + sweep.

**Open questions**
- `wave` animation for the full 5 s or ~1 s then a static frame?
- Seated character: does front-facing `wave` apply?
- Clear on check-out / seat move? Suggest clear on check-out, otherwise expiry.
