## Attempt 1 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer)
Run on branch `claude/upbeat-fermi-gj2r02` @ 548f282b, clean tree, base origin/main.
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1190 files, no violations"
- `pnpm test` — exit 0, "Test Files 462 passed | 1 skipped (463); Tests 4564 passed | 7 skipped (4571)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (no Postgres here); CI-only per loop.config. `chat.db.test.ts` changes reviewed by reading:
  the fixture `photo_drive_file_id = 'abcdefghij12'` satisfies `members_photo_check` (`^[A-Za-z0-9_-]{10,200}$`,
  `db/migrations/20261126130000_members_photo.sql:8`).
- Targeted re-run: `pnpm vitest run src/ui/no-photo-on-map.test.ts src/ui/checkin/RoomChat.test.tsx src/ui/checkin/ChatAvatar.test.tsx src/lib/chat` — 15 files, 121 tests passed.

### Acceptance criteria
- [x] AC1 Icon-only Unsend, same reveal, label, confirm/busy/error — evidence: `src/ui/checkin/MessageActions.tsx:31-36`
  (`IconButton icon="undo" label={chatCopy.deleteLabel(name, time)}` inside the unchanged `REVEAL` span; confirm/busy/failed
  branches unchanged except `basis-full` on the confirm group); `src/lib/icons.ts:49` adds `undo`; `RoomChat.test.tsx` ›
  "Unsend is an icon-only button with the per-message label inside the reveal wrapper", "a continuation's Unsend label uses
  its own time", "after cancel the idle button has autofocus inside the reveal wrapper" — pass.
- [x] AC2 Author grouping per day, deleted stays in group, continuations aligned — evidence: `src/lib/chat/runs.ts`,
  called per `DayGroup` at `RoomChat.tsx` (`markRuns(g.messages)`); `runs.test.ts` (empty, run, interruption, deleted,
  per-day) and `RoomChat.test.tsx` › "grouping and avatars" (same-author run, another author, day separator, deleted,
  `w-11` empty gutter spacer) — pass.
- [x] AC3 Time under the avatar, once per group, first message's UTC+7 time; no time on name line; own right-aligned —
  evidence: `RoomChat.tsx` gutter `<time>` only when `first`; test "one time per group, under the avatar, equal to the
  first message's time" (one `<time`, `>12:30</time>`, no `>12:34</time>`, no `<time` inside a `<p>`); "own rows are
  right-aligned and say You" kept — pass.
- [x] AC4 Photo avatar with pixel-head fallback, cached per member+version, no refetch per poll — evidence:
  `src/ui/checkin/ChatAvatar.tsx` (`showsPhoto`, `onError` keyed on URL → `PixelHead`); `ChatAvatar.test.tsx` pass;
  `src/lib/chat/author-photos.ts` + test (dedupe, higher version, stable `key`); `CheckinPage.tsx:211-219` one merged
  `useMemberPhotos` call with items memoized on `chatPhotos.key` (identity stable across polls, so `cache.sync` does not
  reload); "photoUrl resolver drives the avatar" pass. The DevTools Network check in the plan is a manual step; code
  path verified by review.
- [x] AC5 DTO carries `author.hasPhoto`/`photoVersion` on list/post/delete, org-scoped, no migration — evidence:
  `src/server/chat/sql.ts:7-8` adds `(a.photo_drive_file_id is not null) as has_photo, a.photo_version` to
  `MESSAGE_COLUMNS`, used by all four reads (`chat.ts:172, 227, 325, 354`); `MESSAGE_FROM` joins on `a.org_id = m.org_id`;
  `toDto` maps both (`chat.ts:67-68`); `chat.db.test.ts:85-86, 312-313, 411` (deactivated author keeps photo state);
  `git diff --stat origin/main...HEAD -- db` empty. DB test runs in CI.
- [x] AC6 Room map stays photo-free — evidence: `no-photo-on-map.test.ts` passes; no diff under that file,
  `src/ui/roomlayout/**` or `src/lib/sprites/**`.
- [x] AC7 Spec and decisions record the change — evidence: `docs/spec-v1.md:950-960` PRE-08 amended, change-log row
  D98 above D97; `work/decisions.md` row `| D98 | 2026-12-02 |`. D98 (not D97) is correct: D97 already exists on main.

Ming verification after merge (not reviewer's): visual match with the screenshot on the hosted app (undo glyph from the
Material Symbols subset, grouping density, own groups with the avatar on the right).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: new lib files import only lib; `ChatAvatar` (ui) imports ui/lib; check:layers clean. R2: no
schema change. R6: new columns come from the existing org-scoped join; every query still filters `m.org_id = $1`. R7:
no route handler change. R3: no config. R4: every changed source file is in the plan's file list. R5: checks green,
new logic tested. D36: no new copy strings (`alt={DECORATIVE}` is an empty decorative alt).

### Blockers from review agents
None.

### Nits (do not block)
- `work/backlog.md` gains the SIM-088 row on this branch (commit 8e3fdc26 "start planning", orchestrator bookkeeping),
  while CLAUDE.md says the board changes only on `main`. Not in the plan's file list; fine for the session-mandated
  branch, but the orchestrator should make sure the squash-merge does not conflict with main's board.
- `IconButton` is 44 px (`size-control`), so a deletable one-line message's bubble row is 44 px tall, a bit taller than
  a non-deletable one; in-group spacing may look slightly uneven between own/other rows. Taste check for Ming.
- `CheckinPage.tsx` keeps an `eslint-disable-next-line react-hooks/exhaustive-deps` comment although the project has no
  ESLint (D2); it follows the existing style, as planned.

### Follow-ups (out of scope)
- Continuation messages have no visible time; a hover title on the bubble could show it if Ming wants (impl-log).
