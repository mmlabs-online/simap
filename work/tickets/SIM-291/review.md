## Attempt 1 — 2026-12-29
Verdict: PASS

Reviewed at `5f92840a` against `origin/main` `ea60b38e`. The branch is one commit behind (SIM-282, #608); that commit touches no sprite, atlas, `package.json` or style guide file, and a trial merge has no conflict.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, all files formatted.
- `pnpm typecheck`: exit 0. `pnpm check:layers`: 2784 files, no violations.
- `pnpm test`: exit 0, 1095 files passed, 1 skipped; 11983 tests passed, 7 skipped (same as impl-log).
- `pnpm build`: exit 0. `pnpm check:dev-bundle`: no dev-token strings in `.next/static`.
- `pnpm test:db`: not run (no server or schema change).
- Own comparison script (in memory, nothing written): `tug.png`, the six machine exports and the seven generated review images are byte-equal to the generator's output.
- Own atlas comparison with `origin/main`: 888 frames before; exactly the five `machine.tug.on.*` frames added, none removed; `machine.tug` is the only frame whose pixels changed; no anchor, size, tile or block change. The "before" fixture matches main's atlas in all 888 digests.
- Production server (`.next/standalone`): `GET /dev/tug-art` returns 404 without demo markup. The demo's marker is in no client file and no server JS file.

### Acceptance criteria
- [x] The machine replaces the placeholder on the map and in the layout palette. Evidence: source is now `export` and pixels equal `drawMachine()` (`committed-atlas.test.ts` › "machine.tug and its busy frames are export frames"); `tug-map-{1,2,4}x.png` show it in a room; the palette lists `machine.tug` and draws the same atlas frame (`palette.test.ts` green). No shot of the real palette, because it needs a sign-in.
- [x] Every opponent has all its poses, and its warning differs clearly from its pull, also without colour. Evidence: 29 frames (`tug.test.ts` › "exact frame list"); silhouettes judged below.
- [x] The art follows the style guide and the generator output is pinned. Evidence: `tug.test.ts` palette, outline, baseline, rope and "committed sheet and export PNGs equal the generator"; own byte comparison above.
- [x] A review sheet of all poses for Ming exists: `screenshots/tug-*.png`. The PR body must link them with `?raw=true` URLs.

### Art, judged from the images
All frames stand on the same baseline, and head size, colours and markings hold between poses. The percentage is the smallest silhouette difference between a warning and a pull frame, relative to the warning's area (the test's limit is 10%).

| Opponent | Recognisable silhouette | Warning against pull |
|---|---|---|
| Cat | Yes: pointed ears, curled tail | `nap` 64%: upright, flat ears, sagging rope, tail on the floor; distinct from the lying nap |
| Buffalo | Yes: crescent horns, heavy shoulders | `yank` 49%: head on the ground, horns forward, high hump, tail up |
| Monkey | Yes: round ears, long tail | `burst` 53%: deep crouch, tail straight up, hands apart |
| Elephant | Yes: trunk, tusk, pillar legs | `heavier` 36%: both ears spread above the head, front foot lifted |
| Dragon | Yes: snout, horns, wing, tail | `nap` 57%, `yank` 34%, `burst` 37%; the three differ from each other by at least 51% |

Machine at 1x: the free and busy lamps differ in shape, and the five faces can be told apart. The cabinet does not move between frames.

### Other points checked
- `tugPose()` covers every cue `tugCue` can return (four kinds, two stages, null), with and without reduced motion; a kind without a frame gives `pull.0`. Tested for 5 opponents × 50 seeds × 300 ticks.
- Busy keys cannot be placed: `variantOf` makes `isPlaceableKey` and `spriteInfo` refuse them, so they are in neither the palette nor the library nor a stored layout (`registry.test.ts`). The AI brief never offers `machine.tug`, and a plan that names it places nothing (SIM-290 tests). Busy keys are not library items, so the generator does not get them.
- `tug.mjs` (2,691 lines) is mostly drawing data: about 1,000 lines are single points or brackets that oxfmt puts on their own lines. Heads, legs, tails, horns and wings are shared functions. The real duplication is small, see Follow-ups.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. All changed files are in the plan's list, and no High path is touched.

### Blockers from review agents
None.

### Nits (do not block)
- The buffalo's raised hoof in `warn.yank` cannot be made out in the silhouette; head, horns and hump carry the warning.
- The dragon's closed eye in `nap` is hard to see even at 4x; the lying pose carries the meaning.
- The rope reel reads as a wooden spool at 1x, not clearly as tug-of-war. The screen and faces are clear.
- The cat's mouth turns down in `pull.0`, so it looks sad while it pulls. Taste, for Ming.
- `tug.mjs`: `box(18, 0 + 1, 22, 1, ...)` in `drawMachine` has a leftover `0 + 1`.

### Follow-ups (out of scope)
- The pixel setter and the hand-drawn rows helper are now in `tet.mjs`, `xmas.mjs` and `tug.mjs` in slightly different forms. A small shared drawing module would remove about 40 lines per file. Low value; the plan said not to refactor here.
- Add `sprites:tug` and `sprites:xidach` to `CLAUDE.md` → Commands, with Ming's consent.
- Tell SIM-294 that it draws the warning icons and words.

### Ming verification after merge
- Before merge: look at the review images in the PR.
- After deploy: place the machine with the layout editor and check the palette tile and the map.
