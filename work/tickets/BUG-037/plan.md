Status: READY

# Plan — BUG-037: Bulk invite drops a bare address that shares a chunk with an `<address>`

## Scope summary
Bug report (ticket.md): pasting `Ann <a@x.vn> b@x.vn` gives one row; `b@x.vn` vanishes silently.
Spec AUT-07 (as quoted in the ticket): "split on commas, semicolons, spaces and new lines; `Name <a@b.c>` keeps only the address."
Scope: "Fix `tokensOf` so a bare token outside the brackets that is not part of a display name survives ... with a regression test". Out of scope: other parser changes; BUG-038.

Root cause confirmed: `src/lib/invitations/parse-addresses.ts:25-26`. When a chunk (split on `,` `;` newline) has any `<...>`, only the bracketed parts are kept (`bracketed.length > 0 ? bracketed : entry.split(/\s+/)`), so every other word, including bare addresses, is dropped.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main`, passes after | Run `pnpm test src/lib/invitations/parse-addresses.test.ts`; `keeps a bare address next to Name <addr>` fails with the old `tokensOf` (stash the fix) and passes with it |
| 2 | `Ann <a@x.vn> b@x.vn` gives rows `a@x.vn`, `b@x.vn`; `Ann Lee <a@x.vn>` gives one row `a@x.vn` | Same test file (assertions below) |
| 3 | `<a@x.vn> junk`: decision is to DROP `junk` (a word outside brackets without `@` is treated as display name), so one row `a@x.vn` | Test `drops display-name words outside brackets` |
| 4 | All checks pass | `pnpm typecheck`, `pnpm format:check`, `pnpm check:layers`, `pnpm test` green |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/invitations/parse-addresses.ts` | Rewrite `tokensOf` lines 22-30 (and the `BRACKET` use) | Root cause | No |
| `src/lib/invitations/parse-addresses.test.ts` | Add tests after line 28 | Regression test | No |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `parse-addresses.test.ts › keeps a bare address next to Name <addr>` (FIRST; fails before the fix) | `emails("Ann <a@x.vn> b@x.vn")` equals `["a@x.vn","b@x.vn"]`; also `"b@x.vn Ann <a@x.vn>"` gives `["b@x.vn","a@x.vn"]` (order as typed) |
| `parse-addresses.test.ts › drops display-name words outside the brackets` | `emails("Ann Lee <a@x.vn>")` equals `["a@x.vn"]` with 1 row; `parseAddresses("<a@x.vn> junk").rows` has 1 row (`a@x.vn`) |
| `parse-addresses.test.ts › keeps a bare token with @ outside brackets even if invalid` | `parseAddresses("Ann <a@x.vn> bad@").rows` statuses `["valid","invalid"]` (shown as Invalid address, not lost) |
| Existing tests (lines 10-28) | Must stay green: quoted comma and `Nguyễn Văn A <c@x.vn>` still give only the bracketed address |

## Approach
1. In `tokensOf`, keep the QUOTED strip and the `[,;\n]` split. For each entry: if it has no `<...>`, behave as today (`split(/\s+/)`). If it has brackets, walk it with `entry.split(/(<[^<>]*>)/)`: for a piece matching `<...>` push the trimmed inner text; for any other piece, split on whitespace and push only words that contain `@` (bare addresses); words without `@` are display-name text and are dropped.
2. Keep output in typed order. Empty strings are skipped as before.
3. Update the doc comment of `parseAddresses` to mention that bare addresses next to `<...>` are kept.
4. Pure lib code (R1 layer unaffected); no I/O, no logging.

## Specialist input used
None (fast lane, no consults).

## Assumptions
- A display-name word is any non-bracket word without `@`; a display name containing `@` outside brackets would show as an *Invalid address* row (acceptable, visible rather than lost).
- No hotspot overlap known; BUG-038 touches other files (read only, not touched).

## Blocking questions
None.

## Split proposal
None.
