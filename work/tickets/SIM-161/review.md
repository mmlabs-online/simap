# Review — SIM-161

## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1834 files, no violations".
- `pnpm test` — Tests 1 failed | 7469 passed | 12 skipped. The one failure is the known pre-existing flake
  `src/server/realtime/stream.test.ts > openRoomStream > closes at 60 min when exp is later or missing` (5017 ms timeout);
  the branch does not touch `src/server/**` (last change to that test: SIM-122 on main). Re-run of `src/ui/music`,
  `src/lib/music` and the stream file: 283 passed, only that same test failed. Matches impl-log.
- `pnpm build` — exit 0.

### Acceptance criteria
- [x] Every viewer sees now playing and the queue; only members checked in there see "Add track" — evidence:
  `LoungePanel.test.tsx` › "shows title, artist and added by, with diacritics kept", "is an ol in state order with the
  adder, duration and a text badge on the head", "not checked in: no Add track, the check-in note", "checked in here: Add
  track, no note"; `lounge-view.test.ts` › "canAdd only when checked in here"; `LoungeQueueButton` tests;
  `CheckinPage.tsx:653` (button), `:793` (`checkedInHere={steer}`, `steer` = `canSteer` at `:333`).
- [x] Adding from the searchable library updates the queue after the `music` signal; refusal codes show clear messages —
  evidence: `lounge-actions.test.ts` › `it.each` "maps %s to its text and still refreshes" (queue_limit, already_queued,
  queue_full, not_a_lounge, not_checked_in(_here), track_hidden, not_found, not_allowed, unknown), library reload and
  presence refresh cases, busy guard; `lounge-api.test.ts` (6 cases); `LoungePanel.test.tsx` › "a full queue blocks Add
  with the note", "queued tracks are left out of the picker". Panel reads `music.snapshot.state` (no local copy,
  `LoungePanel.tsx:213-241`); hidden tracks dropped by `searchTracks` (`track-search.ts:17`).
- [x] An Admin removes any item; others see no remove control — evidence: `LoungePanel.test.tsx` › "Admin: a Remove per
  item, named with title and adder, the head with the skip hint", "User and Manager: no Remove markup";
  `lounge-actions.test.ts` › remove cases (api item id, focus next / previous / heading, not_allowed text).
- [x] A viewer not checked in hears nothing; check-in starts, check-out or move stops — evidence: `sync.test.ts` ›
  "a lounge is silent unless the member hears it", "a heard lounge that is stopped or has no track is silent", "a jukebox
  plan does not depend on the lounge flag", "an unknown source is silent whatever the flag"; `player.test.ts` › "a silent
  plan after playing releases the audio at once", "the same track with a new anchor seeks ... without a new fetch";
  `useMusicListening.ts:125-128` effect deps include `hearLounge`; `CheckinPage.tsx:349` passes `steer`.
- [x] Keyboard-operable, screen-reader labelled, usable at 390 px — evidence: `LoungePanel.test.tsx` › "the error is a
  role=alert and the announcement a polite live region", "the queue heading takes focus programmatically", Queue button
  test (accessible name with count, `aria-haspopup="dialog"`, `min-h-11`); rows `min-w-0` + `CLIP`, wrap layout
  (`LoungePanel.tsx:97-101`). Manual keyboard / 390 px walk not run (see Follow-ups).
- [x] (SIM-160 Assumption 4) lounge re-read at min(track end, next UTC+7 midnight) — evidence: `sync.test.ts` ›
  `dayEndDelayMs` cases; `room-music-sync.test.ts` › "a lounge answer is re-read at the UTC+7 midnight, before the track
  end", "a jukebox answer is re-read at the track end"; `useRoomMusic.ts:66-67`. The plan's third example was wrong
  (06:59:59Z is 13:59:59 UTC+7); the test's 10 h + 1 s + margin is correct.

Ming verification after merge: none in the plan. Recommended manual walk in `pnpm dev` (lounge via the plan's local-DB
SQL): two browsers add/update, Admin removes the playing item, check-in/out starts/stops audio, keyboard-only, 390 px.

### Issues
None.

### Scope
Every changed file is in the plan's file list; `player.ts`, `NowPlaying.tsx`, `copy/api.ts` and `src/server/**` are
untouched. No High path changed. Name differences from the plan (`LoungePanelView` / `LoungePanel`, `LoungeUi.focus`,
`addNotAllowed` / `removeNotAllowed` beside `errors`, `addClose`) are recorded in impl-log and are reasonable.

### Rules (CLAUDE.md)
No violations found. R1: new ui files import only `@/lib/**` and `src/ui/**`; `lib/music/sync.ts` → `lib/presence/work-date`
is lib → lib (`check:layers` green). R3/R2/R6/R7: no config, schema or route change. R5: new logic has tests. D36: copy in
`src/ui/copy/music.ts`.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `lounge-actions.ts:48,33`: a remove that gets 404 `not_found` (room gone; an item already gone answers 200) shows
  "This track is no longer available. The list was refreshed." and reloads the library; a remove-specific text would read
  better.
- `useLoungePanel.ts:135-142`: if the post-remove refresh fails, the pending focus stays until a later state lacks the
  item; harmless but could clear on failure.
- `LoungePanel.tsx:96`: `aria-current="true"` on the playing `<li>` plus the "Now playing" text badge is slightly
  redundant; fine.

### Follow-ups (out of scope)
- Manual `pnpm dev` walk listed above (not run by implementer or reviewer).
- SIM-165 must keep `source === "lounge"` at full volume (plan Assumption 8).
