## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 3128 files
- `pnpm typecheck`: exit 0; `pnpm check:layers`: 2964 files, no violations
- `pnpm test`: exit 0, 1161 files, 12757 passed, 7 skipped (first run, no timeout)
- `pnpm build`: exit 0; `pnpm check:dev-bundle`: no dev-token strings
- `pnpm demo:tug`: exit 0
- `pnpm test:db`: not run (`src/server` and the database are untouched)

The numbers agree with impl-log.md.

### Acceptance criteria
- [x] Rope on the floor, no hump, no gap — evidence: ten real matches in the demo at 390x844, won and lost against each
  opponent; every one draws the single path `M4,136 H148`, no console errors. Enlarged joins: the outline's top and
  bottom rows are the same on both sides of the join in all 16 pictures measured (390, 320x568, 844x390, 1280x800; also
  with the drawing moved by hand by 18, -18 and 7.3 px). The ten frames were looked at enlarged: no step, stub or
  floating rope, and no rope over an animal. Reduced motion: one won (390) and one lost (320), same picture.
- [x] Only the win and lose frames change — evidence: own comparison of `tug.png` with `origin/main`: exactly ten cells
  differ, `win` and `lose` of the five opponents. Both generators rendered without any rope give identical sheets, so no
  animal moved. All changed pixels are where the old or the new rope lies; on the animals only outline pixels touching
  the rope changed colour. `office.png`, `office.json` and `assets/art/export` equal the merge base (`d3f7e030`).
- [x] Output pinned, new sheet fetched — evidence: the regenerated sheet is byte-identical to the committed one; its
  sha256 starts with `679db6fb71af` = `TUG_SHEET_VERSION` (was `1d8794d66692`), and every page takes the URL from
  `TUG_SHEET_URL`.
- [x] Ten pictures at 390 px — evidence: `screenshots/{won,lost}-*-390.png`, plus `contact-before-after.png`. Two of the
  files were opened (`won-elephant-390.png` and the contact sheet) and match the reviewer's own captures. The PR body has
  to link them.

Also checked:
- During a match the paths are the old ones (`M4,140 h14 L…` and `… L132,88 H150`), and that code and those frames are
  unchanged.
- No winner yet: while sending (`lost-result`, `no-result`) both sides are shifted 18 px and the rope still meets the
  paws. Closed and unconfirmed results keep the old curve to the paws (plan, default 2).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. All changed files are in the plan. The elephant `lose` draw order differs from the plan, is explained
in impl-log.md, and is right: the foot is now over the rope.

### Blockers from review agents
None.

### Nits (do not block)
- At the join the pattern changes from dashes to the frame's twist with a light top row. It was so before, but on one
  straight line it is easier to see when enlarged.
- At 320 px (scale 0.85) the sheet's rope has a faint half-pixel edge that ends 4 px inside the frame. Seen only enlarged.

### Follow-ups (out of scope)
- `origin/main` moved on during the review (#624 changed the office atlas), so `git diff origin/main` shows an atlas
  difference that is not from this branch. The merge has no conflicts.
