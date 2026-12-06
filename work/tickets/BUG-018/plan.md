Status: READY

# Plan — BUG-018: Check-in map shows always-visible grey name tags on away seats; only present characters should carry a tag

## Scope summary
Bug report (ticket.md): "Always-visible name tags only for **present** seats (a character is drawn), anchored above the
character's head (BUG-015 / D148). **Away** seats (assigned, not checked in) and empty seats: no always-visible tag;
hovering or focusing the seat shows the name tag (the existing hover/focus tag, as in D50), including the away state as
a shape/word for that tag. Open desk tags ("Move here", D77) unchanged." Out of scope: tag placement for present seats
(BUG-015), "Who's here" panel, non-presence maps (D50). Ming 2026-12-06: "hide every away tag", recorded as a new bug.

**Root cause confirmed.** `src/ui/roomlayout/SeatOverlay.tsx:195`:
`list.seats.filter((s) => (views[s.id] ?? EMPTY).avatarSeed !== null)` feeds `layoutTags` every assigned seat, with no
check of `presence[s.id] === "present"`. The grey/ring look (`TAG_LOOK.away`, `:20-23`, `:46-48`) and the desk-only
"Away" cue (`awayCueOf`, `:192-193`) only exist to serve those tags.

**Spec conflict (decided by Ming, recorded here).** Spec lines written for D80 ("away = empty chair, grey name tag")
conflict with the new rule. Ming's decision amends D80 and D148 and the PRE-06 / LAY-06 away look; the decision row and
spec edits ship in this PR (below).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test reproduces the bug: it fails on current HEAD (BUG-015 included) and passes after | `pnpm vitest run src/ui/roomlayout/SeatOverlay.test.tsx -t "only a present seat"`: with `git stash` of the `SeatOverlay.tsx` change it reports 2 visible tags instead of 1 |
| 2 | Always-visible tags only for present seats; away seat's name appears only in its hover/focus tag, with the away state as shape and word | Tests "away seat has no always-visible tag; its hover/focus tag carries the ring and the Away word" and the updated "always mode" tests below |
| 3 | Also holds for desk-only and chair-only away seats; unknown presence (before the first answer) draws no always-visible tag | Tests "desk-only and chair-only away seats …" and "before the first presence answer …" |
| 4 | Open desk tags (D77) unchanged | Existing "open tags …" and "open tag is centred …" tests stay green unmodified |
| 5 | Decision row and spec lines changed | Diff review of `work/decisions.md` and `docs/spec-v1.md` (rows/lines below) |
| 6 | All checks pass | `pnpm format:check && pnpm typecheck && pnpm check:layers && pnpm test && pnpm build` |

## Ming verification after merge
Open the production home check-in map of a room with several away members: no grey tags on chairs or desk fronts; only
present characters carry a tag above the head; hovering or focusing an away seat shows its name with a ring and "Away".

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/SeatOverlay.tsx` | (a) `:194-207`: `named` = seats with `presence?.[s.id] === "present"` and `avatarSeed !== null`; text is the name only. (b) Remove `awayCueOf`, the `awayCue` prop, `TAG_LOOK` away entry, the ring/unknown marker branches (only present tags remain: filled dot, `bg-text-primary text-surface`); keep `data-presence="present"` and the dot. (c) Hover/focus tag (`:237-254`): when `seatPresence === "away"` add the ring marker (`data-marker="ring"`) before the code and the word `roomlayoutCopy.presence.away` (`data-away-cue`) after the name, for every seat shape. Update the doc comments (`:26-29`, `:144-148`). | The bug fix | No |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | New regression test first; update tests that assumed away/unknown tags (see Tests) | Tests | No |
| `docs/spec-v1.md` | Lines `:673-676`, `:1245-1250` (see Approach step 4) | Spec conflict decided by Ming | No |
| `work/decisions.md` | Append row D149 after `:155` | Record the decision | No |

`src/ui/copy/roomlayout.ts` needs no change: `presence.away` ("Away") already exists (`:38`) and is reused.

## Data model / migration
None.

## API contract
None.

## Tests to write
All in `src/ui/roomlayout/SeatOverlay.test.tsx`; helpers `renderAlways`/`visibleTags` (`:147-164`) and `one(...)` (`:347-391`) already exist.

| Test (file › name) | Covers |
|---|---|
| **FIRST, new, in "presence view" describe:** `always mode: only a present seat gets an always-visible tag (BUG-018)` | `renderAlways()` default presence `{a: "away", b: "present"}`: `visibleTags(html)` has length 1 (fails on HEAD with 2); the visible tag has `data-presence="present"` and contains "Lee"; "Nguyễn Thị Ánh" occurs only inside the hidden hover tag (`group-hover:flex`), never in a visible tag span |
| New: `always mode: an away seat's hover/focus tag carries the ring and the Away word (BUG-018)` | Away hover tag contains `data-marker="ring"` and `data-away-cue` with `roomlayoutCopy.presence.away`; present seat's hover tag has neither; the away seat's `aria-label` still ends `, away` |
| Update `always mode: one visible tag per occupied seat …` (`:177`) | Rename to "one visible tag per present seat"; `tags` length 1; `aria-hidden` span count 4 (3 hover + 1 tag); name still in markup |
| Replace `always mode: away tag has data-presence=away … ` (`:186`) | Becomes "present tag has the filled dot and the dark style; no `data-presence="away"` and no visible `bg-tile` tag exist"; keep the three `aria-label` assertions |
| Update `before the first presence answer …` (`:246`) | `presence` undefined: no `data-presence`, no markers, `visibleTags` length 0 (unknown is not present; hover tags still carry the name) |
| Update `desk-only away tag shows the Away text; present has no cue` (`:393`) | Desk-only away: no visible tag, `data-away-cue` appears only in the hover tag (class contains `group-hover:flex`); present: no cue anywhere |
| Update `always mode: crowded room at zoom 0.1 …` (`:412`) | Use `"present"`: 9 visible tags, height `TAG_H`, 18 name occurrences, 0 `data-away-cue`; the dense-layout guarantee of BUG-015 stays tested on the present-only set |
| Replace `desk-only away tag width includes the cue` (`:449`), `chair-only away tag is grey …` (`:454`), `Standard away tag has no away cue …` (`:462`) | One test `desk-only, chair-only and Standard away seats draw no visible tag` over `one("desk.single", DESK)`, `one("chair.office", CHAIR)`, `one("desk.single")` at zoom 3: `tagStyles(html)` empty, hover tag has ring (and Away word), no `width:` tag style from `tagWidth` |
| Unchanged, must stay green | `tag anchor follows zoom …` (present), `open tag is centred …`, `open tags: one real button …`, `name tags and the open tag use tokens only`, `hover and focus tag holds the code and the full name`, bubbles tests, devices-here tests |

