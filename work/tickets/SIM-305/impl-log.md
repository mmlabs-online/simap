## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/server/turnstile/config.ts` (new) | Enforcement switch (off / collect / enforce / broken) |
| `src/server/turnstile/verify.ts` (new) | The siteverify call |
| `src/server/chat/post-check.ts` (new) | Header, 30/min limiter and refusal, shared by both routes |
| `src/app/api/rooms/[id]/chat/route.ts` | POST runs the check; GET adds `postCheckSiteKey` |
| `src/app/api/rooms/[id]/chat/images/route.ts` | Image post runs the check |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | Three codes and their copy |
| `src/lib/chat/types.ts` | `postCheckSiteKey?` |
| `src/lib/chat/post-token.ts` (new) | Token source and header name |
| `src/lib/chat/image-send.ts` | A token before every post attempt |
| `src/ui/auth/turnstile.ts` | Render options and `execute` types |
| `src/ui/checkin/chat-check.ts`, `ChatCheckSlot.tsx` (new) | Widget driver and its place in the composer |
| `src/ui/checkin/chat-api.ts` | Sends `x-turnstile-token` |
| `src/ui/checkin/useRoomChat.ts`, `useChatPanel.ts`, `useChatComposer.ts`, `ChatComposer.tsx` | Key and token reach the send flow and the UI |
| `src/ui/copy/chat.ts` | `checkLabel`, `checkPrompt` |
| `src/app/dev/chat-check/page.tsx`, `ChatCheckDemo.tsx` (new) | Development-only demo |
| `docs/spec-v1.md`, `docs/go-live.md` | PRE-08 rule (D270), changelog row, rollout |
| `work/tickets/SIM-305/screenshots/` | `01-normal`, `02-challenge`, `03-refused` (390 px, scale 2) |

### Tests added / changed
- `config.test.ts`, `verify.test.ts`, `post-check.test.ts`, `post-token.test.ts`, `chat-check.test.ts` (new), with the
  names in the plan; `verify.test.ts` also has "a test secret skips action and hostname".
- Both `route.test.ts`, `image-send.test.ts`, `chat-api.test.ts`, `ChatComposer.test.tsx`: the plan's cases.

### Checks (actual output summary)
- format:check: "All matched files use the correct format" (3165 files)
- typecheck: exit 0
- check:layers: "2998 files, no violations"
- test: 1178 files passed, 1 skipped; 12960 tests passed, 7 skipped
- build: exit 0
- `.next/static` grep for `TURNSTILE_CHAT_SECRET|TURNSTILE_CHAT_SITE_KEY`: 0 files
- test:db: not run (CI only; no `db/` or SQL change)

### Cloudflare details
Checked against `cloudflare/cloudflare-docs` (branch `production`, raw.githubusercontent.com: server-side validation,
widget configurations, testing) and `@types/cloudflare-turnstile` 0.2.2 (read in the scratchpad, not added):
- Verified: siteverify URL and `secret` / `response` fields (form-encoded accepted); error codes; 300 s lifetime;
  2,048-character limit; options `action`, `execution`, `appearance`, `size: flexible`, `retry`, `refresh-expired`;
  expired / error / timeout callbacks; before/after-interactive callbacks and `execute` (types package); test keys;
  test secrets answer without `action` and with hostname `example.com`.
- **Differs from the plan:** token reuse detection is eventually consistent. Cloudflare aims to reject at least 99% of
  repeats sent 5 s or more after the first; repeats sent close together may both pass. Added to the spec text.
- Not verified: the HTTP status of siteverify refusals (the code reads `error-codes` for any status below 500); the key
  formats (the config patterns are deliberately loose); anything against the live service (no real widget or script
  was loaded), so the hidden widget's zero height under `interaction-only`, the real challenge's size and keyboard use,
  and `reset` leaving an already issued token valid are untested.

