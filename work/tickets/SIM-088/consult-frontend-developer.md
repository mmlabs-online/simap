# Consult — frontend-developer (SIM-088)

**Findings**
- `RoomChat.tsx`: `MessageRow` renders `<li>` with `PixelHead`, a name+time `<p>` (MessageActions sits inline in it), and the bubble. The `<ol>` maps `groupByDay(...)` groups and then each message. `PixelHead` is a 32px canvas span, `aria-hidden`, falling back to a blank circle when `atlas` is null.
- `MessageActions.tsx`: the rest state is a `Button variant=text` with the text `chatCopy.delete`. It has the aria-label `deleteLabel(name,time)`, autoFocus from `state.focusId`, and a REVEAL wrapper (hover, focus-within, `data-revealed`). The confirm, busy and failed branches use `chatCopy.delete` as visible text on the danger button, so keep that string.
- `src/ui/Button.tsx` has an `IconButton({icon,label,...})` with aria-label and title. It is size-control (probably 40px+), so a compact variant or className override may be needed in the name line.
- `src/lib/icons.ts`: `ICON_NAMES` is a closed, alphabetical list that feeds the Google Fonts subset URL. There is no undo/recall icon, so add `"undo"` (Material Symbols name) in the right alphabetical slot. `delete` and `close` would read wrong. Check for a test that pins the icon list or URL.
- `useMemberPhotos(api, items)` returns `(PhotoRef) => string|null`. `PhotoRef = {id} & {hasPhoto, photoVersion}`. A failed fetch gives a null URL, so the caller falls back. It is already used in `CheckinPage.tsx` (line 215) with `membersApi`, but only for `occupantItems`.
- `useMemberPhotos` calls `cache.sync(items)` on every `items` change, so `items` must be memoized by value. `CheckinPage` already does this for the occupant with a keyed `useMemo`.
- Chat data: `ChatMessageDto.author` is `{memberId, displayName, pixelLook}`. The SQL (`src/server/chat/sql.ts`: `MESSAGE_FROM`/`MESSAGE_COLUMNS`) already joins `members a` on `org_id`. Add `(a.photo_drive_file_id is not null) as has_photo, a.photo_version`, and map them in `chat.ts`. Mirror how `src/server/members/photo.ts` derives `hasPhoto`.
- `days.ts` `groupByDay` is the natural place for a sibling pure helper.

