## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all 2407 files correct format
- `pnpm typecheck && pnpm check:layers` — exit 0; `2291 files, no violations`
- `pnpm test` — exit 0; `Tests 9395 passed | 7 skipped (9402)` (matches impl-log)
- `pnpm build` — exit 0

### Acceptance criteria
- [x] Regression tests fail before, pass after — T1 (SeatOverlay "name tags and the open tag use tokens only"), T2 (SeatOverlay "always mode: hover dot follows presence ... (BUG-033)"), T3 (FollowTags "the follow tag dot is the present green ... (BUG-033)"), T5 (PRESENCE_DOT). impl-log records 4 failing on unchanged source, all pass now. (Pre-fix failure taken from impl-log; the old assertions `bg-current` / STATUS_DOT[view.state] in the diff confirm they cannot pass on the old code.)
- [x] Present NameTag and follow tag dot green — SeatOverlay.tsx:46-50, FollowTags.tsx:74-78 (`PRESENCE_DOT.present` = #16a34a); hover dot green for present incl. own seat, grey for away — SeatOverlay.tsx:342-347; T2.
- [x] Non-presence seat map keeps seat-state colours, no ring — T4 (passes), hover dot ring only when `seatPresence` set.
- [x] No new hex; PRESENCE_DOT reuses STATUS_DOT — overlay.ts, T5.
- [x] All checks pass — above.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: lib → lib import in overlay.ts, ui → lib via `@/`; check:layers green. R4: changed files are exactly the plan's list plus impl-log/ticket bookkeeping. R5: new logic tested.

### Blockers from review agents
None

### Nits (do not block)
- Test T4 was placed before the first test in the top-level describe; harmless.
- impl-log says `pnpm build` not run; reviewer ran it, green.

### Ming verification after merge
- Production check-in map, light and dark theme: present member's tag above the head and a walking member's follow tag show a green dot; hovering an away member's seat shows a grey dot with ring and "Away". Confirm the dot is clearly visible on the pill in dark theme (ring-1 ring-surface added per Q1 default).

### Follow-ups (out of scope)
- None
