## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1214 files)
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0, "check-layers: 1159 files, no violations"
- `pnpm test` — exit 0, Test Files 450 passed | 1 skipped (451); Tests 4470 passed | 7 skipped (4477). Matches impl-log.
- `pnpm build` — exit 0 (route table printed, no errors)
- `pnpm test:db` — not run (CI-only, needs Postgres); no DB/API change in this ticket.

### Acceptance criteria
- [x] AC1 One-row composer; Enter / Shift+Enter / IME; states unchanged — evidence: `ChatComposer.tsx` wraps textarea (`rows={1}`, `flex-1`) and Send (`shrink-0`) in `flex items-end gap-2`; `onKeyDown`, composition handlers, `composerKeyAction`, `blocked`, `shownError` untouched in the diff. `ChatComposer.test.tsx` › "field and Send share one row; textarea has rows=1", › "the second row is not rendered when empty"; all pre-existing compose / needsCheckin / readOnly / locked tests unchanged and green; `src/lib/chat/composer.test.ts` untouched and green.
- [x] AC2 Unsend hidden at rest, shown on hover / focus-within / tap, never rendered when not deletable — evidence: `MessageActions.tsx` REVEAL wrapper (opacity-0 + pointer-events-none, `group-hover/msg`, `group-focus-within/msg`, `group-data-[revealed]/msg`; no `hidden`/display:none, so Tab still reaches it); `RoomChat.tsx` `group/msg` + `data-revealed` on the `<li>`, bubble `onClick` only when `deletable`. Tests: `RoomChat.test.tsx` › "Unsend only where canDelete, hidden at rest with hover/focus-within/revealed reveal classes", › "own row and Admin-style canDelete on others' rows both get Unsend", › "no Unsend without actions", › "no row is revealed at rest"; `delete.test.ts` › `toggleReveal` x3; `canDelete` tests unchanged. Tailwind ^4.3.5 gates `hover:` on `(hover: hover)`, so touch relies on tap reveal as planned. Real-phone tap is a Ming check.
- [x] AC3 Inline confirm, busy, error, Escape; focus not lost — evidence: confirm branch not wrapped (`RoomChat.test.tsx` › "the confirm group is not inside the opacity-0 wrapper"); idle button autofocus after cancel sits inside the focus-within wrapper (› "after cancel the idle button has autofocus inside the reveal wrapper"); confirming / deleting / failed tests green with new copy.
- [x] AC4 Deleted row: "Message unsent", name, time, dashed italic bubble — evidence: `RoomChat.tsx` adds `border-dashed` for deleted bubbles; `RoomChat.test.tsx` › "a deleted row shows Message unsent, name and time, dashed italic bubble, no body" (asserts `>12:30</time>`, "Nguyễn An", `border-dashed`, `italic`).
- [x] AC5 "Online" tab with count (sr label kept); cards; select focuses seat — evidence: `CheckinSidePanel.tsx:48` `chatCopy.tabOnline` with `presentSr` countLabel kept; `CheckinSidePanel.test.tsx` › "tabs in order Chat, Online", › "Online tab shows the present count, also 0, none while unknown"; `WhosHere.tsx` card classes + aria-hidden dot + visible "Present"; `WhosHere.test.tsx` › card test; `onClick={() => onFocus(row.seatCode)}` unchanged; existing name/seat/time/source and no-`opacity-`/no-`focus-visible:` tests green.
- [x] AC6 Copy in copy files; spec updated — evidence: strings in `src/ui/copy/chat.ts`, `presence.ts`; `checkinCopy.whosHereTitle` removed with no remaining consumer (grep of `src` for "Who's here" / `whosHereTitle` / "Message deleted": no hits). `docs/spec-v1.md` PRE-01, PRE-06, PRE-08 amended for D94 plus change-log row; remaining "Who's here" hits are only P0 phasing l.910, OQ text l.1137 and historical change-log rows, as the plan allows.

Ming verification after merge (carry to the PR):
- Real phone (390 px, touch): tap own message bubble → Unsend appears; tap again → hides; tap Unsend → confirm.
- Telex/VNI typing on desktop and phone: Enter during composition does not send.
- Admin account: Unsend appears on other members' messages on hover.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: only `src/ui/**` → `@/lib/chat/delete` (ui → lib), layers check clean. R2/R3/R6/R7: no schema, config, query, route or auth change. R4: every changed file is in the plan's file table (`CheckinView.test.tsx` test names explicitly allowed by the plan); `ticket.md` changes are workflow state. R5: checks green, new logic (`toggleReveal`, reveal wiring, card) has tests. D36: no literal UI strings added in components.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/checkin/RoomChat.tsx:70`: `actions !== undefined && deletable` — `deletable` already implies `actions` is defined; the extra check exists only for type narrowing and could be a non-null use inside the branch. Cosmetic.
- The plan's AC2 row mentions "revealed row carries data-revealed"; only the at-rest case (no `data-revealed`) is rendered in a test, because `revealedId` is internal state and SSR tests cannot click. `toggleReveal` covers the state logic; the `revealed ? "" : undefined` attribute path is checked by reading the code only.
- Clicking a bubble with a mouse on desktop pins the reveal until the next click (documented as harmless in the plan's Assumptions).

### Follow-ups (out of scope)
- "(You)" after the viewer's own name on the Online list, if Ming wants it.
