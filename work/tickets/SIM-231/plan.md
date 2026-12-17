Status: READY

# Plan — SIM-231: Show manual grants to their recipient as given by the system (D217)

## Scope summary
From ticket.md `## Scope`:
- "Own history API (`GET /api/points/me/history`, `listOwnHistory`) returns no granter name or id for `grant` rows."
- "History label "From the system" for `grant` rows in the member's own Cookies history."
- "Celebration line "The system gave you N cookies" for every grant (replaces the named line and "An administrator gave you …" in `src/ui/copy/cookie-celebration.ts`)."
- "NTF-01 grant text `The system gave you N cookies: "<reason>"`; the grant notification payload gains the reason; a stored payload without a reason reads "The system gave you N cookies.""
- Out of scope: bulk grant (SIM-232/233), mission and kudos wording, reversals and other `actor: null` sources, Admin member-history and Manager own-grants views.
- Spec: PTS-03, PTS-05, PTS-14, NTF-01, OQ-294/295; decisions D217, D36, D179, R6.

Findings in code (root of the current behaviour):
- `src/server/points/history.ts:31-38` `HISTORY_COLUMNS` / `HISTORY_ACTOR_JOIN` join `members` for `actor_name`; `memberPage(..., own=true)` (l.76-95) is used by `listOwnHistory` (l.132-143). `toHistoryItem` (`src/lib/points/history.ts:55-77`) sets `actor = by_system ? null : {displayName}`. The DTO has only `displayName`, no id.
- `src/ui/points/history-format.ts:45-53` `granterText` gives "From <name>" / "From an administrator" for `grant` and `mission`.
- `src/lib/points/celebration.ts:57-58` `from()` maps `actor === null` to system; `src/ui/points/celebration-lines.ts:37-46` chooses `grantSystem` / `grantAdmin` / `grant(name)`.
- `src/server/points/grants.ts:189-191` calls `pointsGranted(member.id, ins.row.id, input.amount)`; `src/lib/notifications/build.ts:159-171` builds payload `{amount}`; text in `src/ui/copy/notifications.ts:74-75`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `GET /api/points/me/history` carries no granter name or id on `grant` rows; mission, kudos and other rows unchanged | DB test `history.db.test.ts › own history hides the granter on grant rows` (Admin and Manager granters: item.actor is null, JSON has no name); same test asserts a mission and a kudos row keep `actor.displayName`. Pure unit `lib/points/history.test.ts › hideGranter` |
| 2 | Own Cookies history shows "From the system" on grant rows | `history-format.test.ts › granterText`: grant (any actor, incl. null) -> "From the system"; mission unchanged; kudos/others unchanged |
| 3 | Celebration reads "The system gave you N cookies" with reason, for Admin or Manager | `celebration-lines.test.ts › grant`: from system, person named, person with null name all give `The system gave you 5 cookies`, quote = reason; `cookie-celebration.test.ts` copy (no "point") |
| 4 | New grant notification reads `The system gave you N cookies: "<reason>"`; old payload with no reason reads "The system gave you N cookies." | `cookie-copy.test.ts › points_granted` (with/without reason, `{}` amount fallback); `notifications.test.ts › pointsGranted` payload `{amount, excerpt}`; `grants.db.test.ts` stored payload includes excerpt |
| 5 | Admin view of member history, Manager own-grants list, ledger `actor`, audit row still real granter | Existing `grants.db.test.ts` assertions (ledger actor, audit `points.grant`, `listMemberHistory` / `listGrantedBy` actor name) stay green; add one explicit assertion of actor in Admin `listMemberHistory` |

