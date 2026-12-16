## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files correctly formatted.
- `pnpm typecheck && pnpm check:layers` — exit 0; check-layers: 2431 files, no violations.
- `pnpm test` — exit 0; 9879 passed, 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only, needs Postgres; no DB change).
These match impl-log.md.

### Acceptance criteria
- [x] Stored look with an extra unknown key resolves to the same character — evidence: `refs.test.ts` "ignores unknown keys and keeps canonical order", plus the `wornRefs` extra-key case; `refs.ts` unknown-key rejection removed, and the loop copies only `LOOK_V2_KEYS`.
- [x] Unknown-slot `wardrobe_items` row does not break the list and is left out — evidence: `wardrobe.test.ts` "skips rows with an unknown slot" (`pet` absent, no throw); `wardrobe.ts` skip check.
- [x] Save with an unknown key still refused — evidence: `src/lib/validate/pixel-look-v2.ts` untouched (no diff); the save path uses `validatePixelLookV2`, and the existing unknown-key test stays green.
- [x] No behaviour change for existing data; checks green — evidence: required keys and known values are still strictly validated (`refs.test.ts` "still null for ..."); checks above.
- Browser readers: `pixel-look-api.test.ts` covers an extra look key and an extra slot; no source change needed (consistent with the plan).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: the new test is in `src/server`, and `refs` stays in lib. R6/R7: no route or query change. R4: all changed files are in the plan's list. R5: new logic has tests. No High path touched.

### Blockers from review agents
None (no security trigger path in the diff beyond `src/server/wardrobe`, which is not an auth path).

### Nits (do not block)
- 💭 `wardrobe.ts`: the `includes` check runs per row. A `Set` would be marginally cleaner. Irrelevant at this size.

### Follow-ups (out of scope)
- Release order: this must be live in production before GAME-037 runs (M-G7). It is listed for the PR.
- A save from this image silently drops a newer image's look key (accepted in the plan; GAME-039 widens the validator).
