# Security review — SIM-079.1

## Attempt 1
Agent: security-ai-generated-code-auditor. It was triggered because the ticket's Areas include `security` and the change touches `src/ui/auth/runtime.ts`.

**Result: no 🔴 and no 🟡. Two 🟢 notes, neither needs action.**

The auditor had no shell, so it read the files directly. The orchestrator then checked the diff: `git diff --name-only origin/main...HEAD` shows no changes under `src/app/**`, `src/server/**`, in `src/proxy.ts`, in `src/lib/security/headers.ts`, or in any `config.*` file.

Checked and passed:
- **Request contents.** No secret or token in the bundle or the request. `reportClient.ts` sends only `Content-Type` and `X-MM-App`, with `credentials: "include"`. There is no `Authorization` header, and the client does not use `apiFetch`, so a 401 cannot trigger a resend.
- **Cookie scope.** The cookie goes only to the Identity origin: `identityBaseFrom` with the constant path `/auth/bug-reports`.
- **CSP.** Not widened (`headers.ts:38` is unchanged).
- **Logging and storage.** No `console.*` calls, no `localStorage` or `sessionStorage`. Errors are mapped by status and never show server text.
- **Page path.** Query and fragment are stripped. The page path comes from `usePathname()`.
- **Technical details.** Six fixed keys, plus `error_code` when it matches `^[a-z0-9_]{1,64}$`. Values are capped at 500. They are sent only when the box is ticked, and the preview shows the exact array that is sent.
- **Server reference.** Accepted only as a string and rendered as React text. No `innerHTML` anywhere.
- **Signed-out users.** They cannot open the report form (`ReportProvider.tsx:30`).

Notes:
- 🟢 `ReportDialog.tsx:106`: the server reference has no length limit or `break-words`, so a very long one could stretch the panel. Optional hardening: check the reference with a regex in `readCreated`.
- 🟢 `tech-details.ts:29`: the full user agent is sent as `browser`. This is in the spec, shown in the preview, and sent only when ticked.

Follow-ups for Ming after merge:
- Confirm that org-admin-api CORS uses `Access-Control-Allow-Credentials` with simap's exact origin, never `*`.
- Confirm simap's `apps.origins`.
