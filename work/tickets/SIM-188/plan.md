Status: READY

# Plan: SIM-188, notify the claimant when their mission claim is approved or rejected

## Scope summary
- `docs/spec-v1.md:1271-1273` (NTF-01 rules) says: "**Points (PTS, OQ-142):** while points are on, a member is notified when a Manager+ grants or reverses their points (PTS-03), when their mission claim is approved or rejected (PTS-06) and when they receive kudos (PTS-07); each links to My Portal → Points. Auto-rule credits (PTS-04), new missions and new claims notify nobody."
- `docs/spec-v1.md:2895` (OQ-142, answered by D167) says: "Default: NTF-01 for a manual grant or reversal, a mission claim decision and kudos received; none for auto credits, new missions or new claims".
- Ming, batch 2026-12-09-2 Q1 (2026-12-10): add notify-on-decision in a follow-up ticket right after SIM-170. The ticket follows the SIM-146 pattern for `points_granted` / `points_reversed`.
- SIM-169 and SIM-170 are MERGED (`work/backlog.md:341-342`).

The plan-approval gate needs three decisions from Ming: the entity choice, whether the note is shown, and the link target. Each has a default; see `## Decisions for Ming`. The plan is written for the defaults. If Ming picks a non-default, only the steps marked "(D-x alt)" change.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Approving a claim writes exactly one notification of the approved kind to the claimant. Rejecting writes one of the rejected kind. The decider is never notified about their own action. | `missions-api.db.test.ts › mission claim notifications › approve writes one mission_claim_approved row per decided claim to the claimant` and `› reject writes one mission_claim_rejected row with the note excerpt` and `› an Admin rejecting their own claim writes no notification` |
| 2 | A replay and a skipped claim write no notification. The notification is written in the same transaction as the decision. | `› a replayed decide writes no second notification`, `› skipped claims (not_found, not_pending, own_claim, member_not_assignable, over_budget) write none`, `› a decide that throws after the notification write leaves no notification row` (rollback) |
| 3 | The bell shows clear English text for both kinds, with copy in `src/ui/copy/`. The approve text includes the points amount. Both link to My Portal → Points. | `notifications-state.test.ts › mission claim notifications (SIM-188) › link to /portal?tab=points; text with mission, amount, note` and `› fallback text without mission/amount/note`. The existing `every kind has text` loop (line 100-103) also covers the new kinds. Manual check in `pnpm dev`. |
| 4 | Notifications are org-scoped (R6). Beyond the mission title and the amount they carry ids only. Nothing is written while points are off. | `› points off: decide refused and no notification` (a claim is created while points are on, then points are turned off). `› another org's claim id is skipped and its claimant gets nothing` (R6). `notifications.test.ts › missionClaimDecided` checks the exact payload keys `{mission, amount?, excerpt?}` (`excerpt` is D-2). |
| 5 | The migration is expand-only and `pnpm schema:check` passes. `test:db` covers both kinds, replay and skip. | Reviewer reads the migration header (superset only, no data change). `pnpm schema:check` new section 37 is green. `pnpm test:db` is green in CI. `notifications.test.ts › kinds and entity types equal the lists in the latest migration's checks` |