## Ming verification after merge
Grant as Admin and as Manager on the hosted app; check the recipient's notification, Cookies history and celebration read as the system. (Manual only.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/history.ts` | Add pure `hideGranterOnGrants(item)` (grant source -> `actor: null`) next to `toHistoryItem` | Pure logic, unit-testable, no id/name leaves the server for grants | no |
| `src/server/points/history.ts` | In `listOwnHistory` only, map items through `hideGranterOnGrants` (l.142). Do not touch `memberPage` for other callers | AC1; Admin/Manager views keep actor | no |
| `src/ui/points/history-format.ts` | `granterText`: `grant` -> `pointsCopy.history.fromSystem` regardless of actor; mission keeps current logic | AC2 | no |
| `src/ui/copy/points.ts` | Add `history.fromSystem: "From the system"` near l.123; `fromAdmin` stays for missions | AC2 | no |
| `src/ui/points/celebration-lines.ts` | `grant` case always `copy.grantSystem(amount)`, quote = reason | AC3 | no |
| `src/ui/copy/cookie-celebration.ts` | `grantSystem` -> `The system gave you ${cookies(n)}`; remove `grant` and `grantAdmin` | AC3 | no |
| `src/lib/notifications/build.ts` | `pointsGranted(memberId, ledgerId, amount, reason?)` adds `excerpt: reason` when non-empty. This is the shared builder SIM-232 reuses | AC4, reuse by bulk grant | no |
| `src/lib/notifications/types.ts` | Update the `excerpt` doc comment to include points_granted | Document payload | no |
| `src/ui/copy/notifications.ts` | `points_granted`: `The system gave you N cookies` + `: "<excerpt>"` or `.`; keep "You received cookies." when no amount | AC4; one text function SIM-232 reuses | no |
| `src/server/points/grants.ts` | Pass `input.reason` to `pointsGranted` (l.190) | AC4 | no |
| Tests (below) | update/add | R5 | no |

No High path files are touched.

## Data model / migration
None. Old notification rows keep `{amount}` and read via the no-reason branch.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/me/history` | unchanged | same DTO; `grant` items have `actor: null` | unchanged | unchanged |

Note: `actor: null` on a grant item now means "system" in the own history; the history label and celebration treat `grant` as system regardless.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/history.test.ts › hideGranterOnGrants` | grant -> actor null; mission/kudos/other untouched; other fields unchanged |
| `src/server/points/history.db.test.ts › own history hides granter on grant rows` | AC1 (Admin and Manager grants), mission/kudos keep actor |
| `src/server/points/grants.db.test.ts` (extend) | notification payload has `amount` + `excerpt`; ledger actor and audit unchanged; Admin `listMemberHistory` and `listGrantedBy` still show the granter |
| `src/ui/points/history-format.test.ts › granterText` | grant -> "From the system"; mission "From Lan" / "From an administrator" unchanged |
| `src/ui/points/celebration-lines.test.ts › grant` (update l.57 area) | all granter shapes -> "The system gave you N cookies", quote = reason |
| `src/ui/copy/cookie-celebration.test.ts` (update l.27-29) | drop removed keys; copy has no "point" |
| `src/ui/copy/cookie-copy.test.ts › points_granted` (update l.16-18) | with reason, without reason, singular, `{}` |
| `src/ui/notifications/notifications-state.test.ts` (update l.292-296) | new text for `{amount:20}` and `{}` |
| `src/lib/notifications/notifications.test.ts › pointsGranted` (l.314) | payload `{amount}` without reason; `{amount, excerpt}` with reason |

## Approach
1. Add `hideGranterOnGrants` in lib (pure, R1 ok: server imports lib) and apply it in `listOwnHistory` only.
2. UI: history label, celebration, copy (D36 English, D179 cookie wording; keep "cookie" not "point").
3. Notification: extend `pointsGranted` with optional reason and the copy function; wire `grants.ts`. SIM-232 will call the same `pointsGranted(..., reason)` and the same copy, so bulk grants need no new text.
4. Update tests; run `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`, `pnpm test:db` (points tests).
Rules: R6 unchanged (no query change); R7 unaffected (no auth path change); R4 stay in list.

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- The reason is carried in payload `excerpt` (existing optional field; `reason` is already the seat `NotificationReason`).
- The reason is shown in the notification only; it is already visible to the recipient in history and the celebration quote.
- Stripping the actor server-side on own history is enough: the DTO has no id field, so "no id" holds.
- Hotspots: SIM-232 (bulk grant) builds on `build.ts`, `grants.ts`, `notifications.ts`; this PR is its stack base. Open ticket SIM-226 (lobby) is unrelated to these files.

## Blocking questions
None

## Split proposal
None (small, about 150 changed lines with tests).
