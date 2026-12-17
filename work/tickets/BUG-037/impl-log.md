## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| `src/lib/invitations/parse-addresses.ts` | Root cause: `tokensOf` kept only bracketed parts; now also keeps words with `@` outside brackets, drops other words as display name |
| `src/lib/invitations/parse-addresses.test.ts` | Regression tests |

### Tests added / changed
- parse-addresses.test.ts › keeps a bare address next to Name <addr> (failed before the fix: 2 failed | 8 passed)
- parse-addresses.test.ts › drops display-name words outside the brackets
- parse-addresses.test.ts › keeps a bare token with @ outside brackets even if invalid (also failed before the fix)

### Checks (actual output summary)
- typecheck: exit 0
- format:check: exit 0 (all files correct)
- check:layers: exit 0 (no violations)
- test: exit 0 (full suite)
- build: not run (not in plan)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +30 / -5 lines.
