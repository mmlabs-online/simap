# SIM-100: Emoji picker in the room chat composer

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | M-119 (done) |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/222 |

> Recorded from the 2026-12-02 brainstorm session. Scope and approach decided by Ming (M-119, D103): option A,
> a hand-built picker over Unicode emoji characters. Runnable.

## Goal
Members can insert emoji into a chat message from a picker button next to the composer, instead of relying on the OS emoji keyboard.

## Scope reference
PRE-08 Room chat, 'Message body' (emoji already allowed in the body, D92). Requested by Ming in the 2026-12-02 brainstorm. The composer layout (one row, D94/SIM-085) gains an emoji button.

## Scope
- An emoji button on the composer row opens a picker; choosing an emoji inserts it at the cursor.
- A small curated set (e.g. recent + a few categories) that fits the 390 px panel.

## Out of scope
- Reactions on messages (PRE-08: no reactions), custom or org emoji, emoji shortcodes like :smile: (unless Ming wants them).

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] The composer shows an emoji button labelled for screen readers; the picker opens and closes by mouse, keyboard and touch.
- [ ] Choosing an emoji inserts it at the cursor and keeps focus in the field; the body limits (500 code points) still apply.
- [ ] Works at 390 px and in both themes.
- [ ] UI copy lives in `src/ui/copy/`.

## Technical notes
- Decided (D103, option A): no library, no SVG/image assets. Emoji are Unicode characters kept in a static list,
  e.g. `src/ui/chat/emoji-data.ts` (about 150–250 common office emoji, grouped, each with English search keywords;
  about 5–10 KB). The picker inserts the character at the cursor; the OS emoji font renders it (Be Vietnam Pro has
  no emoji glyphs, so the browser falls back). Server, DB and validator are unchanged (PRE-08 already allows emoji).
- Recently used emoji in `localStorage` (try/catch; a per-viewer convenience only).
- Prefer emoji that render on current Windows, macOS, iOS and Android (avoid the newest Unicode versions) so none
  shows as a box. Look differs per OS; accepted. Upgrading later to bundled SVGs (Twemoji/Noto, option B) needs no
  data change because messages keep plain Unicode.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
- 2026-12-02 Ming: "ok chọn A, ghi vào SIM-100" — hand-built picker over Unicode emoji (option A), no dependency.

## Handoff
- 2026-12-02 — claude — BACKLOG; M-119 answered (option A, D103), ticket runnable.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-119.

### 2026-12-02 — claude — DONE
- Agent calls: 5 (planner×1 sonnet 44k, implementer×2 default 52k + 32k, reviewer×2 default 52k + 39k; about 219k total, in/out split not reported). Fast lane: no consult.
- Done: emoji picker (D103) with pure tested data/insert/recent/key modules; attempt 1 REWORK (Enter in search sent the message; no keyboard access), attempt 2 PASS. PR https://github.com/mmlabs-online/simap/pull/222.
- In progress / next: Ming reviews and merges the PR and runs the manual browser/device checks listed in it.
- Gotchas: the attempt-1 implementer created a stray empty file `/tmp.x` at the container root (outside the repo; harmless, not removed).
