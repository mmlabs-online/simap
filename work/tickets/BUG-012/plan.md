Status: READY

# Plan — BUG-012: A long display name of very wide glyphs breaks the Members list row and avatar

## Scope summary
Scope reference is the bug report in `work/tickets/BUG-012/ticket.md` (fast lane: Size S, Gate none, no consult).

- Expected: "A member's name never takes more than its own cell: long names are cut with an ellipsis (full name available as a tooltip / accessible name), and the avatar shows at most two initials clipped inside the circle." and "The display name has a tighter length limit".
- Scope: "Members page name cell: truncate to one line with ellipsis and a `title`, keep the avatar fixed size." / "Avatar: clip its content (`overflow-hidden`)" / "lower `DISPLAY_NAME_MAX` (proposed default 50 code points) and keep the client form in step; existing longer names keep working (no migration, no DB check) and are cut only in display."
- Out of scope: rewriting stored names, DB constraint, other lists unless they use the shared Avatar, blocking scripts.

Root cause confirmed (read at plan time, current `main`):
- `src/lib/validate/member.ts:4,25`: `DISPLAY_NAME_MAX = 80` code points, any visible char accepted; U+FDFD is one code point but ~10 letters wide.
- `src/ui/members/MembersView.tsx:167-172`: name cell `<span className="flex items-center gap-2">` with `{m.displayName}` as bare text: no `min-w-0`, `truncate`, or `title`.
- `src/ui/Avatar.tsx:28`: initials span has no `overflow-hidden`. (`initials()` in `src/lib/format.ts:2-11` already yields at most two letters; not changed.)

Spec check: `docs/spec-v1.md` does NOT state a display-name length (grep for "80 / code points / characters" near the member and POR-04 sections: only D17 / line 89-93 and POR-04 line 860-861 "same validation"). No spec amendment is needed. The "80" lives only in code, copy and tests (listed below). `work/decisions.md` was not found to set a limit; the new limit is recorded as an Assumption.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test reproduces the bug: fails on `main`, passes after | Run `pnpm test` on the new tests before the fix (fail) and after (pass): `Avatar.test.tsx › initials container clips overflow`, `MembersView.test.tsx › name cell truncates and carries a title for a very long name`, `member.test.ts › counts code points: 50 ok, 51 rejected` |
| 2 | 80 x U+FDFD renders on one line with an ellipsis in the Members cell; avatar glyph stays inside circle | Static markup test: name span has `truncate`, `min-w-0`, `title="<full name>"`; the cell has a bounded width class; Avatar root has `overflow-hidden` and `flex-none`. Visual check is under Ming verification |
| 3 | Limit lowered; Profile and member edit show the same limit and error; Vietnamese names up to the limit pass | `member.test.ts`, `profile-form.test.ts`, `profile-views.test.tsx` (`maxLength="50"`), `ProfileTabView.test.tsx` (uses the constant), copy strings say "50"; new test: 50 code-point Vietnamese name accepted |
| 4 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- Open Members in production with the reported member (`Cao Vip Pro No 1 ` + ~60 x U+FDFD): the name is one line with an ellipsis, hover shows the full name, the avatar circle clips the glyph, the next row is unaffected.
- Try saving a new 51-character name in Profile and in the member edit dialog: refused with the 50-character message.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/member.ts` | `DISPLAY_NAME_MAX = 50`; update the doc comment on line 19 ("1-50 code points") | Boundary limit; also drives `defaultDisplayName` truncate, Profile and edit `maxLength`, `org-members` and `sync-diff` via shared helpers | No |
| `src/lib/validate/member.test.ts` | Change lines 33-38 and 68-72 to the new limit (50 ok / 51 rejected; default name truncated to <= 50); add a Vietnamese 50 code point case | Tests follow the constant | No |
| `src/ui/members/MembersView.tsx` | Lines 167-172: name cell gets a max width (e.g. `max-w-64`/`max-w-xs` on the `td`, `min-w-0`), the span `min-w-0`, the name in `<span className="min-w-0 truncate" title={m.displayName}>`; Avatar stays `flex-none` | Fix the row break | No |
| `src/ui/members/MembersView.test.tsx` | Add a test with `displayName: "Cao Vip Pro No 1 " + "﷽".repeat(60)` asserting `truncate`, `min-w-0`, `title="..."` | Regression test | No |
| `src/ui/Avatar.tsx` | Add `overflow-hidden` to the root span class (line 28) | Clip wide glyphs everywhere Avatar is used | No |
| `src/ui/Avatar.test.tsx` | Add test: root span class contains `overflow-hidden` (and `flex-none`) with a wide-glyph name | Regression test | No |
| `src/ui/copy/members.ts` | Line 67: "up to 50 characters" | Copy states the number | No |
| `src/ui/copy/profile.ts` | Lines 6 and 11: "50 characters" | Copy states the number | No |
| `src/ui/org/profile-form.test.ts` | Lines 16-22: 51 rejected, 50 accepted | Tests follow the constant | No |
| `src/ui/org/profile-views.test.tsx` | Lines 18 and 23: `maxLength="50"` | Tests follow the constant | No |
| `src/app/api/me/route.test.ts` | Line 182: `"a".repeat(81)` becomes `"a".repeat(51)` (81 still fails but no longer covers the boundary) | Keep the boundary meaningful | No |

Not touched: `src/lib/validate/member-query.test.ts` and `src/ui/seats/member-picker.*` (the 80 there is the search query cap, unrelated), `src/lib/validate/org-members.test.ts:72` (81 x still rejected), DB migrations, `docs/spec-v1.md`. No High path file is in the list.

## Data model / migration
None. `members_display_name_check` only checks non-blank (`db/migrations/20261120150000_init.sql:50`); existing names of 51-80 code points stay stored and are only cut in display.

## API contract
None changed. `PATCH /api/me` and `PATCH /api/members/:id` keep their shape; a name of 51-80 code points now gets the existing 422 `invalid_request` for `displayName` (same validator).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/Avatar.test.tsx › root clips its content so a wide glyph stays inside the circle` (FIRST; fails on main: no `overflow-hidden`) | Avatar root class |
| `src/ui/members/MembersView.test.tsx › a very wide long name is truncated with a title in its cell` (fails on main: no `truncate`/`title`) | Name cell, 80 x U+FDFD |
| `src/lib/validate/member.test.ts › counts code points: 50 emoji ok, 51 rejected` (fails on main: 51 accepted) | Limit |
| `src/lib/validate/member.test.ts › accepts a 50 code point Vietnamese name (NFC)` | Diacritics at the boundary |
| `src/lib/validate/member.test.ts › defaultDisplayName caps at 50, no trailing space` | Identity/email default |
| `src/ui/org/profile-form.test.ts`, `profile-views.test.tsx`, `src/app/api/me/route.test.ts` (updated) | Same limit, error, `maxLength` on Profile and route |

