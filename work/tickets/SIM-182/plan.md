Status: READY

# Plan — SIM-182: Raise the per-file music upload limit to 15 MB

## Scope summary
- `docs/spec-v1.md` PRE-13 *Upload checks* (line 1826-1828): "at most 15 MB per file (Ming, 2026-12-09, D177), duration at most 10 minutes (OQ-152). The header and size are checked on the server before any DB or Drive ..."; refusals `audio_too_large` are 422, never 401/403 (R7) (line 1831).
- Ticket scope: change the shared per-file constant 10 MB -> 15 MB; update tests and UI copy that names the limit. Out of scope: the 10 minute duration, the 1 GB org limit and member quota (SIM-185).
- Finding the ticket's file list misses: `DRIVE_LARGE_MAX_BYTES` (`src/server/drive/client.ts:41`) is 10 MB and `createFile` clamps `maxBytes` to it (`client.ts:385`), so a 15 MB upload that passes the route would fail at Drive with `drive_too_large`. It must be raised to at least 15 MB. `src/ui/copy/api.ts:136` also hard-codes "10 MB".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Exactly 15 MB accepted; 15 MB + 1 byte refused 422 `audio_too_large` before any DB or Drive call | `music-routes.test.ts` › new "POST accepts a body of exactly 15 MB" (201, uploadTrack called with 15 MB bytes) and the refusal test "declared length over the cap" using `15 * 1024 * 1024 + 1`, which ends with `notCalled()`. `drive/client.test.ts` › createFile with `maxBytes` 15 MB passes (Drive cap not lower than product cap). |
| 2 | Body cap while streaming uses the new limit | `music-routes.test.ts` › refusal case "streamed body over the cap" (1 MB chunks, endless stream) still returns 422 `audio_too_large`; `route.ts:33` passes `MUSIC_LIMITS.fileBytes` (read, no change). Optional: a streamed body of exactly 15 MB in chunks is accepted. |
| 3 | UI copy naming the per-file limit says 15 MB | `src/ui/copy/music.ts:192` derives from the constant (renders "15 MB"); `src/ui/copy/api.ts:136` changed to "15 MB" (or derived). Test asserts both strings contain "15 MB". `grep -rn "10 MB" src` shows no per-file reference left. |
| 4 | Existing music route tests pass with the new boundary | `pnpm test` green; `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm build`. |

## Ming verification after merge
Upload a real MP3 of about 12 to 15 MB as Admin on the deployed app and confirm it lands in Drive and plays. (Drive and the production reverse proxy body limit cannot be checked locally; if the proxy limits bodies to 10 MB, the upload will fail there.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/types.ts` (lines 15-16) | `fileBytes: 15 * 1024 * 1024`, comment "Per file: 15 MB" | the shared constant (route, library, UI) | No |
| `src/server/drive/client.ts` (line 41, comment line 40) | `DRIVE_LARGE_MAX_BYTES = 15 * 1024 * 1024` | clamps `createFile` (385) and `openFile` expectedBytes (521); otherwise 15 MB uploads fail at Drive | No |
| `src/server/drive/client.test.ts` (243-258, 801) | tests use the constant, so they follow; add an assertion that the constant is >= `MUSIC_LIMITS.fileBytes` | keep Drive cap tied to the product cap | No |
| `src/app/api/music/music-routes.test.ts` (175, add case near 160-171) | `big` = 15 MB + 1; add exact 15 MB acceptance test | acceptance 1, 2 | No |
| `src/server/music/library.test.ts` (77) | `maxBytes: MUSIC_LIMITS.fileBytes` (or 15 MB literal) | expectation of the Drive `maxBytes` | No |
| `src/ui/music/music-state.test.ts` (76) | boundary 15 MB + 1 (use constant); add exactly-15 MB passes | client-side pre-check at `music-state.ts:60` uses the constant | No |
| `src/ui/copy/api.ts` (136) | "larger than 15 MB" | hard-coded limit text | No |
| `src/ui/copy/music.ts` (3, 192) | no change expected (derived from constant) | verify only | No |

No other files. No High path file is touched.

## Data model / migration
None. `music_tracks.size_bytes` only has `check (size_bytes > 0)` (`db/migrations/20261208170000_music.sql:39`), no per-file upper bound, and `sql-sync.test.ts` does not reference `fileBytes`.

## API contract
None changed. `POST /api/music/tracks` keeps its shape; only the 422 `audio_too_large` threshold moves (`route.ts:33-35`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `music-routes.test.ts` › POST refusals (edit `big` to 15 MB + 1) | 15 MB + 1 refused 422 before getPool/uploadTrack; streamed cap |
| `music-routes.test.ts` › POST accepts a body of exactly 15 MB (new) | boundary accepted, `bytes.byteLength` = 15 MB; use a valid MP3 header padded to size |
| `drive/client.test.ts` › createFile cap (existing, follows constant) + constant >= `MUSIC_LIMITS.fileBytes` | Drive clamp does not undercut the product limit |
| `library.test.ts` › uploads to Drive ... maxBytes | `maxBytes` is 15 MB |
| `music-state.test.ts` › pickFile | UI refuses 15 MB + 1, accepts 15 MB |
| copy assertion (in `music-state.test.ts` or a small copy test) | `audio_too_large` messages contain "15 MB" |

## Approach
1. Change `MUSIC_LIMITS.fileBytes` to 15 MB (single source of truth).
2. Raise `DRIVE_LARGE_MAX_BYTES` to 15 MB so the clamp does not defeat the new limit; note it in the impl-log as an addition to the ticket's file list (recorded here, so allowed).
3. Fix the hard-coded "10 MB" in `src/ui/copy/api.ts`.
4. Update/add tests listed above; keep the "before any DB or Drive call" assertion (`notCalled()`).
5. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
Rules: R1 unaffected (no new imports across layers; copy already imports from `@/lib`); R7 kept (422 only, from the route after auth); R4 stay in the list.

## Specialist input used
None (fast lane: XS, Gate none).

## Assumptions
- Raising `DRIVE_LARGE_MAX_BYTES` is a necessary consequence of the ticket, not scope creep; it also raises the `openFile` expectedBytes cap, which is harmless.
- The 15 MB is binary (15 * 1024 * 1024 = 15 728 640 bytes), matching the previous 10 * 1024 * 1024 convention.
- Memory: the route buffers the body (`readBytes` returns bytes), 15 MB per request is acceptable.
- Hotspots: no other open ticket is known to edit these files; SIM-185 (quota) will likely touch `types.ts` and `library.ts`, so expect a trivial rebase there.
- `docs/spec-v1.md` line 2936 already records the 15 MB answer; no spec edit needed.

## Blocking questions
None

## Split proposal
None
