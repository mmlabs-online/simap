## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2176 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2068 files, no violations"
- `pnpm test` — exit 0, Tests 8230 passed | 7 skipped (8237); matches impl-log. Targeted re-run of `scripts/sprites/cookie.test.ts`, `src/ui/CookieIcon.test.tsx`, `src/ui/copy/no-literals.test.ts`: 3 files, 11 tests passed.
- `pnpm build` — exit 0.
- `pnpm test:db` — skipped (no server or DB code in the diff, per orchestrator).
- Extra: `pnpm sprites:cookie` regenerated `public/sprites/cookie.png` byte-identical to the committed file (`cmp` same); regenerated `.cache/sprites/cookie-preview.png` is byte-identical to `work/tickets/SIM-189/cookie-preview.png`. Working tree clean afterwards.

### Acceptance criteria
- [x] The sprite follows the style guide palette and outline rules — evidence: `scripts/sprites/cookie.test.ts` › `is 16x16 and uses only palette colours` (only `#2a3140`, `#c9a27a`, `#a5805c`, `#3a2a20`, all existing §3 rows), › `has a 1 px outline on the silhouette` (outline colour iff edge pixel, so no inner line uses the outline colour, §4), › `has two dough tones and 3 or 4 chips` (shade mean lies right/below dough, 4 chip blobs), › `committed cookie.png matches the generator` — all pass. Reviewer looked at the preview: round cookie, shade bottom-right, four dark chips, reads on light and dark. Ming's art review is a "Ming verification after merge" item (see below), not mine.
- [x] The icon component renders decoratively at 1x and 2x with crisp pixels — evidence: `src/ui/CookieIcon.test.tsx` › `is decorative` (`alt=""`, `aria-hidden="true"`, no `role`, no `aria-label`) and › `renders 16px at 1x and 32px at 2x, pixelated` (16/32, `image-rendering:pixelated`, default 1x); `size` typed `1 | 2` at `src/ui/CookieIcon.tsx:5`.
- [x] No 🍪 emoji is used in the UI — evidence: `grep -rn "🍪" src/` finds only the test assertion `src/ui/CookieIcon.test.tsx:13` and the pre-existing chat emoji picker dataset `src/lib/chat/emoji-data.ts:182` (on `origin/main`, untouched, user-picked chat content, not the currency display). The plan's verification ("grep returns nothing") was worded too strictly; the spec intent (PTS-11, `docs/spec-v1.md:2349`: the currency is not shown with the emoji) is met. No new emoji added by this diff.

### Ming verification after merge (carry into the PR)
- Ming reviews the art in `work/tickets/SIM-189/cookie-preview.png` (1x, 2x, 4x and icon next to "12 cookies" / "1 cookie" on light and dark) and approves or asks for changes before merge (D138). Changes only touch `COOKIE_ROWS` / `COOKIE_LEGEND` in `scripts/sprites/cookie.mjs`, then `pnpm sprites:cookie`.

### Scope
All changed files are in the plan's file list, except `work/tickets/SIM-189/cookie-preview.png` (preview copy requested by the orchestrator, justified in impl-log) and the ticket work files. No High path touched.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `CookieIcon.tsx` imports nothing; layers check green. R3: no config or secrets. R4: within plan. R5: checks green, new logic tested. D36: the only literal (`alt=""`) carries the project's `// copy-ok:` marker; the component has no words.

### Blockers from review agents
None (no review-trigger agent applies).

### Nits (do not block)
- `src/ui/CookieIcon.tsx:8`: `// eslint-disable-next-line @next/next/no-img-element` refers to a linter the project does not run (no ESLint, D2). Harmless and matches other files in `src/ui/`, so leave as is.
- `scripts/sprites/cookie.test.ts`: the plan said the outline test also checks the chips do not touch the outline; the current grid satisfies it but no assertion guards it.

### Follow-ups (out of scope)
- `src/lib/chat/emoji-data.ts:182` offers 🍪 in the chat emoji picker. If Ming reads PTS-11 as "no 🍪 anywhere in the UI", drop it there in a separate ticket; otherwise no action.
- `pnpm sprites:pack` could not be fully run here (missing source sheets); confirm once on a machine with the sheets that it leaves `public/sprites/cookie.png` in place (code has no unlink, so low risk).
