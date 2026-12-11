## Findings

**Decide route and service**
- The route `/home/user/simap-wt188/src/app/api/missions/[id]/claims/decide/route.ts:12-38` is wrapped in `withAuth(..., { tier: "manager" })`. The wrapper handles 401/403 before `decideClaims` runs, so R7 is already met. The route needs no change.
- `decideClaims` is at `src/server/points/missions.ts:528-670` and runs in one `withTx`.
  - Its docblock (lines 521-527) says "No notification (OQ-142)". SIM-188 must update this.
  - It returns `POINTS_OFF` at line 539 before any write. A notification written inside the same tx therefore is never written while points are off.
  - `mission.title` and `reward_points` are already loaded (lines 540-549). `k.member_id` is available per claim (line 554-570).
  - The three outcomes differ as follows:
    - Replay: lines 591-600 push `done` with `replay:true` and `continue`.
    - Skip: lines 587-621 and 630-633 push `skipped`.
    - Real decision: the `update ... where status='pending' returning id` at 623-629 succeeds, then the audit row is written at 651-665, then `done` with `replay:false` at line 666.
  - Add the notification between the audit write (651-665) and the `report.done.push` at 666. That placement matches the "call last, after audit" rule in the `writeNotifications` docblock (`src/server/notifications/write.ts:28-34`).
  - Writing in the loop gives one notification per claim. Batch collection and a single call after the loop would also work and would send fewer `pg_notify` calls, but one call per claim is simplest and still correct.
- The decider is dropped automatically. `writeNotifications` (write.ts:47-54) filters `m.sub <> actorSub` and joins `members` on `org_id` (R6). Pass `ctx.sub` as the actor.
  - A Manager or Admin can reject their own claim, because the `own_claim` guard (missions.ts:605-609) only applies when approving. In that case the notification is dropped silently. That is what the AC wants.
- There is no gap on a replayed approve or reject. Replays `continue` before the write, so they write nothing.

**Existing kinds and shape**
- Kinds are listed in `src/lib/notifications/types.ts:2-18`. The last two are `points_granted` and `points_reversed`. Entity types are at lines 21-28, and `points` already exists.
- The payload type is at types.ts:49-60. It has `amount`, `excerpt` (chat only) and `room`, but no mission title field.
- `toNotificationDto` (build.ts:232-262) whitelists payload keys. A new key such as `mission` must be added there, or it will be stripped before reaching the client. `excerpt` is already whitelisted as any string. `amount` must be a positive safe integer.
- Builders `pointsGranted` and `pointsReversed` are at build.ts:158-186. They use entity type `points` and the ledger row id as `entityId`, with payload `{amount}`.
  - They are written in `src/server/points/grants.ts:180` and `reversals.ts:87` via `writeNotifications(c, scope, ctx.sub, [...])`.
- The DB check constraint is in `db/migrations/20261209130000_points_notifications.sql:9-19`. It was a plain drop and add of `notifications_kind_check` and `notifications_entity_type_check`, with a `set local lock_timeout = '5s'`. Use the same pattern for SIM-188.
  - The migration README entry is at `db/migrations/README.md:258-264`. Add a similar entry.
  - `scripts/schema-check.mjs:3725-3728` has the check for the existing points kinds (step "34"). Extend it for the two new kinds.
- Bell text is `src/ui/copy/notifications.ts:69-71`. The map is `satisfies Record<NotificationKind, ...>`, so adding a kind without copy fails typecheck.
- Bell link is `src/ui/notifications/notifications-state.ts:45-47`. Both points kinds return `"/portal?tab=points"`. Without a `case`, a new kind falls to `default: null` (text only). Add both kinds to that case.
- Push: `src/lib/push/payload.ts` handles only `chat_mention`. Nothing needed, and the ticket scope says no Web Push wording changes.
- Text-only fallback for an unknown kind in the previous image is documented in the migration header (lines 3-4), so expand-only holds.

**Gate-off**
- Everything sits after the `settings.enabled` check at missions.ts:538-539. No extra guard is needed. A test should call decide with points off and assert 0 notification rows (the call already returns `POINTS_OFF`).

## Recommendations

