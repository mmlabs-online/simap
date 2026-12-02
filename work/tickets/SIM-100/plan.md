Status: READY

# Plan — SIM-100: Emoji picker in the room chat composer

## Scope summary
- ticket.md Goal: "Members can insert emoji into a chat message from a picker button next to the composer, instead of relying on the OS emoji keyboard."
- ticket.md Scope: "An emoji button on the composer row opens a picker; choosing an emoji inserts it at the cursor." and "A small curated set (e.g. recent + a few categories) that fits the 390 px panel."
- spec PRE-08 Message body: "Emoji are allowed, including VS16 and ZWJ sequences". The composer is one row (D94/SIM-085) and gains the button.
- D103: "a hand-built picker over a static list of Unicode emoji characters in the UI code (about 150–250 common emoji with English keywords), rendered by the OS emoji font. No picker library and no SVG/image emoji (no stack change)".
- ticket Technical notes: recent emoji in `localStorage` (try/catch, per-viewer only); avoid the newest Unicode versions; server, DB and validator unchanged.
- Out of scope: reactions, custom emoji, `:shortcodes:`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Emoji button labelled for screen readers; picker opens/closes by mouse, keyboard, touch | `ChatComposer.test.tsx` › "emoji button has aria-label, aria-haspopup, aria-expanded=false"; `EmojiPicker.test.tsx` › static markup of open panel (dialog label, search label, group buttons with labels). Local run: click, Enter/Space on the button, Esc closes and returns focus to the field, tap outside closes. |
| 2 | Choosing an emoji inserts at the cursor, focus stays/returns to the field; 500 code-point limit still applies | `emoji-insert.test.ts` (insert at caret, replace selection, surrogate-safe, ZWJ kept intact). Local run: caret mid-text, then pick, caret lands after emoji, typing continues. Over 500: counter turns red and Send is blocked by the existing `composerCheck` (no new limit code). |
| 3 | Works at 390 px and in both themes | Local run in devtools at 390 px, light and dark: panel fits the width (`inset-x-0`, 8 columns of 40 px or `grid-cols-8`), no horizontal scroll; tokens only (`bg-surface`, `border-border`, `text-text-primary`). Reviewer checks that no hard-coded colours are used. |
| 4 | UI copy in `src/ui/copy/` | Grep: all new strings are in `src/ui/copy/chat.ts`; group names live in the data module as English keys mapped by copy (see Approach). |
| 5 | Coexists with the @mention combobox (caller requirement) | `ChatComposer.test.tsx` › "mention combobox attributes unchanged"; local run: opening the picker closes the @ list; typing @ while the picker is open closes the picker; Enter/Tab/arrows in the textarea behave as before when the picker is closed. |
| 6 | Recent list persists, never throws | `emoji-recent.test.ts` (parse junk, cap, dedupe, throwing storage). |

