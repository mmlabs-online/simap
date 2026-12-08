## Attempt 1 — 2026-12-08

Slice 1 of 2 (palette, API, in-memory store, `emotes` signal, badge). The wave animation is SIM-090.2.

### Files touched
| File | Required because |
|---|---|
| `src/lib/realtime/signal.ts` | new `emotes` signal kind |
| `src/lib/realtime/emotes.ts` (new) | palette, DTOs, client expiry helpers, `emoteSeats` |
| `src/lib/realtime/emote-rate.ts` (new) | pure 1 per 2 s / 10 per min rule |
| `src/lib/validate/emote.ts` (new) | body validator (400 / 422) |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `invalid_emote`, `too_many_emotes` codes and copy |
| `src/server/realtime/emotes.ts` (new) | in-memory store, limiter, `globalThis.__simapEmotes` singleton |
| `src/server/emotes/emotes.ts` (new) | `sendEmote` gate and `listRoomEmotes` |
| `src/app/api/rooms/[id]/emote/route.ts`, `.../emotes/route.ts` (new) | POST and GET routes |
| `src/ui/checkin/useRoomEvents.ts` | `onEmotes` handler; explicit `positions` branch so `emotes` never reaches `onPositions` |
| `src/ui/checkin/emotes-api.ts`, `useEmotes.ts`, `EmotePalette.tsx` (new) | client calls, state, palette |
| `src/ui/copy/emotes.ts` (new) | copy and glyphs (D36) |
| `src/ui/checkin/CheckinPage.tsx` | wiring: hook, signal refetch, `presenceView.emotes`, palette in `notice` only when `steer` |
| `src/ui/roomlayout/RoomMap.tsx` | `emotes` prop passed to `SeatOverlay` and `FollowTags` |
| `src/ui/roomlayout/EmoteBadge.tsx` (new) | the badge element |
| `src/lib/sprites/emote-layout.ts` (new) | pure badge placement |
| `src/ui/roomlayout/SeatOverlay.tsx` | `bubbleRect` extracted from `Bubble` (same numbers), `BUBBLE_H` exported, badge per present seat |
| `src/lib/sprites/follow.ts`, `src/ui/roomlayout/FollowTags.tsx` | badge for off-seat characters (`tagW`, `bubbleH`, `emote` on `FollowEls`) |
| `src/app/globals.css` | `.emote-pop`, only under `prefers-reduced-motion: no-preference` |

### Tests added / changed
- New: `src/lib/validate/emote.test.ts`, `src/lib/realtime/emote-rate.test.ts`, `src/lib/realtime/emotes.test.ts`, `src/lib/sprites/emote-layout.test.ts`, `src/server/realtime/emotes.test.ts`, `src/server/emotes/emotes.unit.test.ts`, `src/app/api/rooms/[id]/emote/route.test.ts`, `src/app/api/rooms/[id]/emotes/route.test.ts`, `src/ui/checkin/emotes-api.test.ts`, `src/ui/checkin/EmotePalette.test.tsx`.
- Extended: `signal.test.ts` (emotes kind), `room-signal.test.ts`, `useRoomEvents.test.ts` (routing table + `onEmotes`), `follow.test.ts` (emote placement; existing fixtures gain `bubbleH`/`tagW`), `SeatOverlay.test.tsx` (emote badge), `FollowTags.test.tsx` (follower badge).
- Not written: a test of `useEmotes` / `CheckinPage` wiring (plan lists none; covered by the pure helpers and the manual two-browser run).

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0
- check:layers: `check-layers: 1710 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 681 passed | 1 skipped (682)`, `Tests 7000 passed | 7 skipped (7007)` (a first run failed `check-tokens` on `text-[20px]` and one of my own assertions; both fixed, `text-xl` used)
- build: `pnpm build` exit 0
- AC 5 greps: no `db/` change; no `console`, insert, update or audit call in the new server files (only comments).

### Out-of-plan files
None. Not run: the two-browser manual check (needs a deployed or local stack with Identity).

### Follow-ups (noticed, not done)
- `sendEmote` repeats ~20 lines of the `setOwnPosition` check-in gate; extract a shared helper later (planned follow-up).
- `sendEmote` and `listRoomEmotes` take `now`/`deps` like the positions service; `sendEmote` got an extra `now: Date` parameter versus the plan's signature (needed for `workDateUtc7`).
- Slice 2 (SIM-090.2): wave art and animation.

### Scope self-check
- Could the diff be smaller? No; the layout and follower parts are what the plan listed.
- Diff size: about 620 changed non-test lines (under the ~700 stop line), plus tests.
