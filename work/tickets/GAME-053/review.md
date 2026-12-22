## Attempt 1 — 2026-12-22
Verdict: PASS

### Checks (run by reviewer)
DB checks used the local throwaway Postgres 16 (`postgres://simap@127.0.0.1:5432/simap`).
- `pnpm format:check` — exit 0 (2742 files)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2604 files, no violations
- `pnpm test` — exit 0, 1028 files passed, 1 skipped; 11077 tests passed, 7 skipped
- `pnpm build` — exit 0
- `pnpm schema:check` — exit 0, 738 pass, 0 fail, "schema check ok"
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok"
- `pnpm test:db` — exit 0, 96 files, 1653 tests passed

All results match impl-log.md.

**Migration by hand** (scratch database with every earlier migration, then the new file in one transaction; dropped afterwards):

| Org before | After |
|---|---|
| 10 pets, marker set | 13; only the three rows added, sort 10..12, 500, visible |
| Every pet hidden, renamed, price cleared, reordered, plus one upload | 14; three added, old rows identical |
| Has `suit_boy` renamed "Vũ Đức", hidden, free, sort 3 | 13; only `chibi_girl` and `dress_girl` added, edited row identical |
| Marker null, no pets | 13, marker set |
| No catalog row and no member (only a `groups` row) | 13 pets and 7 clothing items, marker set |
| Marker null, 10 pets, one edited | 13; three added, edit kept |
| Created after the migration by an old-style member insert | 13 in order |

No earlier row changed or was lost, and no existing marker moved. A re-run changed 0 rows, added 0 rows and left no duplicate `(org_id, builtin_key)`.

### Acceptance criteria
- [x] Runs only after GAME-052 and GAME-054 are merged — evidence: `3c1b579a` (#563) and `134a0a3b` (#564) are on `origin/main`; `scripts/sprites/pets.test.ts:89` equality passes; the atlas holds 48 frames of the three pets, in tag `v0.6.5` too.
- [x] Every existing and new org has exactly one of each, visible, not recolourable, 500 — evidence: schema-check 46 and 46e; `pets.db.test.ts` "GAME-053 backfill", "GAME-053 an unmarked org" and the new-org test; hand run above.
- [x] Re-running, or an org that already has a key, adds nothing and changes no Admin edits — evidence: `pets.db.test.ts` "GAME-053 re-running", "GAME-053 an org with an Admin-edited dress_girl"; schema-check 46e `girlEditOrg`; hand run above.
- [x] R6: no other org's rows are visible or editable — evidence: `pets.db.test.ts` "GAME-053 R6 backfill" (list disjoint, PATCH 404 `not_found`, reorder 422 `invalid_order`).
- [x] Forward-only, previous image keeps working (R2) — evidence: one new SQL file, no applied migration changed; it sorts after `20261221100000`, the newest on `origin/main`; the 10 old seed rows are identical to GAME-051 except one comma; schema-check "46 previous-image member insert". An older image without the art shows no picture (DM-5, approved).

Ming verification after merge (for the PR): M-G53R in `work/ming-todo.md`.

### Earlier checks and tests not weakened
- Schema-check: no check was removed (562 `check(` calls before, 568 after). Stages 1 to 15 are untouched. The 46b to 46d snapshot filters now exclude only the three new keys, and 46e asserts exactly one of each on those same orgs.
- `pets.db.test.ts`: earlier cases changed only in their titles; 21 `expect` calls added, none removed. Hard-coded counts in the other two files rose by exactly 3.

### Issues
None.

### Rules (CLAUDE.md)
No violations found (R1, R2, R4, R5, R6 checked; R3 and R7 not touched).

### Blockers from review agents
Left to the orchestrator (`security-review.md` is written by its own agent).

### Nits (do not block)
- `work/tickets/GAME-054/ticket.md:5,54` changes state to MERGED but is not in the plan's file list or in impl-log's file list. It is accurate board bookkeeping; mention it in the PR.
- `docs/spec-v1.md:5018`: the list now reads "and "Coat boy" … and "White snake" …, "Chibi girl""; the inner "and"s could be commas.

### Follow-ups (out of scope)
- `work/backlog.md` rows for GAME-052, GAME-053 and GAME-054 are still to be added on `main` (already in the handoff).