## Approach
1. Write the three regression tests first (Avatar clip, MembersView truncate and title, validator 51 refused) and confirm they fail on `main`.
2. Set `DISPLAY_NAME_MAX = 50` (single source: `EditMemberDialog.tsx:106` and `ProfileView.tsx:65` already use the constant for `maxLength`, `ProfileTabView` counter too, so no change needed there).
3. Update the two copy files; update the existing tests that hard-code 80/81.
4. Add `overflow-hidden` to Avatar; make the Members name cell truncate with `title`.
5. Run all checks. Rules: R1 (only `lib` and `ui` files touched, no new imports across layers); R2 n/a (no schema); R4 stay in this list; R5 checks green, new tests added. UI copy stays in `src/ui/copy/` (D36).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- New limit is 50 code points (ticket default; the spec states no display-name limit, so nothing to amend). If Ming prefers another number, only the constant, two copy strings and the tests change.
- Existing stored names of 51-80 code points stay valid in the DB. Side effects accepted: the member edit form (`src/ui/members/member-form.ts:28`) validates the whole name, so editing only the group or code of such a member requires shortening the name first; an Identity display name over 50 code points is rejected by `normalizeDisplayName` in `src/lib/validate/org-members.ts:57` and falls back to the email default. Both follow from "same validation" (POR-04) and are not worked around here; flag as follow-up if it hurts.
- The Members name cell width cap is a Tailwind class chosen by the implementer (about 16-20rem); exact value is a visual choice, verified by Ming.
- Hotspots: none known (no other open ticket was checked beyond this fast lane; the orchestrator should expect a rebase only if another ticket edits `MembersView.tsx` or `Avatar.tsx`).

## Blocking questions
None.

## Split proposal
None. Estimated change is well under 100 lines.