## Ming verification after merge
None. Every criterion can be checked locally. Optionally, after deploy, approve and reject one claim in a test org and look at the claimant's bell.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261210150000_mission_claim_notifications.sql` (new) | Drop and re-add `notifications_kind_check` with the 15 current kinds plus `mission_claim_approved` and `mission_claim_rejected`. Pattern copied from `20261209130000_points_notifications.sql:8-16`. (D-1 alt: also drop and re-add `notifications_entity_type_check` with `mission_claim`.) | AC 5; the DB refuses unknown kinds | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Add an entry after the SIM-183 entry (line 295-306) in the form of the SIM-146 entry (258-264), with an expand-only note and a rollback note | Migration docs convention | No |
| `scripts/schema-check.mjs` | New section `// 37 mission claim notifications (SIM-188)` inside the same block, after section 36 (ends at line 4023) and before `// extras` (4025). Uses the `ntfIns` helper (line 1982-1991). | AC 5 | No |
| `src/lib/notifications/types.ts` | Add the 2 kinds to `NOTIFICATION_KINDS` (line 2-18). Add `mission?: string` to `NotificationPayload` (49-60). Extend the comments on `amount` and `excerpt`. (D-1 alt: `mission_claim` in `NOTIFICATION_ENTITY_TYPES`, 21-28.) | Kinds and payload type | No |
| `src/lib/notifications/build.ts` | New builder `missionClaimDecided` after `pointsReversed` (line 173-186). Whitelist `mission` in `toNotificationDto` (232-262). | Builder; the DTO strips unknown keys (line 231) | No |
| `src/server/points/missions.ts` | `decideClaims` (528-670) collects one event per claim actually decided and calls `writeNotifications` once after the loop. Add an import. Rewrite the docblock sentence "No notification (OQ-142)" (lines 525-526). | AC 1, 2, 4 | No |
| `src/ui/copy/notifications.ts` | Two `kinds` entries after `points_reversed` (line 70-71). The `satisfies Record<NotificationKind, …>` at line 72 makes these required. | AC 3, D36 | No |
| `src/ui/notifications/notifications-state.ts` | Add both kinds to the `points_granted` / `points_reversed` case (line 45-47) → `"/portal?tab=points"`. (D-3 alt: return `"/missions"`.) | AC 3 | No |
| `src/lib/notifications/notifications.test.ts` | Builder and DTO tests. Repoint the migration-list test (line 334-342) at the new migration for the kind list. | R5; that test would fail otherwise (see Approach step 2) | No |
| `src/ui/notifications/notifications-state.test.ts` | New describe after line 299 | R5, AC 3 | No |
| `src/server/points/missions-api.db.test.ts` | New `describe("mission claim notifications (SIM-188)")` after the `decide` describe (ends at line 575). Reuses `setup`, `mk`, `member`, `claimBy`, `decide`, `count`. | R5, AC 1, 2, 4, 5 | No |

`src/server/notifications/write.ts`, the decide route (`src/app/api/missions/[id]/claims/decide/route.ts`) and the whole Web Push code are **not** touched.

## Data model / migration
- `notifications.kind` is `text` with CHECK `notifications_kind_check` (`20261203150000_notifications.sql:12`, last widened in `20261209130000:9-16`). The new migration does this:
  ```sql
  -- SIM-188 (PTS-06, NTF-01, OQ-142/D167): bell notifications for a mission claim decision. Entity = the claim
  -- (entity type `points`, entity_id = mission_claims.id); payload {mission, amount (approve only), excerpt (note, optional)}.
  -- Expand-only: the kind check accepts a superset of the previous values, and the previous image never writes the new
  -- kinds (it shows an unknown kind as a text-only row, see notifications-state.ts notificationText/notificationHref defaults).
  set local lock_timeout = '5s';
  alter table notifications drop constraint notifications_kind_check;
  alter table notifications add constraint notifications_kind_check check (kind in (
    'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
    'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
    'work_seat_request', 'work_device_return', 'work_device_extension',
    'device_import_assigned',
    'chat_mention',
    'points_granted', 'points_reversed',
    'mission_claim_approved', 'mission_claim_rejected'));
  ```
- No new columns, indexes or data changes. The entity-type check is unchanged under the D-1 default.
- **D-1 alt (`mission_claim` entity type):** also drop and re-add `notifications_entity_type_check` with `('seat', 'seat_request', 'device', 'device_handoff', 'room', 'points', 'mission_claim')`, as in `20261209130000:17-19`.
- Payload size: `notifications_payload_check` is a jsonb object ≤ 1024 bytes (`20261203150000:24-25`). The mission title is ≤ 100 chars (DB check, `MISSION_TITLE_MAX = 100` in `src/lib/points/missions.ts:4`), so at most about 400 bytes. The note passes through `excerpt()`, which gives ≤ 80 code points, so at most about 320 bytes. The amount is ≤ 1000. The worst case is about 760 bytes plus jsonb overhead, which is under 1024. The title is stored whole (no truncation; already bounded).
- Downgrade: forward-only (R2). A later migration can narrow the check, but only after deleting rows of the two kinds. Rolling the image back needs nothing, because the old image renders `notificationsCopy.unknown` with no link.

