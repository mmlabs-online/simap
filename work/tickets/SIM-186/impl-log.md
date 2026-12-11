# Impl log — SIM-186

## Attempt 1
Files touched (all required by the plan): `src/lib/music/types.ts` (`uploadedByDeactivated`), `src/server/music/library.ts` (listTracks flag from the existing members join), `src/ui/copy/music.ts`, `src/ui/music/{music-api,music-state,useMusicRows,TrackCard,MusicView,MusicPage}.ts(x)`, new `DeleteDialog.tsx`; fixtures and tests: `music-api/music-state/MusicView/music-rows/DeleteDialog` tests, `library.test.ts`, `library.db.test.ts`, Lounge/Music panel and RenameDialog fixtures.
Tests added: remove API (encoded id, 204 ok, 404/422/network), memberOnly state and focus, deactivated mark and member badge/filter/empty/Delete labels in MusicView, DeleteDialog, delete row action, listTracks deactivated flag (unit and DB).
Checks: typecheck ok, check:layers "1983 files, no violations", pnpm test "776 passed | 1 skipped; 7929 tests passed", pnpm test:db (throwaway Postgres 16) "63 files, 991 passed", pnpm build ok, format:check ok.
Out-of-plan files: `src/server/music/lounge-upload.ts` (builds a `MusicLibraryTrackDto`; added `uploadedByDeactivated: false`, required by the type).
Deviations: Delete button has no icon (the icon set has no delete glyph). No row-hook test for the delete dialog flow beyond `runRowAction` (hook has no renderer tests in this repo). 390 px / keyboard walk in `pnpm dev` not done (no browser here).
Follow-ups: none.
Scope self-check: no migration, no new route, no unrelated edits.
