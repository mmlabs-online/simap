# SIM-305: Require a Turnstile token on every room chat post

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | M |
| Areas | api, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-305 |
| Attempts | 1 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/630 |

## Goal
Scripts that call the chat API directly can no longer post in a room's chat: a post is accepted only with a fresh,
single-use Cloudflare Turnstile token obtained in the simap page.

## Scope reference
`docs/spec-v1.md` PRE-08 (*Message body and rate limit*, *Images* → *Post*). The spec has no anti-bot rule today; Ming
asked for it on 2026-12-29, so this ticket adds the rule to PRE-08 and a decision.

## Scope
- The text post and the image post both need a valid token, checked on the server.
- The composer gets a token for each post without extra steps for the member in the normal case.
- Enforcement is switched by server configuration, so the UI can be live before the server starts to refuse.

## Out of scope
- Detecting and blocking bots by behaviour; muting a member; delaying the cookie ranking.
- Other endpoints (read, unsend, music, emotes, points).

## Acceptance criteria
- [ ] With enforcement on, a text or image post with a missing, invalid, expired or already used token is refused with a
      domain code (never 401/403, R7) and writes nothing.
- [ ] A token made for another purpose (sign-in) or another hostname is refused.
- [ ] A member who sends normally, including image plus text in one Send, posts without extra steps unless Cloudflare asks
      for a challenge, which shows in the composer and can be completed by keyboard.
- [ ] A refused or failed check keeps the text and the image preview, shows a plain-English message and lets the member
      send again with a new token.
- [ ] With enforcement off (no secret configured), chat works exactly as today.
- [ ] The secret comes from env only and never reaches the client, a log or an error (R3).
- [ ] The behaviour when Cloudflare cannot be reached is defined, tested and written in the spec.

## Technical notes
- Files: `src/app/api/rooms/[id]/chat/route.ts`, `src/app/api/rooms/[id]/chat/images/route.ts`,
  `src/ui/checkin/{chat-api,useChatComposer,ChatComposer}`, `src/lib/chat/image-send.ts`, `src/ui/auth/turnstile.ts`,
  `src/ui/auth/TurnstileWidget.tsx`, `src/lib/identity/config.ts`, new server module and its config.
- The current site key is the widget shared with tudocuatui and Identity; its secret belongs to org-admin-api. Chat
  probably needs its own widget (site key + secret), which only Ming can create.
- Tokens last 300 s and work once. One Send can make two posts (image, then text) and `sendComposed` retries a short 429:
  each post attempt that reached the check needs its own token.
- `parseChatPost` refuses unknown body keys and the image body is raw bytes, so a request header suits both. Never put
  the token in a URL.
- Auth runs before the check, so `apiFetch`'s one re-send after 401/403 does not use up a token. Never call Cloudflare
  inside a database transaction.
- Rollout: tabs opened before the release send no token. The UI must be live before the secret is set.
- The production server must be able to reach `challenges.cloudflare.com`.
- Agents cannot read or edit `.env.example` (deny rule): adding the names there is a Ming step.
- Known limit: this does not stop a script that drives the real page (types and presses Send) or that makes its own token
  inside the simap tab. Say so in the spec; do not promise a full block.

## Test plan
- Unit: token check (each refusal, timeout, hostname, action, no secret in logs), both routes, composer send flow.
- Manual: Cloudflare test keys on a local run.

## Notes / answers from Ming
- 2026-12-29 — Ming: "tôi muốn tìm cách chặn hẳn BOT chứ k phải mute", then "làm lớp 1" (Turnstile on every chat post),
  after being told that it stops most outside scripts but cannot promise to stop the current bot.
- 2026-12-29 — Ming: "Duyệt plan SIM-305". Plan approved (2026-12-29) with the defaults of G1-G4.

## Handoff

### 2026-12-29 — claude — BLOCKED
- Agent calls: 1 (planner, 187k tokens). No consultants: the planner covered api, ui and security.
- Done: ticket and plan. No product code.
- In progress / next: Ming answers G1-G4 (M-305), then implement on branch `claude/serene-brahmagupta-o20f39`.
- Gotchas: the board row is not on `main` yet. Cloudflare details in the plan are from knowledge, to be checked first.

### 2026-12-29 — claude — DONE
- Agent calls: planner 187k, implementer 182k, security review 90k tokens; reviewer 91k after attempt 1, attempt 2 not known.
- Done: attempt 1 REWORK (token reuse), attempt 2 PASS; security review has no open blocker.
- In progress / next: PR when Ming asks for it; D270 row in `work/decisions.md` and the board row on `main`.
- Gotchas: Ming adds two names to `.env.example` before merge. Real Cloudflare and `test:db` not run here.
