# SIM-154: Music library API: upload, list, rename, hide and serve audio

> Split (planner, 2026-12-08): the audio GET (AC 4, streaming Drive path) moved to SIM-162. This ticket covers ACs 1, 2, 3 and 5.

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-153 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/363 |

## Goal
Let an Admin build the org music library: upload checked MP3/MP4 files to Google Drive, list, rename, hide and show tracks, and let members fetch a track's audio behind the bearer.

## Scope reference
`docs/spec-v1.md` PRE-13 *Org music library* (upload checks, title and artist, licence, storage and serving, library limit, hide never delete); D173, D174; OQ-152 (10 MB / 10 min default), OQ-153 (1 GB), OQ-154 (hide), OQ-163, OQ-164; SIM-036.5; R3, R6, R7.

## Scope
- Upload route: header sniff (MP3 ID3v2/frame header, MP4 `ftyp` with an AAC track), body size capped while streaming, before any DB or Drive call; server-read duration (Xing/VBRI or frame scan; MP4 `mvhd`); licence confirmation; 1 GB per-org limit counting hidden tracks.
- List (any member: shown tracks; Admin: hidden too), rename, hide, show; audited (SYS-03).
- Audio GET behind the bearer with ETag and `private, no-cache`, a separate Drive path from the 256 KB image path (no full buffering on the server).

## Out of scope
- The Music page UI (SIM-155).
- Signed URLs or Range streaming (needs a D4 decision, OQ-152).

## Acceptance criteria
- [ ] An Admin uploads a valid MP3 or MP4 with licence confirmed; the track is listed with title, artist, server-read duration and size. A Manager or User gets 422 `not_allowed`.
- [ ] Bad header, over 10 MB, over 10 min, unreadable duration and missing licence are refused with 422 (`audio_invalid`, `audio_too_large`, `audio_too_long`, `licence_not_confirmed`) before any DB or Drive call; over 1 GB per org is 409 `library_full`.
- [ ] Hiding a track removes it from every jukebox playlist of the org in the same change, keeps the row and the Drive file, and repeat hide/show returns 200 without change; adding a hidden track later is 422 `track_hidden`.
- [ ] (moved to SIM-162) Audio GET returns the file with an ETag for the token's org only; another org's track is 404; no token or file id appears in a URL or a log.
- [ ] Auth refusals come only from the auth wrapper (R7); validators live in `src/lib/validate/` with unit tests.

## Technical notes
- Files: `src/app/api/music/**`, `src/server/music/**`, `src/server/drive/**` (new audio path), `src/lib/validate/music.ts`.
- Risks / open questions: the Drive client caps reads at 256 KB today; audio needs a streaming path that does not change the image path.

## Test plan
- Unit: validators and pure functions in `src/lib` touched by this ticket; route handler tests for every refusal code listed above.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-08: music room is in scope (D173, D174) and runs ahead of the waiting points tickets.

## Handoff

### 2026-12-08 — claude — DONE
- Agent calls: 5 (api-platform-engineer×1 63k, planner×1 104k, implementer×1 113k, reviewer×1 82k, security-ai-generated-code-auditor×1 71k; default models)
- Done: slice 1 (ACs 1, 2, 3, 5): upload/list/rename/hide routes, audio inspection, validators, error codes, Drive createFile options; review PASS attempt 1; security no blockers (🟡 MP4 mvhd-only duration, spec-conformant). Audio GET split into SIM-162. PR https://github.com/mmlabs-online/simap/pull/363.
- In progress / next: Ming merges; then SIM-155 and SIM-162 are runnable (SIM-156 already runnable).
- Gotchas: decide the MP4 duration cross-check; check the production proxy body limit (10 MB).
