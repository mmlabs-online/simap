# SIM-153: Music schema: tracks, jukebox playlists, lounge mark and the jukebox catalog row

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, security, architecture |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/362 |

## Goal
Lay the data base for music: an org-scoped music library and per-room jukebox playlists, the room's music lounge mark, and the `jukebox` map item seeded per org, so the music API and UI tickets can build on it.

## Scope reference
`docs/spec-v1.md` §4 MusicTrack, JukeboxPlaylistEntry, Room (music lounge), MapItem (`jukebox`) rows; PRE-13, PRE-14, PRE-15 (setting); LAY-07 Jukebox bullet; D173, D174; OQ-152, OQ-153, OQ-154, OQ-162; CLAUDE.md R2, R6.

## Scope
- Forward-only expand migration: `music_tracks` (org, title, artist, format `mp3`/`mp4`, duration ms, size bytes, Drive file ref, ETag, licence confirmed by/at, uploaded by/at, hidden) and `jukebox_playlist_entries` (org, room, position, track; references include `org_id`).
- `rooms.music_lounge` boolean, default false (phase C column shipped early, unused until SIM-160).
- Seed the `jukebox` library map item for every org and for new orgs (group "music", 1 × 1, blocking, not directional, not sittable), as `chair.public` was seeded.
- `schema:check` and `db/migrations/README.md` updated; org-scoped server read helpers (library size used, track by id).

## Out of scope
- Any API route or UI (SIM-154 onward).
- Playback state (server memory, SIM-157).

## Acceptance criteria
- [ ] The migration applies forward-only on a copy of the current schema and the previous image keeps working (expand only).
- [ ] `music_tracks` checks: title 1–100 code points, artist ≤ 100, format in (`mp3`, `mp4`), duration and size > 0; rows are never deleted (hidden flag instead, OQ-154).
- [ ] `jukebox_playlist_entries`: unique (org, room, track) and (org, room, position); deleted with the room; FKs carry `org_id` so a row cannot point at another org's room or track.
- [ ] Every org has exactly one `jukebox` map item row after the migration, and a newly created org gets one too.
- [ ] `pnpm schema:check` and `pnpm test:db` cover the new tables, constraints and the seed.

## Technical notes
- Files: `db/migrations/<ts>_music.sql`, `db/migrations/README.md`, schema check script, `src/server/music/*` read helpers.
- Risks / open questions: High path (migration). The jukebox art is a placeholder until drawn (D45, D138).

## Test plan
- Unit: validators and pure functions in `src/lib` touched by this ticket; route handler tests for every refusal code listed above.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier)
Plan approved (2026-12-08, Ming: "duyệt plan SIM-153, chạy tiếp"), assumptions A1–A11 accepted.
Ming, 2026-12-08: music room is in scope (D173, D174) and runs ahead of the waiting points tickets.

## Handoff

### 2026-12-08 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 70k, software-architect×1 46k, planner×1 152k; default models)
- Done: consults saved; plan.md READY (migration `20261208170000_music.sql`, jukebox registry key + placeholder art, `src/server/music/tracks.ts` helpers, schema:check §32, db tests). Assumptions A1–A11 for Ming.
- In progress / next: Ming approves the plan (M-152), then `/run SIM-153` implements.
- Gotchas: about 750 hand-written lines (copied 79-row seed body, schema checks); split fallback is in plan.md. Rebase expected on `scripts/schema-check.mjs` and `db/migrations/README.md` (SIM-150, SIM-152). Before release, check production for a "jukebox" map item name clash.


### 2026-12-08 — claude — DONE
- Agent calls: 4 since plan approval (implementer×1 92k, reviewer×1 69k, security-ai-generated-code-auditor×1 31k; default models) — 7 for the ticket in total with the consults and planner.
- Done: migration, jukebox library key and placeholder art, org-scoped track helpers, schema:check §32 and DB tests; review PASS (attempt 1), security no blockers; PR https://github.com/mmlabs-online/simap/pull/362.
- In progress / next: Ming reviews and merges; then SIM-154 and SIM-156 are runnable.
- Gotchas: run the production `jukebox` name-clash query before release; carry the SIM-154 notes in security-review.md.
