# Security review: SIM-119.2

## SIM-119.2 security review: AI provider adapters (BYOK)

**Verdict:** I found no blockers. Every leak path you listed is closed. I read the code only. I did not run git or the checks, and I did not open any `.env*` file.

### What I checked and found closed
- **Key in URL, query string or log:** The key is only ever sent as the `x-api-key` / `x-goog-api-key` header (`/home/user/wt-SIM-119.2/src/server/ai/anthropic.ts:42-46`, `/home/user/wt-SIM-119.2/src/server/ai/gemini.ts:37`). URLs are fixed host constants, and there is no `?key=`.
- **Key in results, thrown errors, `err.cause` or a serialized port:** The key lives only in a closure (`/home/user/wt-SIM-119.2/src/server/ai/provider.ts:12`), so the port object never has it as a property. The only `console.*` call is the default log sink (`request.ts:87`), and it logs an `AiLogEntry` whose fields are fixed allowlist values.
- **Provider text reaching the client:** `requestJson` (`request.ts:49-85`) catches every error and drops it, so no `e.message`, `e.cause`, URL, headers or body survives. Both classifiers look only at status, `error.type`, `details.error_code`/`reason` and `status`, never at `error.message`. `stop_details`, refusal text and thinking blocks are never read. There is one exception: model labels, see note 2.
- **Redirects:** `redirect: "error"` and `cache: "no-store"` come after the `...init` spread (`request.ts:60`), so a caller cannot override them. A 3xx makes fetch reject, which becomes `network`, so the key header cannot follow a cross-origin redirect.
- **SSRF / path injection:**
  - Gemini: the model id must pass `/^gemini-[0-9][a-z0-9.-]{0,62}$/` and then `encodeURIComponent` (`/home/user/wt-SIM-119.2/src/lib/ai/models.ts:7,13-17`, `gemini.ts:50`). That allows no `/`, `:`, `?`, `#` or `%`, and the segment can never be `..`.
  - Anthropic: the model id only goes into the JSON body.
  - Pagination: `after_id` and `pageToken` are set with `URLSearchParams` on a fixed host and path, and paging stops after 5 pages (`anthropic.ts:115-117`, `gemini.ts:114-120`).
- **Body size and timeouts:**
  - Every call has `AbortSignal.any([timeout, caller])`. The signal is passed to fetch, so it covers the headers and the body read.
  - The body read is capped: `content-length` is checked first, then bytes are counted as they stream, and the stream is cancelled once over the cap. Caps are 1 MB / 512 KB / 64 KB, and error bodies 16 KB.
  - Model listing shares one timeout across all pages, so the worst case is 5 × 512 KB.
  - There are no retries.
- **Header injection:** SIM-119.1's validator only accepts `^[\x21-\x7E]{20,512}$` (`/home/user/wt-SIM-119.2/src/lib/validate/ai-settings.ts:4`). If a bad value ever reached fetch anyway, undici throws a TypeError (its message includes the header value), and `requestJson` catches it and drops it as `network`.
- **Prompt or schema text in logs:** Neither is logged. A non-portable schema throws an error that holds only schema paths and keyword names (`request.ts:107`), never prompt text.
- **`src/lib/api/error.ts:161-164` and the curated list in `src/lib/ai-settings.ts:9-12`:** I found no security impact.

### Findings, worst first

1. 🟡 should-fix: `/home/user/wt-SIM-119.2/src/server/ai/request.ts:55-58`. `AbortSignal.timeout(o.timeoutMs)` runs outside the `try`. A `timeoutMs` that is NaN, negative or Infinity (from `req.timeoutMs` or `deps.timeouts`, `request.ts:134`) makes it throw synchronously. That breaks the "never throws" promise and gives a 500. Nothing leaks, because the message is about the timeout value, not the key. There is also no upper bound, so a caller could keep the org's key and a server connection busy for as long as it likes.
   - **Fix:** in `assertGenerateRequest` (and for `deps.timeouts`), require `Number.isInteger(timeoutMs) && timeoutMs >= 1 && timeoutMs <= 120_000`, or clamp the value. Also move the signal construction inside the `try`.

2. 🟢 note: `/home/user/wt-SIM-119.2/src/lib/ai/models.ts:40-41`. Model labels are provider text (`display_name` / `displayName`, up to 100 characters, any characters), and SIM-119.2b will send them to the client. React escapes them, so this is not XSS, but control or bidi characters could make the picker look misleading.
   - **Optional fix:** fall back to the id unless the label matches something like `/^[\x20-\x7E]{1,100}$/`.

3. 🟢 note: `/home/user/wt-SIM-119.2/src/server/ai/types.ts:8-10`. `AiResult` failures carry `reason`, even though the plan's contract was `{ ok:false, code }` only. Every reason is an allowlist value, so nothing secret leaks.
   - **Hand-off to SIM-119.2b:** its routes should send only `code` to the client (`aiFailureStatus(code)`), and its route tests should pin that.

4. 🟢 note: `/home/user/wt-SIM-119.2/src/server/ai/anthropic.ts:99` and `gemini.ts:97`. `JSON.parse` of model output can produce own `__proto__` / `constructor` keys. That is harmless as returned (`unknown`), but it becomes a prototype-pollution risk if a later consumer merges it into an object or spreads it with `Object.assign`.
   - **Hand-off to SIM-119.3 / SIM-119.4:** the validators should build fresh objects from allowlisted fields and never merge the raw value.

5. 🟢 note: `/home/user/wt-SIM-119.2/src/server/ai/provider.ts:12`. The adapters do not re-check the key's format themselves. Today's write boundary validates it, and a bad value cannot leak (see "Header injection" above).
   - **Hand-off to SIM-119.2b:** the typed-key path on `/models` and `/test` must reuse `API_KEY_RE` from `src/lib/validate/ai-settings.ts`.

6. 🟢 note: `/home/user/wt-SIM-119.2/src/server/ai/request.ts:79-81`. The code decides "timeout" vs "aborted" by `signal.reason.name`, so a caller that aborts with a reason named `TimeoutError` is logged as a timeout. This only affects the log label; there is no security impact.

### Follow-ups (out of scope)
- SIM-119.2b: rate-limit the list and test routes per org (plan A6), since every test call spends the org's tokens.
- Production egress: Node's `fetch` ignores `HTTPS_PROXY` (already in the plan).
- The Gemini request and response shapes are still unchecked against Google's docs (plan step 5). Classifier gaps there could mislabel failures, but none of them can leak data.
