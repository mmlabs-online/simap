# SIM-088: Group room chat messages by author and show member photos as chat avatars

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, api |
| Gate | none |
| Depends on | SIM-085 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/208 |

## Goal
Make the room chat easier to scan: a run of messages from one person reads as one block with a single avatar and
time, the Unsend action is a compact icon, and people are recognised by their profile photo.

## Scope reference
- `docs/spec-v1.md` §6 PRE-08 *Check-in view: side panel* ("Each message shows the sender's pixel avatar head
  (POR-06), display name and time (UTC+7)…"; "An 'Unsend' action … appears on hover, keyboard focus or tap").
- D92 (3), D94 (2) (Unsend on hover/focus/tap, rights unchanged), D71 (profile photo vs pixel character), D44/LAY-06 +
  POR-05 (the room map never draws a photo).
- **Amends PRE-08** (Ming, 2026-12-02, from a screenshot of the chat panel): the chat avatar becomes the profile photo
  with the pixel head as fallback, and messages are grouped by author. Record as a new decision (next free D-number)
  with a spec change-log line at PLAN/IMPLEMENT; Ming's instruction in this ticket is the decision.

## Scope
- Unsend control: icon-only "unsend / recall" button instead of the "Unsend" text button.
- Author grouping in the message list.
- Group time under the avatar (time of the group's first message).
- Photo avatar with pixel-head fallback; chat DTO author carries the photo state.

## Out of scope
- Any change to the room map, speech bubbles (SIM-083) or the "Online" list avatars.
- Delete rights, confirm wording, composer, polling/SSE, read state.
- New DB columns or migrations (the members photo columns already exist).

## Acceptance criteria
- [ ] The Unsend action of a deletable message is an icon-only button (an "unsend/recall" icon), still shown only on
  hover, keyboard focus or tap (D94), with the accessible name "Unsend message from <name> at <time>" and the existing
  inline "Unsend this message?" confirm, busy and error states unchanged.
- [ ] Consecutive messages by the same author, with no other author's message between them and within the same day
  group, form one group. Only the group's first message shows the avatar and the name; later messages in the group
  show no avatar (their bubbles stay aligned with the first one's bubble). A message by another author, or a day
  separator, starts a new group. A deleted ("Message unsent") message stays in its author's group.
- [ ] The time is shown below the avatar, once per group, and is the UTC+7 time of the group's first message; the
  name line no longer shows a per-message time. Own groups stay right-aligned.
- [ ] The chat avatar is the author's uploaded profile photo (`GET /api/members/[id]/photo`, user tier, D71). When the
  author has no photo, or the photo fails to load, the current pixel character head is shown instead. Photos are
  cached per member and version (reuse `useMemberPhotos`) and are not refetched on every poll.
- [ ] The chat list/post/delete responses carry `author.hasPhoto` and `author.photoVersion` (read from the existing
  `members` columns, org-scoped join, R6); no migration. A deactivated author keeps name and avatar on old messages.
- [ ] The room map stays photo-free: `src/ui/no-photo-on-map.test.ts` passes unchanged.
- [ ] Spec PRE-08 and `work/decisions.md` record the change (photo avatar with pixel fallback, author grouping, group
  time under the avatar, icon Unsend).

## Technical notes
- Files: `src/ui/checkin/RoomChat.tsx`, `src/ui/checkin/MessageActions.tsx`, `src/ui/Icon.tsx` (icon),
  `src/ui/copy/chat.ts`, `src/lib/chat/types.ts`, a pure grouping helper in `src/lib/chat/` (e.g. next to `days.ts`),
  `src/server/chat/sql.ts` + `src/server/chat/chat.ts` (select `a.photo_drive_file_id is not null`, `a.photo_version`),
  `src/ui/checkin/CheckinPage.tsx` / `useChatPanel.ts` (pass a photo URL resolver), `src/ui/Avatar.tsx` or a small chat
  avatar wrapper that falls back to `PixelHead` instead of initials.
- Check how `hasPhoto` is derived elsewhere (`src/server/members/photo.ts`, `MemberPhotoDto`) and reuse it.
- Risks: SIM-083 bubbles and `useChatPanel` merge logic read `ChatMessageDto`; widening `author` must not break them.
  `RoomChat.test.tsx` asserts per-message time and the "Unsend" text button; update those tests.
- No High path touched → Gate `none`.

## Test plan
- Unit: grouping helper (same author run, interruption by another author, day boundary, deleted message in a run,
  empty list); `RoomChat` renders one avatar and one time per group, time = first message; icon Unsend keeps its
  accessible name and confirm flow; avatar shows photo when `hasPhoto`, pixel head when not or on load error; chat
  DTO mapping includes `hasPhoto`/`photoVersion`.
- Manual: check-in view at desktop and 390 px with mixed authors, a member with and without a photo, own messages,
  hover/tap Unsend.

## Notes / answers from Ming
- 2026-12-02 (chat, with screenshot): "nút thu hồi nên đổi thành icon thu hồi. Tin nhắn do 1 người gửi liên tục không
  bị xen bởi user khác thì gom lại không hiện avatar của các tin nhắn sau cho tới khi bị user khác xen vào. Thời gian
  tin nhắn được hiện bên dưới avatar chat lấy thời gian của tin đầu tiên. avatar chat là avatar user, nếu user chưa
  upload avatar thì mới dùng ảnh character như hiện tại."

## Handoff

### 2026-12-02 — claude — DONE
- Agent calls: 6, ~306k subagent tokens (frontend-developer×1 34k, ux-architect×1 27k, planner×1 80k, implementer×1 57k, reviewer×1 59k, security-ai-generated-code-auditor×1 49k; all on their default model)
- Done: consult, plan (READY, Gate none), implement attempt 1, review PASS, security PASS; PR https://github.com/mmlabs-online/simap/pull/208.
- In progress / next: Ming reviews and merges; check the look against the screenshot on the hosted app.
- Gotchas: decision is D98 (D97 taken by the sidebar solo). Session-mandated branch `claude/upbeat-fermi-gj2r02`, so the board row (SIM-088 DONE) ships in this PR instead of a separate `main` commit. `pnpm test:db` runs in CI only.