## Approach
1. Write the regression test first and run it on HEAD: it must fail (2 visible tags). Record the output in impl-log.
2. `SeatOverlay.tsx` layout: filter by `presence?.[s.id] === "present"` (R1 not affected: ui only; `SeatPresence` type already imported). `layoutTags` and `openTagRect` untouched; BUG-015 placement is unchanged for present seats and now has fewer competing tags.
3. Simplify `NameTag` to the present look (drop `awayCue`, away/unknown marker, away `TAG_LOOK`); keep `aria-hidden`, `pointer-events-none`, tokens only. Add the ring + Away word to the existing hover/focus tag for away seats (state as shape and word, never colour alone, PRE-06).
4. Spec and decision, same PR:
   - `docs/spec-v1.md:673-676` (LAY-06): replace "or **away** (empty chair, grey name tag). Present/away is never shown by colour alone. There, name tags are always visible and stay readable when seats are adjacent (D80 amends D50 for that view only)." with "or **away** (empty chair, no always-visible name tag; the name shows on hover or focus with a ring and the word "Away", D149). Present/away is never shown by colour alone. There, the name tag of a present member is always visible above the character's head and stays readable when seats are adjacent (D80, D148, D149 amend D50 for that view only)."
   - `docs/spec-v1.md:1245-1250` (PRE-06): "Assigned but away: empty chair and a grey name tag" becomes "Assigned but away: empty chair and no always-visible name tag (name on hover or focus, D149)"; "away = no character, grey name tag and an "away" icon or text" becomes "away = no character and no always-visible tag; the hover/focus tag shows the name with an "away" ring and word"; "away = empty chair and grey name tag; the open tag sits on the chair" becomes "away = empty chair, no always-visible tag; the open tag sits on the chair".
   - Leave the historical open-question text (`:1850-1857`, OQ-84/85) alone; D149 supersedes it.
   - `work/decisions.md` row after D148: `| D149 | 2026-12-06 | Amends D80, D148 and the PRE-06 / LAY-06 away look (BUG-018, Ming 2026-12-06): in the presence view only a present member (a character drawn) has an always-visible name tag, above the head (D148). Away and empty seats have no always-visible tag (no grey tag, no desk-only "Away" cue on the map); the name shows only in the hover/focus tag, which for an away seat carries a hollow ring and the word "Away" (not colour alone). Unknown presence (before the first answer) draws no always-visible tag. Open tags (D77) and non-presence maps (D50) unchanged. | Ming 2026-12-06: "không hiện badge tên trên seat và chỉ hiện trên đầu nhân vật"; asked and answered: hide every away tag. |`
5. Rules: R3/R2/R6/R7 not touched (no server, env, schema). R4: nothing outside the file list; similar issues go to follow-ups. Run `pnpm format` for oxfmt, then all checks.

## Specialist input used
None (fast lane: size S, Gate none).

## Assumptions
- Unknown presence (no presence answer yet) is treated as not present: no always-visible tag (ticket: "away/unknown seats get none"). This changes the SIM-060 behaviour "tags show before the first answer", so the corresponding test is updated.
- Hotspot: `SeatOverlay.tsx` and its test were last changed by BUG-015 (PR #307, already in HEAD). No other open ticket edits them per the board, but `docs/spec-v1.md` and `work/decisions.md` are shared append/edit files; expect a trivial rebase if another ticket adds D149 first (then use the next free number).
- Seat `aria-label` (keeps "here"/"away") is the accessible name; the hover tag stays `aria-hidden`.

## Blocking questions
None.

## Split proposal
None. Estimated diff well under 400 lines.
