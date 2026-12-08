# Security review — SIM-158

Run by hand: `src/lib/security/` matches no review-trigger path, but the plan changes the CSP.

## Attempt 1

Verdict: no blockers. One 🟡 (availability). All five focus areas pass. The auditor had no shell: checks not run by it (the reviewer runs them).

### Findings

🟡 **Retry loop against the server when a track cannot be loaded or played.** `src/ui/music/player.ts:152-156`, `:111-116`, `:182-189`, `:202-203`, with `src/ui/music/useMusicListening.ts:96` and `:109-114`.
- The audio fetch fails (404 for a hidden or foreign track, 5xx) → `unavailable` + `onStale()` → `refresh()` → the re-read returns the same track in a new snapshot → `apply()` sees nothing loaded and calls `startLoad(trackId)` again → the fetch fails again, and so on.
- The decode/format error path loops the same way (`onError` → `onStale` → re-read → `play()` rejects with something other than `NotAllowedError` → `onStale`).
- Only network round trips slow it. Every open client keeps sending `/music` + `/audio` pairs while the room state names that track.
- Plan A13 promises "One state re-read follows". `player.test.ts:204-217` only checks one `onStale` per *new* track.
- Fix: remember the failed track (`failedTrackId` plus the anchor's `zeroAtPerf`, so a looped single track can retry). In `apply()`, return early as `unavailable` while `plan.track.id === failedTrackId`. Clear it on a different track, on `setListening`, and on `unlock()`. Test: fail, then `setState` with the same track; expect one fetch and one `onStale`.

💭 CSP: `headers.ts:38` `media-src 'self' blob:` is the only change, and nothing else is widened. `headers.test.ts:31-33` locks out `data:`, remote origins and `*`. Optional: narrow it to `media-src blob:`.

💭 The bearer only travels in the `Authorization` header (`src/lib/api/fetch.ts:51`). `room-music-api.ts:53` puts no token in a query. `<audio>` gets only a `blob:` URL (`player.ts:159-160`) and is never in the DOM. There are no `console.*` calls.

💭 Blob URLs are revoked on every path: track change (`player.ts:139-143`) and `release()` (`:122-133`). A stale download returns before `createObjectURL` (`:150`). Dispose runs on a room, org or apiFetch change and on unmount (`useMusicListening.ts:87-104`). Timers are cleared (`useRoomMusic.ts:123-128`).

💭 localStorage holds only `"1"`, or the key is removed (`src/lib/music/listen.ts:1,16-23`). Storage errors read as off.

💭 R1 holds: no `@/server`, `server-only` or `innerHTML` in ui, `lib/music` or `lib/security`.

💭 Cross-org: the client makes only org-scoped GETs with the current token. An org switch drops in-flight answers (`useRoomMusic.ts:73`). `NowPlaying` renders text nodes only. R7 is not touched (GET only).

### Follow-ups (out of scope)
- A `media-src` assertion in `scripts/check-headers.mjs` (plan A15).
- Optionally narrow to `media-src blob:`.