## API contract
No endpoint change. `POST /api/missions/[id]/claims/decide` keeps the same request and response. The new behaviour is only a side effect inside the same transaction. No new 401/403 path, so R7 is untouched. `GET /api/notifications` DTOs may now carry `kind: "mission_claim_approved" | "mission_claim_rejected"` with payload keys `mission`, `amount` and `excerpt`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/notifications/notifications.test.ts › mission claim notifications (SIM-188) › missionClaimDecided approved: kind, entity (points, claim id), payload {mission, amount, excerpt}` | Builder shape, AC 4 (ids only plus title and amount) |
| `… › rejected: no amount; note null → no excerpt key; whitespace-only collapsing as excerpt()` | Builder branches |
| `… › 4-byte characters: 100-char title of emoji plus 200-char emoji note stays ≤ 1024 bytes as JSON and the excerpt ends in …` | Payload cap (risk from the DB consult) |
| `… › toNotificationDto keeps a string mission, drops a non-string mission` | DTO whitelist (risk from the API consult) |
| `… › kinds and entity types equal the lists in the latest migration's checks` (rewrite of line 334-342) | Kind list stays in sync with the DB |
| `src/ui/notifications/notifications-state.test.ts › mission claim notifications (SIM-188) › both kinds link to /portal?tab=points` | AC 3 link |
| `… › text with mission, amount and note` | Exact strings (see Approach step 4) |
| `… › fallback text without mission / amount / note` | Old or degraded payloads |
| `src/server/points/missions-api.db.test.ts › mission claim notifications (SIM-188) › approve writes one mission_claim_approved row per decided claim to the claimant` | 3 claims → 3 rows, each `member_id` = claimant, entity `points` / claim id, payload `{mission:"Survey", amount:10, excerpt:"Thanks"}`, none for the decider |
| `… › reject writes one mission_claim_rejected row with the note excerpt` | Reject kind, no `amount` |
| `… › a replayed decide writes no second notification` | Same ids decided twice → count unchanged (AC 2) |
| `… › skipped claims write none` | not_found, not_pending (decided earlier, with the count checked before and after), own_claim, member_not_assignable (deactivated), over_budget (uses `spend`) |
| `… › an Admin rejecting their own claim writes no notification` | Actor filter (`write.ts:53`); the claim is `done` but there are 0 rows (AC 1) |
| `… › points off: decide refused and no notification` | Claim made while on, then `update points_settings set enabled=false` → 409 `points_off`, 0 rows (AC 4) |
| `… › another org's claim id is skipped and its claimant gets nothing` | R6: 0 rows in org T, and rows in S only for S's claimant |
| `… › a decide that throws after the notification write leaves no notification row` | Same transaction (AC 2). Pass `decideClaims` a `TxPool` wrapper whose checked-out client throws on the query containing `pg_notify` (the `signalMembers` call, the last statement after the notification insert, `write.ts:76`). Expect the call to reject. Then assert 0 notification rows, the claim still `pending`, and no ledger or audit row. If wrapping `TxPool` is impractical, record why in impl-log and use the closest equivalent. |
| `scripts/schema-check.mjs › 37 mission_claim_approved and mission_claim_rejected with entity type points accepted` | AC 5 |
| `… › 37 every previous kind (including points_granted, points_reversed) and entity type (including points) still accepted` | Expand-only |
| `… › 37 unknown kind refused (23514 notifications_kind_check)` with `mission_claim_other` | Check still narrow. (D-1 alt: also `mission_claim` accepted and `mission_claim_x` refused with `notifications_entity_type_check`.) |

## Approach
1. **Migration (R2).** Create `db/migrations/20261210150000_mission_claim_notifications.sql` as above. Re-check that its timestamp is later than every file in `db/migrations/` at rebase time (the latest now is `20261210120000`). Add the README entry.
2. **Types and builder (pure lib, R1).**
   - `types.ts`: add the kinds and `mission?: string` ("mission_claim_*: the mission title as decided"). Widen the `amount` comment to include `mission_claim_approved` and the `excerpt` comment to include the decision note.
   - `build.ts`: add
     `missionClaimDecided(memberId, claimId, decision: "approved" | "rejected", ref: { mission: string; amount: number; note: string | null }): NotificationEvent`,
     modelled on `requestDecided` (line 20-34). Payload: `{ mission }`, plus `amount` only when approved, plus `excerpt: excerpt(note)` only when the note is non-null and non-empty after `excerpt` (D-2).
   - `toNotificationDto`: add `if (typeof p.mission === "string") payload.mission = p.mission;`.
   - In `notifications.test.ts`, line 335 now reads the new migration for `notifications_kind_check`. The entity-type list stays read from `20261209130000_points_notifications.sql` under the D-1 default, because the new file does not re-list it. Use a small helper that takes the last migration file that contains each constraint name, so the next ticket does not have to edit the test again.
