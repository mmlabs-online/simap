# Security review — SIM-142

## Attempt 1 (2026-12-07, security-ai-generated-code-auditor)

**Verdict: PASS, no blocking findings.** Read-only review of commit cb96ff8a (checks taken from impl-log; the auditor ran no commands). Saved by the orchestrator from the auditor's report.

### Findings
No 🔴 or 🟡 findings.

**💭 `src/lib/season.ts:209` — the init script cannot be used for injection or XSS.**
- Only code constants are embedded (`UUID_RE.source`, key prefixes, the season list, the season→effects table, `EFFECT_DATASET`, `"on"`), via `JSON.stringify`; none contains `<`. Nothing from the request or storage enters the script text.
- The org id (account org or `simap.season.last`) must match the UUID pattern before it becomes part of a key; the cached season must be listed; each cached effect must be in that season's list (`m.indexOf(f[i])>=0`), so `__proto__`/`constructor` cannot reach an object lookup. Only fixed attribute names are set to `"on"`.
- No `innerHTML`/`eval`; the inner `try` keeps `data-season` if effects fail. The script keeps the CSP nonce (`src/app/layout.tsx:47-51`).

**💭 `src/lib/season.ts:175-191`, `src/ui/shell/season-sync.ts:42-45` — other-tab updates.**
- Acted on only for localStorage events whose key exactly matches this org's season or effects key; values re-checked through `parseSeason` / `effectiveEffects`; all changes go through `applySeasonStateToRoot` (`season.ts:146-153`), which only sets or deletes fixed `data-*` attributes.

**💭 `src/lib/identity/flow.ts:159`, `src/lib/session.ts:13`, `src/lib/identity/dev-flow.ts:44`, `src/ui/shell/publishSeason.ts:19-23` — session and publish event.**
- Only the effective effect list (display flags) is added; never used for authorization. The publish event stays in-tab.

### Rules
- R1: new logic in `src/lib/season.ts` (lib only); UI imports `@/lib/*` and UI; `check:layers` clean.
- R3: no config or secrets; cached values are effect keys and org UUIDs.
- R6: storage keys are per org; saves go through bearer `apiFetch` to `/api/org/settings`, where Admin-only is enforced server-side (SIM-141); hiding the switches is a convenience only; `members.tier` not read.
- R7: no route handlers touched; `theme-api.ts:21-33` passes server error codes through.

### Follow-ups
- None for security. The manual two-tab check (AC2) is functional, not security.
