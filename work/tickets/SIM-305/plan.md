Status: READY

# Plan — SIM-305: Require a Turnstile token on every room chat post

## Choices for Ming (each has a default)

| # | Question | Default | Alternative |
|---|---|---|---|
| G1 | Which Turnstile widget? | **A separate widget for simap chat.** Ming creates it. The secret of the shared widget belongs to org-admin-api and would have to be copied into simap, and its tokens can come from tudocuatui and sign-in. | Shared widget: nothing to create, but the shared secret lives in two apps and only the `action` check separates chat from sign-in. |
| G2 | Cloudflare's check does not answer (error or 5 s timeout) | **Refuse** with "try again"; text and image stay. Letting posts through helps little: a member still needs a token from Cloudflare's script, and production simap is itself served through a Cloudflare tunnel (`docs/go-live.md` step 3). It would also turn the protection off unnoticed if only the server's outgoing connection broke. Ming can turn the check off by clearing the secret. | Let through any post that carries a token, and log it. A script cannot cause an outage, so this is a reasonable choice if chat must never stop. During the outage any made-up token would pass; the rate limits still apply. |
| G3 | The secret is set, but the configuration is incomplete or malformed | **Refuse chat posts** (503) and log one line, so the mistake shows in the first test post. | Treat as off, as Web Push does: chat keeps working, but nobody notices that the protection is missing. |
| G4 | Size: about 450 product lines plus tests, over the ~400 guide | **One PR.** Server and composer share one contract, and the PR changes nothing until Ming sets the env values. | Two PRs, see *Split proposal*. |

**What this does not stop** (also goes into the spec): a script that drives the real page (types and presses Send), a
script inside the simap tab that asks the widget for its own token, a token copied from the page and used elsewhere
within 5 minutes, a person or paid service that solves challenges, and a member posting by hand. It stops scripts that
call the API with only a bearer token. The bot that posts today may still get through.

## Scope summary
- Ticket: "a post is accepted only with a fresh, single-use Cloudflare Turnstile token obtained in the simap page."
- `docs/spec-v1.md` PRE-08 *Message body and rate limit* (lines 2102-2111): "above that the server refuses with 429
  `too_many_messages` (a domain refusal, not an auth code; nothing is written)".
- PRE-08 *Images* (2153-2160): "Send (or Enter) with a preview posts the image as its own message first; if the field also
  holds text, that text … is posted as a separate, normal text message"; "A refused image … keeps the preview and the text".
- PRE-08 *Post* (2175-2182): "A re-send with the same request id by the same author returns the stored message and writes
  nothing". *Server checks* (2174): "Refusals are 422 domain refusals, never 401/403 (R7)."
- Ming, 2026-12-29 (ticket): "làm lớp 1". No decision in `work/decisions.md` covers this yet; proposed text is below.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Enforced: a missing, invalid, expired or used token is refused with a domain code and nothing is written | `post-check.test.ts` and both route tests: 422 `chat_check_required` / `chat_check_failed`, `postMessage` / `postImageMessage` not called |
| 2 | A token for another purpose or hostname is refused | `verify.test.ts` › wrong or missing action / hostname. A sign-in token also belongs to another widget, so Cloudflare refuses it (G1) |
| 3 | Normal sends need no extra step, including image plus text; a challenge shows in the composer and works by keyboard | `image-send.test.ts`, `post-token.test.ts`, `chat-check.test.ts`; `/dev/chat-check` with a stubbed script in Playwright (placement, status text, focus stays in the field, Tab reaches the slot). Real challenge: Ming, below |
| 4 | A refused check keeps text and preview, shows a message, and the next Send uses a new token | `image-send.test.ts` › failed check; `ChatComposer.test.tsx` › alert copy; code read: `useChatComposer` clears only on success |
| 5 | Neither value configured: chat works as today | Route tests with no env: no outbound call, list body unchanged. `post-token.test.ts` › without a driver `take()` is null at once |
| 6 | The secret comes from env only and never reaches client, log or error | `config.test.ts`, `verify.test.ts`, list route test: a canary secret is in no thrown text, log line or response. After `pnpm build`, `TURNSTILE_CHAT_SECRET` is not in `.next/static` |
| 7 | Behaviour when Cloudflare cannot be reached is defined, tested and in the spec | `verify.test.ts` › unavailable cases; route tests › 503 `chat_check_unavailable`; spec diff |
| 8 | All Checks in `loop.config.md` are green | format, typecheck, `check:layers`, test, build; CI also runs `test:db` |

