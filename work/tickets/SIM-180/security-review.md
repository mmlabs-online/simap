# SIM-180 security review

## Attempt 1

## Security review: SIM-180, attempt 1 (read-only)

**Verdict: PASS. I found no blockers and nothing that should be fixed before merge.** Only notes are listed below.

I had no Bash in this run, so I did not run `git diff` or the checks. I read each file listed in `/home/user/simap-wt180/work/tickets/SIM-180/impl-log.md` directly, plus the auth-gate code around it. The check results in the impl-log are as reported there; I did not see them myself.

### Findings

**Announcement rendering (admin text shown to every member): clean**
- 🟢 `/home/user/simap-wt180/src/ui/announcements/AnnouncementBody.tsx:3-55`: the body renders as React text nodes (`<span>{p.text}</span>`, `<p>`, `<ul>/<li>`) and `<a>` only. There is no `dangerouslySetInnerHTML` and no `innerHTML` anywhere in `src/ui/announcements/**`, `src/ui/shell/AnnouncementBanner*`, `src/lib/announcements/**` or the AppShell/HelpFab files (I searched for both).
- 🟢 Links at `AnnouncementBody.tsx:7-13` have `target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"`.
- 🟢 `/home/user/simap-wt180/src/lib/announcements/format-body.ts:10,27-34,46-53`: a link is only made when two things hold:
  - the text starts with a literal lower-case `https://`;
  - `new URL()` returns `protocol === "https:"` with a non-empty hostname.

  Because the scheme prefix is fixed, `javascript:`, `data:` and `HTTPS://` can never become links. These cases are tested at `format-body.test.ts:33,62-64`.
- 🟢 The `href` is the matched text itself, so the address shown is the one that opens.
- 🟢 The title, version chip and chip `title=` attribute (`AnnouncementBanner.tsx:66-75`, `WhatsNewDialog.tsx:60-71`) are all rendered as escaped React text. `AnnouncementBanner.test.tsx:61-65` checks that `<script>` comes out escaped.
- 💭 `format-body.ts:10`: the URL pattern allows `\` and `@` inside the link. Example: `https://evil.example\@good.example` opens evil.example, because the URL parser reads `\` as `/` in https URLs. The visible text starts with the real host, and only admins can write announcements, so this is a note, not a fix.
- 💭 The formatter relies on SIM-179.1 rejecting invisible format characters such as bidi overrides (`\p{Cf}`) when an admin publishes (plan, Assumptions). If that server check is ever loosened, link text and the address it opens could look different. Keep the server check.

**BroadcastChannel (cross-tab messages): clean**
- 🟢 `/home/user/simap-wt180/src/ui/announcements/announcement-channel.ts:7-9,22-36`: messages carry only `v`, `type`, `accountId`, `orgId`, `at`, and `id` for `closed`. They contain no token and no announcement text.
- 🟢 The parser:
  - checks the version and the message type;
  - requires `accountId` to be a UUID or `"dev"`, `orgId` to be a UUID (lower-cased), and `id` to be a canonical UUID;
  - only accepts messages stamped from 10 s in the past to 5 s in the future;
  - returns a fresh object, so unknown fields are dropped.

  It uses a separate channel name (`simap.announcements`) from the one that carries tokens (`authChannel`).
- 🟢 `/home/user/simap-wt180/src/ui/announcements/announcement-sync.ts:77`: a tab ignores any message whose `accountId` or `orgId` is not its own.
  - When `accountId` is `null`, the tab posts nothing (`:96,99`) and every message is ignored, because a parsed `accountId` is always a string.
  - `orgId` matches reliably: `readMeResult` lower-cases the org (`/home/user/simap-wt180/src/lib/identity/flow.ts:165-166`) and the parser lower-cases the message's org.
- 🟢 BroadcastChannel only reaches pages from the same origin, so a forged message already needs a cross-site scripting (XSS) hole in simap. The worst such a message can do is hide a banner or trigger a re-read of `/api/me`.
- 💭 A same-origin tab sending many `changed` messages would cause one `/api/me` read per message (`announcement-sync.ts:79` → `refresh()`, which skips the 5-minute throttle). This needs code already running on our origin, so it is low risk. A short debounce on `refresh()` would be a possible later change, not needed now.
- 🟢 State cannot leak across accounts or orgs. `AnnouncementsProvider` sits inside `AppShell`, which is a child of the gate's `<Fragment key={generation}>` (`/home/user/simap-wt180/src/ui/auth/AuthGate.tsx:633`, `/home/user/simap-wt180/src/ui/auth/DevGate.tsx:197`). Switching account or org changes the generation, which remounts the provider, so the previous account's `current` and `closedIds` are discarded. Nothing is written to `localStorage`, `sessionStorage` or IndexedDB (I searched).

**/api/me parsing in the auth gates (sign-in must not break): clean**
- 🟢 `/home/user/simap-wt180/src/lib/announcements/member-state.ts:5-32`:
  - `readAnnouncementField` cannot throw: it uses `in`, typeof checks and `isCanonicalUuid`, which checks the type first.
  - A malformed value returns `undefined`, so the field is simply left out.
- 🟢 `flow.ts:158,171` and `:104` add the field only when it is not `undefined`. No branch of `viewForMe` reads the announcement, so it cannot change the gate's outcome.
- 🟢 The gate changes at `AuthGate.tsx:264` and `DevGate.tsx:137` are the planned one-line spread and nothing else.
- 🟢 `flow.test.ts:390-392` checks that a malformed announcement still reaches the `ready` screen.
- 🟢 The provider's own re-read (`/home/user/simap-wt180/src/ui/announcements/AnnouncementsProvider.tsx:81-88`):
  - turns a non-OK status, a body that is not an object, or bad fields into `undefined`, which keeps the current state;
  - a `res.json()` error is caught by the sync's reject handler (`announcement-sync.ts:50-54`).

**Secrets, tokens and other rules**
- 🟢 No secret, token or new env variable was added, and nothing is logged in the new code (no `console.` calls).
- 🟢 The close call (`AnnouncementsProvider.tsx:111`) puts only a canonical UUID into the path, so the path cannot be manipulated. It sends no org; the server scopes the call by the token (R6).
- 🟢 Close is fire-and-forget with no retry, and the endpoint is idempotent, so `apiFetch` re-sending it once after a 401/403 does no harm (R7).
- 🟢 The new UI code imports no server code (R1).

### Follow-ups (out of scope)
- If the `/api/announcements/[id]/close` route or the `\p{Cf}` check on publish (both SIM-179.1) change later, re-check the two notes above.
- An optional debounce on `announcement-sync.ts` `refresh()` when `changed` messages arrive in a burst.
