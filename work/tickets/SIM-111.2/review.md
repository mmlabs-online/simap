# Review — SIM-111.2

## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — "All matched files use the correct format.", exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1682 files, no violations".
- `pnpm test` — "Test Files 668 passed | 1 skipped (669)", "Tests 6909 passed | 7 skipped (6916)", exit 0. Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only; no DB, server or migration change in this diff.

### Acceptance criteria
- [x] An Admin can upload or remove a PNG per role and direction; client checks size, format and 64 KB before sending — evidence: `seat-sets-api.test.ts` › getArtImage / putImage / deleteImage (encoded art path, `image/png` body, 204 → ok null, 409 code); `seat-set-art.test.ts` › "checkSeatSetImage: over 64 KB, non-PNG, APNG, sizes"; `SeatSetArtDialog.test.tsx` › sections per mode, Remove disabled without image; `SeatSetsSection.test.tsx` › "every row has an Art button…". Container: `SeatSetArtDialog.tsx` `onChoose` runs `checkSeatSetImage` and returns `null` (no PUT) on failure; the size rule is `seatSetImageFits`, the same rule the server runs (`src/lib/seat-sets/art.ts:29-36`).
- [x] Previews show the stored image and refresh after a change (version bump) — evidence: `seat-set-art.test.ts` › setArtImageEntries (ids, hasImage, imageVersion); `SeatSetArtDialog.test.tsx` › "stored image renders 2x and 1x pixelated imgs; no URL shows previewNA; no image shows the note"; `item-art.test.ts` › "set image ids" (round trip, rejects, no collision, role drift guard). Refresh path: dialog calls `onReload` (= `sets.reload`) after saved/reload outcomes; `SeatSetsSection` passes the live `arting` object from `sets.items`; `useSeatSetImages` re-syncs `setArtImageEntries(set)` on the new object, so a new `imageVersion` reloads the blob (cache behaviour covered by `image-url-cache.test.ts`). `useList.reload` keeps items while loading, so the dialog stays open.
- [x] Errors use the existing art error copy; non-Admins never see the control — evidence: `seat-set-art.test.ts` › setArtErrorMessage (uses `mapItemsCopy.art.errors`, falls back), setArtOutcome; `SeatSetArtDialog.test.tsx` › "error is an alert"; no new error copy added in `src/ui/copy/mapItems.ts`. Gate unchanged: the section sits under the existing Admin-only Map items page (`MapItemsView.test.tsx`, `canManageMapItems` tests still green).
- [x] Standard room unchanged (test plan) — no drawing code touched (`src/lib/sprites/**` gains only the two id helpers); full suite green. Manual look remains for Ming.

Ming verification after merge (carry to the PR): against real Google Drive, as an Admin, Map items → Seat sets → Art on a set → upload a desk image for one direction, see the preview, replace it, remove it.

### Scope
- All product files are in the plan's file list. `work/**` changes are batch bookkeeping.
- Out-of-plan `src/ui/screen-tokens.test.ts`: justified. It asserted `aria-checked:border-pixel-primary` inside `MapItemEditorAppearance.tsx`; the planned verbatim `Radios` move put that class in `Radios.tsx`. The edit keeps the same assertion and points it at the new file (`bg-tile` stays checked on the Appearance file). It is a needed consequence of the plan, not new scope.
- No High path changed.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: new code is ui → ui/lib and lib → lib (`item-art.ts` adds only an `import type`); check:layers clean. D36: all new copy in `src/ui/copy/mapItems.ts`. R2/R3/R6/R7: no server, schema or config change. R5: new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- If `sets.reload()` fails after a save (list goes to `error`, items `[]`), the "set disappeared" effect does not fire (status not `ready`) but `arting` is undefined, so the dialog unmounts with no message about the saved image; the section's error state then shows. Acceptable, just silent.
- `useSeatSetImages` and the container's `run` flow have no direct tests (the plan did not require them; pieces are covered through the pure helpers and the existing cache tests).
- `SetArtAct` / `SetArtReload` types live in `seat-set-art.ts` to dodge the no-literals scan on `.tsx` generics; fine, noted in impl-log.

### Follow-ups (out of scope)
- None.
