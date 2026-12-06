Verdict: PASS

## Attempt 1 — 2026-12-06
Verdict: PASS

Reviewed: implementation commit fb3a43b9 (ticket diff base 62a6cecc; earlier commits on the branch belong to BUG-014/BUG-015) on branch `claude/nifty-faraday-w0ezum`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1546 files, no violations".
- `pnpm test` — exit 1: "Test Files 1 failed | 608 passed | 1 skipped (610); Tests 2 failed | 6278 passed | 7 skipped (6287)". The only 2 failures are `scripts/ci-workflows.test.ts > workflows runner choice (D84) > every job's runs-on is the D84 runner expression` and `> runs-on resolves per SIMAP_RUNNER and the dispatch input`. These are the known failures on `main` (release.yml, #305). `git diff origin/main...HEAD -- .github scripts/ci-workflows.test.ts` is empty, so this branch does not cause them. Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only; not relevant (no server/DB change).

### Regression evidence (bug ticket)
The reviewer reproduced it. In a scratch copy of HEAD with `src/ui/roomlayout/SeatOverlay.tsx` reverted to 62a6cecc (pre-fix, BUG-015 included), `vitest run src/ui/roomlayout/SeatOverlay.test.tsx` gave "Tests 7 failed | 27 passed (34)". `always mode: only a present seat gets an always-visible tag (BUG-018)` failed with `AssertionError: expected [ …(2) ] to have a length of 1 but got 2`, the same failure impl-log records. All 7 changed or new presence tests fail on the old code and pass on HEAD.

### Acceptance criteria
- [x] The regression test fails before the fix and passes after. Evidence: the run above; full suite green for SeatOverlay.test.tsx on HEAD.
- [x] Always-visible tags show only for present seats, and away seats show their name only in the hover/focus tag with a ring and the word "Away". Evidence: `SeatOverlay.tsx:163-166` (filter `presence?.[s.id] === "present"`) and `:221-235` (ring + `data-away-cue` in the hover tag). Tests: "only a present seat gets an always-visible tag", "an away seat's hover/focus tag carries the ring and the Away word", "one visible tag per present seat …", "the present tag has the filled dot and the dark style …".
- [x] The rule also holds for desk-only and chair-only away seats, and unknown presence draws no tag. Evidence: tests "desk-only, chair-only and Standard away seats draw no visible tag", "desk-only away: no visible tag; the Away cue appears only in the hover tag …", "before the first presence answer no always-visible tag is drawn …".
- [x] Open tags (D77) are unchanged. Evidence: "open tags: one real button per open seat …", "open tag is centred on the desk …" and "name tags and the open tag use tokens only" are unmodified and green. `openTagRect`/`layoutTags` are untouched.
- [x] The decision row and spec lines are changed. Evidence: `work/decisions.md` D149; `docs/spec-v1.md:673-677` (LAY-06) and `:1246-1250` (PRE-06) as planned.
- [x] All checks pass, apart from the 2 known unrelated failures above.
- Ming verification after merge (not reviewer's): on the production home check-in map, no grey tags show on away chairs or desk fronts, present characters have a tag above the head, and hovering or focusing an away seat shows its name with a ring and "Away".

### Scope
The changed files are `SeatOverlay.tsx`, `SeatOverlay.test.tsx`, `docs/spec-v1.md` and `work/decisions.md`, all in the plan, plus the workflow files `work/backlog.md`, `ticket.md` and `impl-log.md`. No High path was touched and there are no out-of-plan code changes.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: ui-only change and check:layers is green. UI copy reuses `roomlayoutCopy.presence.away` (D36). R2/R3/R6/R7 are not touched. R5: new behaviour is covered by tests.

### Blockers from review agents
None.

### Nits (do not block)
- `docs/spec-v1.md:1247-1249`: the edited PRE-06 lines were not reflowed and run past the file's usual ~120-column wrap (oxfmt accepts them).
- `src/ui/roomlayout/SeatOverlay.tsx:117`: the doc-comment line is 155 columns long; it could be wrapped like the surrounding lines.

### Follow-ups (out of scope)
- `docs/spec-v1.md:1853` and `:1858` (OQ-84/85 history) still describe grey name tags. The plan leaves them as history because D149 supersedes them; a short "superseded by D149" note could avoid confusion later.
