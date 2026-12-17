## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — clean.
- `pnpm typecheck && pnpm check:layers` — exit 0; "2529 files, no violations".
- `pnpm test` — 998 files passed, 1 skipped; 10508 tests passed, 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only, no schema change).
- Regression check: with the pre-fix `parse-addresses.ts` restored, `parse-addresses.test.ts` fails 2 of 10 (`keeps a bare address next to Name <addr>`, `keeps a bare token with @ outside brackets even if invalid`); restored afterwards, worktree clean.

### Acceptance criteria
- [x] Regression test fails before, passes after — evidence: the run above; passes on the fixed code.
- [x] `Ann <a@x.vn> b@x.vn` -> `a@x.vn`, `b@x.vn`; `Ann Lee <a@x.vn>` -> one row; `<a@x.vn> junk` -> `junk` dropped (plan decision) — evidence: parse-addresses.test.ts new tests (lines 30-46), all green.
- [x] All checks pass — see Checks.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Pure lib code, no I/O or logging (R1). Only the two planned files plus impl-log changed in the fix commit (R4). New logic has tests (R5).

### Blockers from review agents
None.

### Nits (do not block)
- None.

### Follow-ups (out of scope)
- A display-name word with `@` outside brackets (e.g. `Ann@Work <a@x.vn>`) now appears as an *Invalid address* row; it is visible rather than lost, as the plan accepts.

### Ming verification after merge
None.