## Ming verification after merge
Before merge: approve this plan and add two names without values to `.env.example` (agents cannot edit it):
`TURNSTILE_CHAT_SITE_KEY=` and `TURNSTILE_CHAT_SECRET=`.

Rollout, in this order:
1. Release with neither value set. Chat works as before.
2. In Cloudflare, create a Turnstile widget: mode Managed, hostname `simap.mmlabs.online` only, pre-clearance off.
3. Set only `TURNSTILE_CHAT_SITE_KEY` in the deployment env (wherever that repo lists env names, add both) and deploy.
   Open tabs of the new release pick the key up at their next chat refresh. Post text, an image, and both together; the
   browser console shows no CSP error.
4. Wait about a day, so tabs opened before step 1 are gone. They send no token and would only see a generic error.
5. Set `TURNSTILE_CHAT_SECRET` and deploy. Post again at once: this proves the key pair matches and that the server
   reaches `challenges.cloudflare.com`. A mismatched pair refuses every post.
6. To turn it off: clear the secret and deploy.

Interactive challenge: run `pnpm dev` with Cloudflare's published test keys (the "force an interactive challenge" site
key and the "always passes" secret), then complete the challenge with the keyboard only.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/turnstile/config.ts` (new) | Load and classify the two env values | Enforcement switch, R3 | **Yes** (`**/config.*`) |
| `src/server/turnstile/verify.ts` (new) | One siteverify call → `ok` / `failed` / `unavailable` | Server check | No |
| `src/server/chat/post-check.ts` (new) | Read header, per-member check limiter, call verify, return a refusal or null | One rule for both routes | No |
| `src/app/api/rooms/[id]/chat/route.ts` | POST: run the check. GET: add `postCheckSiteKey` when configured | Contract | No |
| `src/app/api/rooms/[id]/chat/images/route.ts` | Run the check | Contract | No |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | Three codes and their copy | Refusals | No |
| `src/lib/chat/types.ts` | `ChatListResponse.postCheckSiteKey?: string` | Contract | No |
| `src/lib/chat/post-token.ts` (new) | Pure token source: `warm`, `take`, expiry, timeouts | Fresh token per post | No |
| `src/lib/chat/image-send.ts` | `takeToken` before every post attempt | Two posts, 429 retry | No |
| `src/ui/auth/turnstile.ts` | Add optional render options and `execute` to the types | The widget runs on demand | No |
| `src/ui/checkin/chat-check.ts` (new) | Driver: lazy script load, render once, reset + execute, callbacks | Testable without a DOM | No |
| `src/ui/checkin/ChatCheckSlot.tsx` (new) | Holds the widget element; attaches and detaches the driver | Challenge placement | No |
| `src/ui/checkin/chat-api.ts` | `post` / `postImage` take a token and send the header | Contract | No |
| `src/ui/checkin/useRoomChat.ts` | Keep `postCheckSiteKey` from the first load and from refreshes | Key reaches the composer | No |
| `src/ui/checkin/useChatPanel.ts`, `useChatComposer.ts` | Own the token source, warm it, pass tokens through | Send flow | No |
| `src/ui/checkin/ChatComposer.tsx` | Optional `check` prop: slot and status text | Challenge UI | No |
| `src/ui/copy/chat.ts` | `checkLabel`, `checkPrompt` | D36 | No |
| `src/app/dev/chat-check/page.tsx`, `ChatCheckDemo.tsx` (new) | Development-only composer demo (same guard as `/dev/lobby-chat`) | Screenshots | No |
| `docs/spec-v1.md`, `docs/go-live.md` | PRE-08 rule and changelog; the rollout above | Scope source | No |
| Test files named under *Tests to write* | New and extended tests | R5 | `config.test.ts` matches `**/config.*` |
| `.env.example` | Two names, no values. **Ming only** | R3 | **Yes** |

Not changed: `TurnstileWidget.tsx` and `src/lib/identity/config.ts` (sign-in keeps its widget), `chat.ts` and `images.ts`
(the check stays outside the transaction), `src/lib/security/headers.ts`.

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/chat` | As today plus header `X-Turnstile-Token` | As today | New: 422 `chat_check_required`, 422 `chat_check_failed`, 503 `chat_check_unavailable`; 429 `too_many_messages` also for too many checks | tier user, unchanged |
| POST | `/api/rooms/[id]/chat/images?requestId=` | Same header | As today (201, or 200 on replay) | Same new codes | tier user, unchanged |
| GET | `/api/rooms/[id]/chat` | Unchanged | Plus `postCheckSiteKey: string`, **absent** when no site key is in use | Unchanged | Unchanged |

