# BUG-037: Bulk invite drops a bare address that shares a chunk with an `<address>`

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P1 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | unknown (main after #518; found in SIM-239 review) |
| Introduced in | SIM-239 (#518, 436b1f16) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/523 |

## Report
SIM-239 review should-fix (2026-12-17), recorded at Ming's request ("Tạo ticket sửa lỗi"): pasting `Ann <a@x.vn> b@x.vn` in the bulk invite box gives one preview row; `b@x.vn` disappears without being shown, not even as *Invalid address*.

## Environment
- Invite dialog → "Many addresses" mode (Admin or Manager), any browser.

## Steps to reproduce
1. Open Members → Invite → Many addresses.
2. Paste `Ann <a@x.vn> b@x.vn` (one line, no comma).
3. Look at the preview.

## Expected
- Spec AUT-07: split on commas, semicolons, spaces and new lines; `Name <a@b.c>` keeps only the address. Two rows: `a@x.vn` and `b@x.vn` (both *Will invite*). Every address-like token outside the brackets is kept (or shown as *Invalid address*); display-name words before a `<…>` are dropped.

## Actual
- One row (`a@x.vn`). `b@x.vn` is silently lost.

## Root cause
**Confirmed** (one-off Vitest check: `parseAddresses("Ann <a@x.vn> b@x.vn").rows.length === 1`). `src/lib/invitations/parse-addresses.ts:25-26` (`tokensOf`): for each chunk between `,` `;` or a new line, if the chunk contains any `<…>`, only the bracketed parts are kept (`bracketed.length > 0 ? bracketed : entry.split(/\s+/)`), so every other word of that chunk is dropped, including bare addresses.

## Scope
- Fix `tokensOf` so a bare token outside the brackets that is not part of a display name survives (e.g. keep words containing `@` from outside the brackets, and keep the bracketed addresses), with a regression test in `parse-addresses.test.ts`.

## Out of scope
- Other parser changes; Retry-After cap (BUG-038).

## Acceptance criteria
- [ ] A regression test reproduces the bug: `parse-addresses.test.ts › keeps a bare address next to Name <addr>` fails on `main` before the fix and passes after.
- [ ] `Ann <a@x.vn> b@x.vn` → rows `a@x.vn`, `b@x.vn`; `Ann Lee <a@x.vn>` still → one row `a@x.vn`; `<a@x.vn> junk` shows `junk` as *Invalid address* or drops it — the plan picks one and tests it.
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/invitations/parse-addresses.ts`, `src/lib/invitations/parse-addresses.test.ts`.
- Test level: Vitest unit test.

## Notes / answers from Ming

## Handoff
- 2026-12-17 — claude — recorded (SIM-239 review follow-up, Ming: "Tạo ticket sửa lỗi"; fix now).

### 2026-12-17 — claude — DONE
- Agent calls: 3 (planner×1 sonnet, implementer×1, reviewer×1 sonnet; ~80-95k total)
- Done: attempt 1 PASS; regression test failed before the fix; PR #523 (with BUG-038).
- In progress / next: Ming reviews and merges #523.
- Gotchas: parser keeps bare `@` words beside `<addr>`; display-name words with `@` now show as Invalid (accepted).
