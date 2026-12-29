## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
Run on 4fc3416d, with origin/main merged in.
- format: `pnpm format:check` — exit 0, 3132 files
- lint / typecheck: `pnpm typecheck && pnpm check:layers` — exit 0; 2965 files, no violations
- test: `pnpm test` — exit 0; 1162 files passed, 1 skipped; 12779 tests passed, 7 skipped
- build: `pnpm build` — exit 0
- db integration: `pnpm test:db` — exit 0; 117 files, 2071 tests passed (throwaway PostgreSQL 16, `C.utf8`, non-root user, stopped and removed)
- `pnpm schema:check` (same server) — `schema check ok`, exit 0, including the SIM-300 case

The counts are higher than in impl-log.md because origin/main was merged after that run; no mismatch otherwise.

### Acceptance criteria
- [x] AC1 expand-only seed for every existing and new org — evidence: a diff of the migration against `20261229120000_map_items_scene_tet.sql` shows, besides comments, one added seed row (line 49) and the changed backfill row (line 146); it sorts last. `sql-sync`, `library`, `item-spec` tests; `map-items.db.test.ts` SIM-300 cases (new org, backfill twice, clash with diacritics); schema:check covers an org seeded before the migration and a new one (105 rows).
- [x] AC2 palette with preview, rooms and lobbies — evidence: `palette.test.ts` SIM-300; `committed-atlas.test.ts` (frame exists and equals the art); `layout.db.test.ts` SIM-300 saves it in a room and in a lobby. The real editor was not opened (needs a sign-in).
- [x] AC3 three sitters, one per front tile, facing the viewer; other tiles block — evidence: `sit-spots.test.ts`, `walk-path.test.ts`, `positions.db.test.ts` (three `sit` positions, 409 `spot_taken`, 422 on the back row, all dropped when the bench is removed); screenshots.
- [x] AC4 one scene of any kind, 422 `scene_limit` — evidence: `validate/layout.test.ts` (both orders, two benches), `route.test.ts` (save not called), `layout.db.test.ts` (nothing changed), `place-tool.test.ts`.
- [x] AC5 art — evidence: all six images viewed, sitters also enlarged. Recognisable: yellow wall, two staggered red scrolls with abstract strokes, framed round mirror with a reflection, large outlined mai with two tasselled red lanterns, jointed bamboo bench with a woven mat, bánh chưng at the left end, tray at the right, pebbles on both floors. The three sitters read as seated: the mat shows behind and between them, feet are on the front pole, open space below. Faces and headwear are clear of the goods, trunk and lanterns. **Ming's approval of the review sheet is still open and happens in the PR.**
- [x] AC6 AI generator never places it — evidence: `brief.test.ts`, `compile.test.ts` SIM-300 cases.

Other art unchanged, checked separately from the repo's tests: every frame cut from the origin/main atlas and from the new one was compared by RGBA pixels. All 894 earlier frames, `scene.tet` included, are identical, with the same size, anchor and other metadata; only `scene.tet.bench` is added and it equals the export. No other file under `assets/` changed. `review-sheet.png` equals the current script output at 2x.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Every changed code, art and docs file is in the plan; the rest are the ticket's own work files and its `work/ming-todo.md` row. Snapshot diffs are additions only.

### Blockers from review agents
None. `security-review.md` reports no 🔴 or 🟡 findings.

### Ming verification after merge
- Before the production deploy: run the name-clash query from the migration header; it must return no row.
- Place the bench only after the new image is live everywhere.
- In production: three people sit on it in one room and one lobby, at normal zoom.

### Nits (do not block)
- 💭 `docs/art/style-guide.md` §8: a comma is missing between "`pnpm sprites:tet --export`" and "`scene.tet` by …".
- 💭 `src/lib/sprites/sit-spots.test.ts`: the title lists three keys but still says "both are library keys".
- 💭 The bánh chưng and the tray touch the outer sitters' arms; no face or body is hidden.

### Follow-ups (out of scope)
- At 1x, three adjacent name tags cover the lower mirror and lanterns, and two of the names are cut to a letter or a few. The tag of a member hidden behind the backdrop also shows over it. Existing tag layout.
- A large pet of the middle sitter (magician) stands beside its owner and hides part of the mat and trunk; the owner stays visible. Existing VIS-08 behaviour.
- For the PR body: keep the row in front of the bench free (G2), and say why there is no screenshot of the real editor.
