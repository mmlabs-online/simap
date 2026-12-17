# Security review — SIM-225

## Attempt 1

**Verdict: no 🔴 or 🟡 findings.**

Limit: the auditor had only Read, Grep and Glob (no shell), so it could not run `git diff origin/main...HEAD`. It reviewed the changed files listed in `impl-log.md`, focused on the two triggers. That log names no server or route-handler files; the auditor could not confirm that from the diff itself.

### 1. Display name in the client Session (AuthGate.tsx, DevGate.tsx, session.ts, session.tsx, AppShellView.tsx) — No findings
- Source: `/api/me`, the same response that already fed the profile view. Parsed with a type check at `src/lib/identity/flow.ts:150-156`; copied into the session at `src/ui/auth/AuthGate.tsx:260` and `src/ui/auth/DevGate.tsx:133`.
- Not a secret: the user's own profile data, so client memory adds no exposure under R3. Not written to localStorage, sessionStorage or IndexedDB (grep).
- No XSS path: rendered only as React text (initials and avatar name, `src/ui/AppShellView.tsx:225`). No `dangerouslySetInnerHTML` or `innerHTML` in the shell, avatar menu, session or portal files.
- Not used for access decisions: `setDisplayName` (`AuthGate.tsx:628-631`, `DevGate.tsx:200-203`) only changes the label in client state, after the server accepts `PATCH /api/me`. Nothing reads `displayName` for access; tier and roles still come from the verified flow (R6 holds).
- Sign out and Refresh permissions in the new menu: `src/ui/AvatarMenu.tsx:115-131` calls the same `ShellActions` handlers as before; no new action.

### 2. Profile photo held until Save (photo-draft.ts, ProfileTab.tsx, ProfilePhoto.tsx, own-photo-store.ts) — No findings
- Same checks as before: `preparePhoto` still runs before holding a picked photo (`ProfilePhoto.tsx:47`); upload still goes through `createPhotoApi` → `apiFetch` with the current bearer (`own-photo-store.ts:38-46`). No route handler changed, so server-side photo checks and org scoping are unchanged.
- Preview: same-origin `blob:` URL from the prepared bytes, type from `PHOTO_MIME` (allowed types only) (`ProfileTab.tsx:256-257`). Released on replace, Cancel, successful save and unmount (`ProfileTab.tsx:146, 151, 191, 213`). No leak.
- Wrong org or account: ProfileForm sits inside `<Fragment key={generation}>` (`DevGate.tsx:207`; AuthGate per the comment at line 252). An org switch or sign-in remounts the form and clears the held photo; `useOwnPhoto` builds a fresh store per sign-in or org.
- Retry on 401/403: a save sends the photo PUT or DELETE once; `apiFetch` may re-send once on 401/403, which is idempotent for the same photo, so R7 is not at risk.

### Notes
- 🟢 Partial save: `saveAll` sends name, look and photo together (`ProfileTab.tsx:182-188`). If one succeeds and another fails the user sees a partial save. Each request is still checked on the server. UX consistency, not security.
- 🟢 Nothing in this ticket touches tokens, org scoping, LLM calls or env variables. No hardcoded secrets in the files read.

### Follow-ups
None from security.
