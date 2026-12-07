# SIM-132: Simplify the chat emoji picker to one emoji grid (no search, no tabs)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-100 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-04 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/280 |

## Goal
The chat emoji picker is quicker and lighter: opening it shows only a compact, scrollable grid of emoji to click,
without a search box or category tabs.

## Scope reference
- `docs/spec-v1.md` PRE-08 Room chat, *Message body* (emoji allowed); the picker itself is specified only in SIM-100.
- `work/decisions.md` D103 (hand-built picker over a static Unicode list, no library); unchanged by this ticket.
- Request: Ming, 2026-12-04, screenshot of the open picker (search field "Search emoji", tabs Recent / Smileys /
  Gestures, one recent emoji): "bỏ những tính năng này, chỉ show list emoji cho chọn thôi".

## Scope
- Remove the search field and the category tabs (including Recent) from `EmojiPicker`.
- Show every emoji of the static list (`emoji-data.ts`) in one scrollable grid, in list order, in a compact panel.
- Keep: open/close from the composer button, insert at the cursor with focus back in the field, keyboard and touch use.
- Remove code that only served the removed parts (search keywords matching, recent-emoji storage) if nothing else uses it.

## Out of scope
- Changing the emoji set, adding SVG emoji (D103 option B), reactions, shortcodes.
- The composer layout itself (SIM-085).

## Acceptance criteria
- [ ] The open picker shows no search field and no category tabs; it shows one grid with all emoji of the static list.
- [ ] Clicking or pressing Enter/Space on an emoji inserts it at the cursor and keeps focus in the message field; the
      500-code-point body limit still applies.
- [ ] The grid is reachable and usable by keyboard (focus moves into the grid, arrow keys or Tab between emoji, Esc
      closes and returns focus to the emoji button) and by touch; each emoji has an accessible name.
- [ ] The panel is no taller than the current one and scrolls inside itself; it does not cover the composer.
- [ ] Unused search/recent code is removed with its tests, or kept only if still used; all checks pass.

## Technical notes
- Files: `src/ui/checkin/EmojiPicker.tsx` (+ test), `src/ui/checkin/ChatComposer.tsx` if it passes recent/search
  props, `src/lib/chat/emoji-recent.ts`, `emoji-keys.ts`, `emoji-data.ts` (keywords may become unused), copy in
  `src/ui/copy/chat.ts`.
- Risks / open questions: interpretation of "nhỏ/bỏ những tính năng này" = remove search and tabs (incl. Recent);
  if Ming wants Recent kept as a first row, the planner keeps it.

## Test plan
- Unit: picker renders no search input and no tablist; renders one grid with N emoji; insert keeps focus.
- Manual: open the picker on desktop and mobile, pick emoji by mouse, keyboard and touch.

## Notes / answers from Ming
- 2026-12-04, Ming: "bỏ những tính năng này, chỉ show list emoji cho chọn thôi" (search and tabs).

## Handoff

### 2026-12-04 — claude — DONE
- Agent calls: 3, tokens ~110k total (planner×1 sonnet, implementer×1 31k, reviewer×1 42k)
- Done: picker reduced to one emoji grid (no search, tabs, Recent); recent-emoji storage and search helpers removed; all checks green; PR #280.
- In progress / next: Ming reviews and merges PR #280; confirm Recent removal and Esc focus target.
- Gotchas: Esc returns focus to the message field (SIM-100 behaviour), not the emoji button; every emoji is a Tab stop.
