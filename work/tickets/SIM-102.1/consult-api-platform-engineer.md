## SIM-102.1 consult: Web Push server half (read-only; I didn't read .env.example because the permission settings deny it)

### Findings
- **Chat POST path.** `/home/user/simap/src/app/api/rooms/[id]/chat/route.ts` runs `withAuth`, then `readJson`, then validation, then `postMessage(pool, scope, sub, access, id, body, now, mentions)`. It returns `{message: dto}` with 201.
  - `postMessage` in `src/server/chat/chat.ts` (lines 93-189) runs everything inside `inTx`. Mention validation (`invalid_mention`, 422) is already done, and `chat_message_mention` rows are inserted (SIM-101 is in place).
  - It returns only the `ChatMessageDto`. It does not return the room name, the author member id or the mentioned ids. `notifyRoom` runs inside the transaction (pg NOTIFY). That is transactional by design, so it is not a post-commit pattern to copy.
- **No post-commit side-effect precedent exists.** Every `notifyRoom` call sits inside a tx. Push has to be new code placed after `inTx` resolves.
- **Config pattern.** `src/server/drive/config.ts` is the template: `loadXConfig(env)` returns `{mode:"off"}` when all variables are unset (empty string counts as unset). It throws an error that names variables only when the set is partial or malformed. `src/server/drive/drive.ts` line 62 calls it with `process.env`. Start with `server-only`.
- **Error and auth conventions.**
  - Routes are `withAuth(handler, {tier:"user"})`.
  - Errors use `apiError(status, code)`. 503 `unavailable` is used when the pool is missing.
  - Own-member routes such as `/api/me/pixel-look` call a server function taking `(db, scope, sub)` and return a `Result` with `{ok, status, code}`. Copy that shape for the push routes.
  - A deactivated member is stopped by the auth wrapper (403 `member_deactivated`), before any side effect.
- **Deactivation paths.**
  - `deactivateLocked` in `src/server/members/manage.ts` (around line 499) does `update members set status='deactivated'`. `requestMemberRemoval` reuses it, and `markMemberRemoved` is a separate step.
  - It already calls `endPresenceForMember` in the same tx. That is the natural place for `delete from push_subscriptions where org_id=$1 and member_id=$2`.
- **Missing pieces.** There is no `web-push` dependency, no push table and no push route yet.

### Recommendations
1. **API contract.** All routes are under `/api/me/push/*`, `withAuth` with `tier:"user"`, `Cache-Control: no-store`.
   - `GET /api/me/push/key` returns `{ enabled: boolean, publicKey: string|null }`. It returns 200 even when push is off, so the client can hide the opt-in without treating it as an error. The public key is the only VAPID value ever sent to a client.
   - `PUT /api/me/push/subscription` (or POST) takes `{endpoint, keys:{p256dh, auth}, userAgent?}`.
     - Validator in `src/lib/validate/push.ts`: endpoint must be `https:`, at most 2048 characters and parseable as a URL. p256dh and auth must be base64url with length caps. The user-agent label is trimmed and capped at about 120 characters, and it is never trusted.
     - Upsert by endpoint (unique). Respond 200 or 201 with `{ok:true}` only.
     - If the endpoint already exists under a different member or org (shared browser, sign-in switch), the new caller takes it over: `on conflict (endpoint) do update set org_id, member_id, keys, ...`. Re-binding is the safe behaviour. It also needs to be atomic and must never leak the other row's data.
     - Cap subscriptions per member (e.g. 10). Past the cap, delete the oldest or answer 422 `too_many_subscriptions`.
   - `DELETE /api/me/push/subscription` takes `{endpoint}` in the body. It deletes `where org_id=$1 and member_id=<own> and endpoint=$2` and is idempotent (200 even if absent). A delete on another member's endpoint changes nothing, which keeps R6.
   - Push disabled: PUT answers 409 `push_disabled` (a domain refusal, never 401/403, R7). DELETE should still work when disabled, so stale rows can be cleared.
   - A caller with no member row (super-admin) gets 422 `not_allowed`, as chat POST does.
2. **VAPID env.** Add `src/server/push/config.ts` with `loadPushConfig(env)`, modelled on `loadDriveConfig`.
   - Variables: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Do not use `NEXT_PUBLIC_*`, so the key reaches the client only through the key endpoint.
   - All three unset gives `{mode:"off"}`. Partial or malformed gives a thrown error that names variables only.
   - Check the shapes: the subject must be `mailto:` or `https:`, and the keys must be base64url. The public key decodes to 65 bytes, and the private key to 32.
   - Risk: a thrown config error. Do not let it break chat POST. Catch it once, log it once, and treat it as off for sending. For the push routes, answer 503 or 409 `push_disabled`.
   - Add the names to `.env.example` without values. The edit is a High path, and the plan must say so. M-123 supplies the real keys and the outbound hosts.
