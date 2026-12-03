Status: READY

# Plan — SIM-093.3: Notifications for device handoffs (slice 1 of D127)

## Scope summary
- `docs/spec-v1.md` NTF-01 *Events*: "**Devices:** a transfer to me is waiting (DEV-08); my return was confirmed by an
  Admin (DEV-09); my extension request was decided (DEV-10)."
- NTF-01 *Events* header: "one notification per recipient, written in the same transaction as the domain change,
  SYS-02". NTF-01 Seat bullet: "A member's own action ... creates no notification for them."
- NTF-01 *Rules*: "Every row is org-scoped (R6)"; "Notifications are kept 30 days ... each write deletes the
  recipient's expired rows (bounded)"; "No email, no push (Web Push stays limited to chat mentions, D105)".
- D127 (Ming 2026-12-03, M-135 "A, tách SIM-093.6"): "Work split: member device notifications stay in SIM-093.3; the
  snapshot and Manager+ fan-out are SIM-093.6."
- Ticket AC1: "Each device event creates one notification for the affected member." AC3: "All rows are org-scoped and
  respect the 30-day retention." AC2 is struck in ticket.md: "Moved to SIM-093.6 (D127)".
- Ticket out of scope: "New UI beyond the kinds' text and links in the existing list."

This plan covers slice 1 only. The `members.tier` snapshot, its migration, the sync/`/api/me` stamp and the
Manager+ "work waiting" fan-out (D126) are SIM-093.6 (`work/tickets/SIM-093.6/ticket.md`); nothing of it is planned or
implemented here.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Each device event creates one notification for the affected member. | `src/server/notifications/notifications.db.test.ts` › describe "device events (SIM-093.3)": startTransfer → exactly one `device_transfer_waiting` row for the transfer recipient (entity `device_handoff` + handoff id); confirm return → one `device_return_confirmed` for the former owner (entity `device_handoff` + handoff id); approve extension → one `device_extension_approved` for the requester (entity `device` + device id); decline extension → one `device_extension_rejected` (entity `device`); transfer confirm, transfer decline, any cancel, take-back, start return, start extension → no row; an actor who is the affected member (e.g. Manager approving their own extension) → no row. `src/lib/notifications/notifications.test.ts` builder shapes. `src/server/devices/handoffs.test.ts` refusal path writes no `insert into notifications`. Run: `pnpm test`; `pnpm test:db` (CI). |
| 3 | All rows are org-scoped and respect the 30-day retention. | Every write goes through `writeNotifications` (`src/server/notifications/write.ts:17-68`: join on `members` of the scope org, actor filter `:34`, bounded cleanup `:48-56`). `notifications.db.test.ts` › "device events": a second org's member gets nothing and its rows are untouched; a rolled-back confirm (`handoff_stale`) writes nothing; a device-kind row older than 30 d for the recipient is deleted by the next device notification to that recipient. |

(AC2 is SIM-093.6, D127; not verified here.)

## Ming verification after merge
- In the hosted app: a User transfers a device to a colleague; the colleague's bell shows "A device transfer is
  waiting for you." and the link opens My Portal → Devices.
