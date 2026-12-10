# SIM-189: Pixel cookie icon

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-10 |
| Claimed by | claude@2026-12-10T10:30:24Z |
| PR | — |

## Goal
Give the points currency a friendly face: a pixel-art cookie icon that sits next to every cookie amount.

## Scope reference
`docs/spec-v1.md` PTS-11 *Cookies: display name and icon*; OQ-189; D179, D181. Sprite style guide §3, §4, §8b.

## Scope
- Draw one 16×16 px cookie sprite in the style guide palette, as its own PNG under `public/sprites/` (not packed into `office.png`).
- A small decorative icon component in `src/ui/` (empty alt / `aria-hidden`, always next to text), 1× in lists and 2× for the card balance and shop price, pixelated scaling.
- A contact sheet or preview for Ming's review.

## Out of scope
- Changing any copy or placing the icon on screens (SIM-190).

## Acceptance criteria
- [ ] The sprite follows the style guide palette and outline rules; Ming has reviewed it (preview attached to the PR).
- [ ] The icon component renders decoratively (hidden from screen readers) at 1× and 2× with crisp pixels.
- [ ] No 🍪 emoji is used in the UI.

## Technical notes
- Files: `public/sprites/` (new PNG), a new icon component under `src/ui/`, its test.
- Risks / open questions: none.

## Test plan
- Unit: the component's markup (decorative, sizes).
- Manual: view the preview at 1× and 2×.

## Notes / answers from Ming
Ming, 2026-12-10: "theo mặc định hết": OQ-186 to OQ-193 answered with their defaults (D181).

## Handoff
