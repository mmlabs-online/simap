Status: READY

# Plan — SIM-085: Chat panel UI refresh: one-row composer, Unsend on hover, "Online" tab

## Scope summary
`work/decisions.md:101` (D94, 2026-12-01):
> Chat panel UI refresh (SIM-085); amends D92 (3)/(6) wording and spec PRE-06/PRE-08 side panel. (1) Composer: field
> and Send on one row; Enter sends, Shift+Enter newline (unchanged). (2) The delete action is renamed "Unsend"
> ("Unsend this message?", placeholder "Message unsent") and is shown only on hover, keyboard focus or tap of a message
> the viewer may delete: own messages, and every message for an Admin (delete rights unchanged). (3) The "Who's here"
> tab is renamed "Online" (label keeps the present count) and lists present members as cards. (4) UI copy stays
> English (D36); quick-reply suggestions are not in scope.

`work/decisions.md:99` (D92 (6), unchanged rights): "No edit; the author and Admin delete (Manager cannot delete others')".

`docs/spec-v1.md` text this ticket amends:
- PRE-01 l.732-733: "a side panel ... with two tabs, "Chat" (default, PRE-08) and "Who's here" (PRE-06) (D92)".
- PRE-06 l.802 heading and l.807-809: ""Who's here" lists the members checked in to the shown room: pixel character
  head, display name, seat code, check-in time, source. Selecting an entry focuses their seat on the map. It is the
  second tab of the side panel; its tab label shows the number of members present in the shown room (D92, PRE-08)."
- PRE-08 l.844-846 and l.870: everyone sees "Message deleted".
- PRE-08 *Check-in view: side panel* l.881-883 (tab names) and l.886-888: "Composer: Enter sends, Shift+Enter adds a
  newline. ... The author and Admin see a delete action on deletable messages."
- PRE-08 *Updates* l.894: "(Who's here tab open)".

