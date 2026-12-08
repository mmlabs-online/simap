# SIM-152: New presence statuses with a coloured status pill on the name tag

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, db, api |
| Gate | plan-approval |
| Depends on | SIM-151 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/361 |

## Goal
Replace the four presence statuses with **busy**, **in call**, **chill** and **need help**, and show the chosen status as a small coloured pill (icon + label) above the member's name tag on the room map, so colleagues see at a glance who is free or needs help.

## Scope reference
`docs/spec-v1.md` PRE-10 (D156) amended by D172 (Ming 2026-12-08, chat with a mock-up image): "khi thay đổi trạng thái bong bóng tên sẽ thay đổi. 4 trạng thái như trên ảnh". Mock-up: a pill above the black name tag — busy (red, minus-in-circle icon), in call (blue, phone icon), chill (green, smiley icon), need help (amber, question-mark icon); label lower-case as in the mock-up.

## Scope
- Status keys become `busy`, `in_call`, `chill`, `need_help` (order as listed) everywhere: validator, API, copy, Status dropdown (SIM-151), Who's here list, seat label.
- Forward-only expand migration on the presence `status_key` check so the new keys are accepted (R2, expand then contract; the previous image keeps working). Old keys (`meeting`, `lunch`, `focus`) still stored on today's rows read as no status; `busy` keeps its meaning. A later contract migration drops the old keys (follow-up).
- Map: a pill above the name tag with the status icon and label in the status colour (busy red, in call blue, chill green, need help amber); the name tag itself is unchanged. Replaces today's small icon inside the name tag. Same placement rules for seated and off-seat characters; does not cover the chat bubble or the emote badge (SIM-090 layout).
- Original pixel icons for the four statuses (D45), readable at every zoom like name tags (D80).

## Out of scope
- Custom or free-text statuses, notifications or sounds for "need help", status history.

## Acceptance criteria
- [ ] The Status dropdown offers busy, in call, chill, need help and Clear; the API accepts only these keys (422 `invalid_status` otherwise); 409 `not_checked_in` rules unchanged (R7).
- [ ] The migration is forward-only and expand-safe: the previous image can still write `busy`, `meeting`, `lunch`, `focus` without error; the new image writes only the new keys and shows an old key as no status.
- [ ] On the room map a member with a status shows a pill above their name tag with the status icon and label in its colour, matching the mock-up; meaning never by colour alone (icon + text).
- [ ] The pill follows seated and off-seat characters, stays readable at every zoom, and does not hide the chat bubble, the emote badge or a neighbour's name tag (layout tests).
- [ ] The Who's here list and the seat label show the new status labels; copy in `src/ui/copy/`.
- [ ] Screenshots of the four pills on the map (desktop and 390 px) go with the PR for Ming's review.

## Technical notes
- Files: `db/migrations/*` (High), `src/lib/presence/status.ts`, `src/lib/validate/*status*`, `src/ui/copy/presence.ts`, `src/ui/roomlayout/SeatOverlay.tsx`, `FollowTags.tsx`, `src/lib/sprites/tag-layout.ts` / `emote-layout.ts`, status icons, `PresenceStatusPicker.tsx`.
- Rebase on SIM-151 (PR #360) first; it owns the Status dropdown.

## Test plan
- Unit: validator keys, old-key read as none, pill layout vs bubble/badge/tag.
- DB: migration accepts old and new keys (`pnpm test:db` in CI, `pnpm schema:check`).
- Manual / scratch browser: screenshots of the four pills, desktop and 390 px.

## Notes / answers from Ming
- 2026-12-08 Ming (chat, mock-up image): new four statuses and the name-tag pill → D172.

- Plan approved (2026-12-08, Ming: "ok"; M-151) — plan defaults accepted (colours, casing, old keys as no status).

## Handoff

### 2026-12-08 — claude — BLOCKED (plan approval)
- Agent calls: 3 (frontend-developer×1 52k, ux-architect×1 26k, planner×1 97k).
- Done: consult + plan (READY); waiting for Ming's plan approval (migration, High).
- Next: on approval, implement attempt 1.

### 2026-12-08 — claude — DONE
- Agent calls: 6 (frontend-developer×1 52k, ux-architect×1 26k, planner×1 97k, implementer×1 139k, reviewer×1 94k, security-ai-generated-code-auditor×1 37k).
- Done: new statuses + name-tag pill + expand migration; PASS attempt 1; PR #361 (tier High: migration); screenshots sent to Ming.
- Next: Ming decides on the 🟡 lock_timeout one-line fix, then reviews and merges.
- Gotchas: bubbles can still cover other tags in crowded zoom 1 (pre-existing, follow-up); contract migration later.
