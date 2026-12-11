## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| /home/user/simap/src/ui/music/music-api.ts | extracted exported `sendAudio` transport; `upload` calls it, behaviour unchanged |
| /home/user/simap/src/ui/music/lounge-api.ts | `upload(roomId, {file, query}, signal)` (MP3-only name check, own reader) |
| /home/user/simap/src/ui/music/music-state.ts | `pickFile` option `mp3Only` |
| /home/user/simap/src/ui/music/lounge-upload.ts (new) | pure gate, blocked/quota/error text, effects |
| /home/user/simap/src/ui/music/useLoungeUpload.ts (new) | form state, AbortController (abort on unmount), seq, submit |
| /home/user/simap/src/ui/music/LoungeUploadForm.tsx (new) | pure form view |
| /home/user/simap/src/ui/music/LoungePanel.tsx | `upload` prop, "Upload MP3" toggle + body in the canAdd branch, wiring |
| /home/user/simap/src/ui/music/useLoungePanel.ts | uploadOpen/toggleUpload, exclusivity, no toggles while uploading, effects (announce, heading focus, reload, refresh) |
| /home/user/simap/src/ui/copy/music.ts | lounge upload copy (D36) |
| /home/user/simap/src/ui/music/lounge-api.test.ts, music-state.test.ts, LoungePanel.test.tsx | upload / mp3Only / gating cases |
| /home/user/simap/src/ui/music/lounge-upload.test.ts, LoungeUploadForm.test.tsx (new) | pure helper and view cases |
| /home/user/simap/work/tickets/SIM-187.1/impl-log.md | this log |

### Tests added / changed
- lounge-api.test.ts: the 4 plan upload tests; music-state.test.ts: pickFile mp3Only
- lounge-upload.test.ts: gate (4), blockedText, quotaText, message (2), effects (3)
- LoungeUploadForm.test.tsx: 6 view tests; LoungePanel.test.tsx: 3 upload tests, props() gains upload
- music-api.test.ts unchanged and green.

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: 2038 files, no violations
- format:check: all matched files use the correct format
- test: Test Files 795 passed | 1 skipped (796); Tests 8148 passed | 7 skipped (8155)
- build: exit 0
- test:db: not run (no server code touched)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Manual 390 px / keyboard pass from the plan was not done here (no browser); reviewer or Ming should run it.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see git diff --stat
