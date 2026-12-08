# SIM-152: Status pill on the name tag and the new four statuses

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, db |
| Gate | plan-approval |
| Depends on | SIM-151 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | — |

## Goal
A member's status is visible at a glance on the map: when they set a status, a coloured pill with icon and label appears on top of their name tag. The four statuses become busy, in call, chill and need help.

## Scope reference
`docs/spec-v1.md` PRE-10 (D156, amended by D172), PRE-06 name tags (D80), D171 (status dropdown). Ming 2026-12-08 (chat, reference image of four tags): "khi thay đổi trạng thái bong bóng tên sẽ thay đổi. 4 trạng thái như trên ảnh."

Reference (Ming's image): each tag is the existing black name pill (dot + name) with a small pill attached above its top-left:
- **busy** — red pill, white "minus" (no-entry) icon, text "busy"
- **in call** — blue pill, white phone icon, text "in call"
- **chill** — green pill, smiling-face icon, text "chill"
- **need help** — yellow/amber pill, "?" icon, text "need help"

## Scope
- Status keys become `busy`, `in_call`, `chill`, `need_help` (labels "busy", "in call", "chill", "need help"); the status dropdown (SIM-151) and the Online list use them.
- Forward-only **expand** migration: the presence `status_key` check allows the new keys as well as the old ones (R2; the previous image keeps working). The app writes only new keys; an old key read from a row is shown mapped (`busy`→busy, `meeting`→in call, `lunch`→chill, `focus`→busy). Dropping the old keys is a later contract ticket.
- Name tag: when a member has a status, a pill sits above the tag's top-left with icon + text in the status colour; no status → the tag is unchanged. Replaces the current status icon over the character, so there is one status cue on the map.
- Pixel-style icons (original, D45) for minus, phone, smile, question mark; colours from the design tokens (add tokens if needed).

## Out of scope
- Free-text or custom statuses, more than four statuses, status on the Dashboard or in exports (D78).

## Acceptance criteria
- [ ] The status menu offers busy, in call, chill, need help (and Clear); the API accepts only these four new keys (422 otherwise) and stores them; old stored keys still read and render as their mapped status.
- [ ] A forward-only expand migration widens the `status_key` check; no existing row is rewritten; `pnpm schema:check` passes.
- [ ] On the room map, a member with a status shows the coloured pill (icon + text) attached above the name tag, matching the reference layout, for seated and off-seat characters; without a status the tag looks as today.
- [ ] Status is never shown by colour alone (icon + text); the pill stays readable at every zoom like the tag (D80) and does not cover the emote badge or chat bubble.
- [ ] The Online list shows the same icon + label; copy in `src/ui/copy/presence.ts`.
- [ ] A screenshot of the four tags (and one without status) at zoom 1 and the smallest zoom goes with the PR for Ming's review.

## Technical notes
- Files (likely): `db/migrations/<new>_presence_status_v2.sql`, `src/lib/presence/status.ts`, `src/lib/validate/*status*`, `src/server/presence/*`, `src/ui/roomlayout/SeatOverlay.tsx`, `FollowTags.tsx`, `src/lib/sprites/tag-layout.ts`, `src/lib/sprites/emote-layout.ts`, `src/ui/checkin/PresenceStatusPicker.tsx`, `src/ui/checkin/WhosHere.tsx`, `src/ui/copy/presence.ts`, `src/app/globals.css`, status icons.
- High path (migration) → plan approval by Ming.
- Questions for Ming at plan approval (defaults): old-key mapping as above; pill replaces the over-character status icon (yes).

## Test plan
- Unit: key validator and old-key mapping; tag/pill layout (no overlap with badge/bubble).
- DB: migration accepts new and old keys.
- Manual / scratch browser: screenshot of the four tags.

## Notes / answers from Ming
- 2026-12-08 Ming (chat): status pill on the name tag, four statuses per the reference image → D172. Reference image saved at /tmp/claude-0/s/530852725506/scratchpad/status-tags-ref.png (session scratch).

## Handoff