3. **Writer in `decideClaims` (R6, R7).**
   - Import `writeNotifications` from `@/server/notifications/write` and `missionClaimDecided` from `@/lib/notifications/build`. Server → server/lib is allowed under R1.
   - Before the loop, add `const events: NotificationEvent[] = [];`.
   - After `writeAudit` (line 651-665) and before `report.done.push(... replay: false)` (line 666), push `missionClaimDecided(k.member_id, claimId, target, { mission: mission.title, amount: mission.reward_points, note: input.note })`. This is the only branch reached by a claim that really changed state. Replay (591-600) and every skip `continue` earlier.
   - After the loop, before `report.remaining = remaining` (668), call `await writeNotifications(c, scope, ctx.sub, events)` once. That gives one insert, one cleanup and one `pg_notify` per recipient for up to 100 deduped claims (`validate/missions.ts:173`). It matches "call last inside the domain write's transaction (after the audit rows)" (`write.ts:29`).
   - R6: `writeNotifications` joins `members` on the scope org (`write.ts:52`). The claims were already read with `k.org_id = $1` (missions.ts:567).
   - Points off: the transaction has already returned `POINTS_OFF` at line 539, before anything else, so no notification is written.
   - The decider: rows where the recipient's `sub` equals `ctx.sub` are dropped (`write.ts:53`).
   - Lock order is unchanged: the notification write takes no member, room or seat lock (`write.ts:33-34`).
   - Update the docblock at 521-527: replace "No notification (OQ-142)." with "Each claim actually decided (not a replay or skip) notifies its claimant once (NTF-01, OQ-142), written last in the same transaction; the decider is never notified."
4. **Bell copy (D36).** In `src/ui/copy/notifications.ts`, with `m = p.mission ? \`your claim for "${p.mission}"\` : "your mission claim"` and the note suffix `p.excerpt ? \` Note: "${p.excerpt}"\` : ""`:
   - `mission_claim_approved`: `Your claim for "Survey" was approved: you received 10 points.` Without an amount it reads `… was approved.` Without a mission it reads `Your mission claim was approved…`. The note suffix is appended.
   - `mission_claim_rejected`: `Your claim for "Survey" was rejected.` plus the note suffix.

   Capitalize the first letter. The implementer may refine the wording, but the tests pin the final strings. The text renders as React text, so it is escaped.
5. **Link.** Add both kinds to the existing points case in `notificationHref` → `"/portal?tab=points"` (the spec says My Portal → Points).
6. **schema-check section 37** as listed in Tests. Before numbering it, re-check the tail of the file, because SIM-185 is in planning and might add a section.
7. Run `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`, plus `pnpm schema:check` and `pnpm test:db` against a local DB (`compose.dev.yml`).

### Web Push trace (requested; the consultant flagged a lock-screen risk for the note)
New notification kinds do **not** reach Web Push, so the note cannot appear on a lock screen:
- Web Push is only sent by `sendMentionPushes` (`src/server/push/send.ts:58`), which is called only from the chat route (`src/app/api/rooms/[id]/chat/route.ts:9,65`). It builds its own payload with `buildMentionPayload` (`src/lib/push/payload.ts:39-50`) from the chat message, not from bell text or the `notifications` row.
- The service worker shows a notification only for `data.type === "chat_mention"` (`public/sw.js:34`).
- `writeNotifications` → `signalMembers` sends only a `pg_notify` with "ids and kind only" (`src/server/notifications/write.ts:9,23`, D93) to the in-app SSE stream. The open app then fetches the bell list with the member's own token.
- So the note is shown only inside the claimant's own bell in the app. It is already visible to them on My claims. The ticket's Out of scope ("Web Push wording changes beyond what the existing NTF-01 pipeline already does") holds with no extra wiring. If a future ticket adds push for bell kinds, it must decide on the note then. That is a follow-up note, not part of this ticket.

