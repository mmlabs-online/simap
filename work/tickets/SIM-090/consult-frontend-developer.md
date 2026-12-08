# Consult — frontend-developer (SIM-090, 2026-12-08)

**Findings**
- Spec PRE-11 (`docs/spec-v1.md` l.1644-1660) matches the ticket; no conflict.
- `ROOM_SIGNAL_KINDS = ["presence","chat","positions"]` in `src/lib/realtime/signal.ts`; `parseRoomSignal` (`src/lib/validate/room-signal.ts`) and `kindOf` (`src/ui/checkin/useRoomEvents.ts`) derive from it. `dispatchSignal` in `useRoomEvents.ts` is an if/else chain — `emotes` needs its own handler (`onEmotes`) or it is silently mis-routed/ignored. Tests `signal.test.ts`, `room-signal.test.ts`, `useRoomEvents.test.ts` (and hub tests) need updates.
- PRE-09 pattern to mirror: `src/server/realtime/positions.ts` (`globalThis.__simapPositions` singleton, `org:room` keyed Map, `sweepAll` on an unref'd 60 s timer, `createMoveLimiter`); `src/app/api/rooms/[id]/position/route.ts` (rate check before any DB work → 429 + `Retry-After`); `src/server/positions/positions.ts` `setOwnPosition` (room visible → 404; active check-in → 409 `not_checked_in`; in this room → 422 `not_checked_in_here`; then write + `signalRoomLocal(org, room, kind)`).
- 429 `too_many_moves` is registered in `src/lib/api/error.ts` l.88, `src/ui/copy/api.ts` l.98 and `src/lib/realtime/position-queue.ts` l.48; `too_many_emotes` needs the first two.
- No `wave` in `src/lib/sprites`; tooling in `scripts/sprites-pack.mjs` and `scripts/sprites/` (`pnpm sprites:*`); character frames in `src/lib/sprites/character.ts` and `remote.ts`. Wave frames are new work.

**Recommendations**
1. Lib: add `"emotes"` to `ROOM_SIGNAL_KINDS`; `src/lib/validate/emote.ts` with fixed `EMOTES` tuple (`wave`, `thumbs_up`, `heart`, `laugh`, `coffee`) and parser; unknown emote → 422, malformed body may stay 400 (as positions).
2. Rate: pure `src/lib/realtime/emote-rate.ts` (1 per 2 s, 10 per 60 s); server `createEmoteLimiter` mirroring `createMoveLimiter`, recording only accepted attempts.
3. Store: `src/server/realtime/emotes.ts`, `org:room -> memberId -> {emote, expiresAt}`, ~5 s expiry computed on read from injected `now`; newer replaces; swept on the existing timer; never logged.
4. Routes: `POST /api/rooms/[id]/emote`, `GET /api/rooms/[id]/emotes`, both `withAuth` tier "user", `no-store`. Order: validate body → 404 room → 409/422 refusals → rate limit (a refused call does not consume budget). 401/403 only from `withAuth` (R7); `super_admin` access → 409 `not_checked_in` as positions. Return `{memberId, emote, remainingMs}` (client times the hide; avoids clock skew). `signalRoomLocal(org, room, "emotes")` on write; no signal on expiry; client re-reads on reconnect. Clearing on check-out optional.
5. UI: `src/ui/checkin/useEmotes.ts`, `emotes-api.ts` via `useRoomEvents` `onEmotes` + refetch on reconnect; `EmotePalette` in `CheckinPage.tsx` only when checked in to the shown room; native `<button>` with `aria-label`, 44 px targets; draw in `RoomMap.tsx` via `src/lib/sprites/tag-layout.ts`, above name tag and any PRE-08 bubble; readable at every zoom (D80); reduced motion → no pop, static wave frame.
6. Art: 2 front-facing `wave` frames via `scripts/sprites/` and `sprites-pack`, original (D45); update `character.test.ts` frame counts.
7. Tests: validator, store expiry/replacement, limiter, route codes (200, 404, 409, 422 unknown and other room, 429 with nothing stored), signal kind, no DB, org isolation.

**Risks**
- Single-instance in-memory store (matches PRE-09, spec §8).
- New signal kind changes the `parseRoomSignal` allowlist; old clients ignore unknown kinds → safe rollout.
- Wave art most likely to slip.
- Emote room check hits the DB per send; bounded by 1/2 s.

**Open questions**
- Wire id `thumbs_up` for "thumbs up".
- Clear on check-out or seat move? Default: seat move keeps it.
- Emote on a walking character or missing position: follow the sprite.
