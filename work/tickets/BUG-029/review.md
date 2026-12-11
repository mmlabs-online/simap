## Attempt 1 — review

Verdict: PASS

### Checks (run by reviewer, head ddcd031b)
- pnpm format:check: exit 0. typecheck: exit 0. check:layers: 2267 files, no violations. test: exit 0. build: exit 0.
- DB files (layout.db.test.ts + manage.db.test.ts), 3 runs: 3/3 green, 101 tests each. Matches impl-log (50/50 recorded by implementer).

### Root cause verification
- Members: `src/server/members/manage.ts:191` `order by lower(m.display_name), m.id`; cursor at `manage.ts:183` is the matching row comparison; `nextCursor` at `manage.ts:196-197` uses the same keys. Order is already total, so no product change is correct.
- Real cause confirmed: `src/test/db/fixtures.ts:27-28` email is `<random uuid>@simap.example`; `manage.ts:175-179` matches `q` against email (manager always, user only on own row via `visible`, D69). A uuid with `e-a` across a hyphen makes B match for the manager only, so the id lists diverge. Matches the plan (~1.5% per run).
- Layout: `audits()` (`layout.db.test.ts:1401`) had no `order by`; audit id is a random uuid; the order-sensitive assertion is the two `room.layout_save` rows. `order by created_at, id` is correct (separate transactions, increasing `now()`).

### Acceptance criteria
1. Layout ordered: `layout.db.test.ts:1401-1407` has `order by created_at, id`; runs green. Met.
2. Members root cause identified and fixed: `manage.db.test.ts:454-460` fixed emails (no `e-a` possible); deterministic mechanism test at `manage.db.test.ts:510` (B email `e-a@…`, user [A] vs manager [A,B]). impl-log records failing-before with the old fixture. Met.
3. Order already total; tied-names paging pin at `manage.db.test.ts:521` (limit 1, "Bình"/"bình", user and manager, id order, cursor followed). Met.
4. All checks green. Met.

### Scope / rules
- Changed files: the two test files plus ticket work files; all in plan. No High path, no product code, no schema (R2/R6/R7 untouched). R4, R5 satisfied. D195 matches (test-only fixes, deterministic test and paging pin).

### Ming verification after merge
None.

### Nits
- 💭 The paging test uses a dynamic `import("@/lib/members/cursor")` inside the test; a top-level import would be tidier.
- 💭 The 50-run evidence is the implementer's log; I re-ran 3 runs only.

### Follow-ups
- Make `addMember` fixture emails non-hex (as noted in the plan).
- `pnpm test:db` takes no file arguments.
