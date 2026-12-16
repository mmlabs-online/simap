
## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- pnpm format:check — green (exit 0)
- pnpm typecheck && pnpm check:layers — exit 0; "2289 files, no violations"
- pnpm test — exit 0; 9383 passed | 7 skipped
- pnpm build — exit 0

### Acceptance criteria
- [x] Regression test fails on main, passes after — evidence: the new Palette.test.tsx run against the parent commit's Palette.tsx: "fixture row with a catalog row renders an ItemSwatch preview" and "fixture row without art renders the empty slot" fail (2 failed, 6 passed); both pass on 49cd7b47.
- [x] Fixture rows show a preview before the name, seat rows unchanged — evidence: Palette.tsx FixturePreview (ItemSwatch from the previewItems row with builtinKey === entry.sprite, else an empty size-6 slot); test "seat rows keep their SeatPreview" (exactly one canvas). The ItemSwatch box is the existing 24px swatch, the same as the seat slot, and it draws the south-facing art.
- [x] All checks pass — see above.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: the ui file imports only ui/lib. R4: one out-of-plan file, LayoutEditorViews.test.tsx:316. It is justified in impl-log, because the regex assumed the name directly follows the button tag, and the change is minimal.

### Blockers from review agents
None

### Nits (do not block)
- The "without art" test checks the missing-row case only for `size-6`. The no-image case asserts only the absence of a canvas, not the slot.

### Follow-ups (out of scope)
- None

### Ming verification after merge
Open a room layout editor as Admin in production. Every fixture row in "Add items" should show its small picture (custom image where set). Names should stay aligned, and tall/wide items (cabinet, bin) should stay inside the box.
