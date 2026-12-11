# BUG-027: Chat image message overflows the chat column and covers the avatar time

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P1 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Found in | main after #444 (local / preview) |
| Introduced in | SIM-204 (e2e303af, #444) |
| Depends on | SIM-204 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/446 |

## Report
2026-12-11, Ming: "vỡ UI khi gửi ảnh rồi". Screenshot: the room Chat tab in the narrow side panel (about 250 px wide). It shows Ming's own image message, a pasted GIF still, under the "You" header. The image box is wider than the message column and extends right into the avatar column. The group time "15:44" is drawn on top of the image's top-right corner. The image box looks taller than it is wide, and the bubble border is stretched around it.

## Environment
- Room page, Chat tab in the side panel (narrow, about 250 px). Desktop browser. The image is your own message, so the row is `flex-row-reverse`.

## Steps to reproduce
1. Open a room's Chat tab in the side panel at its normal (narrow) width.
2. Paste or drop an image whose long edge is 240 px or more (for example a portrait GIF still) and send it.
3. Look at the new message row.

## Expected
- The image fits inside its bubble and the message column at any panel width.
- It keeps its aspect ratio, scaling down from the at-most-240×240 box (PRE-08 *In the chat list*).
- It never overlaps the avatar or time column.
- The box keeps its final size before the image loads (no jump).
- This holds for own and others' messages, and for the placeholder and "Image unavailable" boxes.

## Actual
- The image box keeps its fixed pixel width and height (up to 240×240), which is wider than the message column.
- It overflows the column and covers the avatar column's time.
- When the outer box is clamped, the fixed height distorts the shape.

## Root cause
**Suspected** (from code reading; not yet reproduced in a browser):
- `src/ui/checkin/ImageMessage.tsx` builds `style = { width, height }` from `thumbSize()`, which is up to 240 px.
- That style goes on the placeholder, on the image button and on the "Image unavailable" box.
- Only the outer wrapper has `max-w-full`. The inner boxes keep the fixed width, and a clamped width keeps the fixed height.
- In `src/ui/checkin/RoomChat.tsx`, the message column is `max-w-[85%]` beside the `w-11` avatar column. In the narrow panel that column is well under 240 px, so the 240 px box overflows it.

## Scope
- Make the chat image box (placeholder, image button, unavailable box) scale down to its container while keeping the aspect ratio and the 240 px cap and no-jump sizing. Nothing else.

## Out of scope
- The image dialog, the composer chip, the map bubble, upload limits.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test). For example, a unit test that the box style is width-relative (`width: 100%` / `max-width` with `aspect-ratio`) and not a fixed height. Also a one-off scripted browser check at about 250 px panel width, recorded in impl-log.
- [ ] The expected behaviour above holds for own and others' messages, the placeholder and the unavailable box.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/checkin/ImageMessage.tsx` (likely the only one), maybe `src/lib/chat/image-fit.ts` for an aspect helper; tests beside them.
- Test level: Vitest unit test (node, no DOM); a one-off scripted browser check (the SIM-204 Playwright harness approach) recorded in impl-log.

## Notes / answers from Ming
- 2026-12-11 Ming: "C. Sửa luôn rồi mở PR" (fix now in this batch).

## Handoff

### 2026-12-11 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 38k, implementer×1 58k, reviewer×1 sonnet 36k)
- Done: Recorded from Ming's screenshot. Ming chose "fix now". The image box scales with the column (`aspect-ratio`, 240 px cap kept). The regression test failed first, then passed. A Playwright check at 250 px and 480 px panels passes. Review attempt 1: PASS. PR #446.
- In progress / next: Ming merges #446 and checks the real side panel with a portrait image.
- Gotchas: Vitest has no DOM, so layout is verified only by the scratchpad harness (`b027/bug027.mjs`). A stale `.next/dev` breaks typecheck.