| Code | When | Copy |
|---|---|---|
| `chat_check_required` | Header missing, over 2,048 characters or not printable ASCII | "The security check did not run. Try again, or reload the page if this keeps happening." |
| `chat_check_failed` | Cloudflare refuses the token (invalid, expired, used), or action or hostname is wrong | "The security check failed. Send again to retry." |
| `chat_check_unavailable` | Cloudflare unreachable, timed out or in error, or broken configuration | "The security check is not available right now. Try again in a moment." |

Env states (an empty string counts as unset):

| Site key | Secret | State |
|---|---|---|
| unset | unset | `off`: as today |
| valid | unset | `collect`: composer sends tokens, server ignores them |
| valid | valid | `enforce` |
| malformed | unset | `off`, one log line |
| unset or malformed | set | `broken`: posts refused (G3), one log line |
| valid | malformed | `broken` |
| any published Cloudflare test key, `NODE_ENV=production` | | that value counts as malformed (a test secret accepts every token) |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/turnstile/config.test.ts` › "classifies every row of the env table"; "a Cloudflare test key is malformed in production and valid in development"; "errors and the log name variables, never values"; "logs a bad config once" | Switch, R3 |
| `src/server/turnstile/verify.test.ts` › "ok needs success, action chat-post and an allowed hostname"; "wrong or missing action is failed"; "wrong or missing hostname is failed"; "invalid-input-response and timeout-or-duplicate are failed"; "network error, timeout, 5xx, non-JSON, internal-error and a refused secret are unavailable"; "posts the secret and token in the body, never in the URL"; "no log line holds the secret or token"; "localhost is allowed only outside production" | Check result |
| `src/server/chat/post-check.test.ts` › "off and collect make no call"; "missing, oversized and non-ASCII headers are chat_check_required without a call"; "broken is 503 without a call"; "the 31st check in a minute is 429 with Retry-After and no call"; "the limit is per org and member and frees after the window"; "failed and unavailable map to 422 and 503" | Order and flood |
| `src/app/api/rooms/[id]/chat/route.test.ts` › "a refused check never reaches postMessage"; "invalid body is refused before the check"; "a passed check posts once"; "no 401/403 from the check"; "without a bearer the check does not run"; "GET adds postCheckSiteKey in collect and enforce, omits it when off, never the secret" | Text route |
| `src/app/api/rooms/[id]/chat/images/route.test.ts` › "a refused check never reaches postImageMessage"; "an invalid image is refused before the check"; "a replay with a new token is 200"; "a replay with a used token is 422 chat_check_failed" | Image route, replay |
| `src/lib/chat/post-token.test.ts` › "take without a driver is null at once"; "warm then take returns that token once"; "two takes start two runs"; "take while pending waits for that run"; "a token older than 240 s is not used"; "an expired callback drops the token"; "10 s without a token is null; an open challenge extends it to 120 s"; "failure is null and the next take starts again"; "detach resolves a waiting take with null" | Token source |
| `src/lib/chat/image-send.test.ts` › "image plus text takes two tokens"; "the 429 retry takes a new token"; "chat_check_failed is not retried"; "cancelled while waiting for a token posts nothing"; existing cases updated | Send flow |
| `src/ui/checkin/chat-check.test.ts` › "renders once with action chat-post, execute and interaction-only"; "a second start resets, then executes"; "a failed script load reports failure and the next start loads again"; "dispose removes the widget; a load that finishes later renders nothing" | Driver with a fake API |
| `src/ui/checkin/chat-api.test.ts` › "post and postImage send X-Turnstile-Token only when there is a token"; "the token is never in the URL" | Client contract |
| `src/ui/checkin/ChatComposer.test.tsx` › "no slot without a site key or outside compose mode"; "an open challenge shows the status text"; "each new code is an alert with its copy" | UI |

## Approach
1. **Config.** `loadChatCheckConfig(env)` is pure; `getChatCheckConfig()` reads env per call and logs a bad config once,
   as `src/server/push/config.ts` does. The site key is public, and passing it through the chat list lets Ming set it
   without a code change; with no key the browser loads no Cloudflare script. Allowed hostname: `simap.mmlabs.online`,
   plus `localhost` and `127.0.0.1` outside production.
2. **Verify.** POST to `https://challenges.cloudflare.com/turnstile/v0/siteverify` with `cache: "no-store"`,
   `redirect: "error"` and a 5 s timeout; no server retry and no `remoteip`. A refused *secret* is `unavailable`, not the
   member's fault. With a published test secret (development only), skip the action and hostname checks, because test
   responses carry placeholder values. Log only `{event:"chat_check", code}` for `unavailable` and `broken`.
