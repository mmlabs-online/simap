# SIM-101.2: @ autocomplete in the room chat composer

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux, api |
| Gate | none |
| Depends on | SIM-101 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/220 |

## Goal
Typing @ in the chat composer suggests the org's active members; picking one inserts `@Name` and sends the mention with the message, so members can mention each other without knowing ids.

## Scope reference
PRE-08 *Mentions and push* (D106): "Typing @ in the composer suggests the org's active members; a member of any tier may mention any active member." Split from SIM-101 (plan approved 2026-12-02, `work/tickets/SIM-101/plan.md` → *Split proposal*). SIM-101 delivers storage, POST contract, DTO and rendering.

## Scope
- `GET /api/chat/mentionable?q=`: any member; org-scoped active members only (`id, displayName, pixelLook, hasPhoto, photoVersion`), no email/seat/device data; name-only, case- and diacritic-insensitive match, prefix matches first, cap 8.
- Pure helpers in `src/lib/chat/mentions.ts`: the active `@query` at the caret (after start or whitespace, not during IME composition); `buildMentionPost(draft, picks)` producing the body and code-point ranges under SIM-101's contract, dropping picks whose text was edited away.
- `ChatComposer`: WAI-ARIA combobox/listbox above the field; ArrowUp/Down, Enter/Tab pick, Esc closes; while open Enter picks and never sends; touch keeps focus (`onPointerDown` + `preventDefault`), rows ≥ 44 px, `ChatAvatar`.
- `useChatComposer` / chat API client carry `mentions`; reset on room change; kept on a failed send; `invalid_mention` / `too_many_mentions` shown via `apiErrorMessage`.

## Out of scope
- Server storage and rendering (SIM-101), push (SIM-102.1/.2), `@room`, ranking checked-in members first (default: alphabetical with prefix matches first).

## Acceptance criteria
- [ ] Typing @ plus letters lists matching active members of the org (any tier may mention any active member, D106); keyboard (arrows, Enter, Tab, Esc) and touch work; Enter sends only when the list is closed.
- [ ] Picking a member inserts `@Display name ` and the sent POST carries the mention with correct code-point ranges (also with emoji, NFC and trimmed text).
- [ ] Editing over a picked mention drops it silently (sent as plain text).
- [ ] `mentionable` returns only active members of the caller's org, with no email, seat or device data.
- [ ] A refused send (422 `invalid_mention` / `too_many_mentions`) shows a clear message and keeps the draft.
- [ ] Works at 390 px; UI copy in `src/ui/copy/`.

## Technical notes
- Details in `work/tickets/SIM-101/plan.md` → *Split proposal*.
- `GET /api/members` is not reused (matches email/employee code, no pixel look, carries seat/device data).

## Test plan
- Unit: `@query` extraction, ranking, `buildMentionPost` drift (NFC, trim, emoji), `ChatComposer.test.tsx` key handling.
- Manual: mention someone on desktop and at 390 px; IME (Telex) typing does not open or pick.

## Notes / answers from Ming
- 2026-12-02 Ming: "duyệt plan SIM-101 theo mặc định" — split approved.

## Handoff
- 2026-12-02 — claude — BACKLOG; created from the approved SIM-101 split.

### 2026-12-02 — claude — DONE
- Agent calls: 7 (frontend-developer×1 default 51k, ux-architect×1 default 29k, planner×1 default 100k, implementer×1 default 104k, reviewer×1 default 76k, security-ai-generated-code-auditor×1 default 35k; about 395k total, in/out split not reported).
- Done: endpoint `GET /api/chat/mentionable`, mention helpers and picker state, combobox composer; review PASS on attempt 1; security no blockers (three 🟢 notes). PR https://github.com/mmlabs-online/simap/pull/220.
- In progress / next: Ming reviews and merges PR 220 and runs the manual browser/device checks listed in the PR (also the SIM-101 light/dark highlight look).
- Gotchas: no browser in this session (manual checks not run). Merge of main into the session branch once committed conflict markers in SIM-101/ticket.md; fixed in a follow-up commit.
