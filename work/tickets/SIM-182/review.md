## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — green (exit 0 for the combined run).
- `pnpm typecheck && pnpm check:layers` — green.
- `pnpm test` — 773 files passed (1 skipped), 7871 tests passed, 7 skipped. Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI only, not run (no schema change).

### Acceptance criteria
- [x] 15 MB accepted; 15 MB + 1 refused 422 `audio_too_large` before any DB or Drive call — evidence: `music-routes.test.ts` "POST accepts a body of exactly 15 MB" (201, byteLength 15 MB) and "POST refusals return 422 before getPool and uploadTrack are called" with `big` = 15 MB + 1; `types.ts` `fileBytes` = 15 MB. `DRIVE_LARGE_MAX_BYTES` raised to 15 MB so the Drive clamp does not undercut it (`client.ts:41`), guarded by a new test in `client.test.ts`.
- [x] Streaming body cap uses the new limit — evidence: the route passes `MUSIC_LIMITS.fileBytes` (route.ts:33, unchanged), and the streamed-over-cap refusal case still passes.
- [x] UI copy naming the per-file limit says 15 MB — evidence: `src/ui/copy/api.ts:136` changed; `music.ts` derives from the constant; `music-state.test.ts` asserts both strings contain "15 MB". `grep "10 MB\|10 \* 1024" src` returns nothing.
- [x] Existing music route tests pass with the new boundary — evidence: full `pnpm test` green.

Ming verification after merge (not verified by reviewer): upload a real MP3 of about 12 to 15 MB as Admin on the deployed app, confirm it lands in Drive and plays. The production reverse proxy body limit must allow 15 MB.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Scope: every changed source file is in the plan's file list; no High path touched; `src/ui/copy/music.ts` unchanged as planned. R1: new test imports use `@/` or an existing relative copy import, no cross-layer change. R7: 422 only, unchanged.

### Blockers from review agents
None (no security trigger path changed).

### Nits (do not block)
- `music-state.test.ts` imports `MUSIC_LIMITS` in a second import line from `@/lib/music/types`, which already imports a type from there; could be merged.

### Follow-ups (out of scope)
- Confirm the production reverse proxy body limit allows 15 MB (already in Ming verification).