3. **Place in the request.** Auth (`withAuth`) → room id → body, mention or image validation → pool → **check** →
   transaction. Invalid posts cost no Cloudflare call and no token, and no database connection is held during the call.
   Create `new Date()` after the check, so the rate limit uses the time of the write.
   - *Flood of invalid tokens:* each would cost one outbound call of up to 5 s. An in-memory limiter keyed `org:sub`, 30
     checks per minute, answers 429 before the call (pattern: `createEmoteLimiter`, with its prune timer). Members may
     post 20 a minute, so normal use stays below it.
   - *429 after the check:* the message limits are decided inside the transaction, so that token is already used. The
     client takes a new token for its one retry. A database pre-check is not worth a second rule.
4. **Token source.** `take()` returns a token at most once, or null. `warm()` starts a run early: when the draft first
   becomes sendable, and right after the image's token is taken if text follows, so the 1.1 s pause usually covers it.
   One widget runs one token at a time (reset, then execute). Tokens live 300 s; unused ones are dropped at 240 s.
5. **No token available** (script blocked, timeout, unsolved challenge): send without the header and let the server
   decide. In `collect` the post still works; in `enforce` it returns `chat_check_required`. The next Send loads the
   script again.
6. **`sendComposed`.** `takeToken()` runs before every attempt, then `cancelled()` is checked again. Only the existing
   short 429 is retried; check refusals never are. The existing error path already keeps text and preview.
7. **Widget.** Options: `action: "chat-post"`, `execution: "execute"`, `appearance: "interaction-only"`,
   `size: "flexible"`, `retry: "never"`, `refresh-expired: "manual"`, plus expired, error, timeout and before/after
   interactive callbacks. The slot sits in the form directly under the field row, so Tab goes from the field through the
   emoji button to the challenge. It takes no visible space until a challenge opens, but is never `display: none`. An open
   challenge shows `checkPrompt` ("Complete the security check to send your message.") in a `role="status"` line; the slot
   is a labelled group; focus is never moved. Check at 390 px and in the desktop side panel.
8. **Room and tab changes.** Switching rooms unmounts the composer (`RoomChat` loading state), which detaches the driver
   and removes the widget; a waiting send ends without posting. The hidden Chat tab stays mounted.