Ticket decisions resolved in this plan (from D94 and ticket notes, no Ming question needed):
- Admin on someone else's message sees "Unsend" (D94 (2) renames the one delete action; one verb everywhere).
- "(You)" on the Online list: not included (ticket: "include only if Ming confirms"; D94 is silent). Follow-up if wanted.
- Touch: real tap-to-reveal (D94 (2) "tap of a message"), not "always visible on touch".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Composer: field and Send on one row; Enter sends, Shift+Enter newline, IME Enter does not send; disabled / not-checked-in / read-only / 429 states behave as before | `ChatComposer.test.tsx` › "field and Send share one row; textarea has rows=1" + all existing compose / needsCheckin / readOnly / hidden / locked tests stay green unchanged; `src/lib/chat/composer.test.ts` (composerKeyAction, IME) green and untouched; diff review: `onKeyDown`, `onCompositionStart/End`, `composerKeyAction` call unchanged in `ChatComposer.tsx` |
| 2 | Unsend not visible at rest; visible on hover, keyboard focus within the row, and tap on touch; never rendered where the viewer may not delete | `RoomChat.test.tsx` › "Unsend only where canDelete, hidden at rest with hover/focus-within/revealed reveal classes", › "no Unsend without actions", › "revealed row carries data-revealed"; `delete.test.ts` › `toggleReveal` cases; `canDelete` tests in `delete.test.ts` unchanged (own / admin / manager / deleted) |
| 3 | Inline confirm ("Unsend this message?" + Unsend / Cancel), busy, error alert, Escape to cancel stay; focus not lost when the control hides | `RoomChat.test.tsx` › confirming / deleting / failed tests (updated copy) + "confirm group is not inside the hidden wrapper"; › "idle button after cancel keeps autoFocus inside the focus-within wrapper"; manual: Tab to Unsend, Enter, Escape → focus back on Unsend and it stays visible |
| 4 | Deleted message shows "Message unsent" with name and time, dashed-border italic bubble | `RoomChat.test.tsx` › "a deleted row shows Message unsent, name, time, dashed italic bubble, no Unsend" |
| 5 | Second tab reads "Online" with count (sr label kept); members are cards with head, name, seat, time, source; selecting a card focuses the seat | `CheckinSidePanel.test.tsx` › "tabs in order Chat, Online" + "Online tab shows the present count ..." (presentSr kept); `WhosHere.test.tsx` › "each row is a card button with head, name, seat, time, source and a present dot plus text"; existing `onFocus` wiring unchanged (button `onClick={() => onFocus(row.seatCode)}`), manual click focuses seat |
| 6 | Copy in `src/ui/copy/chat.ts` / `checkin.ts` (and `presence.ts`) (D36); spec PRE-06/PRE-08 updated for D94 | Diff review: no literal UI strings in components; `grep -n "Who's here\|Message deleted\|delete action" docs/spec-v1.md` only hits historical lines (P0 phasing l.908, OQ text l.1135, change log); new change-log row for D94 |
| all | Checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test` |

## Ming verification after merge
- Real phone (390 px, touch): tap a own message bubble → Unsend appears; tap again → hides; tap Unsend → confirm.
- Telex/VNI typing on desktop and phone, Enter during composition does not send (behaviour unchanged, real IME only).
- Admin account: Unsend appears on other members' messages on hover.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/checkin/ChatComposer.tsx` (l.101-184) | Wrap textarea + Send in one `flex items-end gap-2` row; `rows={1}`; textarea `flex-1`; Send `shrink-0`; Check in button, retry text, counter move to a second row rendered only when one of them shows; key/IME logic untouched | AC1 | No |
| `src/ui/checkin/ChatComposer.test.tsx` | Add one-row test | AC1 | No |
| `src/ui/checkin/MessageActions.tsx` (l.25-37) | Wrap the idle button in a reveal span (opacity + pointer-events classes, see Approach); confirm branch unchanged | AC2, AC3 | No |
| `src/ui/checkin/RoomChat.tsx` (l.34-88, 91-202) | `group/msg` on the row `<li>`, `data-revealed` when revealed; `revealedId` state in `RoomChat` passed to `MessageRow`; bubble `onClick` toggles reveal when the row is deletable; `border-dashed` on deleted bubbles | AC2, AC4 | No |
| `src/ui/checkin/RoomChat.test.tsx` | Copy follow-up (`>Delete<` → `>Unsend<`, test names), new reveal / dashed tests | AC2-AC4 | No |
| `src/lib/chat/delete.ts` | Add pure `toggleReveal(current: string \| null, id: string): string \| null` | Pure logic first (rule 6) | No |
| `src/lib/chat/delete.test.ts` | `toggleReveal` tests | AC2 | No |
| `src/ui/checkin/WhosHere.tsx` (l.52-79) | Card styling, present dot (`aria-hidden`) + visible "Present" text; doc comment "Online" | AC5 | No |
| `src/ui/checkin/WhosHere.test.tsx` | Card + present-signal test; existing tests stay | AC5 | No |
| `src/ui/checkin/CheckinSidePanel.tsx` (l.10, 48) | `chatCopy.tabOnline`; comment "Online" | AC5 | No |
| `src/ui/checkin/CheckinSidePanel.test.tsx` (l.26, 32, 63) | "Online" instead of "Who's here" | AC5 | No |
| `src/ui/copy/chat.ts` | `tabWhosHere` → `tabOnline: "Online"` (drop the `checkinCopy` import); `deleted: "Message unsent"`; `delete: "Unsend"`; `deleteLabel` → `Unsend message from ${name} at ${time}`; `deleteConfirm: "Unsend this message?"`; `superAdminReadOnly` → "You can read and unsend messages as an admin, but you cannot post without a check-in." | AC6 | No |
| `src/ui/copy/checkin.ts` (l.6) | Remove `whosHereTitle` (only consumer was `chat.ts:8`) | AC6, no dead copy | No |
| `src/ui/copy/presence.ts` | Add `present: "Present"`; doc comment "Online list" | AC5 (non-colour signal), D36 | No |
| `src/ui/checkin/CheckinView.tsx` (l.48) | Comment only: "Chat / Online side panel" | Consistency | No |
| `docs/spec-v1.md` | l.732-733, 802, 807-809, 846, 870, 881-883, 886-888, 894; new change-log row above l.1160 | AC6 | No |