## Ming verification after merge
- Real iOS and Android keyboards/touch: tap the button, pick, keyboard does not jump away, emoji render (no boxes). Windows, macOS look differences are accepted (D103).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/chat/emoji-data.ts` | NEW. `EMOJI_GROUPS` (about 8 groups, 150–250 emoji: `{ char, name, keywords[] }`, English), `searchEmoji(query)`, `emojiByChar` | D103 static list; pure and testable (Vitest has no DOM) | no |
| `src/lib/chat/emoji-data.test.ts` | NEW | data shape and search | no |
| `src/lib/chat/emoji-insert.ts` | NEW. `insertAtCaret(text, start, end, emoji) → { text, caret }` | pure insert/caret logic | no |
| `src/lib/chat/emoji-insert.test.ts` | NEW | edge cases | no |
| `src/lib/chat/emoji-recent.ts` | NEW. `EMOJI_RECENT_KEY = "simap.chat.emoji-recent"`, `parseRecent`, `pushRecent(list, char)` (max 16, newest first, dedupe), `readRecent(getStorage)`, `writeRecent(getStorage, list)` in the style of `src/lib/sidebar.ts` | recent list, try/catch around storage | no |
| `src/lib/chat/emoji-recent.test.ts` | NEW | recent behaviour | no |
| `src/ui/checkin/EmojiPicker.tsx` | NEW. Popover panel: search input, group tabs (buttons), grid of emoji buttons, "Recent" group first when non-empty. Props: `id`, `onPick(char)`, `onClose()`, `recent` | the picker UI | no |
| `src/ui/checkin/EmojiPicker.test.tsx` | NEW. `renderToStaticMarkup` checks (labels, roles, recent group, 44 px targets) | markup contract | no |
| `src/ui/checkin/ChatComposer.tsx` | MODIFY. Emoji button between textarea and Send in the same `flex items-end` row; open state; popover rendered in the existing `relative` wrapper beside `MentionList`; insert via `insertAtCaret` + existing `caret` ref/`useLayoutEffect` | the feature | no |
| `src/ui/checkin/ChatComposer.test.tsx` | MODIFY. Row regex at line 26-28 (textarea directly followed by submit) now has the emoji button in between; add button tests | existing test would fail | no |
| `src/ui/copy/chat.ts` | MODIFY. Add `emojiButton`, `emojiPickerLabel`, `emojiSearchLabel`, `emojiSearchPlaceholder`, `emojiNoResults`, `emojiRecent`, `emojiGroupLabel(key)` or a map, `emojiPickSr(name)` | D36 copy | no |

No file matches a High path (`.claude/loop.config.md`). No server, DB, API, validator, `.env.example` or lockfile changes; no new dependency.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `emoji-data.test.ts` › "every emoji is unique, has a name and at least one keyword" | data shape; count between 150 and 250 |
| `emoji-data.test.ts` › "every char is NFC-stable and passes the chat body validator" | feed each `char` to `prepareChatBody`/the validator in `src/lib/validate/chat.ts` (VS16 and ZWJ allowed); no control characters |
| `emoji-data.test.ts` › "no emoji newer than Unicode 13 in the list" | cheap guard: a hand-kept `since` field (<= 13.0) on each entry, test asserts it |
| `emoji-data.test.ts` › "searchEmoji matches name and keywords, case-insensitive, trims, empty query returns []" | search; also whitespace-only, query with diacritics (Vietnamese input) returns [] without throwing |
| `emoji-insert.test.ts` › "inserts at caret / replaces selection / appends at end / empty draft" | core |
| `emoji-insert.test.ts` › "caret counts UTF-16 units: after a ZWJ emoji, caret = start + char.length" | caret restore value |
| `emoji-insert.test.ts` › "caret between a surrogate pair is moved to the pair boundary" | surrogate safety |
| `emoji-insert.test.ts` › "start > end and out-of-range values are clamped" | robustness |
| `emoji-recent.test.ts` › "pushRecent puts newest first, dedupes, caps at 16" | list |
| `emoji-recent.test.ts` › "parseRecent drops non-strings, non-emoji strings and bad JSON" | junk in storage |
| `emoji-recent.test.ts` › "readRecent/writeRecent swallow a throwing storage, also when getStorage throws" | try/catch |
| `EmojiPicker.test.tsx` › "renders search label, group buttons with accessible names, emoji buttons with aria-label=name" | a11y markup |
| `EmojiPicker.test.tsx` › "shows the Recent group first only when recent is non-empty" | recent |
| `ChatComposer.test.tsx` › "emoji button sits between field and Send, has aria-label from copy, aria-expanded false" | AC 1, 5 |
| `ChatComposer.test.tsx` › "button is absent in needsCheckin, readOnly and hidden modes" | button only while `mode === "compose"` |
| `ChatComposer.test.tsx` › existing mention tests unchanged and green | AC 5 |

## Approach
1. Pure modules first (`emoji-data`, `emoji-insert`, `emoji-recent`) with tests. Layers: all under `src/lib` (R1: lib is pure; the storage getter is passed in, like `sidebar.ts`). Groups (suggested): Smileys, Gestures, Hearts and symbols, Work and office, Food and drink, Activities, Objects, Nature. Keep the data file about 10 KB.
2. `EmojiPicker.tsx` (ui layer; imports only lib and copy). Panel is `absolute inset-x-0 bottom-full z-10 mb-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-surface shadow-card`, the same position and look as `MentionList`; `role="dialog"` with `aria-label`; search `<input type="search" class="text-base">` (16 px, no iOS zoom); group tabs as buttons with `aria-pressed`; emoji as `<button type="button" aria-label={name}>` in a CSS grid, min 40-44 px touch targets; the glyph has `font-family` falling back to the system emoji font (add `font-emoji` fallbacks inline via Tailwind arbitrary `font-[...]`, or rely on browser fallback as D103 states). Esc inside the panel closes it and returns focus to the field; `stopPropagation` so a parent Esc handler does not also fire. Tab order: button, search, groups, grid (no roving tabindex needed; grid buttons are plain tab stops, keep the list short through group paging).
3. `ChatComposer.tsx`:
   - State `emojiOpen`. The button (`type="button"`, `aria-haspopup="dialog"`, `aria-expanded`, `aria-controls` when open, `aria-label={chatCopy.emojiButton}`, 44 px target like the Send button size) toggles it. It must not be a submit button.
   - Opening: capture nothing extra; the textarea keeps its DOM `selectionStart/End` after blur, so read them at pick time. Call `suggest.close()` so the @ list never shows together with the picker (both use the `bottom-full` slot).
   - The textarea `onBlur` already calls `suggest.close()`; it does not close the emoji panel (focus legitimately moves into the panel's search field). Close the panel on a document `pointerdown` outside a container ref wrapping button and panel, on Esc, after a pick, when `mode` leaves `compose` and on unmount (cleanup of the listener).
   - Typing in the textarea (`onChange`) or `onFocus` of the field closes the panel, so only one popup is live; the mention `refresh` logic and `mentionKeyAction` stay untouched, so Enter/Tab/Arrows keep their current meaning in the field. While the panel is open and focus is in it, the textarea key handler does not run (no conflicting Enter-to-send).
   - Pick: `const r = insertAtCaret(el.value, el.selectionStart, el.selectionEnd, char)`; `caret.current = r.caret; setDraft(r.text)` (the existing `useLayoutEffect([draft])` restores the caret); then `el.focus()` and close the panel; push the char to recent and persist. Focus is set after the state flush (`requestAnimationFrame` or in the layout effect) so the caret restore targets a focused field. On touch, refocusing the field reopens the OS keyboard: accepted.
   - Mention picks (`picks`) are matched by text at send time (`buildMentionPost` comment, mentions.ts:115), so inserting emoji before or inside a mention only drops the pick if the mention text is split; no change to mention code. Call `addPick`'s sibling logic: none needed. `activeMentionQuery` is re-run by the next `onSelect`/`onKeyUp`, which is fine.
   - Disabled state: button `disabled` when `sending` is true? No: allowed while sending (draft can still be edited), but not in `needsCheckin` (not rendered). Disabled while a 429 lock runs: no, locking only blocks Send.
   - Recent list: read once in a `useEffect` on mount (SSR-safe, `renderToStaticMarkup` renders empty recent), write on each pick.
4. Copy in `src/ui/copy/chat.ts` (D36); group display names mapped there from the group keys.
5. Run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Rules: R1 (ui imports lib only), R3 (no env), R4 (stay in the file list), R5 (tests above). R2, R6, R7 not touched (no schema, no route).

## Specialist input used
None (fast lane).

## Assumptions
- Data file lives at `src/lib/chat/emoji-data.ts` instead of the ticket's example `src/ui/chat/emoji-data.ts`, because the caller asked for testable logic in `src/lib` and the Vitest env has no DOM.
- Picker closes after each pick (simple on a 390 px panel); no shift-click multi-insert.
- Button glyph is the character 🙂 with `aria-hidden` (no SVG per D103) , or an existing icon helper if the implementer finds one in `src/ui`; either is fine.
- Search is English keywords only (D36); no shortcode typing `:smile:` (out of scope).
- Recent list: 16 entries, key `simap.chat.emoji-recent`, shared across orgs in the browser (a per-viewer convenience, holds no personal data beyond emoji).
- Emoji `since` field (Unicode version <= 13, widely rendered on current Windows/macOS/iOS/Android) is only for the guard test; the implementer picks conservative emoji.
- Hotspots: `src/ui/checkin/ChatComposer.tsx`, `ChatComposer.test.tsx` and `src/ui/copy/chat.ts` are also touched by the mention and push tickets (SIM-101.x merged; SIM-102.x, SIM-103 may still be open). Expect a rebase on `chat.ts` (additive keys only).
- The plan is about 350 changed lines (data about 200 of that); within one cycle.

## Blocking questions
None

## Split proposal
None