9. **Image replay.** `requestId` stays per attachment and the token is per attempt. If the response was lost, the next
   Send carries a new token and the same `requestId` and gets 200 with the stored message. The same request repeated with
   its old token gets `chat_check_failed`; nothing is posted twice. `apiFetch`'s re-send after 401/403 is safe because
   those answers come before the check.
10. **CSP: no change.** `script-src` has the nonce, `strict-dynamic` and the Turnstile origin; `frame-src` allows it. The
    widget's own requests run inside its iframe, and siteverify is a server call. Sign-up already renders and passes
    Turnstile in production (`work/tickets/SIM-021/flow-run.md` F1.6). Pre-clearance stays off.
11. **Docs.** Spec text below; the rollout goes into `docs/go-live.md`. Screenshots of `/dev/chat-check`: normal, open
    challenge, refused. Agent sessions may not reach Cloudflare (flow-run line 193), so stub the script in Playwright and
    say so in the PR.

Rules: R1 (`src/ui/checkin` may import `src/ui/auth`: both are `ui`, and other `ui` folders already do; `post-token.ts` is
pure `lib`), R3 (step 1), R6 (limiter key starts with the org id), R7 (only 422, 429 and 503, before any write).

**Spec text.** New bullet in PRE-08 *Message body and rate limit*:
> - [ ] **Security check (D270).** When the server has a Turnstile site key and secret, every text and image post needs a
>   fresh, single-use Cloudflare Turnstile token, obtained by the composer and sent in the `X-Turnstile-Token` header,
>   never in a URL. The server checks it with Cloudflare after validating the post and before the transaction, including
>   its action (`chat-post`) and hostname. Refusals write nothing: 422 `chat_check_required` (no token), 422
>   `chat_check_failed` (invalid, expired, used or made elsewhere), 503 `chat_check_unavailable` (Cloudflare does not
>   answer within 5 s, or the configuration is broken). At most 30 checks per member per minute (429
>   `too_many_messages`). The text and the image stay in the composer and the next Send uses a new token. A challenge, when
>   Cloudflare asks for one, shows under the message field. Without a secret, posts are not checked. This stops scripts
>   that call the API directly. It does not stop a script that drives the page or gets a token inside the simap tab.

*Images* → *Post*, after the re-send sentence: "A re-send needs its own new security-check token." Add a changelog row.

**Decision for the orchestrator** (`work/decisions.md` on `main`, with Ming's answer): D270, or the next free number (then
update the spec text): every chat post needs a Turnstile token, with the G1-G4 answers and the known limits.

## Specialist input used
None. No consult files exist; api, ui and security are covered above from the code.

## Assumptions
- Cloudflare behaviour (option names, error codes, 300 s lifetime, 2,048-character limit, test-key placeholders) is from
  knowledge, not checked in this session. The implementer checks it against Cloudflare's docs before coding.
- A member who presses Send and switches rooms before the token arrives loses that message, as image-plus-text does
  today. Warming the token keeps this window short.
- The first Send may show "Sending" longer than today while the check runs.
- The limiter is in memory (single instance) and resets on restart, as the emote limiter does.
- Other `createChatApi` users (`useTabTitle`, `useFindColleague`) never post, and `/dev/lobby-chat` renders no composer, so
  neither breaks.
- Hotspots: `src/lib/api/error.ts`, `src/ui/copy/api.ts` and `docs/spec-v1.md` may also change in SIM-302; expect a small
  rebase.

## Blocking questions
None. G1-G4 have defaults and are settled at plan approval.

## Split proposal
Default: one PR (G4), and this plan covers all of it. If Ming prefers two:
- **SIM-305**: config, verify, post-check, both routes, error codes and copy, spec, `.env.example`.
- **SIM-305.1**: token source, driver, slot, composer, demo page, go-live rollout.

Both can merge with no env set. The secret must not be set before SIM-305.1 is live, or every chat post is refused.