No High path is touched. `src/ui/checkin/CheckinView.test.tsx` l.60/76 mention "Who's here" only in test names; renaming them is optional and allowed.

## Data model / migration
None.

## API contract
None (delete API is SIM-081.2; rights are decided by the server and mirrored by `canDelete` in `src/lib/chat/delete.ts:5-17`, unchanged).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/chat/delete.test.ts` › `toggleReveal` › "reveals an id when none is revealed" | AC2 |
| `src/lib/chat/delete.test.ts` › `toggleReveal` › "tapping the revealed id hides it (null)" | AC2 |
| `src/lib/chat/delete.test.ts` › `toggleReveal` › "tapping another message moves the reveal" | AC2 |
| `ChatComposer.test.tsx` › "field and Send share one row; textarea has rows=1" — regex: a `<div class="flex items-end…">` containing `<textarea … rows="1"` followed by the `type="submit"` button before the div closes | AC1 |
| `ChatComposer.test.tsx` › "the second row is not rendered when empty (no counter, no lock, no Check in)" | AC1 layout, no empty gap |
| `RoomChat.test.tsx` › "no Unsend without actions" (was "no Delete without actions") | AC2 |
| `RoomChat.test.tsx` › "Unsend only where canDelete, hidden at rest with hover/focus-within/revealed classes" — one `>Unsend</button>`; its wrapper has `opacity-0`, `pointer-events-none`, `group-hover/msg:opacity-100`, `group-focus-within/msg:opacity-100`, `group-data-[revealed]/msg:opacity-100`; no `hidden` / `display:none`; the `<li>` has `group/msg` | AC2 |
| `RoomChat.test.tsx` › "own row and Admin-style canDelete on others' rows both get Unsend" (canDelete `() => true`, ownMemberId set for one row) | AC2 own vs Admin |
| `RoomChat.test.tsx` › "no row is revealed at rest (no data-revealed)" | AC2 |
| `RoomChat.test.tsx` › confirming / deleting / failed (existing, now Unsend copy) + "the confirm group is not inside the opacity-0 wrapper" | AC3 |
| `RoomChat.test.tsx` › "after cancel the idle button has autofocus inside the reveal wrapper" (state `{kind:"idle", focusId:"1"}` → `autofocus` on the Unsend button) | AC3 focus |
| `RoomChat.test.tsx` › "a deleted row shows Message unsent, name and time, dashed italic bubble, no Unsend" (replaces both "Message deleted" tests) | AC4 |
| `CheckinSidePanel.test.tsx` › "Chat is selected by default, tabs in order Chat, Online" | AC5 |
| `CheckinSidePanel.test.tsx` › "Online tab shows the present count, also 0, none while unknown" | AC5 |
| `WhosHere.test.tsx` › "each row is a card button: border, rounded, head, name, seat, time, source; the dot is aria-hidden and the Present text is visible" | AC5 |
| Existing `WhosHere.test.tsx` "a row whose seat is not on the map ... not.toContain('opacity-')" and "not.toContain('focus-visible:')" stay green (card must not add `opacity-` or `focus-visible:` classes) | AC5 regression |

Domain focus: Vietnamese names already covered ("Nguyễn An", "Nguyễn Thị Ánh" fixtures stay in the new tests); UTC+7 time already asserted (`>12:30</time>`); keep it in the deleted-row test.

## Approach
1. **Copy** (`chat.ts`, `checkin.ts`, `presence.ts`): apply the strings in the Files table. Keep the `delete*` key names (internal; avoids churn in `useChatPanel.ts:153`, which announces `chatCopy.deleted` and so now says "Message unsent" with no code change).
2. **Pure helper**: `toggleReveal(current, id) => current === id ? null : id` in `src/lib/chat/delete.ts` with tests.
3. **Composer** (`ChatComposer.tsx`): JSX only.
   - Order: not-checked-in note (when `disabledMode`), sr-only label, row `<div className="flex items-end gap-2">` with textarea (`rows={1}`, `className={`${FIELD} flex-1`}`) and Send (`className="shrink-0"`; check `Button` accepts `className`, it is used so in `RoomChat.tsx:205`), then the error alert, then a second `<div className="flex items-center gap-2">` holding Check in button / retry text / counter (`ml-auto`) rendered only when `(disabledMode && checkIn !== null) || left !== null || (!disabledMode && check.showCount)`, then the check-in error alert and the sr-only status.
   - Do not touch `onKeyDown`, the `composing` ref, the composition handlers, `blocked`, `shownError` or `useRetryLeft`.
   - `max-h-[6lh]` + `field-sizing-content` stay, so Shift+Enter lines grow the field to the same cap.
4. **Unsend reveal** (`MessageActions.tsx`): wrap the idle `Button` in
   `<span className={REVEAL}>` with
   `REVEAL = "opacity-0 pointer-events-none transition-opacity duration-(--duration-ui) group-hover/msg:opacity-100 group-hover/msg:pointer-events-auto group-focus-within/msg:opacity-100 group-focus-within/msg:pointer-events-auto group-data-[revealed]/msg:opacity-100 group-data-[revealed]/msg:pointer-events-auto"`.
   - Opacity, not `hidden`/`display:none`, so Tab still lands on the button; `pointer-events-none` at rest stops an invisible tap target on touch (keyboard focus is unaffected).
   - Tailwind v4 already gates `hover` variants on `(hover: hover)`, so on touch only `data-revealed` and focus-within reveal it; no custom `@media (hover: none)` variant needed.
   - The confirm / busy / failed branch is not wrapped: it is always visible while open.
   - Focus: Cancel/Escape sets `focusId`, the idle button `autoFocus`es, and `group-focus-within/msg` shows it, so focus never sits on an invisible control.
   - `prefers-reduced-motion`: the `transition-opacity` follows the existing `--duration-ui` token (check that `globals.css` zeroes it for reduced motion; if not, use `motion-safe:transition-opacity`).
5. **RoomChat** (`RoomChat.tsx`):
   - `const [revealedId, setRevealedId] = useState<string | null>(null)` in `RoomChat` (it renders under the client `CheckinPage`; add `"use client"` only if typecheck/Next requires it, the SSR tests work with `useState`).
   - Pass `revealed={revealedId === m.id}` and `onReveal` to `MessageRow`.
   - `<li className="group/msg flex items-start gap-2 …" data-revealed={revealed ? "" : undefined}>`.
   - On the bubble `<div>`: `onClick={deletable ? () => onReveal(message.id) : undefined}` where `deletable = actions?.canDelete(message) === true` (computed once, reused for the `MessageActions` gate). No role/tabIndex on the bubble: keyboard users reach Unsend by Tab (focus-within).
   - Deleted bubble: add `border-dashed` (keep the own/other colour classes); the placeholder `<p>` keeps `italic`. Name and `<time>` already render for deleted rows. `canDelete` returns false for deleted rows (`delete.ts:14`), so no Unsend there.
6. **Online tab**: `CheckinSidePanel.tsx` uses `chatCopy.tabOnline`; keep the internal tab id `"whos"` and the `whosHere` prop (no rename churn).
7. **Cards** (`WhosHere.tsx`): `ul` `gap-2`; each `button` keeps `type`, `disabled`, `aria-label={presenceCopy.focusLabel(...)}`, `onClick`, `min-h-control`, and becomes `rounded-lg border border-border bg-surface p-2` with `enabled:hover:bg-canvas`. Contents: `PixelHead`, the name/meta column (unchanged text and `<time>`), and at the right (`ml-auto shrink-0`) a `<span className="flex items-center gap-1 text-caption text-text-secondary"><span aria-hidden="true" className="size-2 rounded-full bg-success" />{presenceCopy.present}</span>`. Do not add `opacity-` or `focus-visible:` classes (existing tests).
8. **Spec** (`docs/spec-v1.md`):
   - l.732-733: tabs "Chat" and "Online" (PRE-06) (D92, D94).
   - l.802: heading `PRE-06 Presence on the map and the "Online" list` (… D80, D94).
   - l.807-809: "The "Online" tab lists the members checked in to the shown room as cards: pixel head, display name, seat code, check-in time, source, and a present marker that is not colour alone. Selecting a card focuses …; its tab label shows the number present (D92, D94, PRE-08)."
   - l.846 and l.870: "Message unsent" (D94).
   - l.881-883: tabs **Chat** and **Online**.
   - l.886-888: "Composer: the field and Send sit on one row; Enter sends, Shift+Enter adds a newline. … An "Unsend" action ("Unsend this message?" confirm) appears on hover, keyboard focus or tap of a message the viewer may delete: their own, or any message for an Admin (D94; rights as above)."
   - l.894: "(Online tab open)".
   - Leave l.908 (P0 phasing, history) and l.1135 (OQ text) as they are.
   - Add a change-log row at the top of §12 (above l.1160): `| 2026-12-01 | D94: chat panel UI refresh (SIM-085). PRE-01, PRE-06 and PRE-08 side panel amended: "Who's here" tab renamed "Online" with member cards; one-row composer; the delete action is "Unsend", shown on hover/focus/tap only; deleted messages read "Message unsent". |`.
   - Do not edit `work/decisions.md` (D94 already exists at l.101).
9. Run checks: `pnpm format`, `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`.

Rules: R1 — all code in `src/ui/**` and `src/lib/**`; `ui` imports `@/lib/chat/delete` (allowed: ui → lib); no server import. R2/R6/R7 — no schema, query, route or auth change. R3 — no config. R4 — Out-of-scope items (quick replies, Vietnamese copy, API/permission, chat behaviour) untouched. R5 — tests above. D36 — every new string in `src/ui/copy/*`.

## Specialist input used
- frontend-developer: adopted — one-row `flex items-end` row with `rows={1}`, key logic untouched; `group/msg` + opacity, not `display:none`; wrapper only on the idle branch; keep `delete*` key names; new `tabOnline` string instead of renaming the shared title; keep tab id `"whos"`; `border-dashed` on deleted bubbles; tap-to-reveal state (option b). Rejected — "add D94 to `work/decisions.md`": D94 already exists at `work/decisions.md:101`. Not adopted — moving the control out of the header / compact button: today's header already holds the 44 px control, so height is unchanged; a re-layout is outside the ticket.
- ux-architect: adopted — second-row placement for error / retry / counter so 390 px does not overflow; confirm/busy/failed always visible; focus restore via focus-within; dot `aria-hidden` plus visible text; spec lines to amend and the change-log row. Adopted with a change — "force visible when `focusId === id`": not added, because `focusId` stays set while idle and would pin the control visible; the autofocused button is revealed by `group-focus-within`. Not adopted — moving actions from `<p>` to `<div>`: the confirm uses `span`s, so markup is valid today.
- Both: "Unsend" for Admin on others' messages (D94 (2)); no "(You)" on the Online list.

## Assumptions
- The visible present text is "Present" (`presenceCopy.present`). The ticket asks for a dot that is never the only signal and does not give the word. The card button's `aria-label` (`focusLabel`) stays what screen readers announce.
- Tap reveal toggles on the message bubble only, on deletable rows only. A second tap hides it; tapping another message moves it. Revealing on mouse click on desktop is harmless and kept.
- `RoomChat` gains `useState`. It already renders only inside the client `CheckinPage.tsx` (`"use client"` at l.1). The SSR tests (`renderToStaticMarkup`) support hooks.
- Vitest runs in `environment: "node"` (`vitest.config.ts:16`), so hover, focus and tap are checked by class names, the `data-revealed` attribute and the pure `toggleReveal` tests, plus the manual checks.
- Hotspots: no other ticket in `IN_PROGRESS` / `REVIEW` / `DONE` edits these files. SIM-086 (BACKLOG, nav sidebar) touches the app shell, not `src/ui/checkin/**`. `docs/spec-v1.md` §12 change log is a common append point, so expect a trivial rebase if another ticket lands first.

## Blocking questions
None.

## Split proposal
None. The estimate is about 250 changed lines, including tests and spec.
