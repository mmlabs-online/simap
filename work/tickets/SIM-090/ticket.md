# SIM-090: Emote reactions over characters on the room map

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux, api |
| Gate | none |
| Depends on | — |
| Needs Ming | M-109 (done) |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/356 |

## Goal
Members can send a quick emote (wave, thumbs up, heart, laugh, coffee) that pops over their own character on the room map for about 5 s, as a light social signal; `wave` also plays a short wave animation.

## Scope reference
`docs/spec-v1.md` PRE-11 Emote reactions (D157; Ming 2026-12-08, M-109). Reuses the D93 room signal pattern (data-free signal + re-read, as PRE-09 positions), the PRE-08 bubble rules and the `wave` frames promised in D135 / VIS-02.

## Scope
- A palette of five fixed emotes on the check-in view, only while checked in to the shown room.
- The emote shows over the sender's character for about 5 s; a newer one replaces it.
- `wave` plays the 2-frame front-facing `wave` animation (drawn with this ticket: original art, D45, in the character sprite set).
- Server keeps live emotes in memory only (~5 s); a new `emotes` room signal kind (data-free) tells viewers to re-read.

## Out of scope
- Emotes aimed at another member, reactions on chat messages, sounds, history, unread counts, DB storage.

## Acceptance criteria
- [ ] A checked-in member can send one emote from the palette; everyone viewing that room sees it over the sender's character for about 5 s.
- [ ] `wave` also plays the 2-frame wave animation; reduced motion shows a static frame and no pop animation.
- [ ] Not checked in to that room: the palette is hidden and the API refuses (409 `not_checked_in` / 422 `not_checked_in_here`); unknown emote is 422. No 401/403 after the auth wrapper (R7).
- [ ] Rate limit: at most 1 per 2 s and 10 per minute per member; above that 429 `too_many_emotes`, nothing shown.
- [ ] No DB table, no migration, no audit row, nothing in exports, search, the Dashboard or logs. Org-scoped (R6); another org's room is 404.
- [ ] The emote does not hide a chat bubble or the name tag (layout: plan choice) and stays readable at every zoom.

## Technical notes
- Mirror the PRE-09 positions store (in-memory, single instance) and signal (`ROOM_SIGNAL_KINDS` in `src/lib/realtime/signal.ts`).
- Wave frames: add to the character sprite tooling (`pnpm sprites:*`), front direction only.

## Test plan
- Unit: emote validator; in-memory store expiry and replacement; rate limiter; route handler codes; signal kind.
- Manual: two browsers in one room; send each emote; spam to hit the limit; reduced motion.

## Notes / answers from Ming
- 2026-12-08 Ming (M-109): "Làm, kèm anim wave" → D157; scope written as spec PRE-11. Ticket refined from the parked idea.

- Plan approved (2026-12-08, batch 2026-12-08-2)
- Merge approved (2026-12-08, batch 2026-12-08-2)
- 2026-12-08 Ming (batch questions by default): split approved — slice 1 here, wave animation in SIM-090.2; badges use OS emoji glyphs.

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-109.
- 2026-12-08 — claude — scope decided (M-109, D157); spec PRE-11 added; ticket refined, unparked, runnable.

### 2026-12-08 — claude — DONE
- Agent calls: 6 (frontend-developer×1 35k, ux-architect×1 36k, planner×1 134k, implementer×1 124k, reviewer×1 81k, security-ai-generated-code-auditor×1 34k).
- Done: slice 1 (palette, API, in-memory store + limiter, `emotes` signal, badge); PASS on attempt 1; PR #356.
- In progress / next: CI, then merge under batch 2026-12-08-2 rule (Merge approved); SIM-090.2 wave animation.
- Gotchas: rate budget spent before the room checks (🟡, Ming decision in PR); check-in gate duplicated with `setOwnPosition`.
