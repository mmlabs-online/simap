# SIM-119.7 security review

## Security review of SIM-119.7 (POST /api/rooms/plan-suggest)

**Verdict: PASS, with one should-fix.** Nothing here blocks the ticket. All eight areas you asked about hold up in the code. I could only read files, so I did not run `git diff` or any checks. I took the changed files from the impl-log, and the green checks below come from the impl-log, not from me.

### Findings

**🟡 Should fix**

1. **The model-suggested room name is not cleaned of control characters before it is stored in audit meta and returned.**
   - Where: `/home/user/wt-SIM-119.7/src/lib/validate/layout-ai.ts:76` calls `cleanRoomName`. That function (`/home/user/wt-SIM-119.7/src/lib/validate/room.ts:27-36`) only does NFC, trim and a length check.
   - Why it matters: the name is written to the audit row as `suggest` (`/home/user/wt-SIM-119.7/src/server/layout-ai/runs.ts:86-92`) on every ok run, before the Admin accepts anything. Text drawn on the uploaded plan can steer what the model writes (prompt injection, OWASP LLM01). It can then put newlines, zero-width or bidi-override characters (U+202A to U+202E, U+2066 to U+2069) into that audit entry. That allows display spoofing in the audit view and in the 7b form (CWE-150 / CWE-1426).
   - The `reason` and `sizeReason` text from the model already goes through `cleanAiText`, so the name is the odd one out. The code field is fine because `CODE_RE` only allows ASCII.
   - Fix: `name: r.value.valid ? cleanRoomName(cleanAiText(String(get(o, "name") ?? ""))) : ""`. Better still, have `cleanRoomName` reject or replace the `CONTROL` class. Add a test with `"A‮B\nC"`.

**🟢 Notes (no change needed)**

2. **Authorization: correct.**
   - The route uses `withAuth(..., { tier: "admin" })` (`/home/user/wt-SIM-119.7/src/app/api/rooms/plan-suggest/route.ts:26-68`). Auth, the member gate and the super-admin audit all run before the body is read.
   - Every query is org-scoped by the token's org (R6):
     - the `codeTaken` query at `/home/user/wt-SIM-119.7/src/server/layout-ai/plan-suggest.ts:71-76` uses `orgQuery` with `org_id = $1`;
     - `loadAiCatalogContext` (`/home/user/wt-SIM-119.7/src/server/layout-ai/context.ts:98-106`) only calls the scoped `listMapItems` / `listSeatSets`;
     - the lease and run inserts take `org_id` from the scope.
   - The DB tests cover `codeTaken` across orgs and R6 on the run and audit rows.
   - `includeHidden: true` sends hidden catalog items to the provider. That is acceptable because the endpoint is Admin-only.

3. **Size limits: checked before work, in the right order.**
   - `readJsonBody` (`/home/user/wt-SIM-119.7/src/server/request/read-json.ts:16-31`) refuses an oversized declared Content-Length without reading. It caps the stream again while reading, so a missing or false length is also caught.
   - The overall body cap is about 2.82 MB (`/home/user/wt-SIM-119.7/src/lib/validate/plan-suggest.ts:6-8`).
   - In `parseImageField` (`plan-suggest.ts:34-39`) the length check comes before the `% 4` check, the regex and `Buffer.from`.
   - The regex `^[A-Za-z0-9+/]+={0,2}$` is anchored and has no nested quantifiers, so it runs in linear time (no catastrophic backtracking).
   - The decoded size is capped again by `validateStaticImage`. The pool, limiter, provider and all writes come after every 400/422 check (route lines 28-43).
   - `src/proxy.ts` excludes `api/`, so the proxy does not buffer these bodies.
   - Peak memory is roughly 15 MB per request. It is Admin-only, but there is no cap on concurrent requests (see note 7).

4. **Image validation and stripping: no bypass found.**
   - The declared type picks the parser, so a header that does not match fails. APNG is refused, and the size per side is checked.
   - Metadata is then stripped, the result is parsed again and must keep the same dimensions (`/home/user/wt-SIM-119.7/src/lib/validate/static-image.ts:36-44`).
   - Only the stripped bytes are sent to the provider and hashed (route lines 44-57). The bytes are never stored (only the sha256, width and height).
   - Remaining gaps, both pre-existing and shared with `PUT plan-image`:
     - for JPEG, APPn segments other than APP1, APP13 and COM are kept, and everything after SOS is copied as-is (`/home/user/wt-SIM-119.7/src/lib/validate/photo.ts:130-145`);
     - text drawn in the pixels always reaches the model.

     Both are covered by note 5.

5. **Prompt injection: handled like the documented-safe pattern.**
   - The system prompt is fixed text (`/home/user/wt-SIM-119.7/src/server/ai/prompts.ts:29-34`) and states that labels in the image are data.
   - The user prompt and catalog go in the user message, inside delimited blocks, with delimiter look-alikes swapped out (`prompts.ts:36-56`).
   - The model has no tools, and its output is constrained by a JSON schema.
   - Before anything is stored or returned, the output is validated:
     - `w` and `h` must be integers in range;
     - `reason` and `sizeReason` go through `cleanAiText`;
     - the code goes through `CODE_RE`;
     - the size is fitted by `fitSuggestedSize`.

     The only gap is the name (finding 1).

6. **Logging: nothing sensitive.**
   - The new code adds no logging.
   - Existing log lines carry only allowlisted codes: the `ai_provider` entry in `request.ts:112` and `api_unhandled` in `with-auth.ts:117`, which logs only the error code.
   - No image bytes, prompt, key or keyring reach logs or error bodies. The prompt is stored only in the run row, as before.

7. **Rate limiting: slot order is sound.**
   - The credential is checked first (409, no slot used), then `takeAiCall(..., "size")`. That takes a per-org advisory lock and shares the 30/h bucket, and a refused call writes nothing (`plan-suggest.ts:43-50`).
   - After that come the catalog, the lease and the provider call. A provider failure keeps the slot, which is intended.
   - Two side effects to be aware of:
     - an org with no AI configured can send unlimited Admin requests that are parsed and stripped but never reach the provider;
     - suggest leases count toward the org's two-at-once generate cap for up to 90 s (tested).

     Both are acceptable. The impl-log's follow-up about aligning this order with the size route is a consistency question, not a security one.

8. **Error bodies leak nothing.** They are fixed codes. `ai_prompt_invalid` returns the cleaned model `reason` and the `runId`. The 200 response holds the sha256 of the stripped bytes, the server-made `roomId` and cleaned fields.

9. **R7 is respected.** 401/403 come only from `withAuth`, before the handler runs. After the limiter write, the only statuses are 409, 422, 429, 502 or 500 (`/home/user/wt-SIM-119.7/src/lib/ai/failure.ts:39-41`, `size.ts:87-148`).

### Follow-ups (outside this ticket)
- **SIM-119.7b:** the client gets a reserved `roomId`, and an ok suggest run is an `ok` size run under that id (`readSizeRun`, `runs.ts:151-176`). 7b must create the room only with a `roomId` that comes from a recent ok suggest run of this org and this actor, never with any client-chosen UUID. It should also read `suggest` back from the run or audit row rather than trust the request body.
- **Shared JPEG stripping:** consider dropping all APP2 to APP15 segments except ICC and Adobe, plus any data after EOI, in `stripPhotoMetadata`. This is a privacy and defence-in-depth change.
- **Operations:** the production reverse proxy's body limit must be at least 3 MB (already in the impl-log).