**Recommendations**
1. Types (AC5): widen `author` with `hasPhoto: boolean; photoVersion: number` (match `MemberPhotoDto`; ideally `author: {memberId, displayName, pixelLook} & MemberPhotoDto`). Fixtures that build authors need the two fields: `RoomChat.test.tsx`, `bubbles.test.ts`, `days.test.ts`, `delete.test.ts`, `merge.test.ts`, `chat-api.test.ts`, both chat route tests and `chat.db.test.ts`. If the planner wants to reduce churn, add a test helper `msg()`/`author()`. Bubbles and merge only read `memberId`, `body` and `id`, so there is no behavioral break.
2. Grouping helper `src/lib/chat/author-runs.ts`: `groupRuns(dayMessages) -> {author, first: ChatMessageDto, messages[]}[]`. Break on a change of `author.memberId`. Run it per day group, so a day separator resets it. A deleted message keeps its author. In `RoomChat`, replace the flat `g.messages.map` with runs, then a `MessageRun` component (`<li>`) that holds a column with the avatar and `<time>` of `run.first.createdAt`, beside a `<ul>` or stacked divs of bubbles. This keeps the bubbles aligned: the avatar column has a fixed width (`w-10`) and every bubble is in the same column. An `<li>` per run with nested bubbles is simplest, but keep one reveal/hover scope per message (`group/msg` on each bubble wrapper), otherwise hovering one bubble reveals Unsend on all of them. Keep the `<ol>` semantics valid: if you nest a `<ul>` of messages, the `role=presentation` day `<li>` stays as is.
3. Name line: show the name only at the run start. Move the Unsend button to each message's own line, at the bubble's edge or in a small row above or beside the bubble. The old name line was shared per message, so each message now needs its own action slot. Its accessible name stays `deleteLabel(name, time)` using that message's own time, via `checkinTime(m.createdAt)`.
4. Icon Unsend: in the rest branch of `MessageActions`, use an icon-only button (`IconButton`-style or a `Button` with `icon`, label `chatCopy.deleteLabel(...)`, icon `undo`). Keep the REVEAL wrapper, `autoFocus` and `onAsk`. Leave the confirm branch unchanged. The `.i` glyph text "undo" will appear in the SSR HTML, so tests must not use `>Unsend<` any more.
5. Avatar: new `src/ui/checkin/ChatAvatar.tsx` (`"use client"`) with props `{photoUrl: string|null, atlas, look, name}`. It uses `useState(failed)` and resets it when the url changes. It renders `<img src alt="" onError={()=>setFailed(true)} className="size-8 rounded-full object-cover">`, or `PixelHead` when the url is null or failed. Do not reuse `src/ui/Avatar.tsx`, because its fallback is initials. Photos are alt="" because the name is adjacent (same as `PixelHead`, which is `aria-hidden`).
6. Threading: `CheckinPage` has to feed chat authors to the hook. Build `chatPhotoItems = useMemo(...)` with unique authors from `chatPanel.view.messages` as `{id: memberId, hasPhoto, photoVersion}`, keyed by a string signature (`id:hasPhoto:version`) so a 5s poll doesn't change the identity. Merge it with `occupantItems` into one `useMemberPhotos` call (a second call would create a second cache) and pass `photoUrl` as a prop `photoUrl: (r: PhotoRef) => string|null` to `RoomChat`. Note `cache.sync` presumably drops entries not in `items`, so one merged list matters. Confirm in `image-url-cache.ts`. The no-poll-refetch AC is satisfied by the cache keyed on id+version.
7. Copy: add `chatCopy` entries only if needed (`delete` stays, because the confirm uses it).

**Tests**
- `RoomChat.test.tsx` lines ~140-221 assert the `>Unsend</button>` text, `match(/>Unsend<\/button>/g)` counts, the per-message time, and the author fixtures. Rewrite them to count `aria-label^="Unsend message from"` buttons. Line 11's author fixture needs the new fields.
- Add: a runs helper test; `RoomChat` with two same-author messages has one `<time>` and one avatar; an interrupting author gives a new run; a day split gives a new run; a deleted message stays in its run; the photo `<img>` appears when `photoUrl` is non-null, else a canvas/PixelHead.
- onError fallback needs a client test (jsdom/`@testing-library`). If the project is SSR-string-only (`render(...)` returns html), extract the fallback decision into a pure function or use `react-dom/client` for that one test.
- `src/ui/no-photo-on-map.test.ts`: check that its path scan doesn't flag `src/ui/checkin/ChatAvatar.tsx`. `screen-tokens.test.ts` also lists `ui/checkin` files (PixelHead at line 86), so a new component may need an allowlist entry, plus a check that hard-coded classes pass.
- DB test: assert `hasPhoto` and `photoVersion` on list, post and delete responses, including a deactivated author.

**Risks**
- Hover scope: the old `group/msg` was per `<li>`. If it moves to a run, Unsend reveals for the whole run. Keep it per message.
- Mobile 390px: a 40px avatar column plus an 85% bubble. Keep the max-width relative to the remaining width, and keep own runs right-aligned with `flex-row-reverse`.
- The group time uses the first message, but each Unsend label still uses its own message's time. State this in a code comment.
- A merged poll (SIM-083 `merge.ts`) can insert older messages and change run membership. That is fine since runs are derived at render time.
- Revoking blob URLs on unmount only; stale URLs for removed members are handled by the cache sync.
- A new icon in `ICON_NAMES` changes the font URL (and any snapshot test).

**Open questions**
- Which glyph does Ming want: `undo`, or `reply` mirrored? Recommend `undo`.
- Should the avatar on later messages of a run leave a blank spacer (recommended, for bubble alignment) rather than collapse?
- Spec D-number: look at the highest D in `work/decisions.md`. Also add a PRE-08 change-log line.