3. **Sending after commit.**
   - Make `postMessage` return the extra data needed for the push, either as an internal side result or by splitting into `postMessageTx` plus a wrapper. Do not widen the public DTO.
   - The data needed is: room name, author member id and display name, mentioned member ids (distinct, minus the author), and the first ~80 code points of the body.
   - The route calls `sendMentionPushes(...)` only after `postMessage` returns ok. Do not `await` it for the response. Fire it with `void p.catch(log)`, or `after()` from `next/server` if the Next 16 standalone server supports it, which keeps the work alive after the response.
   - Inside the sender:
     - One query selects the subscriptions: `where org_id=$1 and member_id = any($2)`, joined to active members.
     - Send with `web-push` `sendNotification(sub, payload, {TTL: 3600 or less, urgency:"normal", timeout: ~5000, vapidDetails})`.
     - Bound concurrency (e.g. 5-10) and set an overall deadline.
     - Use `Promise.allSettled`. Cap the fan-out: at most 5 mentions times the per-member cap.
   - Never log the endpoint (it is a bearer-like capability URL) or the payload. Log only counts, status codes and a short member or subscription id.
   - Realistic limit: on a single instance, fire-and-forget can be lost on a restart. That is acceptable, because pushes are best-effort.
4. **Payload shape.** JSON, kept under about 1 KB: `{v:1, type:"chat_mention", org, roomId, roomName, messageId, sender, body, url}`.
   - The query that selects data for the push uses `org_id` from the verified scope (R6) for every table, not just the subscriptions.
   - The body is truncated by code point, with an ellipsis. Consider stripping or normalising newlines. The truncation must not split a surrogate pair or an emoji ZWJ sequence badly.
   - `url` is relative, e.g. the check-in route with the room and chat tab, and the exact route is for SIM-102.2 to define. Don't embed tokens.
   - The ticket lists the "org" field. Send the org id only if the service worker needs it to ignore a mismatch after an org switch. It is the recipient's own org, so there is no cross-org leak.
   - Suppression when the chat is visible is the service worker's job (SIM-102.2). The server always sends.
5. **Cleanup.**
   - On 404 or 410, `delete from push_subscriptions where org_id=$1 and id=$2`. Do it per subscription, with the id captured at select time.
   - Treat 401/403 from the push service (a VAPID mismatch) and 413 as logged failures. Do not delete the subscription for those. For 5xx and timeouts, keep it and don't retry.
   - Delete on deactivation and on removal in the same tx as `deactivateLocked`. Also give `push_subscriptions.member_id` an `on delete cascade` foreign key to `members`, so a hard delete is covered. Check how `markMemberRemoved` removes the row.
   - Reactivation does not restore subscriptions. The member opts in again.
6. **Migration (R2, forward-only).**
   - Columns: `id`, `org_id`, `member_id` (foreign key), `endpoint text not null unique`, `p256dh`, `auth`, `user_agent`, `created_at`, `last_success_at`.
   - Index on `(org_id, member_id)`.
   - Unique on endpoint alone, since an endpoint is globally unique.
   - Update `schema:check`, add a DB test, and keep the new table in the org-table scoping checks.
7. **Tests.**
   - Unit: config on/off/partial/malformed, payload truncation, recipient selection (author excluded, duplicates collapsed).
   - Sender with a mocked `web-push`: 410 deletes, 500 keeps, a timeout never rejects.
   - Route tests for the 409 when disabled, validation, and the `withAuth` mark.
   - DB tests for upsert takeover, cross-org isolation, deactivation cleanup and the cap.

### Risks
- The `web-push` library keeps work running after the response. If the sender is not fire-and-forget and bounded, a slow push service delays the 201 and risks a duplicate post, because `apiFetch` re-sends on a 401/403.
- Subscription endpoint takeover on upsert: if it is not atomic or checked, one member could hijack or erase another's subscription.
- SSRF-like risk: the server posts to a client-supplied URL. Require https, and consider an allow-list of push-service hosts (FCM, Mozilla autopush, Apple web.push.apple.com, Windows WNS), or at least reject private and IP hosts. M-123 must list the outbound hosts anyway.
- If config throws in an unguarded place, chat could break when VAPID is partly set.
- Logging the endpoint or payload leaks capability URLs and message content.
- Mentioned members who are not in the room's audience: the room is org-wide (D100), so there is no leak, but check that a disabled room produces no push (postMessage already refuses it).
- Large fan-out is bounded to 5 mentions, but keep the cap on subscriptions per member.

### Open questions
- Should push-service hosts be allow-listed, or only restricted to https? (This feeds the M-123 outbound host list.)
- Per-member subscription cap: 10, and what happens on the 11th, evict the oldest or refuse?
- Does the plan put the sender behind `after()`, or a plain detached promise?
- Should `last_success_at` be updated on every success (a write per push), or only when older than a day?
- Is the user agent label stored server-side at all (spec PRE-08 doesn't need it)? Dropping it reduces PII.
- Does the payload include `org`? It is in the ticket, but the service worker may not need it.
- Should DELETE also be allowed for a deactivated member? The auth wrapper blocks them anyway, so deactivation cleanup is the only path.

Files read: /home/user/simap/work/tickets/SIM-102.1/ticket.md, /home/user/simap/src/app/api/rooms/[id]/chat/route.ts, /home/user/simap/src/server/chat/chat.ts, /home/user/simap/src/server/drive/config.ts, /home/user/simap/src/server/http/with-auth.ts, /home/user/simap/src/app/api/me/pixel-look/route.ts, /home/user/simap/src/server/members/manage.ts, /home/user/simap/docs/spec-v1.md (lines 939-1010).
