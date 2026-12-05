Status: READY

# Plan — SIM-132: Simplify the chat emoji picker to one emoji grid (no search, no tabs)

## Scope summary
- Ticket Scope: "Remove the search field and the category tabs (including Recent) from `EmojiPicker`." / "Show every emoji of the static list (`emoji-data.ts`) in one scrollable grid, in list order, in a compact panel." / "Keep: open/close from the composer button, insert at the cursor with focus back in the field, keyboard and touch use." / "Remove code that only served the removed parts (search keywords matching, recent-emoji storage) if nothing else uses it."
- Spec: `docs/spec-v1.md` PRE-08 Room chat, Message body (emoji allowed); the picker is specified only in SIM-100.
- `work/decisions.md` D103 (hand-built picker over a static Unicode list, no library) is unchanged.
- Ming, 2026-12-04: "bỏ những tính năng này, chỉ show list emoji cho chọn thôi". Interpretation: Recent is removed too (ticket Technical notes).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | No search field, no category tabs; one grid with all emoji of the static list | `EmojiPicker.test.tsx` › "renders no search input and no tabs": markup has no `type="search"`, no group/Recent button text; count of emoji buttons equals `EMOJI_GROUPS.flatMap(g => g.emoji).length` |
| 2 | Click/Enter/Space inserts at cursor, focus stays in field, 500 code-point limit applies | Emoji are native `<button>` (Enter/Space fire click). `ChatComposer.pickEmoji` unchanged except recent removal; `emoji-insert.test.ts` (existing) still green; local run: pick an emoji, caret and focus in field; counter/limit unchanged (validation is in `src/lib/validate/chat.ts`, untouched) |
| 3 | Keyboard and touch usable; focus moves into grid; Tab between emoji; Esc closes and returns focus to emoji button/field; accessible names | Test: every emoji button has `aria-label` = name; dialog has `tabindex="-1"` (panel focused on open). `emoji-keys.test.ts` › Escape returns "close". Local run: open, Tab through emoji, Esc closes, focus returns (composer handler `ChatComposer.tsx:234-241` unchanged; panel Esc calls `onClose` which focuses field) |
| 4 | Panel no taller than current, scrolls inside, does not cover composer | Panel keeps `max-h-64 overflow-y-auto bottom-full` (current classes); shorter in practice (no search/tabs). Local run check |
| 5 | Unused search/recent code removed with its tests; all checks pass | `pnpm format:check && pnpm typecheck && pnpm check:layers && pnpm test && pnpm build`; Grep for `searchEmoji\|emoji-recent\|emojiByChar\|pickerKeyAction\|emojiSearch\|emojiRecent\|emojiGroups\|emojiNoResults` in `src/` returns nothing |

## Ming verification after merge
Try the picker on a real phone and desktop (mouse, keyboard, touch). Confirm Recent is not wanted back.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/checkin/EmojiPicker.tsx` (L1-116) | Drop `query`/`chosen` state, search input, tabs, `recent` prop, `RECENT`/`TAB`; render `EMOJI_GROUPS.flatMap(g => g.emoji)` in the `grid grid-cols-8 gap-1` grid; keep panel focus effect, `role="dialog"`, `tabIndex=-1`, `max-h-64 overflow-y-auto`; `onKeyDown` handles only Escape (preventDefault, stopPropagation, `onClose()`); props become `{id, onPick, onClose}` | Ticket scope | No |
| `src/ui/checkin/EmojiPicker.test.tsx` (L1-34) | Rewrite: no search/tabs/Recent, N emoji buttons with aria-label, dialog focus target, `min-h-11` kept | Old tests assert removed features | No |
| `src/ui/checkin/ChatComposer.tsx` | Remove import L20, `recent` state L99, localStorage `useEffect` L132-134, `pushRecent/writeRecent` L156-158 in `pickEmoji`, `recent={recent}` L257. Keep `closesOnFocusOut` import L18 | Recent storage only served the Recent tab | No |
| `src/lib/chat/emoji-recent.ts` + `emoji-recent.test.ts` | Delete | Only used by ChatComposer/picker | No |
| `src/lib/chat/emoji-keys.ts` (L1-15) + `emoji-keys.test.ts` | Remove `PickerKeyAction` and `pickerKeyAction` (only the Enter-in-search branch had logic; Esc moves inline into the picker). Keep `closesOnFocusOut` and its tests | Search-only logic | No |
| `src/lib/chat/emoji-data.ts` (L283-293) | Remove `searchEmoji`, `ALL`, `BY_CHAR`, `emojiByChar` (the last is used only by recent and tests). Keep `EMOJI_GROUPS` and the `keywords` field/raw tuples as is (see Assumptions) | Search/recent only | No |
| `src/lib/chat/emoji-data.test.ts` (L3, L27-33) | Drop `searchEmoji`/`emojiByChar` imports and the search test; keep the structure/keyword/duplicate tests | Removed exports | No |
| `src/ui/copy/chat.ts` (L36-49) | Remove `emojiSearchLabel`, `emojiSearchPlaceholder`, `emojiNoResults`, `emojiRecent`, `emojiGroups`. Keep `emojiButton`, `emojiPickerLabel` | Unused copy | No |

No file on a High path.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `EmojiPicker.test.tsx` › no search input and no tabs | AC1: no `type="search"`, no group names/Recent; no `aria-pressed` |
| `EmojiPicker.test.tsx` › one grid with every emoji, in list order | AC1: button count equals flattened list length; first is grinning face |
| `EmojiPicker.test.tsx` › emoji buttons have accessible names | AC3 |
| `EmojiPicker.test.tsx` › dialog is a programmatic focus target | AC3 (keep existing) |
| `emoji-keys.test.ts` | Keep only `closesOnFocusOut` cases |
| `ChatComposer.test.tsx` | Existing emoji-button tests (L75-85) stay green; no change expected |

## Approach
1. Rewrite `EmojiPicker.tsx`; flatten groups once at module level. Rely on native buttons for Enter/Space and Tab order.
2. Remove recent plumbing from `ChatComposer.tsx`. R1 holds (ui imports lib only via `@/`). Run `pnpm check:layers`.
3. Delete dead lib code and tests, then copy keys. Grep to confirm nothing still references them.
4. Run all checks from `loop.config.md`; manual check of the panel in `pnpm dev` if possible.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Recent is removed, not kept as a first row (ticket interpretation). Old localStorage key `simap.chat.emoji-recent` stays as an orphan in browsers; harmless, no cleanup code.
- Arrow-key navigation is not added: the criterion allows "arrow keys or Tab", and Tab is native.
- `keywords` in `emoji-data.ts` become unused, but stripping them rewrites ~250 data lines and changes the data test; leave as a follow-up (the ticket does not require it, and R4 keeps the diff small).
- Hotspot: `ChatComposer.tsx` is also touched by SIM-085 (composer layout, per ticket Out of scope); if that ticket is open, expect a small rebase.

## Blocking questions
None

## Split proposal
None
