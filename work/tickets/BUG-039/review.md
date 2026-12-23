## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "2632 files, no violations"
- test, `pnpm vitest run --shard=1/2` — 5822 passed, 1 skipped; `--shard=2/2` — 5444 passed, 6 skipped (matches impl-log)
- `pnpm build` (run alone) — exit 0
- `pnpm test:db` — not run (CI-only, no DB change)

### Regression (bug ticket)
With only `src/lib/sprites/follow.ts` taken from `origin/main`, `follow.test.ts` gave 5 failed, 4 passed: the three `BUG-039:` tests and the two updated assertions (tag `translate3d(10px, …)`, pill `10px` and `150px`, emote `42px` instead of `62px`). The file was then restored.

### Acceptance criteria
- [x] A follow tag (name + status pill) next to the left or right edge is fully inside the map — evidence: the three `BUG-039:` tests in `src/lib/sprites/follow.test.ts`, and a browser run (`next dev`, `/dev/roommap-lobby`, "Pocketed door", zoom 1 and 2; plain, with pill, 22 and 39 character names; walks to tiles (0,5) and (9,3), 60 samples each). No tag or pill left the canvas in any sample or at rest. The same run on the old `follow.ts` had them outside at both walls. The browser accepts the expression (`el.style.transform` reads back as `translate3d(clamp(50%, 304px, -50% + 320px), 126px, 0px)`); no page errors.
- [x] Bubbles keep their current clamp — evidence: `leftInside` (`follow.ts:64-65`) is the same formula as the removed line; existing bubble assertions unchanged and green; bubble rects identical between old and new code in every browser case.
- [x] Seated tags and the placement golden snapshot are unchanged — evidence: the diff touches only `follow.ts` and `follow.test.ts` under `src/`; no `__snapshots__` change; full suite green.

Old against new in the browser: tags that the old code already drew inside the canvas did not move, and no bubble moved. Every tag that moved was clipped before. Pills moved only with a clamped tag, and emotes only because they now sit beside the clamped tag.

### Ming verification after merge
None.

### Scope
Changed files match the plan (`follow.ts`, `follow.test.ts`, ticket work files and screenshots). No High path. `FollowTags.tsx` unchanged, as the plan says.

### Pill offset for names over the 160 px estimate
Accepted, not a blocker. It happens only near a wall, and the tag and pill stay inside the map. Measured: about 12 px for "Nguyễn Thị Phương Thảo" (185 px tag), 69 px for a 39 character name (297 px tag); the pill (95 px) stayed within the tag's horizontal span in both. Mid-map is unchanged.

The emote has a related effect that is worth stating in the PR. It is placed from the same estimate, so at a wall the tag covers 23 of its 28 px for the 22 character name (10 px mid-map, and about 10 px at the wall before the fix). Longer names cover it fully, as they could before. The plan lists this as out of scope.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- None.

### Follow-ups (out of scope)
- Measure the real tag width (or cap the follow tag at `TAG_MAX` and truncate, as seat tags do) so the pill and emote stay correct beside long names.
- Existing behaviour, not caused by this fix: at the right wall, a follower with a chat bubble and an emote but no status has the emote drawn under its own name tag (emote at 292..320 of a 320 px canvas in both old and new code). Both side candidates of `emoteRect` are rejected, the left one by about 1 px of overlap with the estimated bubble, and it falls back to the clamped right-hand position.