## Specialist input used
- consult-database-optimizer:
  - Adopted: the migration pattern and header wording; schema-check section modelled on 34, including the points kinds in "previous still accepted"; one batched `writeNotifications` after the loop; placement only in the `replay:false` branch; the replay, skip, self-reject, points-off, R6 and rollback test list; the payload cap check with 4-byte characters.
  - Adjusted: no title truncation, because the DB bounds the title to 100 chars and the payload stays < 1024 bytes. Instead, a unit test proves the bound.
  - Answered the open item "trace Web Push": see above, no exposure.
- consult-api-platform-engineer:
  - Adopted: kind names `mission_claim_approved` / `mission_claim_rejected`; the claim id as entity for both kinds; the single `missionClaimDecided` builder in the `requestDecided` style; the `toNotificationDto` whitelist for `mission`; reusing the `excerpt` key; link `/portal?tab=points`; no route change (R7).
  - Rejected: one `writeNotifications` call per claim inside the loop. The batched call is equally correct and cheaper for up to 100 claims.
  - The `reward_points = 0` concern is void: the DB requires a reward of 1-1000 (`db/migrations/README.md:277`).
- Found while planning and not in either consult: `notifications.test.ts:334-342` pins `NOTIFICATION_KINDS` to the SIM-146 migration file and would fail once the kinds are added, so it is in the file list.

## Assumptions
- `writeNotifications` filters with `m.sub <> $2` (`write.ts:53`). A claimant whose `members.sub` is null would get no row, because `null <> x` is not true. This applies to every existing kind (SIM-146 included), and such a member cannot sign in to see a bell. It is out of scope; mention it as a follow-up only if the reviewer disagrees.
- Snapshot semantics: the payload keeps the mission title as it was at decision time. A later edit of the title does not change old notifications, which is the same as seat or room names in other kinds.
- A rejected claim of a deactivated member (allowed, missions.ts:610-617 applies to approve only) still writes a row. Their bell is unreachable while they are deactivated and the row expires after 30 days. No special case is needed.
- Hotspots:
  - `db/migrations/README.md` and `scripts/schema-check.mjs` may also be edited by SIM-185 (PLANNING, music lounge upload) or SIM-184 (IN_PROGRESS). Expect a rebase on those two files and re-check the migration timestamp order and the section number.
  - `src/server/points/missions.ts`, `src/lib/notifications/*` and `src/ui/copy/notifications.ts` are not touched by any other open ticket on the board. SIM-171 (kudos, BACKLOG) will touch the notification kind files later.
- Expected diff size is about 250 lines (most of it tests and the schema check), so it fits one cycle.

## Decisions for Ming (plan-approval gate)
These are not blocking, because each has a default and the plan is written for the defaults. Ming confirms them, or picks the alternative, when approving the plan.
- **D-1 Entity of the notification.** Default: entity type `points` with `entity_id = mission_claims.id` for both kinds. This needs no entity-type change, and the link target is the same. Alternative: a new `mission_claim` entity type, which is precise but costs one extra constraint swap plus lines in types.ts and schema-check. A third option, the ledger row id for approve, is not offered because a rejected claim has no ledger row.
- **D-2 Show the decision note.** Default: yes, for both approve and reject, when a note was given. It is cut to 80 code points with the existing `excerpt()` and shown as ` Note: "…"`. Web Push is not involved (see the trace), so the note never reaches a lock screen, and the claimant can already read it on My claims. Alternatives: show it only on reject, or never.
- **D-3 Link target.** Default: My Portal → Points (`/portal?tab=points`), as the spec line 1273 says and as the existing points kinds do. Alternative: the Missions page (`/missions`), where the claimant sees the claim itself. Choosing it would put it out of line with the spec, so the spec line would need a D-entry.
- **D-4 (minor) Payload names the mission by title, not id.** Default: title only, which keeps the payload "ids only beyond the title and amount" (AC 4). Alternative: also store `missionId` for a future deep link.

## Blocking questions
None.

## Split proposal
None.
