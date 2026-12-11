## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| `src/lib/icons.ts` | `visibility`, `visibility_off` icons |
| `src/ui/copy/music.ts` | row, rename and error copy (D36) |
| `src/ui/music/music-api.ts` (+test) | `rename`, `setHidden` |
| `src/ui/music/music-state.ts` (+test) | `renameGate`, `renamePatch`, `rowErrorMessage`, `focusTargetAfterLeave` |
| `src/ui/music/useMusicRows.ts` (new), `music-rows.test.ts` (new) | row action hook and testable `runRowAction` |
| `src/ui/music/RenameDialog.tsx` (new), `RenameDialog.test.tsx` (new) | rename dialog |
| `src/ui/music/TrackCard.tsx` | row actions |
| `src/ui/music/MusicView.tsx` (+test) | row props, caption, focusable list panel |
| `src/ui/music/MusicPage.tsx` | wiring and focus effect |
| `src/ui/screen-tokens.test.ts` | RenameDialog in kit guards |

### Tests added / changed
- music-api.test.ts › rename / setHidden (URL, method, body, refusals, access errors, bad shape)
- music-state.test.ts › rename (renameGate incl. NFC, renamePatch, focusTargetAfterLeave, rowErrorMessage)
- music-rows.test.ts › runRowAction (ok, not_found, error, second action ignored)
- RenameDialog.test.tsx › closed, labels, unchanged hint, empty title, error kept
- MusicView.test.tsx › row actions and labels, disabled while pending, caption and tabpanel tabindex

### Checks (actual output summary)
- typecheck: exit 0
- format:check: exit 0 (all files correctly formatted)
- check:layers: no violations (1785 files)
- test: 7277 passed | 7 skipped
- build: exit 0
- test:db: not run (no SQL touched)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Server `text()` rejects a whitespace-only artist; the client trims a blank artist to "" (clear) so it never sends that.
- Not exercised in a browser here (no dev session); the focus behaviour is covered by pure tests only.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see git (about 600 lines incl. tests).