- An Admin confirms a User's return; the User's bell shows "Your device return was confirmed." (link: My Portal →
  Devices).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/notifications/build.ts` | add `transferWaiting(memberId, handoffId)`, `returnConfirmed(memberId, handoffId)`, `extensionDecided(memberId, deviceId, "approved" \| "rejected")`, next to `seatReleased` (:47-61); payload `{}` | pure event shapes, unit-testable (planner rule 6) | no |
| `src/lib/notifications/notifications.test.ts` | builder tests | R5 | no |
| `src/server/devices/handoffs.ts` | import `writeNotifications` + builders; call last (after `writeAudit`, before `return`) in `startTransfer` (:186-200), `confirmReturnOnce` (:542-551), `confirmExtensionOnce` (:597-611), `closeHandoff` (:367-381) only when `action === "decline" && h.kind === "extension"` | NTF-01 device events | no |
| `src/server/devices/handoffs.test.ts` | fake db (:14-60) already answers unknown SQL with `{ rows: [] }`; add a case: startTransfer success issues one `insert into notifications` after `insert into audit…`; a refused start (pending handoff) issues none | R5, R7 (no write after refusal) | no |
| `src/server/notifications/notifications.db.test.ts` | new describe "device events (SIM-093.3)" (reuse its org/member fixtures; create devices/handoffs via the `handoffs.ts` functions) | AC1, AC3 | no |

No High path: none of these match `.claude/loop.config.md` → High paths (`db/migrations/**`, `**/*.sql`,
`src/server/**/auth*`, `src/server/identity/**`, `src/server/http/**`, config, proxy, deploy). `handoffs.ts` imports
`orgQuery` from `src/server/http/org-scope` already; that file is not edited. Expected risk tier: Medium (api, security
area), no plan-approval gate.

## Data model / migration
None. The `notifications` table, its kinds (`src/lib/notifications/types.ts:7-10`) and entity type `device_handoff`
(`types.ts:21`) already exist from SIM-093.

## API contract
None (no endpoint, request or response change; device handoff route responses are unchanged).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/notifications/notifications.test.ts` › "transferWaiting / returnConfirmed: device_handoff entity, handoff id, empty payload" | AC1 shapes, link rule |
| `notifications.test.ts` › "extensionDecided: approved → device_extension_approved, rejected → device_extension_rejected, device entity" | AC1 |
| `src/server/devices/handoffs.test.ts` › "startTransfer writes one notification insert after the audit; a refused start writes none" | AC1, R7 |
| `src/server/notifications/notifications.db.test.ts` › "device events: transfer start notifies the recipient only (owner actor and Manager+ actor)" | AC1 |
| `notifications.db.test.ts` › "device events: return confirm notifies the former owner; transfer confirm/decline, cancels, take-back, start return/extension notify nobody" | AC1, non-events |
| `notifications.db.test.ts` › "device events: extension approve and decline notify the requester; Manager approving their own extension → none" | AC1, actor rule |
| `notifications.db.test.ts` › "device events: rolled-back confirm (handoff_stale) writes nothing; second org untouched; expired row of the recipient deleted on next write" | AC3 |

## Approach
1. Builders in `src/lib/notifications/build.ts` (lib → lib, R1). Entity rule (refines SIM-093.2's link table without
   UI change): `device_transfer_waiting` and `device_return_confirmed` use entity `device_handoff` + handoff id, so
   `notificationHref` (`src/ui/notifications/notifications-state.ts:33-37`) falls back to My Portal → Devices — the
   transfer recipient is not the owner yet and a returned device has no owner, so device detail would be hidden
   (D69). Extension kinds use `device` + device id (the requester still owns it → device detail). Payload `{}`; the
   copy (`src/ui/copy/notifications.ts:48-51`) needs none.
2. In `handoffs.ts`, call `await writeNotifications(c, scope, actorSub, [event])` as the last statement before the
   `return`, after `writeAudit`, success path only (all refusals throw earlier, so R7 holds):
   - `startTransfer` → `transferWaiting(v.toMemberId, id)`;
   - `confirmReturnOnce` → `returnConfirmed(h.from_member_id, id)`;
   - `confirmExtensionOnce` → `extensionDecided(h.from_member_id, h0.device_id, "approved")`;
   - `closeHandoff` when `action === "decline" && h.kind === "extension"` → `extensionDecided(h.from_member_id,
     dto.device.id, "rejected")`.
   The actor filter in `write.ts:34` drops self-notifications. No new lock (write.ts takes no member/room lock). The
   `placement_changed` retry re-runs a rolled-back transaction, so no duplicate row.
3. Tests as listed. Checks: `pnpm format:check && pnpm typecheck && pnpm check:layers && pnpm test && pnpm build`;
   `pnpm test:db` locally if Postgres is up (CI runs it).

Rules: R1 (builders in lib, SQL in server; no route or UI change); R6 (all SQL via `orgQuery` and the existing
org-joined insert); R7 (no auth code added; notifications only after a successful write, inside the same
transaction); R2 (no schema change); R5 (tests above); R4 (no Manager+ fan-out, no tier, no UI).

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted: write-path table rows 1, 2, 4, 5 (the four device events above); call last after `writeAudit`, success path
  only; no member locks; actor exclusion via `write.ts`; entity `device_handoff` for transfer-waiting and
  return-confirmed (Rec. 1, OQ2).
- Rejected: payload with device label / expiry (Rec. 2, OQ4) — copy already exists, ticket excludes new UI; follow-up.
  Notifying on take-back (row 3, OQ3) — spec says "my return was confirmed by an Admin"; take-back is not a return
  request; follow-up if Ming wants it.
- Moved to SIM-093.6 (D127): rows 6-8 (Manager+ fan-out), role source (Rec. 3), OQ5/OQ6.

## Assumptions
- A1 Only the transfer **recipient** is notified; an owner whose device a Manager+ transfers away gets nothing (no spec
  event).
- A2 "Extension decided" = approve (`confirmHandoff` on an extension) or decline (`declineHandoff` on an extension).
  A cancel of any handoff and a decline of a transfer notify nobody.
- A3 A Manager+ who starts a return or extension on the owner's behalf: the owner gets nothing (no spec event); the
  Manager+ "waiting" notification is SIM-093.6.
- A4 Take-back (`takeBack`) notifies nobody (see Specialist input).
- A5 Hotspots: no other open ticket (IN_PROGRESS/REVIEW/DONE) edits these files; SIM-117 (DONE) is UI-only.
  SIM-093.6 (BACKLOG) will edit `handoffs.ts` (`startReturn`, `startExtension`), `build.ts`, their tests and
  `notifications.db.test.ts` after this merges; expect it to rebase on this ticket.

## Blocking questions
None (Q1 and Q2 answered by D127).

## Split proposal
Done per D127: this plan is slice 1 (~250 changed lines incl. tests). Slice 2 — `members.tier` snapshot and Manager+
fan-out (AC2, D126) — is SIM-093.6 (`work/tickets/SIM-093.6/ticket.md`), planned separately.