1. Kinds: `mission_claim_approved` and `mission_claim_rejected`. Add them to `NOTIFICATION_KINDS`, and to the `notifications_kind_check` in a new migration `db/migrations/<ts>_mission_claim_notifications.sql`. Use a timestamp after `20261209140000`. Re-list the full set, plus the two new kinds (AC 5).
2. Entity: reuse entity type `points` and avoid a new entity type. Use the claim id as `entityId` (a unique uuid per decision, and the approved ledger row has `ref` = claim id). The ticket allows "any entity type the builder needs"; none is needed, so the migration only widens the kind check. If the plan prefers a ledger-row entity for approve, `ledgerEntryId` is available, but then reject has no ledger row. Using the claim id for both is more consistent.
3. Payload (carries "ids only beyond the mission title and amount", AC 4):
   - Approve: `{ mission: <title>, amount: <reward_points>, excerpt?: <note> }`.
   - Reject: `{ mission: <title>, excerpt?: <note> }`.
   - Add `mission?: string` to `NotificationPayload`, and add a whitelist branch in `toNotificationDto`. Truncate the title with a limit similar to `SENDER_MAX = 80` (build.ts:188).
   - The title is member-visible data that the claimant can already see on the Missions page. A copy of it is a snapshot that survives later edits, which is fine.
4. Decision note: show it, truncated with the existing `excerpt()` from `@/lib/push/payload` (80 code points, grapheme-safe, whitespace-collapsed). The note is free text up to 200 chars (`REASON_MAX`, `src/lib/validate/points.ts:18`) and is already normalized and control-char checked by `pointsReason`. It is the useful part on a rejection. Reuse the `excerpt` key, which `toNotificationDto` already whitelists. Copy sketch:
   - `You earned 20 points for "Title".` / `Your claim for "Title" was approved: 20 points.` plus a note suffix.
   - `Your claim for "Title" was rejected.` plus a note suffix: `Note: "..."`.
   - Both stay in `src/ui/copy/notifications.ts`.
5. Link: both kinds map to `"/portal?tab=points"` in `notificationHref` (spec line 1273, same as the existing points kinds). Do not link to the Missions page unless Ming agrees.
6. Builder: one function `missionClaimDecided(memberId, claimId, decision, {mission, amount?, note?})` in build.ts, in the style of `requestDecided` (build.ts:20-34), which picks the kind from `"approved" | "rejected"`.
7. Write in `decideClaims` after the audit (line 665), before `report.done.push`:
   `await writeNotifications(c, scope, ctx.sub, [missionClaimDecided(k.member_id, claimId, target, ...)])`.
   Import `@/server/notifications/write` as in grants.ts:5. Update the docblock "No notification (OQ-142)" at line 526.
8. Tests (R5):
   - Unit: builder and `toNotificationDto` (including the new `mission` key and the note excerpt), `notificationText`, and `notificationHref` in `src/lib/notifications/notifications.test.ts` and `src/ui/notifications/notifications-state.test.ts`. Both already mention the points kinds.
   - DB: in the existing missions DB test file. Cover approve (1 row, amount), reject (1 row, note), replay and skip (0 rows), the decider rejecting their own claim (0 rows), points off (refused, 0 rows), a cross-org claimant (R6), and rollback (a failed decide leaves no row).
   - `scripts/schema-check.mjs`: accept the new kinds with entity type `points`.

## Risks

- R7: the write is inside the same tx and runs after the `withAuth` check, so no late 401/403 can happen. Do not add a new 403 in the notification path.
- If `toNotificationDto` is not extended, `mission` is silently dropped and the bell shows a generic sentence. Cover this with a unit test.
- A rollback of the image: an old image sees the new kind as an unknown kind and renders `You have a new notification.` (`notificationsCopy.unknown`). That is acceptable and documented for SIM-146.
- Notes are manager-entered free text and are shown to the claimant. The note was already visible on "My claims", so this adds no new exposure. Rendering must stay as text (React escapes it).
- The `notifications` table is the hot path for `writeNotifications` (cleanup delete for recipients). A bulk approve of up to the allowed claim count does one insert and one cleanup per claim. This is bounded by the claimIds limit. Collecting events and writing once after the loop would reduce it, at the cost of a slightly less local diff.
- Payload `amount` must be > 0. A mission with `reward_points = 0`, if the validator allows it, would produce an approve notification with no amount, and the text falls back. Check the mission validator for the minimum reward.

## Open questions

1. Entity: use the claim id for both kinds (recommended), or the ledger row id for approve? Needs a plan decision.
2. Show the note? The ticket default is yes, truncated (80-code-point `excerpt`). Is that agreed, or should only the rejection show it?
3. Should the notification also appear when the claimant is the decider on a reject? The ticket says never, and `writeNotifications` already enforces it.
4. Should the text name the mission title (a new `mission` payload key)? The ticket says "mission title or id". Recommendation: the title, truncated to 80, and no mission id, so the payload has no ids beyond the entity. Does Ming want the mission id for a future deep link?
5. Should a Manager who is not the actor but is the mission creator be told? The spec says no, so out of scope.
