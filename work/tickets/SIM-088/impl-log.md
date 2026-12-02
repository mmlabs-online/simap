## Attempt 1 — 2026-12-02

### Files touched
| File | Required because |
|---|---|
| src/lib/chat/types.ts, src/server/chat/sql.ts, src/server/chat/chat.ts | AC5: author carries hasPhoto/photoVersion |
| src/lib/chat/runs.ts (+test), src/lib/chat/author-photos.ts (+test) | AC2, AC4 pure helpers |
| src/lib/icons.ts | AC1: `undo` glyph |
| src/ui/checkin/ChatAvatar.tsx (+test) | AC4 |
| src/ui/checkin/MessageActions.tsx | AC1 icon button; confirm group `basis-full` |
| src/ui/checkin/RoomChat.tsx (+test) | AC1-4 layout |
| src/ui/checkin/CheckinPage.tsx | AC4 merged useMemberPhotos, photoUrl prop |
| lib/chat tests, route tests, chat.db.test.ts | fixture fields, photo state assertions |
| docs/spec-v1.md, work/decisions.md | AC7 (D98) |

### Tests added / changed
- runs.test.ts, author-photos.test.ts, ChatAvatar.test.tsx (new); RoomChat.test.tsx (grouping/avatar tests, Unsend assertions by aria-label); chat.db.test.ts (photo fields; not run, needs DB, CI).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck + check:layers: exit 0, "no violations"
- test: 462 files passed, 4564 tests passed, 7 skipped
- build: exit 0
- test:db: not run (no DB here; CI)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Continuation messages show no visible time; a hover title could be added if wanted.

### Scope self-check
- Could the diff be smaller? No.
- Deviations: `gap-1` instead of `gap-0.5` in the gutter (token check forbids 0.5); `alt={DECORATIVE}` constant (copy-literal scan).