### Browser run (`/dev/chat-check`, `next dev` on port 3305, stopped afterwards)
The Turnstile script was stubbed in Playwright. Widget closed: slot height 0, form 53 px. Challenge open: slot 65 px,
status text shown, focus stayed in the field, Tab went emoji button then challenge (Send is disabled), Enter solved it
and the field cleared. Refused: alert shown, text kept. No console errors. The desktop side panel was not checked
separately (the demo column was 390 px).

### Out-of-plan files
None.

### Deviations from the plan
- Spec bullet: added the known limits from the plan's "What this does not stop" and the delayed reuse detection.
- `verifyChatToken` treats a refusal as `failed` only when every error code blames the token.
- `useChatComposer` now reads the mentions when Send is pressed, because the field stays editable during the token wait.
- Size: about 600 product lines added (plan estimate 450).

### Ming steps
- Add `TURNSTILE_CHAT_SITE_KEY=` and `TURNSTILE_CHAT_SECRET=` to `.env.example` (not read or edited here).
- Rollout: `docs/go-live.md` → *Chat security check*.

### Follow-ups (noticed, not done)
- If the chat list is reloaded in full while a send waits for a token, the composer is hidden for a moment and the post
  goes without a token (`chat_check_required`, text kept).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: modified files +361 / -22 (of which tests +226 / -3), plus 915 lines in 13 new files.

## Attempt 2 — 2026-12-29 (rework)

Fixes only: review Issues 1 and 2, security review items 1, 2 and 4. `main` was already merged into the branch.

### Files touched
| File | Required because |
|---|---|
| `src/server/chat/post-check.ts` | Issue 1 / security 1: claim `sha256(token)` for 330 s in one process-wide map, after the limiter and before siteverify; never released; pruned by the existing timer |
| `src/server/turnstile/verify.ts` | Security 2: log `secret_refused` from a fixed list. Security 4: test-secret bypass only outside production |
| `docs/spec-v1.md` | Issue 1: the bullet states the server's own refusal; what remains is reuse across a server restart |
| `post-check.test.ts`, `verify.test.ts`, both `route.test.ts` | Tests below |

### Tests added / changed
- `post-check.test.ts`: concurrent posts with one token across members and orgs; no release after failed or unavailable;
  330 s claim and prune; the test-secret dummy token passes repeatedly. Repeated `"tok"` values made distinct.
- `images/route.test.ts`: one token sent to the text and image routes at once posts once.
- `chat/route.test.ts`: distinct tokens per call.
- `verify.test.ts`: non-200 refusals (Issue 2), `secret_refused`, test secret in production.
- Concurrency check without the claim (condition replaced by `false`, then restored): 3 tests failed, the cross-route
  one with `[201, 201]` instead of `[201, 422]`.

### Checks (actual output summary)
- format:check: "All matched files use the correct format" (3177 files)
- typecheck: exit 0
- check:layers: "3010 files, no violations"
- test: 1183 files passed, 1 skipped; 13061 tests passed, 7 skipped
- build: exit 0
- `.next/static` grep for `TURNSTILE_CHAT_S`: 0 files
- test:db: not run (CI only; no `db/` or SQL change)

### Deviation from the fix instruction
- No claim when the configured secret is a Cloudflare test secret (refused in production by the config). Test site keys
  give every post the same dummy token (`XXXX.DUMMY.TOKEN.XXXX`), so a claim would refuse every second local post,
  including Ming's local challenge test.
- TTL is 330 s (orchestrator), not the 300 s in the review.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Review nits: widget callbacks do not test `disposed` (`chat-check.ts`); a hung `warm` run has no timer of its own
  (`post-token.ts`); the `role="status"` line is `display: none` while empty (`ChatComposer.tsx`); `loadTurnstile` has no
  timeout.
- Security item 3: an image post holds up to 1 MB for up to 5 s longer; optionally cap checks in flight per member.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +150 / -12 lines (of which tests +114 / -4).
